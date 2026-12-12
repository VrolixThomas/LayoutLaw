import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { compile } from './public/constraints.mjs';
import { challenges } from './public/puzzle.mjs';

let local = {};
try { local = parseEnv(readFileSync(new URL('./.env', import.meta.url), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const url = process.env.SUPABASE_URL ?? local.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? local.SUPABASE_PUBLISHABLE_KEY;
export const hosted = Boolean(url && key);
if (hosted && !key.startsWith('sb_publishable_')) throw Error('LayoutLaw requires a Supabase publishable key.');
const sessions = new Map();
const random = () => randomBytes(32).toString('base64url');
const seconds = 30 * 24 * 3600;
const cookie = (name, value, age) => name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age;
const getCookie = (req, name) => req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1);

async function call(path, {token, body, method = body ? 'POST' : 'GET'} = {}) {
  const response = await fetch(url + path, { method, signal:AbortSignal.timeout(8000), redirect:'error',
    headers: {apikey:key, 'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
    body:body && JSON.stringify(body) });
  if (!response.ok) {
    const error = Error(response.status === 429 ? 'Please wait before trying again.' : 'Supabase could not complete this request.');
    error.status = response.status;
    throw error;
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

// A fresh verifier binds both email links and GitHub redirects to this browser.
export async function beginLogin(req, res, data) {
  const verifier = random();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirect = 'http://' + req.headers.host + '/auth/callback';
  const params = new URLSearchParams({redirect_to:redirect});
  const proof = {code_challenge:challenge, code_challenge_method:'s256'};
  let result;
  if (data.provider === 'github') {
    const query = new URLSearchParams({provider:'github', redirect_to:redirect, ...proof});
    result = {location:url+'/auth/v1/authorize?'+query};
  } else {
    if (typeof data.email !== 'string' || data.email.length > 254 || !data.email.includes('@')) throw Error('Enter an email address.');
    await call('/auth/v1/otp?'+params, {body:{email:data.email.trim(),create_user:true,...proof}});
    result = {sent:true};
  }
  res.setHeader('Set-Cookie',cookie('ll_verifier',verifier,3600));
  return result;
}

export async function finishLogin(req, res, code) {
  const verifier = getCookie(req,'ll_verifier');
  if (!verifier || !code) return false;
  const auth = await call('/auth/v1/token?grant_type=pkce', {body:{auth_code:code,code_verifier:verifier}});
  if (!auth.user?.id || !auth.access_token || !auth.refresh_token) return false;
  const id = random();
  const session = {expires:Date.now()+seconds*1000};
  updateTokens(session,auth);
  sessions.delete(getCookie(req,'ll_session'));
  sessions.set(id,session);
  res.setHeader('Set-Cookie',[cookie('ll_session',id,seconds),cookie('ll_verifier','',0)]);
  return true;
}

function updateTokens(session,auth) {
  const {id,email,user_metadata:meta} = auth.user;
  session.user = {id, name:meta?.user_name || meta?.name || email || 'Developer'};
  session.token = auth.access_token;
  session.refresh = auth.refresh_token;
  session.renew = Date.now() + (auth.expires_in - 60) * 1000;
}

// Only the server holds tokens. Restarting it signs users out. Saved rules
// and per-account memory IDs survive in the hosted database.
export async function sessionFor(req) {
  for (const [k,v] of sessions) if (v.expires <= Date.now()) sessions.delete(k);
  const id = getCookie(req,'ll_session');
  const session = sessions.get(id);
  if (!session) return;
  if (session.renew <= Date.now()) {
    session.renewing ??= call('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:session.refresh}})
      .then(auth => updateTokens(session,auth)).finally(()=>{delete session.renewing;});
    try { await session.renewing; }
    catch (error) {
      if (![400,401,403].includes(error.status)) throw error;
      sessions.delete(id);
      return;
    }
  }
  return session;
}

export async function cloudMemory(session) {
  const {token,user} = session;
  const path = '/rest/v1/layoutlaw_profiles?user_id=eq.' + user.id;
  const read = async () => (await call(path+'&select=memory_id',{token}))[0]?.memory_id;
  let id = await read();
  if (!id) {
    await call('/rest/v1/layoutlaw_profiles',{token,body:{user_id:user.id}})
      .catch(error=>{ if (error.status !== 409) throw error; });
    id = await read();
  }
  if (!id) throw Error('Memory profile unavailable.');
  return {id,clear:()=>call(path+'&memory_id=eq.'+id,{token,method:'DELETE'})};
}

export async function cloudLibrary(req,res,data) {
  const {action} = data;
  if (action === 'logout') {
    const id = getCookie(req,'ll_session');
    const session = sessions.get(id);
    sessions.delete(id);
    res.setHeader('Set-Cookie',cookie('ll_session','',0));
    if (session) await call('/auth/v1/logout?scope=local',{token:session.token,method:'POST'}).catch(()=>{});
    return {};
  }
  const session = await sessionFor(req);
  if (!session) {
    if (action !== 'list') throw Error('Sign in to save tests.');
    const settings = await call('/auth/v1/settings').catch(()=>null);
    return {hosted:true,github:settings?.external?.github === true};
  }
  const {token, user} = session;
  const base = '/rest/v1/layoutlaw_rules';
  if (action !== 'list' && data.account !== user.id) throw Error('Account changed. Reload the checker.');
  const list = () => call(base+'?select=id,summary,tokens,repairs,runs,status,lastRun:last_run&order=created_at.asc',{token});
  if (action === 'save') {
    const {summary,tokens,repairs} = data;
    if (typeof summary !== 'string' || !summary.trim() || summary.length>1000 ||
        !Array.isArray(repairs) || repairs.length>challenges.length ||
        repairs.some(k=>!challenges.some(c=>c.key===k))) throw Error('Invalid test.');
    compile(tokens);
    if ((await list()).length >= 100) throw Error('This account has reached 100 tests.');
    await call(base,{token,body:{summary,tokens,repairs:[...repairs].sort()}})
      .catch(error=>{ if (error.status !== 409) throw error; });
  } else if (action !== 'list') {
    if (!/^[\da-f-]{36}$/.test(data.id)) throw Error('Invalid test ID.');
    if (action === 'remove') await call(base+'?id=eq.'+data.id,{token,method:'DELETE'});
    else if (action === 'record' && ['proved','failed','sampled','inconclusive'].includes(data.status)) {
      if (!await call('/rest/v1/rpc/layoutlaw_record_run',{token,body:{rule_id:data.id,outcome:data.status}})) throw Error('Test no longer exists.');
    } else throw Error('Invalid operation.');
  }
  return {...user,hosted:true,rules:await list()};
}

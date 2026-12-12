import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { browserName } from './browser-name.mjs';
import { compile } from './public/constraints.mjs';
import { challenges } from './public/puzzle.mjs';

let local = {};
try { local = parseEnv(readFileSync(new URL('./.env', import.meta.url), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const url = process.env.SUPABASE_URL ?? local.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? local.SUPABASE_PUBLISHABLE_KEY;
export const hosted = Boolean(url && key);
if (hosted && !key.startsWith('sb_publishable_')) throw Error('LayoutLaw requires a Supabase publishable key.');
const site = process.env.SITE_URL;
const secret = process.env.SESSION_SECRET;
if ((process.env.VERCEL || site) && (!/^https:\/\/[^/]+$/.test(site) || !/^[a-f0-9]{64}$/i.test(secret))) {
  throw Error('Configure SITE_URL and SESSION_SECRET in production.');
}
// All production instances share this key. Local sessions expire on restart.
const sessionKey = secret ? Buffer.from(secret,'hex') : randomBytes(32);
const random = () => randomBytes(32).toString('base64url');
const seconds = 30 * 24 * 3600;
const cookie = (name, value, age) => name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (site ? '; Secure' : '');
const getCookie = (req, name) => req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1);

async function call(path, {token, body, device, method = body ? 'POST' : 'GET'} = {}) {
  const response = await fetch(url + path, { method, signal:AbortSignal.timeout(8000), redirect:'error',
    headers: {apikey:key, ...(device && {'User-Agent':'LayoutLaw/1.0 ('+device+')'}), 'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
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
  const verifier = (data.provider === 'github' ? 'gh.' : 'mail.') + random();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirect = (site || 'http://' + req.headers.host) + '/auth/callback';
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
  const auth = await call('/auth/v1/token?grant_type=pkce', {device:browserName(req.headers['user-agent']),body:{auth_code:code,code_verifier:verifier}});
  if (!auth.user?.id || !auth.access_token || !auth.refresh_token) return false;
  writeSession(res,auth,Date.now()+seconds*1000,verifier.startsWith('gh.') ? 'github' :
    verifier.startsWith('mail.') ? 'email' : undefined);
  return true;
}

// Large provider JWTs can exceed the browser's single-cookie limit.
const parts = ['ll_session','ll_session_tail'];
function writeSession(res,auth,expires,provider) {
  const {id,email,user_metadata:meta} = auth.user;
  provider ??= auth.user.app_metadata?.provider;
  const name = provider === 'email' ? email : meta?.user_name || meta?.name || email;
  const session = {
    user:{id,name:String(name || 'Developer').slice(0,128),provider},
    token:auth.access_token,refresh:auth.refresh_token,expires,
    renew:Date.now() + (auth.expires_in - 60) * 1000,
  };
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',sessionKey,nonce);
  const sealed = Buffer.concat([nonce,cipher.update(JSON.stringify(session)),cipher.final(),cipher.getAuthTag()]).toString('base64url');
  if (sealed.length > 7200) throw Error('Session too large.');
  const age = Math.ceil((expires-Date.now())/1000);
  res.setHeader('Set-Cookie',[...parts.map((name,i)=>{
    const value = sealed.slice(i*3600,(i+1)*3600);
    return cookie(name,value,value ? age : 0);
  }),cookie('ll_verifier','',0)]);
  return session;
}

function readSession(req) {
  try {
    const sealed = Buffer.from(parts.map(name=>getCookie(req,name) || '').join(''),'base64url');
    if (sealed.length < 29) return;
    const cipher = createDecipheriv('aes-256-gcm',sessionKey,sealed.subarray(0,12));
    cipher.setAuthTag(sealed.subarray(-16));
    const session = JSON.parse(Buffer.concat([cipher.update(sealed.subarray(12,-16)),cipher.final()]).toString());
    if (session.expires <= Date.now()) return;
    // Previously issued site cookies predate the provider field.
    session.user.provider ??= site ? 'github' : 'supabase';
    return session;
  } catch { /* Invalid, incomplete or expired across a key rotation. */ }
}

export async function sessionFor(req,res) {
  const session = readSession(req);
  if (!session || session.renew > Date.now()) return session;
  try {
    const auth = await call('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:session.refresh}});
    if (auth.user.id === session.user.id) return writeSession(res,auth,session.expires,session.user.provider);
  } catch (error) {
    if (![400,401,403].includes(error.status)) throw error;
  }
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
  return {id,current:async()=>await read() === id,clear:()=>call(path+'&memory_id=eq.'+id,{token,method:'DELETE'})};
}

export async function cloudLibrary(req,res,data) {
  const {action} = data;
  if (action === 'logout') {
    const session = readSession(req);
    if (session && data.account && session.user.id !== data.account) throw Error('Account changed. Reload this page.');
    res.setHeader('Set-Cookie',[...parts,'ll_verifier'].map(name=>cookie(name,'',0)));
    if (session) await call('/auth/v1/logout?scope=local',{token:session.token,method:'POST'}).catch(()=>{});
    return {};
  }
  const session = await sessionFor(req,res);
  if (action === 'session') return {...session?.user,hosted:true};
  if (!session) {
    if (action !== 'list') throw Error('Sign in to save tests.');
    const settings = await call('/auth/v1/settings').catch(()=>null);
    return {hosted:true,github:settings?.external?.github === true};
  }
  const {token, user} = session;
  const base = '/rest/v1/layoutlaw_rules';
  if (action !== 'list' && data.account !== user.id) throw Error('Account changed. Reload the checker.');
  if (action === 'sessions') {
    const sessions = await call('/rest/v1/rpc/layoutlaw_sessions',{token,body:{}});
    return {sessions,device:browserName(req.headers['user-agent'])};
  }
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

export function reserveTranslation(session) {
  return call('/rest/v1/rpc/layoutlaw_reserve_translation',{token:session.token,body:{}});
}

export function profileOperation(session,id,operation,payload) {
  return call('/rest/v1/rpc/layoutlaw_preferences',{token:session.token,body:{profile:id,operation,payload}});
}
export function lookupAgent(grant_hash) {
  return call('/rest/v1/rpc/layoutlaw_agent_context',{body:{grant_hash}});
}

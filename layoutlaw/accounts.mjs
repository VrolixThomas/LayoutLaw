import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserName } from './browser-name.mjs';
import { compile } from './public/constraints.mjs';
import { challenges } from './public/puzzle.mjs';

const directory = join(process.env.LAYOUTLAW_PROFILE_DIR || fileURLToPath(new URL('./.profiles/',import.meta.url)), 'accounts');
const cookie = 'layoutlaw_account';
const hash = value => createHash('sha256').update(value).digest('hex');
const pathFor = key => join(directory,key + '.json');
const lifetime = 30*24*60*60;

function session(req) {
  const match = req.headers.cookie?.match(/(?:^|;\s*)layoutlaw_account=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/);
  if (!match) return {};
  const [,key,token] = match;
  const account = read(key);
  const digest = hash(token);
  if (!account?.sessions.some(s=>s.digest===digest && s.expires>Date.now())) return {};
  return {key,account,digest};
}

function signIn(req,res,key,account) {
  const token = randomBytes(32).toString('hex');
  account.sessions = account.sessions.filter(s=>s.expires>Date.now()).slice(-9);
  account.sessions.push({digest:hash(token),expires:Date.now()+lifetime*1000,device:browserName(req.headers['user-agent'])});
  write(key,account);
  setCookie(res,key+'.'+token);
}

function read(key) {
  if (!key || !/^[a-f0-9]{64}$/.test(key) || !existsSync(pathFor(key))) return null;
  return JSON.parse(readFileSync(pathFor(key),'utf8'));
}
function write(key,account) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const file = pathFor(key);
  writeFileSync(file+'.tmp',JSON.stringify(account),{mode:0o600});
  renameSync(file+'.tmp',file);
}
function setCookie(res,key) {
  res.setHeader('Set-Cookie',cookie+'='+key+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(key ? lifetime : 0));
}

// Account memory has its own server-generated identifier, separate from the
// login key and the anonymous browser profile. Forgetting it preserves tests.
export function accountMemory(req) {
  const {key,account} = session(req);
  if (!account) return;
  return {id:account.memory,clear() {
    const current = read(key);
    if (current?.memory === account.memory) write(key,{...current,memory:randomUUID()});
  }};
}

export function accountId(req) {
  return session(req).account?.id ?? null;
}

export function library(req,res,body) {
  const action = body?.action;
  let {key,account,digest} = session(req);
  if (action === 'session') return account ? {id:account.id,name:account.name} : {};
  if (action === 'sessions' && account && body.account === account.id) {
    return {device:browserName(req.headers['user-agent']),sessions:account.sessions.filter(s=>s.expires>Date.now()).map(s=>({
      current_browser:s.digest===digest,started_at:new Date(s.expires-lifetime*1000),device:s.device,
    }))};
  }
  let issued;
  if (action === 'create') {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length>48) throw Error('Enter a profile name.');
    issued = randomBytes(32).toString('hex');
    key = hash(issued);
    account = {id:randomUUID(),name:body.name.trim(),memory:randomUUID(),rules:[],sessions:[]};
    signIn(req,res,key,account);
  } else if (action === 'login') {
    if (typeof body.key !== 'string' || !/^[a-f0-9]{64}$/.test(body.key)) throw Error('Unknown account key.');
    key = hash(body.key);
    account = read(key);
    if (!account) throw Error('Unknown account key.');
    signIn(req,res,key,account);
  } else if (action === 'logout') {
    if (account && body.account && account.id !== body.account) throw Error('Account changed. Reload this page.');
    if (account) {
      account.sessions = account.sessions.filter(s=>s.digest!==digest);
      write(key,account);
    }
    setCookie(res,'');
    return {};
  } else if (action !== 'list') {
    if (!account || body.account !== account.id) throw Error('Account changed. Reload the checker.');
    const {rules} = account;
    if (action === 'save') {
      const {summary,tokens,repairs} = body;
      if (typeof summary !== 'string' || !summary.trim() || summary.length>1000 ||
          !Array.isArray(repairs) || repairs.length>challenges.length ||
          repairs.some(key=>!challenges.some(c=>c.key===key))) throw Error('Invalid test.');
      compile(tokens);
      const signature = JSON.stringify([tokens,[...repairs].sort()]);
      if (!rules.some(r=>JSON.stringify([r.tokens,r.repairs])===signature)) {
        if (rules.length>=100) throw Error('This account has reached 100 tests.');
        rules.push({id:randomUUID(),summary,tokens,repairs:[...repairs].sort(),runs:0});
      }
    } else {
      const index = rules.findIndex(r=>r.id===body.id);
      if (index<0) throw Error('Test no longer exists.');
      if (action === 'remove') rules.splice(index,1);
      else if (action === 'record' && ['proved','failed','sampled','inconclusive'].includes(body.status)) {
        const rule = rules[index];
        rule.runs++;
        rule.lastRun = new Date().toISOString();
        rule.status = body.status;
      } else throw Error('Invalid operation.');
    }
    write(key,account);
  }
  if (!account) return {};
  const {name,id,rules} = account;
  return {name,id,rules,...(issued ? {key:issued} : {})};
}

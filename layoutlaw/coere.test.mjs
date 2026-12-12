import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const context = 'What you know about this user (from memory):\nPreferences:\n- Prefers 47 px targets.';
const rule = 'Check the Rule checker link against my preferred height.';
const reply = { summary: 'Link height at least 47px', tokens: ['checker.height','47','>='] };

// Exercise the real HTTP routes, SDK and Codex process boundary with no live credentials.
async function fixture(t, enabled = true) {
  const dir = await mkdtemp(join(tmpdir(), 'layoutlaw-test-'));
  const calls = [];
  const forge = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = text && JSON.parse(text);
    calls.push({ path: req.url, body });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/context') {
      if (body.query === 'No credits') {
        res.statusCode = 402;
        return res.end(JSON.stringify({code:'out_of_credits', request_id:'req_test'}));
      }
      return res.end(JSON.stringify({ context }));
    }
    if (req.url === '/memories') {
      if (body.messages[0].content === 'No credits') {
        res.statusCode = 402;
        return res.end(JSON.stringify({code:'out_of_credits'}));
      }
      fixtureState.onAdd?.();
      await fixtureState.hold;
      res.statusCode = 202;
      return res.end(JSON.stringify({ status:'queued' }));
    }
    if (req.method === 'DELETE' && req.url.startsWith('/users/')) {
      if (fixtureState.failDelete) {
        res.statusCode = 403;
        return res.end(JSON.stringify({code:'suspended'}));
      }
      return res.end(JSON.stringify({ user_id:req.url.slice(7), deleted:true }));
    }
    res.writeHead(404).end();
  });
  const fixtureState = { calls };
  forge.listen(0, '127.0.0.1');
  await once(forge, 'listening');
  await writeFile(join(dir, 'codex'), `#!/usr/bin/env node
const fs = require('node:fs');
if (process.env.COERE_API_KEY) process.exit(1);
if (process.argv[2] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
const input = fs.readFileSync(0,'utf8');
const arg = process.argv.find(s => s.startsWith('model_instructions_file='));
if (arg) {
  const prompt = fs.readFileSync(JSON.parse(arg.split('=')[1]),'utf8');
  if (!prompt.endsWith(${JSON.stringify(context)}) || !input.includes(${JSON.stringify(rule)})) process.exit(2);
  if (input.includes('Preferences:')) process.exit(3);
} else if (!input.startsWith('You translate') || !input.includes('No credits')) process.exit(4);
fs.writeFileSync('result.json',JSON.stringify(${JSON.stringify(reply)}));
`, {mode:0o700});
  const app = spawn(process.execPath, ['server.mjs'], {
    cwd:new URL('.', import.meta.url),
    env:{ PATH:dir + delimiter + process.env.PATH, PORT:'0', LAYOUTLAW_PROFILE_DIR:join(dir,'profiles'),
      SUPABASE_URL:'', COERE_API_KEY:enabled ? 'offline-test' : '', COERE_BASE_URL:'http://127.0.0.1:' + forge.address().port },
    stdio:['ignore','pipe','pipe'],
  });
  t.after(async () => {
    fixtureState.release?.();
    app.kill();
    forge.close();
    forge.closeAllConnections();
    await rm(dir, {recursive:true,force:true});
  });
  const [line] = await once(app.stdout, 'data');
  const base = line.toString().trim().split(' ').at(-1);
  fixtureState.request = (path, cookie = '', data) => fetch(base + path, {
    method:data ? 'POST' : 'GET', headers:{ cookie, 'content-type':'application/json' },
    body:JSON.stringify(data),
  });
  fixtureState.browser = async () => {
    const response = await fixtureState.request('/');
    await response.text();
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  };
  return fixtureState;
}

test('custom rule uses one stable profile, returns before add, then waits for it on deletion', {timeout:10000}, async t => {
  const f = await fixture(t);
  const a = await f.browser(), b = await f.browser();
  const started = new Promise(resolve => { f.onAdd = resolve; });
  f.hold = new Promise(resolve => { f.release = resolve; });
  const result = await f.request('/translate', a, {rule, userId:'forged'});
  assert.deepEqual(await result.json(), reply);
  const id = f.calls[0].body.user_id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(f.calls[0], {path:'/context', body:{user_id:id, query:rule}});
  await started;
  const forgetting = f.request('/memory/forget', a, {userId:'forged'});
  assert.deepEqual(f.calls.map(c=>c.path), ['/context','/memories']);
  assert.deepEqual(f.calls[1].body, {user_id:id,messages:[
    {role:'user',content:rule},{role:'assistant',content:JSON.stringify(reply)},
  ]});
  f.release();
  const deleted = await forgetting;
  assert.deepEqual(await deleted.json(), {deleted:true});
  assert.match(deleted.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal(f.calls[2].path, '/users/' + id);
  const renewed = await f.request('/translate', a, {rule});
  assert.deepEqual(await renewed.json(), reply);
  assert.notEqual(f.calls[3].body.user_id, id);
  const renewedId = f.calls[3].body.user_id;
  const second = await f.request('/translate', b, {rule, userId:renewedId});
  assert.deepEqual(await second.json(), reply);
  const otherId = f.calls.filter(c=>c.path === '/context').at(-1).body.user_id;
  assert.notEqual(otherId, renewedId);
  await f.request('/memory/forget', b, {userId:renewedId});
  assert.equal(f.calls.at(-1).path, '/users/' + otherId);
});

test('memory failures preserve translation and allow deletion to be retried', async t => {
  const f = await fixture(t);
  const cookie = await f.browser();
  const translated = await f.request('/translate', cookie, {rule:'No credits'});
  assert.deepEqual(await translated.json(), reply);
  f.failDelete = true;
  const first = await f.request('/memory/forget', cookie, {});
  assert.equal((await first.json()).deleted, false);
  assert.equal(first.headers.get('set-cookie'), null);
  f.failDelete = false;
  assert.equal((await (await f.request('/memory/forget', cookie, {})).json()).deleted, true);
  const path = '/users/' + f.calls[0].body.user_id;
  assert.deepEqual(f.calls.map(c=>c.path), ['/context','/memories',path,path]);
});

test('without a key, manual translation works without a profile or network memory', async t => {
  const f = await fixture(t, false);
  assert.equal((await f.request('/')).headers.get('set-cookie'), null);
  assert.deepEqual(await (await f.request('/translate','',{rule:'No credits'})).json(), reply);
  const created = await f.request('/library','',{action:'create',name:'QA'});
  const cookie = created.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await f.request('/library',cookie,{action:'session'})).json()).memory,false);
  assert.deepEqual(f.calls, []);
});

test('account ownership survives login and forgetting memory, with isolated rule histories', async t=>{
  const f = await fixture(t);
  const post = (cookie,data)=>f.request('/library',cookie,data);
  async function create() {
    const res = await post('',{action:'create',name:'QA'});
    return {...await res.json(),cookie:res.headers.get('set-cookie').split(';')[0]};
  }
  const a = await create(), b = await create();
  assert.deepEqual(await (await post(a.cookie,{action:'session'})).json(),{id:a.id,name:'QA',memory:true});
  assert.equal((await post(a.cookie,{action:'sessions',account:b.id})).status,422);
  const devices = await (await post(a.cookie,{action:'sessions',account:a.id})).json();
  assert.equal(devices.sessions.length,1);
  assert.equal(devices.sessions[0].current_browser,true);
  assert.equal(devices.sessions[0].digest,undefined);
  assert.equal((await f.request('/translate',a.cookie,{rule,account:b.id})).status,409);
  assert.equal((await f.request('/memory/forget',a.cookie,{account:null})).status,409);
  assert.equal(f.calls.length,0);
  const data = {action:'save',account:a.id,summary:'Button clearance',tokens:['verify','footer','disjoint'],repairs:[]};
  const saved = await (await post(a.cookie,data)).json();
  assert.equal(saved.rules.length,1);
  assert.equal(saved.key,undefined);
  assert.equal((await post(b.cookie,data)).status,422);
  assert.equal((await post('',data)).status,422);
  assert.equal((await post(a.cookie,{...data,tokens:['bad']})).status,422);
  assert.equal((await (await post(b.cookie,{action:'list'})).json()).rules.length,0);
  const run = {action:'record',account:a.id,id:saved.rules[0].id,status:'failed'};
  await post(a.cookie,run);
  const logout = await post(a.cookie,{action:'logout'});
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
  assert.deepEqual(await (await post(a.cookie,{action:'list'})).json(),{});
  assert.equal((await post('',{action:'login',key:'0'.repeat(64)})).status,422);
  const login = await post('',{action:'login',key:a.key});
  const signed = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await login.json()).rules[0].runs,1);
  await f.request('/translate',signed,{rule});
  const original = f.calls[0].body.user_id;
  await f.request('/memory/forget',signed,{});
  assert.equal(f.calls.at(-1).path,'/users/'+original);
  await f.request('/translate',signed,{rule});
  assert.notEqual(f.calls.filter(c=>c.path==='/context').at(-1).body.user_id,original);
  assert.equal((await (await post(signed,{action:'list'})).json()).rules.length,1);
  assert.equal((await (await post(signed,{...run,action:'remove'})).json()).rules.length,0);
});

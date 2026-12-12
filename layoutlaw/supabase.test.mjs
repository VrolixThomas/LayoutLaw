import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

process.env.SUPABASE_URL = 'https://project.invalid';
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
const { beginLogin, finishLogin, cloudLibrary, sessionFor, cloudMemory } = await import('./supabase.mjs');

function browser() {
  const values = new Map();
  const req = {headers:{host:'127.0.0.1:4178'}};
  const res = {setHeader(name, headers) {
    assert.equal(name,'Set-Cookie');
    for (const header of [headers].flat()) {
      assert.match(header,/HttpOnly; SameSite=Lax/);
      const [k,v] = header.split(';')[0].split('=');
      values.set(k,v);
    }
    req.headers.cookie = [...values].map(([k,v])=>k+'='+v).join('; ');
  }};
  return {req,res};
}

test('email sign-in binds PKCE to the initiating browser and isolates saved rules', async t=>{
  const a = browser(), b = browser();
  const user = {id:randomUUID(),user_metadata:{user_name:'Developer'}};
  const memory = randomUUID();
  const rules = [];
  let challenge;
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    const url = new URL(path);
    assert.equal(url.origin,'https://project.invalid');
    const body = options.body && JSON.parse(options.body);
    assert.equal(options.headers.apikey,'sb_publishable_test');
    if (url.pathname === '/auth/v1/settings') return Response.json({external:{github:true}});
    if (url.pathname === '/auth/v1/otp') {
      assert.equal(url.searchParams.get('redirect_to'),'http://127.0.0.1:4178/auth/callback');
      challenge = body.code_challenge;
      return Response.json({});
    }
    if (url.pathname === '/auth/v1/token') {
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge);
      return Response.json({user,access_token:'access',refresh_token:'refresh',expires_in:3600});
    }
    assert.equal(options.headers.Authorization,'Bearer access');
    if (url.pathname === '/auth/v1/logout') return new Response(null,{status:204});
    if (url.pathname === '/rest/v1/layoutlaw_profiles') return Response.json([{memory_id:memory}]);
    if (url.pathname === '/rest/v1/layoutlaw_rules') {
      if (body) rules.push({id:randomUUID(),...body});
      return Response.json(rules);
    }
    assert.fail('Unexpected endpoint');
  });
  const list = x=>cloudLibrary(x.req,x.res,{action:'list'});
  const data = {action:'save',account:user.id,summary:'Fit',tokens:['lead','fits'],repairs:[]};
  assert.equal((await list(a)).github,true);
  await beginLogin(a.req,a.res,{email:'test@example.invalid'});
  assert.equal(await finishLogin(b.req,b.res,'code'),false);
  assert.equal(await finishLogin(a.req,a.res,'code'),true);
  assert.equal(await finishLogin(a.req,a.res,'code'),false);
  assert.equal((await cloudMemory(await sessionFor(a.req))).id,memory);
  assert.equal((await cloudLibrary(a.req,a.res,data)).rules.length,1);
  assert.deepEqual(Object.keys(rules[0]).sort(),['id','repairs','summary','tokens']);
  await assert.rejects(cloudLibrary(b.req,b.res,data),/Sign in/);
  await assert.rejects(cloudLibrary(a.req,a.res,{...data,account:randomUUID()}),/Account changed/);
  await assert.rejects(cloudLibrary(a.req,a.res,{...data,tokens:['bad']}),/Unsupported/);
  assert.doesNotMatch(a.req.headers.cookie,/access|refresh/);
  await cloudLibrary(a.req,a.res,{action:'logout'});
  assert.equal((await list(a)).id,undefined);
});

test('GitHub redirect targets the configured Supabase project and local callback',async()=>{
  const {req,res} = browser();
  const url = new URL((await beginLogin(req,res,{provider:'github'})).location);
  assert.equal(url.origin+url.pathname, 'https://project.invalid/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'),'github');
  assert.equal(url.searchParams.get('redirect_to'),'http://127.0.0.1:4178/auth/callback');
  assert.equal(url.searchParams.get('code_challenge_method'),'s256');
  assert.ok(url.searchParams.get('code_challenge'));
});

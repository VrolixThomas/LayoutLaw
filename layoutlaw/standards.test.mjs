import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {agent,generate,context} from './agent.mjs';
import {verifySuite} from './verify-rules.mjs';
import {parseStandards,rulesFor,suggestions,agentContext} from './public/standards.mjs';
import {compile} from './public/constraints.mjs';

const site='https://layoutlaw.example';
Object.assign(process.env,{SITE_URL:site,SESSION_SECRET:'ab'.repeat(32),COERE_API_KEY:'fake',
  COERE_BASE_URL:'https://forge.example',SUPABASE_URL:'https://db.example',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'});
const {default:handler}=await import('./api/layoutlaw.mjs');
const {beginLogin,finishLogin}=await import('./supabase.mjs');

test('four portable standards compile, with no silent dropping of unknown clauses',()=>{
  const values = parseStandards('I always want at least 16px of padding, 48px touch targets and a maximum content width of 1200px.');
  assert.deepEqual(values,{padding:16,target:48,content:1200});
  assert.deepEqual(parseStandards('8 pixels above the footer'),{gap:8});
  const checks=rulesFor({...values,gap:8}).map(({tokens})=>compile(tokens));
  assert.equal(checks.length,4);
  assert.ok(checks[1].evaluate({'verify.height':48*64,'verify.width':48*64}));
  assert.ok(!checks[1].evaluate({'verify.height':48*64,'verify.width':47*64}));
  for(const s of ['-2px padding','12.5px padding','16px padding, green links','4px padding, 8px padding',
    '0px touch targets','12px minimum content width','maximum 8px padding']) assert.throws(()=>parseStandards(s));
  for (const bad of [{target:'44'},{content:-1},{padding:10000},{x:1}]) assert.throws(()=>rulesFor(bad));
  const failures={'repair-copy':2,'repair-nav':1,padding:4,unsupported:5};
  assert.deepEqual(suggestions(values,failures).map(s=>s.key),['padding','repair-copy']);
  assert.deepEqual(agentContext({standards:values,failures,learning:false}).suggestions,[]);
});

test('agent sees a five-pixel regression, fixes it and freezes the passing suite without overwriting',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ll-agent-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await cp(new URL('./examples/',import.meta.url),dir,{recursive:true});
  const root=join(dir,'agent'),css=join(root,'components.css'),suite=join(root,'layoutlaw.json');
  const args=[join(root,'bindings.json'),'--profile',join(root,'layoutlaw.profile.json')];
  const before=await readFile(css,'utf8');
  const profile=await agent(['context',...args.slice(1)]);
  assert.equal(profile.suggestions[0].failures,2);
  assert.throws(()=>generate(profile,{bindings:{}}),/Missing binding/);
  assert.throws(()=>generate(profile,{bindings:{padding:{px:0}}}),/Invalid/);
  const plan=await agent(['plan',...args]);
  assert.equal(plan.suite.rules.length,5);
  await writeFile(css,before+'\n@media (min-width: 913px) and (max-width: 917px) { .submit {height: 40px;} }');
  const result=await agent(['check',...args,'--save']);
  assert.equal(result.exitCode,1,JSON.stringify(result));
  assert.equal(result.results[1].witness.width,915);
  assert.equal(result.results[1].counts.failing,848905);
  await assert.rejects(access(suite));
  await writeFile(css,before);
  assert.equal((await agent(['check',...args,'--save'])).exitCode,0);
  assert.deepEqual(JSON.parse(await readFile(suite,'utf8')),plan.suite);
  await assert.rejects(agent(['check',...args,'--save']),{code:'EEXIST'});
  await writeFile(css,before.replace('1140px','100vw'));
  const unsupported=await verifySuite(suite);
  assert.equal(unsupported.exitCode,2);
  assert.equal(unsupported.results[2].status,'inconclusive');
});

test('signed-in standards, bounded Coere reports, profile isolation, agent lookup and revocation',async t=>{
  const account=randomUUID(),id=randomUUID();
  const headers={host:new URL(site).host,origin:site,'content-type':'application/json'};
  const req={headers,method:'POST'};
  const res={
    setHeader(name,values){if (name==='Set-Cookie') headers.cookie=[values].flat().map(x=>x.split(';')[0]).join('; ');},
    status(status){this.code=status;return this;},send(text){return {status:this.code,text};},json(json){return {status:200,json};},
  };
  const state={standards:{},learning:false,failures:{}};
  const calls=[];
  let grant,quota='allowed',extraMemories=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const {pathname}=new URL(url);
    const body=options.body && JSON.parse(options.body);
    if(url==='https://layoutlaw.vercel.app/agent/context'){
      assert.equal(options.redirect,'error');
      const reply=await agentGet(options.headers.Authorization);
      return Response.json(reply.json||null,{status:reply.status});
    }
    if(pathname==='/auth/v1/token') return Response.json({
      user:{id:account},access_token:'access',refresh_token:'refresh',expires_in:3600,
    });
    if(pathname.endsWith('/layoutlaw_profiles')) return Response.json([{memory_id:id}]);
    if(pathname.endsWith('/layoutlaw_preferences')){
      assert.equal(options.headers.Authorization,'Bearer access');
      assert.equal(body.profile,id);
      const {operation,payload}=body;
      if(['standards','learning'].includes(operation))state[operation]=payload;
      if(operation==='issue')grant=payload;
      if(operation==='revoke')grant=null;
      if(operation==='failed' && state.learning)state.failures[payload]=(state.failures[payload]||0)+1;
      return Response.json({...state,promote:operation==='failed'&&state.failures[payload]===2});
    }
    if(pathname.endsWith('/layoutlaw_agent_context'))return Response.json(grant===body.grant_hash?state:null);
    if(pathname.endsWith('/layoutlaw_reserve_translation'))return Response.json(quota);
    if(pathname==='/memories' && options.method==='POST') { calls.push(body);return Response.json({status:'queued'}); }
    if(pathname==='/memories') {
      const memory={user_id:id,text:'48 px',metadata:{layoutlaw:{first:'verify',second:'none',operation:'minHeight',px:'48'}}};
      return Response.json({memories:[memory,...extraMemories,{...memory,user_id:randomUUID(),text:'60 px',metadata:{layoutlaw:{...memory.metadata.layoutlaw,px:'60'}}}]});
    }
    throw Error('Unexpected request');
  });
  const call=(operation,value,user=account)=>handler({...req,query:{op:'profile'},body:{account:user,operation,value}},res);
  const agentGet=authorization=>handler({headers:{host:headers.host,authorization},method:'GET',query:{op:'agent'}},res);
  assert.equal((await call('read')).status,401);
  assert.equal((await agentGet()).status,401);
  await beginLogin(req,res,{provider:'github'});
  await finishLogin(req,res,'code');
  assert.equal((await call('read',null,randomUUID())).status,409);
  assert.equal((await call('standards',{bad:1})).status,422);
  assert.equal((await call('failed','untrusted')).status,422);
  const secondHeight = {user_id:id,text:'60 px',metadata:{layoutlaw:{first:'verify',second:'none',operation:'minHeight',px:'60'}}};
  extraMemories=[{...secondHeight,text:'Updated to 56 px'}];
  assert.deepEqual((await call('import')).json,{candidates:{target:48},height:48});
  extraMemories=[secondHeight];
  assert.deepEqual((await call('import')).json,{candidates:{},height:undefined});
  extraMemories=[{user_id:id,text:'Tap size 44 px',metadata:{kind:'standards',values:{target:44}}}];
  assert.deepEqual((await call('import')).json,{candidates:{},height:48});
  assert.equal((await call('standards',{padding:16})).json.sync,'submitted');
  await call('learning',true);
  for(let i=0;i<3;i++)await call('failed','repair-nav');
  assert.equal(calls.length,2);
  assert.equal(calls[1].user_id,id);
  assert.ok(!JSON.stringify(calls).includes(account));
  const {token}=(await call('issue')).json;
  assert.equal(grant,createHash('sha256').update(token).digest('hex'));
  process.env.LAYOUTLAW_AGENT_KEY=token;
  t.after(()=>{delete process.env.LAYOUTLAW_AGENT_KEY;});
  const profile=await context();
  assert.equal(profile.suggestions[0].failures,3);
  assert.deepEqual(Object.keys(profile).sort(),['standards','suggestions','version']);
  assert.ok(!JSON.stringify(profile).includes(id));
  await call('revoke');
  await assert.rejects(context(),/401/);
  quota='day';
  assert.equal((await call('standards',{padding:20})).json.sync,'unavailable');
  assert.equal(calls.length,2);
});

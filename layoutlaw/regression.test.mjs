import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { challenges } from './public/puzzle.mjs';
import { verifySuite } from './verify-rules.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(),'layoutlaw-suite-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

test('the landing directory links every challenge exactly once', async ()=>{
  const html = await readFile(new URL('./public/landing.html',import.meta.url),'utf8');
  const links = [...html.matchAll(/href="\.\/checker\?demo=([\w-]+)" data-kind=/g)].map(m=>m[1]);
  assert.deepEqual(links.sort(),challenges.map(c=>c.key).sort());
});

test('a different repository can prove, regress and restore its checkout tests', async t=>{
  const dir = await temporary(t);
  const manifest = join(dir,'layoutlaw.json');
  const source = file=>readFile(new URL('./examples/store/'+file,import.meta.url),'utf8');
  const css = await source('checkout.css');
  await writeFile(manifest,await source('layoutlaw.json'));
  async function check(sheet,expected) {
    await writeFile(join(dir,'checkout.css'),sheet);
    const child = spawnSync(process.execPath,['verify-rules.mjs',manifest],{encoding:'utf8',cwd:new URL('.',import.meta.url)});
    assert.equal(child.status,expected,child.stderr+child.stdout);
    return JSON.parse(child.stdout).results;
  }
  assert.equal((await check(css,0)).length,2);
  const broken = await check(css.replace('+ 8px','+ 7px').replace('48px','40px'),1);
  assert.ok(broken.every(r=>r.status==='counterexample' && r.witness));
  assert.ok((await check(css.replace('fixed','sticky'),2)).every(r=>r.status==='inconclusive'));
  assert.ok((await check(css,0)).every(r=>r.status==='proved'));
});

test('browser exports replay the exact variant, unsupported checks stay inconclusive', async t=>{
  const dir = await temporary(t);
  const file = join(dir,'layoutlaw.json');
  const rules = challenges.flatMap(({key,tokens,title:name})=>[{name,tokens,repairs:[]},{name,tokens,repairs:[key]}]);
  rules.push({name:'Other objects',tokens:['verify','clear'],repairs:[]});
  await writeFile(file,JSON.stringify({version:1,rules}));
  const report = await verifySuite(file);
  assert.equal(report.exitCode,2);
  for (const [i,r] of report.results.entries()) {
    assert.equal(r.status,i===rules.length-1 ? 'inconclusive' : i%2 ? 'proved' : 'counterexample',r.name);
  }
  assert.equal(report.results[0].counts.failing,38710068);
});

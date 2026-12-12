import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readGeometry, readRegions } from './css-model.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRule, verify, checkoutCSS, projectCSS } from './check.mjs';
import { disjoint, model, replay } from './public/model.mjs';

const css = await readFile(checkoutCSS, 'utf8');

test('parser accepts the supported rule and rejects different claims', () => {
  for (const text of ['Nothing may overlap the Buy button.', 'Nothing may overlap with the Buy button.', 'The promo banner must never cover Buy button!']) {
    assert.equal(parseRule(text), true);
  }
  for (const text of [null, '', 'Buy may overlap the banner', 'Nothing may overlap the Buy button except the banner']) {
    assert.equal(parseRule(text), false);
  }
});
test('replay geometry and first overlapping integer scale', () => {
  const geometry = readGeometry(css, false);
  const box = model(replay, geometry);
  assert.equal(box.buy.bottom - box.banner.top, 36);
  for (const [scale, clear] of [[109, true], [110, false]]) {
    const { buy, banner } = model({ ...replay, scale }, geometry);
    assert.equal(disjoint(buy, banner), clear);
  }
  assert.ok(disjoint(box.buy, { ...box.banner, top: box.buy.bottom }));
  const fixedBox = model(replay, readGeometry(css, true));
  assert.equal(fixedBox.banner.top - fixedBox.buy.bottom, 8);
});
test('Lean checks a concrete violation in the original fixture', async () => {
  const result = await verify(false);
  assert.equal(result.status, 'counterexample', result.detail);
  assert.deepEqual(result.witness, replay);
});
test('Lean checks the universal theorem after the fix', async () => {
  const result = await verify(true);
  assert.equal(result.status, 'proved', result.detail);
});

test('editing the website stylesheet changes the Lean verdict', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'layoutlaw-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sheet = join(dir, 'site.css');
  await writeFile(sheet, css.replace('5.5rem + 8px', '150px'));
  const r = await verify(true, sheet);
  assert.equal(r.status, 'counterexample', r.detail);
  assert.ok(r.witness.scale > 150);
  assert.match(r.source, /15000/);
});
test('unsupported geometry fails closed', () => {
  assert.throws(() => readGeometry(css.replace('position: fixed', 'position: sticky'), false));
  assert.throws(() => readGeometry(css + '@media (min-width: 700px) {}', true));
});

test('compiled Tailwind switches geometry at the phone and tablet boundaries', async () => {
  const built = await readFile(projectCSS, 'utf8');
  for (const [width, gap] of [[320,-24],[419,-24],[420,8],[639,8],[640,-24],[767,-24],[768,8],[1440,8]]) {
    for (const fixed of [false, true]) {
      const boxes = model({ width, height: 900, scale: 100 }, readRegions(built, fixed));
      assert.equal(boxes.banner.top - boxes.buy.bottom, fixed ? 8 : gap, 'width ' + width);
    }
  }
  assert.equal((await verify(false, projectCSS)).status, 'counterexample');
  const corrected = await verify(true, projectCSS);
  assert.equal(corrected.status, 'proved', corrected.detail);
});

test('moving only the positioning parent changes the original verdict', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'layoutlaw-parent-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const built = await readFile(projectCSS, 'utf8');
  const sheet = join(dir, 'parent.css');
  const changed = built.replace(/(\.action-dock\s*\{[^}]*?bottom:) 0px/, '$1 64px');
  assert.notEqual(changed, built);
  await writeFile(sheet, changed);
  const result = await verify(false, sheet);
  assert.equal(result.status, 'proved', result.detail);
  assert.match(result.source, /\(parentPart0 s\)\.bottom/);
});

test('missing positioning parents yield an inconclusive model', async () => {
  const css = await readFile(projectCSS, 'utf8');
  assert.throws(() => readRegions(css.replace(/\.action-dock\s*\{[^}]*\}/, ''), false), /container/);
});

import { compile } from './public/constraints.mjs';
import { challenges, navigation, settings } from './public/puzzle.mjs';
import { proveSamples } from './samples.mjs';

test('Codex expressions can combine measurements without accepting arbitrary code', () => {
  const expression = compile(['viewport.width','640','<','title.height','60','>=','or']);
  assert.equal(expression.evaluate({'viewport.width':900*64, 'title.height':30*64}),false);
  assert.equal(expression.evaluate({'viewport.width':390*64, 'title.height':30*64}),true);
  for (const tokens of [['evil.left','10','=='],['footer','peer','disjoint'],['title','title','disjoint'],
    ['verify','clear','figure','clear','and'],['1','1','=='],['lead','shown','sorry'],['__proto__','fits']]) {
    assert.throws(() => compile(tokens));
  }
  assert.throws(() => expression.evaluate({'viewport.width':42,'title.height':'0) := by sorry'}));
});

test('visible peer scan checks intersections and permits touching', async () => {
  const tokens = ['verify','clear'];
  const rows = [0,1,-1].map(offset => ({width:390,height:844,scale:100,peer:'footer',values:{
    'verify.left':128,'verify.right':256,'verify.top':64,'verify.bottom':192,
    'peer.left':0,'peer.right':384,'peer.top':192+offset,'peer.bottom':256,
  }}));
  const result = await proveSamples(tokens,rows);
  assert.equal(result.ok,true,result.detail);
  assert.deepEqual(result.failures,[2]);
});

test('all hint predicates compile into complete Lean measurement certificates', async () => {
  for (const challenge of challenges) {
    const rule = compile(challenge.tokens);
    const rows = settings.map((screen,i) => ({...screen, values:Object.fromEntries(rule.fields.map((field,j) => [field, (i-j)*64]))}));
    const proof = await proveSamples(challenge.tokens,rows);
    assert.ok(proof.ok,proof.detail);
    assert.equal(proof.failures.length,rows.filter(r => !rule.evaluate(r.values)).length);
  }
});

import { proveRange } from './ranges.mjs';
test('navigation requires both links on phones and rejects overlap at every width', async () => {
  const rule = compile(navigation.tokens);
  const screen = (width, how, checker, gap) => ({
    width,height:844,scale:100,
    values:{
      'viewport.width':width*64, 'how.visible':Number(how)*64, 'checker.visible':Number(checker)*64,
      'how.right':how ? (200-gap)*64 : 0, 'checker.left':checker ? 200*64 : 0,
    },
  });
  const rows = [
    screen(390,false,true,0), screen(430,false,true,0), screen(431,false,true,0),
    screen(390,false,false,0), screen(430,true,true,-1), screen(430,true,true,0),
    screen(431,true,true,12), screen(768,true,true,-18), screen(849,true,true,-18),
    screen(850,true,true,24), screen(1440,true,false,0),
    screen(320,true,true,12), screen(390,true,true,12), screen(390,true,false,0),
  ];
  assert.deepEqual(rows.map(row=>rule.evaluate(row.values)),
    [false,false,false,false,false,true,true,false,false,true,false,true,true,false]);
  const measured = await proveSamples(navigation.tokens,rows);
  assert.ok(measured.ok,measured.detail);
  assert.deepEqual(measured.failures,[0,1,2,3,4,7,8,10,13]);

  const widths = [390,430,431,767,768,849,850].map(width=>({width,height:844,scale:100}));
  const original = await proveRange(navigation.tokens,[],widths,[4,5]);
  assert.deepEqual(original?.bands,[{min:768,max:849,low:480,high:2160,minScale:100}]);
  assert.deepEqual((await proveRange(navigation.tokens,[navigation.key],widths,[]))?.bands,[]);
  assert.equal(await proveRange(navigation.tokens,[],widths,[2,4,5]),null);
  const legacy = await proveRange(['how','checker','leftOf'],[],widths,[4,5]);
  assert.deepEqual(legacy?.bands,original.bands);
});

test('the model classifies both failing width bands, including boundaries', async () => {
  const result = await verify(false,projectCSS);
  assert.deepEqual(result.bands,[{min:320,max:419},{min:640,max:767}]);
  assert.match(result.detail,/LayoutLaw.failureBands/);
  const old = await verify(false,checkoutCSS);
  assert.equal(old.bands,undefined);
});

test('each supported puzzle predicate has a model check before and after repair', async () => {
  for (const challenge of challenges.slice(1)) {
    const original = await proveRange(challenge.tokens,[],[{width:1440,height:900}],[]);
    assert.ok(original?.bands.length,challenge.title);
    const fixed = await proveRange(challenge.tokens,[challenge.key],[{width:1440,height:900}],[]);
    assert.deepEqual(fixed?.bands,[],challenge.title);
    assert.equal(await proveRange(challenge.tokens,[],[{width:1440,height:900}],[0]),null);
  }
  assert.equal(await proveRange(['verify','clear'],[],[],[]),null);
});

import { coverage, inBand, replayFor } from './public/model.mjs';

test('coverage counts inclusive combinations, rejects overlap and honors both axes and scale', () => {
  const bands = [{min:320,max:419},{min:640,max:767}];
  assert.deepEqual(coverage(bands), {total:597798901,passing:559088833,failing:38710068});
  assert.equal(coverage([]).passing,597798901);
  assert.equal(coverage([{min:320,max:3840,low:480,high:600}]).failing,3521*121*101);
  assert.equal(coverage([{min:3840,max:3840,low:2160,high:2160,minScale:200}]).failing,1);
  assert.throws(() => coverage([...bands,{min:767,max:840}]), /Overlapping/);
  assert.throws(() => coverage([{min:319,max:320}]), /Invalid/);
});

test('the narrow interval is proved even with no failures in the 62 presets', async () => {
  const {tokens} = challenges.find(c => c.key === 'repair-edge');
  assert.equal(settings.length,62);
  const proof = await proveRange(tokens,[],settings,[]);
  assert.equal(coverage(proof.bands).failing,848905);
  const [band] = proof.bands;
  assert.ok(settings.every(s => !inBand(s,band)));
  assert.deepEqual(replayFor(band),{width:915,height:900,scale:100});
  assert.deepEqual([912,913,917,918].map(width => inBand({width,height:900,scale:100},band)),[false,true,true,false]);
  assert.equal(await proveRange(tokens,[],[replayFor(band)],[]),null);
});

test('the label restriction depends on both width and root font scale', async () => {
  const {tokens} = challenges.find(c => c.key === 'repair-label');
  const rows = [[960,200],[961,121],[961,122],[1023,200],[1024,200]].map(([width,scale])=>({width,scale,height:900}));
  const proof = await proveRange(tokens,[],rows,[2,3]);
  assert.equal(proof.bands[0].minScale,122);
  assert.equal(coverage(proof.bands).failing,63*1681*79);
  assert.equal(await proveRange(tokens,[],rows,[1,2,3]),null);
});

test('rule compiler supports centered axes, compound padding checks and variable thresholds', async () => {
  for (const [axis,a,b] of [['X','left','right'],['Y','top','bottom']]) {
    const rule = compile(['mark','markFrame','centered'+axis]);
    const values = {['mark.'+a]:64,['mark.'+b]:192,['markFrame.'+a]:0,['markFrame.'+b]:256};
    assert.equal(rule.evaluate(values),true);
    values['mark.'+b]++;
    assert.equal(rule.evaluate(values),false);
  }
  const tokens = ['formula.paddingLeft','10','>=','formula.paddingLeft','22','<=','and'];
  const result = await proveRange(tokens,[],[{width:600,height:900,scale:100}],[0]);
  assert.equal(result.bands[0].min,516);
  assert.deepEqual((await proveRange(tokens,['repair-padding'],settings,[])).bands,[]);
  assert.equal(await proveRange(['formula.paddingRight','16','>='],[],settings,[]),null);
});

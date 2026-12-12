import { connectMemory } from './memory.mjs';
import { connectLibrary } from './library.mjs';
import { connectStandards } from './personal.mjs';
import { compile, targets } from './constraints.mjs';
import { apply, challenges, devices, navigation, read, scanPeers, settingKey, settings } from './puzzle.mjs';
import { dependencies, selectorHints } from './resolve.mjs';
import { model, disjoint, coverage, inBand, replayFor } from './model.mjs';

const $ = id => document.getElementById(id);
const online = document.documentElement.hasAttribute('data-hosted');
let published, memoryPanel;
if (online) $('connection').textContent = 'Demo mode';
const preview = $('preview');
let storage = 'layoutlaw.hunt.1';
const saved = new Map();
const repairs = new Set();
let current = devices[0];
let report;
let clueIndex = -1;
let selectedDemo;
let pending;
let working = false;
let showEdges = false;

function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(storage) || '[]');
    for (const [key, record] of data) {
      if (!challenges.some(c => c.key === key)) continue;
      // Refresh old built-in findings without rewriting users' saved tests.
      if (key === navigation.key && record.plan.engine === 'Demo rule') {
        record.text = record.plan.summary = navigation.rule;
        record.plan.tokens = navigation.tokens;
      }
      compile(record.plan.tokens);
      saved.set(key, record);
      if (record.fixed) repairs.add(key);
    }
  } catch { saved.clear(); repairs.clear(); }
}
function progress() {
  try { localStorage.setItem(storage, JSON.stringify([...saved])); }
  catch { $('status').textContent = 'Progress will last for this tab only.'; }
  $('score').textContent = saved.size + ' / ' + challenges.length + ' found';
  $('repaired').textContent = repairs.size + ' repaired';
  $('goal').textContent = saved.size === challenges.length
    ? (repairs.size === saved.size ? 'Hunt complete. Every hidden flaw has a checked repair.' : 'All ten found. Reopen a finding to check its repair.')
    : 'Choose a rule and check it against the demo page.';
  $('finds').hidden = !saved.size;
  $('meter').replaceChildren();
  $('list').replaceChildren();
  const order = [...saved.keys(), ...challenges.filter(c => !saved.has(c.key)).map(c => c.key)];
  for (const key of order) {
    const tick = document.createElement('i');
    tick.className = repairs.has(key) ? 'fixed' : saved.has(key) ? 'found' : '';
    $('meter').append(tick);
    if (!saved.has(key)) continue;
    const finding = challenges.find(c => c.key === key);
    const button = document.createElement('button');
    button.className = 'finding';
    button.textContent = finding.title;
    const info = document.createElement('span');
    info.textContent = repairs.has(key) ? 'Repaired · Replay' : 'Found · Review';
    button.append(info);
    button.onclick = () => {
      if (working) return;
      const record = saved.get(key);
      selectText(record.text);
      run(record.plan, key, repairs.has(key));
    };
    $('list').append(button);
  }
}

function hint() {
  const remaining = challenges.filter(c => !saved.has(c.key));
  if (!remaining.length) {
    $('status').textContent = 'You found them all. Try a custom rule or replay a finding.';
    return;
  }
  clueIndex = (clueIndex + 1) % remaining.length;
  const clue = remaining[clueIndex];
  $('clueText').textContent = clue.hint;
  $('clue').hidden = false;
  $('useHint').onclick = () => {
    selectDemo(clue);
    $('clue').hidden = true;
    $('check').focus();
  };
}
$('nextHint').onclick = hint;
$('hint').onclick = () => {
  if ($('clue').hidden) hint();
  else $('clue').hidden = true;
};

for (const challenge of challenges) {
  $('demos').add(new Option(challenge.title,challenge.key));
}

// Keep the custom draft separate so a demo never submits it to the AI.
function selectDemo(demo) {
  selectedDemo = demo;
  $('demoMode').setAttribute('aria-pressed',String(Boolean(demo)));
  $('customMode').setAttribute('aria-pressed',String(!demo));
  $('demoInput').hidden = !demo;
  $('customInput').hidden = Boolean(demo);
  $('rule').disabled = Boolean(demo);
  $('rule').readOnly = online && !ai;
  $('clue').hidden = true;
  if (demo) {
    $('demos').value = demo.key;
    $('demoRule').textContent = demo.rule;
  }
  resetReport();
}

function selectText(text) {
  const match = challenges.find(c => c.rule === text);
  selectDemo(match);
  if (!match) $('rule').value = text;
}

function nextDemo() {
  return challenges.find(c => !saved.has(c.key));
}

function checkDemo() {
  // Always keep a saved repair active until the user chooses Undo.
  if (repairs.has(selectedDemo.key)) return run(undefined,selectedDemo.key,true);
  return run();
}

$('demos').onchange = () => selectDemo(challenges.find(c => c.key === $('demos').value));
$('demoMode').onclick = () => { if (!selectedDemo) $('demos').onchange(); };
$('customMode').onclick = () => {
  if (online && !ai) {
    if (!account) $('accounts').showModal();
    else $('status').textContent = 'Custom rules are unavailable. Choose a demo rule to continue.';
    return;
  }
  if (selectedDemo) selectDemo(null);
  $('rule').focus();
};
$('nextBug').onclick = () => {
  if (working) return;
  selectDemo(nextDemo());
  checkDemo();
};
for (const d of devices) $('device').add(new Option(d.label,settingKey(d)));
$('device').add(new Option('Custom','custom'));
for (let scale=100; scale<=200; scale++) $('scale').add(new Option(scale + '% text', scale));
function fit() {
  const canvas = $('canvas');
  const ratio = Math.min(1, (canvas.clientWidth - 44)/current.width, (canvas.clientHeight - 44)/current.height);
  $('frame').style.width = current.width * ratio + 'px';
  $('frame').style.height = current.height * ratio + 'px';
  preview.style.transform = 'scale(' + ratio + ')';
}
new ResizeObserver(fit).observe($('canvas'));

function paint() {
  for (const button of $('boundaries').children) {
    button.setAttribute('aria-pressed',String(Number(button.value) === current.width));
  }
  $('width').value = current.width;
  $('height').value = current.height;
  $('scale').value = current.scale;
  $('device').value = devices.some(d => settingKey(d) === settingKey(current)) ? settingKey(current) : 'custom';
  const doc = preview.contentDocument;
  if (!doc?.body || !doc.querySelector('.verify')) return;
  doc.defaultView.scrollTo({top:0,left:0,behavior:'instant'});
  apply(preview,current,report?.variant || repairs);
  memoryPanel?.measure(doc,current);
  fit();
  doc.querySelectorAll('.law-outline').forEach(el => el.classList.remove('law-outline'));
  $('marks').disabled = !report;
  $('marks').textContent = showEdges ? 'Hide edges' : 'Show edges';
  $('marks').setAttribute('aria-pressed',String(showEdges));
  $('walk').hidden = !(report?.failures.length > 1);
  $('position').textContent = 'Explore screen sizes';
  if (!report) return;
  if (showEdges) {
    for (const id of report.rule.ids) {
      const selector = targets[id][0];
      if (selector) doc.querySelector(selector)?.classList.add('law-outline');
    }
  }
  let peers;
  try {
    peers = report.rule.scan && scanPeers(doc,report.rule.scan);
  } catch (error) {
    $('fact').textContent = error.message;
    $('position').textContent = 'Unavailable at this size';
    $('values').textContent = error.message;
    return;
  }
  const live = read(doc,current,report.rule.fields,peers);
  const hits = peers ? peers.filter(peer => peer.gap < 0) : [];
  if (showEdges) hits.forEach(peer => peer.node.classList.add('law-outline'));
  const index = report.failures.findIndex(s => settingKey(s) === settingKey(current));
  const holds = report.rule.evaluate(live);
  $('fact').classList.toggle('holds',holds);
  const result = holds ? 'Passes here' : 'Fails here';
  $('position').textContent = index < 0 || report.failures.length === 1 ? result : result + ' · ' + (index + 1) + ' of ' + report.failures.length;
  $('fact').textContent = peers
    ? peers.length + ' visible peers checked · ' + (hits.length ? 'Intersects ' + hits.map(p => p.name).join(', ') : 'No intersections')
    : describe(live);
  $('values').textContent = current.width + ' × ' + current.height + ' · ' + current.scale + '% root font\n' +
    Object.entries(live).map(([field,value]) => {
      if (field.endsWith('.visible')) return field + ' = ' + (value ? 'yes' : 'no');
      if (field === 'how.right' && live['how.visible'] === 0) return 'how.right = not rendered';
      return field + ' = ' + value/64;
    }).join('\n');
}
function describe(values) {
  if (report.navigation) {
    if (!values['checker.visible']) return 'Rule checker must be visible at every width.';
    if (!values['how.visible']) return 'How it works must be visible at every width.';
    return horizontalGap(values,'how','checker');
  }
  if (report.model) {
    const diff = (values['footer.top'] - values['verify.bottom'])/64;
    return Math.abs(diff) + (diff < 0 ? ' px overlap' : ' px clearance') + ' at ' + current.width + ' × ' + current.height;
  }
  const [a,b,op] = report.plan.tokens;
  if (op === 'insideX' && report.plan.tokens.length === 3) {
    const gap = Math.min(values[a+'.left']-values[b+'.left'],values[b+'.right']-values[a+'.right'])/64;
    return Math.abs(gap) + (gap < 0 ? ' px outside' : ' px inside') + ' at ' + current.width + ' px wide';
  }
  const px = key => Math.round(values[key] / 64 * 100) / 100;
  const here = ' at ' + current.width + ' × ' + current.height;
  if (report.plan.tokens.length === 2 && b === 'shown') return (values[a+'.visible'] ? 'Visible' : 'Hidden') + here;
  if (report.plan.tokens.length === 2 && b === 'fits') {
    const clipped = Math.max(px(a+'.scrollHeight')-px(a+'.clientHeight'),px(a+'.scrollWidth')-px(a+'.clientWidth'));
    return (clipped > 0 ? clipped+' px clipped' : 'Content fits') + here;
  }
  if (report.plan.tokens.length === 3) {
    if (op === 'leftOf') return horizontalGap(values,a,b);
    if (op === 'centeredX') {
      const offset = (values[a+'.left']+values[a+'.right']-values[b+'.left']-values[b+'.right'])/128;
      return (offset ? Math.abs(offset)+' px '+(offset > 0 ? 'right' : 'left')+' of center' : 'Centered')+here;
    }
    if (a === 'verifyLabel.width' && b === 'labelSlot.width') return 'Label '+px(a)+' px · Available space '+px(b)+' px';
    if (a === 'checker.height') return 'Link height '+px(a)+' px'+here;
    if (a === 'formula.paddingLeft') return 'Left padding '+px(a)+' px'+here;
  }
  const format = ([field,value]) => field + ' ' + value/64;
  return Object.entries(values).slice(0,6).map(format).join(' · ');
}
function horizontalGap(values,a,b) {
  const gap = (values[b+'.left']-values[a+'.right'])/64;
  return Math.abs(gap)+(gap < 0 ? ' px overlap' : ' px gap')+' at '+current.width+' × '+current.height;
}
$('marks').onclick = () => { showEdges = !showEdges; paint(); };
$('device').onchange = () => {
  current = devices.find(d => settingKey(d) === $('device').value) || current;
  paint();
};
for (const id of ['width','height','scale']) {
  $(id).onchange = () => {
    if ($(id).checkValidity() && $(id).value) current = {...current,[id]:Number($(id).value)};
    paint();
  };
}
function step(delta) {
  const failures = report.failures;
  const i = failures.findIndex(s => settingKey(s) === settingKey(current));
  current = failures[i < 0 ? 0 : (i + delta + failures.length) % failures.length];
  paint();
}
$('previous').onclick = () => step(-1);
$('next').onclick = () => step(1);

async function post(path, body) {
  const response = await fetch('./' + path, { method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body), signal:pending.signal });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

// Compare against a separately rendered repair. Only a failure that disappears
// when that particular defect is corrected can unlock it.
function identify(probe, failures, rule, active) {
  for (const flaw of challenges) {
    if (active.has(flaw.key)) continue;
    const repaired = new Set([...active, flaw.key]);
    for (const failure of failures) {
      apply(probe,failure,repaired);
      const peers = rule.scan && scanPeers(probe.contentDocument,rule.scan);
      if (rule.evaluate(read(probe.contentDocument,failure,rule.fields,peers))) return flaw;
    }
  }
}

async function examine(plan, active) {
  const rule = compile(plan.tokens);
  const probe = document.createElement('iframe');
  probe.className = 'probe';
  probe.inert = true;
  probe.title = 'Measurement frame';
  probe.src = './demo';
  const loaded = new Promise((resolve,reject) => {
    probe.onload = resolve;
    probe.onerror = () => reject(new Error('Preview unavailable. Reload the page.'));
  });
  document.body.append(probe);
  try {
    await loaded;
    const doc = probe.contentDocument;
    await doc.fonts.ready;
    const challenge = challenges.find(c => JSON.stringify(c.tokens) === JSON.stringify(plan.tokens));
    const demo = online && challenge;
    const symbolic = (!online || demo) && plan.tokens.length === 3 && plan.tokens[2] === 'disjoint' &&
      plan.tokens.includes('verify') && plan.tokens.includes('footer');
    const rows = [];
    const includesPair = symbolic || (!online && plan.tokens.length === 2 && ['verify','footer'].includes(rule.scan));
    const elements = includesPair && dependencies({buy:doc.querySelector('.verify'),banner:doc.querySelector('footer')});
    const selected = settings.some(s => settingKey(s) === settingKey(current)) ? settings : [current, ...settings];
    for (const s of selected) {
      apply(probe,s,active);
      const peers = rule.scan && scanPeers(doc,rule.scan);
      const row = {width:s.width,height:s.height,scale:s.scale,values:read(doc,s,rule.fields,peers)};
      if (peers) row.peer = peers[0].name;
      if (includesPair) {
        const boxes = dependencies({buy:elements.buy,banner:elements.banner});
        row.boxes = Object.fromEntries(Object.entries(boxes).map(([key,node]) => [key,node.getBoundingClientRect()]));
      }
      rows.push(row);
    }
    const failures = rows.filter(row => !rule.evaluate(row.values));
    let certificate;
    if (demo) {
      published ??= (await (await fetch('./proofs.json',{signal:pending.signal})).json()).proofs;
      certificate = published[demo.key][Number(active.has(demo.key))];
      if (!certificate) throw Error('The proof is unavailable. Reload the checker.');
    }
    $('status').textContent = online ? 'Comparing measurements with the published proof…' : 'Lean is checking the ' + (symbolic ? 'responsive model…' : 'measured values…');
    let proof;
    if (includesPair) {
      const bindings = Object.fromEntries(Object.entries(elements).map(([key,node]) => [key,selectorHints(node)]));
      proof = certificate ?? await post('check',{rule:'The footer must never cover the Verify button.',fixed:active.has('layout-repaired'),bindings});
      if (proof.status === 'inconclusive') throw new Error('Model proof inconclusive. Check the Lean installation and positioning CSS.');
      for (const row of rows) {
        const expected = model(row,proof.geometry);
        if (disjoint(expected.buy,expected.banner) !== disjoint(row.boxes.buy,row.boxes.banner)) {
          throw new Error('Model and page disagree on overlap at ' + row.width + ' px.');
        }
        for (const [id,box] of Object.entries(expected)) {
          if (Object.entries(box).some(([edge,value]) => Math.abs(row.boxes[id][edge]-value) > 0.05)) {
            throw new Error('CSS model mismatch at width ' + row.width + '. No score awarded.');
          }
        }
      }
      if (proof.witness && !failures.some(s => settingKey(s) === settingKey(proof.witness)) ||
          symbolic && !proof.witness && failures.length) throw new Error('Browser and model disagree.');
    }
    if (online && !symbolic) {
      proof = certificate ? {range:certificate} : {};
    } else if (!symbolic) {
      const pair = proof;
      const observations = rows.map(({width,height,scale,values,peer}) => ({width,height,scale,values,peer}));
      proof = await post('observations',{tokens:plan.tokens,rows:observations,repairs:[...active]});
      proof.pair = pair;
      const indices = rows.flatMap((row,i) => rule.evaluate(row.values) ? [] : [i]);
      if (!proof.ok || indices.join() !== proof.failures.join()) throw new Error('Measurement proof inconclusive. Try a simpler rule or check Lean.');
    }
    const bands = proof.range?.bands ?? proof.bands ?? (symbolic && proof.status === 'proved' ? [] : null);
    const totals = bands && coverage(bands);
    const custom = selected !== settings;
    const customFailed = custom && failures.includes(rows[0]);
    const sampleFailures = failures.length - Number(customFailed);
    const replays = [];
    if (bands) {
      if (rows.some(row => bands.some(b => inBand(row,b)) === rule.evaluate(row.values))) {
        throw new Error('The rendered page disagrees with the proved intervals.');
      }
      // Replay a witness even when no standard device exercises the region.
      // Keep these extra renders separate from the independent sample count.
      for (const band of bands) {
        if (failures.some(row => inBand(row,band))) continue;
        const witness = replayFor(band);
        apply(probe,witness,active);
        const values = read(doc,witness,rule.fields);
        if (rule.evaluate(values)) throw new Error('The browser could not reproduce the model failure at ' + witness.width + ' px.');
        failures.push({...witness,values});
        replays.push(witness);
      }
    }
    const flaw = failures.length ? identify(probe,failures,rule,active) : null;
    return {rule,plan,model:symbolic,navigation:challenge === navigation,failures,proof,flaw,count:rows.length,totals,sampleFailures,replays,custom,customFailed};
  } finally { probe.remove(); }
}

function resetReport() {
  report = null;
  showEdges = false;
  $('status').textContent = '';
  $('result').hidden = true;
  $('submitRow').hidden = $('demoRule').hidden = false;
  $('goal').hidden = !selectedDemo || working;
  $('hint').hidden = !selectedDemo || !nextDemo() || working;
  $('memoryStatus').textContent = '';
  paint();
}
function renderReport(repairedFlaw) {
  const {plan,rule,failures,flaw,count} = report;
  const proof = report.proof.range || report.proof;
  const universal = Boolean(report.totals);
  $('totals').hidden = !universal;
  if (universal) {
    for (const [id,n] of Object.entries(report.totals)) $(id).textContent = n.toLocaleString('en-US');
  }
  const failed = failures.length > 0;
  $('result').hidden = false;
  $('goal').hidden = saved.size !== challenges.length;
  $('demoRule').hidden = Boolean(selectedDemo);
  $('submitRow').hidden = Boolean(selectedDemo);
  $('breakdown').open = false;
  $('nextBug').hidden = !selectedDemo || !nextDemo() || report.savedTest;
  $('nextBug').classList.toggle('primary',!failed);
  $('result').classList.toggle('pass', !failed);
  const sampled = online && !proof.source;
  $('breakdown').querySelector('summary').textContent = sampled ? 'Measurement details' : 'Measurements and proof';
  $('engine').textContent = plan.engine + (sampled ? ' · Browser measurements' : online ? ' · Preverified with Lean 4' : ' · Lean 4');
  $('verdict').textContent = failed ? 'Bug found' : repairedFlaw ? 'Fix verified' : universal ? 'Rule passed' : 'Passed on tested screens';
  $('readback').textContent = plan.summary;
  const bands = proof.bands?.map(b => [
    (b.min !== 320 || b.max !== 3840) && 'widths ' + b.min + '–' + b.max + ' px',
    (b.low > 480 || b.high < 2160) && 'heights ' + b.low + '–' + b.high + ' px',
    b.minScale > 100 && 'text scale ' + b.minScale + '–200%',
  ].filter(Boolean).join(' with '));
  const scope = '320–3840 × 480–2160 px, 100–200% root scale (integer steps).';
  $('coverage').textContent = universal
    ? (failed ? 'Fails at ' + bands.join(' and ') + '.' : 'Proved for every size in the CSS model.')
    : failures.length + ' of ' + count + ' tested screens failed. Other sizes are unverified.';
  if (proof.pair) {
    const pair = proof.pair;
    const intervals = pair.bands?.map(b => b.min + '–' + b.max + ' px').join(' and ');
    const pairResult = intervals ? 'overlap at widths ' + intervals : pair.witness
      ? 'overlap at ' + pair.witness.width + ' px' : 'stay separate across the model';
    $('coverage').textContent = 'Lean proved Verify and the footer ' + pairResult +
      '. Other objects were sampled. ' + scope;
  }
  $('boundaries').replaceChildren();
  $('boundaries').hidden = !report.nearby;
  if (report.nearby) {
    for (const width of report.nearby) {
      const button = document.createElement('button');
      button.value = width;
      button.textContent = width + ' px';
      button.onclick = () => { current = {...current,width}; paint(); };
      $('boundaries').append(button);
    }
  }
  $('evidence').textContent = 'Browser validation · ' + report.sampleFailures + ' of ' + settings.length + ' presets failed.' +
    (report.custom ? ' Extra screen ' + (report.customFailed ? 'failed.' : 'passed.') : '') +
    report.replays.map(s => ' Separate replay confirmed the failure at ' + s.width + ' × ' + s.height + ', ' + s.scale + '%.').join('');
  $('solution').textContent = flaw ? 'Suggested fix — '+flaw.fix : '';
  $('repair').classList.toggle('primary',Boolean(flaw));
  $('repair').hidden = !flaw && !repairedFlaw;
  $('repair').textContent = repairedFlaw ? 'Undo repair' : 'Apply fix & recheck';
  $('repair').onclick = () => run(plan, (flaw || repairedFlaw).key, !repairedFlaw);
  $('proof').onclick = () => $('details').showModal();
  const w = proof.witness;
  $('scope').textContent = report.model
    ? (failed ? `Lean verified a counterexample at ${w.width} × ${w.height} and ${w.scale}% root scale.` : 'Lean proved separation for all integer widths 320–3840, heights 480–2160 and root scales 100–200%.') +
      ' The CSS model includes the fixed dock, its absolute child and the footer. Chrome checks are sampled.'
    : 'Lean checked the arithmetic for ' + count + ' browser measurements, rounded to 1/64 px. Other sizes are untested. Visibility means rendered, including content below the fold.';
  if (proof.pair) $('scope').textContent = $('coverage').textContent;
  if (rule.scan) $('scope').textContent += ' For each screen, the browser picks the least separated visible peer at scroll position zero. Containers without content, ancestors and descendants are excluded. Lean checks the selected pair.';
  if (proof.assumption) $('scope').textContent = $('coverage').textContent + ' ' + proof.assumption;
  if (report.model && universal) $('scope').textContent = $('coverage').textContent + ' The fixed dock determines the absolute button position. Chrome independently checks sampled screens.';
  if (universal) $('scope').textContent += ' Range ' + scope + ' Counts use the inclusive integer intervals proved by Lean.';
  $('proof').textContent = sampled ? 'Inspect measurements' : 'Inspect proof';
  $('inspectorTitle').textContent = sampled ? 'Browser measurements' : 'Proof inspector';
  $('leanDetails').hidden = sampled;
  if (sampled) $('scope').textContent = 'Your browser checked ' + count + ' screen settings. Other sizes are unverified. Measurements are rounded to 1/64 px.';
  else if (online) $('scope').textContent += ' Lean verified this model before deployment. Your browser checks the rendered page now.';
  $('measurements').hidden = online || !report.proof.range;
  $('measurements').href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(report.proof.source);
  $('pair').hidden = !proof.pair;
  if (proof.pair) $('pair').href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(proof.pair.source);
  $('expression').textContent = rule.formula;
  $('source').textContent = proof.source;
  $('log').textContent = proof.detail;
  $('css').hidden = !proof.css;
  $('styles').textContent = proof.css || '';
  $('download').href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(proof.source);
  showEdges = true;
  if (failed) {
    const witness = proof.pair?.witness || proof.witness;
    current = failures.find(f => witness && settingKey(f) === settingKey(witness)) || failures[0];
  }
  paint();
}

const memoryFeedback = {
  recalled:'Coere supplied the pixel value from your preference.',
  stored:'Coere updated your memory.',
  unchanged:'Coere made no changes to your memory.',
  queued:'Coere is processing this rule. Allow a few seconds before recall.',
  unavailable:'Coere could not confirm a memory update. Your check can still run.',
};

async function run(previous, key, fixing=false, test) {
  if (working) return;
  working = true;
  pending = new AbortController();
  const text = selectedDemo?.rule ?? $('rule').value.trim();
  const active = new Set(test?.repairs || repairs);
  if (key) {
    if (fixing) active.add(key);
    else active.delete(key);
  }
  $('check').textContent = 'Cancel';
  $('clue').hidden = true;
  $('rule').readOnly = true;
  $('demoMode').disabled = $('customMode').disabled = $('demos').disabled = $('hint').disabled = $('restart').disabled = true;
  $('forget').disabled = true;
  const nearby = key && report?.nearby;
  resetReport();
  try {
    let plan = previous;
    const preset = selectedDemo || challenges.find(c => c.rule === text);
    if (!plan && preset?.rule === text) plan = {summary:text,tokens:preset.tokens,engine:'Demo rule'};
    if (!plan && online && !ai) throw Error('Choose a demo rule or sign in to create your own.');
    if (!plan) {
      $('memoryStatus').textContent = '';
      $('status').textContent = online ? 'Matching your rule to the demo page…' : 'Codex is interpreting your rule…';
      plan = {...await post('translate',{rule:text,account:account || null}),engine:online ? 'Custom rule' : 'Codex'};
      if (online && plan.memory) {
        $('memoryStatus').textContent = memoryFeedback[plan.memory] || '';
        if (plan.memory === 'recalled') plan.engine = 'Coere preference';
      }
      if (!plan.tokens.length) throw new Error(plan.summary);
      if (!online) connected(true);
    }
    $('status').textContent = 'Measuring the page across screen sizes…';
    const result = await examine(plan,active);
    pending.signal.throwIfAborted();
    if (key && fixing && result.failures.length) {
      $('status').textContent = 'The repair fixed one issue. Other failures remain in the replay.';
    } else $('status').textContent = '';
    if (key) {
      if (fixing) repairs.add(key);
      else repairs.delete(key);
      saved.get(key).fixed = fixing;
    }
    if (!test && result.flaw && !fixing && !saved.has(result.flaw.key)) saved.set(result.flaw.key,{text,plan,fixed:false});
    const narrow = result.proof.range?.bands.find(b => b.max-b.min < 10 && b.min > 320 && b.max < 3840);
    if (result.navigation) result.nearby = [390,430,768,850];
    else if (narrow) result.nearby = [narrow.min-1,replayFor(narrow).width,narrow.max+1];
    else if (fixing && nearby) result.nearby = nearby;
    result.variant = active;
    result.savedTest = Boolean(test);
    report = result;
    $('saveTest').hidden = result.savedTest;
    const failedKey = plan.standard || (test && personal?.match(plan.tokens)) || result.flaw?.key ||
      challenges.find(c=>JSON.stringify(c.tokens)===JSON.stringify(plan.tokens))?.key;
    if (test) result.flaw = null;
    progress();
    if (fixing) result.flaw = null;
    renderReport(fixing && challenges.find(c => c.key === key));
    if (failedKey && result.failures.length && !key) await personal?.failed(failedKey);
    $('verdict').focus({preventScroll:true});
    $('result').scrollIntoView({block:'nearest'});
    return result.failures.length ? 'failed' : result.totals ? 'proved' : 'sampled';
  } catch (error) {
    $('status').textContent = pending.signal.aborted ? 'Check cancelled.' : error.message;
    return pending.signal.aborted ? null : 'inconclusive';
  } finally {
    working = false;
    $('check').textContent = 'Check rule';
    if (!report) {
      $('goal').hidden = !selectedDemo;
      $('hint').hidden = !selectedDemo || !nextDemo();
    }
    $('rule').readOnly = online && !ai;
    $('demoMode').disabled = $('customMode').disabled = $('demos').disabled = $('hint').disabled = $('restart').disabled = false;
    $('forget').disabled = false;
  }
}
function connected(ok) {
  $('connection').textContent = ok ? 'Codex connected' : 'Hint mode available';
  $('connection').classList.toggle('online',ok);
}
$('form').onsubmit = e => {
  e.preventDefault();
  if (working) pending.abort();
  else if (selectedDemo) checkDemo();
  else if (!personal?.interpret($('rule').value.trim())) run();
};
$('rule').oninput = () => { selectedDemo = null; resetReport(); };
$('restart').onclick = () => $('confirm').showModal();
$('clear').onclick = () => {
  saved.clear(); repairs.clear(); clueIndex = -1;
  $('rule').value = '';
  $('finds').open = false;
  // A shared demo link would otherwise run its check again on refresh.
  const url = new URL(location.href);
  url.searchParams.delete('demo');
  history.replaceState(history.state,'',url);
  current = devices[0];
  selectDemo(challenges[0]);
  progress();
};
const {id:account,ai,memory,cloud} = await connectLibrary({
  busy:()=>working,
  snapshot:()=>report && ({summary:report.plan.summary,tokens:report.plan.tokens,repairs:[...report.variant]}),
  rerun:test=>{
    selectText(test.summary);
    return run({summary:test.summary,tokens:test.tokens,engine:'Saved test'},undefined,false,test);
  },
});
const personal = account && cloud ? connectStandards({account,memory,busy:()=>working,
  onUpdate:()=>memoryPanel?.renderProfile(),
  check:item=>{
    selectText(item.summary);
    return run({summary:item.summary,tokens:item.tokens,standard:item.standard,engine:item.standard?'Design standard':'Suggested check'});
  },
}) : null;
if (online) $('memory').hidden = !memory;
if (online && ai) {
  $('privacy').hidden = !memory;
  $('rule').placeholder = 'Try “The Verify button must be at least 48 px tall.”';
  $('connection').textContent = 'Custom rules enabled';
  $('connection').classList.add('online');
  $('memoryExamples').hidden = !memory;
  for (const button of $('memoryExamples').querySelectorAll('button')) {
    button.onclick = () => {
      if (working) return;
      selectText(button.textContent);
      $('memory').open = false;
      $('rule').focus();
    };
  }
}
if ((account && cloud && memory) || location.hash==='#memory-demo') {
  memoryPanel = connectMemory({
    profile:memory && personal?.profile,
    lookup:personal?.lookup,
    canRecall:ai,
    recall:index=>$('memoryExamples').querySelectorAll('button')[index].click(),
    changeSize:label=>{
      if (working) return;
      current = devices.find(device=>device.label===label);
      paint();
    },
  });
}
if (account) storage += '.' + account;
loadProgress();
progress();
let linked = challenges.find(c => c.key === new URLSearchParams(location.search).get('demo'));
if (online && !account) $('customMode').textContent = 'Sign in to write a rule';
selectDemo(linked || nextDemo() || challenges[0]);
function ready() {
  if (!preview.contentDocument?.querySelector('.verify')) return;
  paint();
  $('demoMode').disabled = $('customMode').disabled = $('demos').disabled = $('check').disabled = $('restart').disabled = false;
  if (linked) {
    linked = null;
    checkDemo();
  }
}
preview.addEventListener('load',ready);
if (preview.contentDocument?.readyState === 'complete') ready();
if (!online) fetch('./status').then(r => r.json()).then(data => {
  connected(data.codex);
  $('memory').hidden = !data.memory && !memoryPanel;
}).catch(() => connected(false));
$('forget').onclick = async () => {
  if (!window.confirm('Delete Coere memory, design standards and recurring issues, and revoke the agent key? Your saved tests and hunt progress will stay.')) return;
  $('forget').disabled = true;
  $('check').disabled = true;
  $('forgetStatus').textContent = 'Deleting…';
  $('memoryStatus').textContent = '';
  try {
    const response = await fetch('./memory/forget', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({account:account || null}),
    });
    if (!response.ok) { $('forgetStatus').textContent = await response.text(); return; }
    const result = await response.json();
    if (result.deleted) { personal?.reset(); memoryPanel?.clear(); }
    $('forgetStatus').textContent = result.deleted ? 'Memory cleared.' : 'Deletion unconfirmed. Try again.';
  } catch {
    $('forgetStatus').textContent = 'Deletion unconfirmed. Try again.';
  } finally {
    $('forget').disabled = false;
    $('check').disabled = false;
  }
};

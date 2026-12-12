import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readRegions, leanBoxes } from './css-model.mjs';
import { disjoint, model, replay, presets } from './public/model.mjs';

export const interpretation = 'Buy and the promo banner must have disjoint rectangles. Their edges may touch.';
import { interpretRule } from './public/rule.mjs';
export const parseRule = (input, project) => Boolean(interpretRule(input, project));

const cached = join(homedir(), 'Library/Caches/layoutlaw/lean-4.19.0-darwin_aarch64/bin/lean');
const lean = process.env.LAYOUTLAW_LEAN || (existsSync(cached) ? cached : 'lean');
export function checkLean(source) {
  return new Promise((resolve, reject) => {
    const child = spawn(lean, ['--stdin'], { cwd: new URL('.', import.meta.url), timeout: 15000 });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => { log += chunk; });
    }
    child.on('error', reject);
    child.stdin.on('error', () => {}); // Spawn failures are reported by the child.
    child.on('close', (code, signal) => resolve({ success: code === 0, log: log.trim() || signal || '' }));
    child.stdin.end(source);
  });
}

export const checkoutCSS = new URL('./public/checkout.layout.css', import.meta.url);

export const projectCSS = new URL('./public/demo.layout.css', import.meta.url);

export async function verify(fixed, stylesheet = checkoutCSS, rule = { kind: 'disjoint' }, bindings) {
  const [library, css] = await Promise.all([
    readFile(new URL('./Layout.lean', import.meta.url), 'utf8'),
    readFile(stylesheet, 'utf8'),
  ]);
  let geometry, holds, proposition;
  try {
    if (rule?.kind === 'disjoint') {
      holds = disjoint;
      proposition = 'Disjoint (action s) (banner s)';
    } else {
      const px = rule?.px;
      if (!Number.isSafeInteger(px) || px < 0 || px > 10000) throw Error('Expected whole CSS pixels from 0 to 10000.');
      if (rule.kind === 'above') {
        holds = (a,b) => a.bottom + px <= b.top + 1e-8;
        proposition = '(action s).bottom + ' + 100*px + ' ≤ (banner s).top';
      } else if (rule.kind === 'minHeight') {
        holds = a => a.bottom - a.top + 1e-8 >= px;
        proposition = '(action s).bottom - (action s).top ≥ ' + 100*px;
      } else throw Error('Unsupported rule predicate.');
    }
    geometry = readRegions(css, fixed, bindings);
  } catch (error) {
    return { status: 'inconclusive', css, detail: error.message };
  }
  const candidates = [
    ...(stylesheet === projectCSS ? [presets.phone, presets.tablet] : []), replay,
    ...geometry.flatMap(r => [r.min, r.max].flatMap(width => Array.from({ length: 101 }, (_, i) =>
      ({ width, height: replay.height, scale: 100 + i })))),
  ];
  const witness = candidates.find(sample => {
    const { buy, banner } = model(sample, geometry);
    return !holds(buy, banner);
  });
  const screen = witness && '⟨' + [witness.width, witness.height, witness.scale].join(', ') + '⟩';
  const parts = geometry.flatMap((r, i) => ['actionPart' + i, 'bannerPart' + i, ...(r.boxes.parent ? ['parentPart' + i] : [])]);
  const unfold = ['Rule', ...(rule.kind === 'disjoint' ? ['Disjoint'] : []), 'action', 'banner', ...parts].join(', ');
  const arithmetic = `simp [${unfold}, *] <;> omega`;
  // Eliminate responsive branches explicitly, one interval per proof goal.
  function cases(i) {
    if (i === geometry.length - 1) return arithmetic;
    return `by_cases hw${i} : s.W ≤ ${geometry[i].max}\n· ${arithmetic}\n· ` +
      cases(i + 1).replaceAll('\n', '\n  ');
  }
  const theorem = witness
    ? `theorem result : Allowed ${screen} ∧ ¬ Rule ${screen} := by\n  simp [Allowed, ${unfold}] <;> omega\n`
    : `theorem result (s : Screen) (_hs : Allowed s) : Rule s := by\n  unfold Allowed at _hs\n  ` +
      cases(0).replaceAll('\n', '\n  ') + '\n';
  // Guess the failing bands from a representative point in each CSS region.
  // Publish them ONLY when Lean proves the biconditional for every W, H and Z.
  const bands = geometry.filter(region => {
    const { buy, banner } = model({width:region.min,height:480,scale:100},geometry);
    return !holds(buy,banner);
  }).map(({min,max}) => ({min,max}));
  const failed = bands.map(b => `(${b.min} ≤ s.W ∧ s.W ≤ ${b.max})`).join(' ∨ ');
  const classification = failed && witness
    ? `theorem failureBands (s : Screen) (hs : Allowed s) :\n    (¬ Rule s) ↔ (${failed}) := by\n  unfold Allowed at hs\n  ` +
      cases(0).replaceAll('\n','\n  ') + '\n#print axioms failureBands\n'
    : '';
  const source = library + '\nnamespace LayoutLaw\n' + leanBoxes(geometry) +
    '\n\ndef Rule (s : Screen) : Prop := ' + proposition + '\n\n' +
    theorem + '#print axioms result\n' + classification + 'end LayoutLaw\n';
  const evidence = { rule, css, geometry, theorem, source };
  let checked;
  try {
    checked = await checkLean(source);
    if (classification && !checked.success) {
      evidence.source = source.replace(classification, '');
      checked = await checkLean(evidence.source);
    }
    if (checked.success && checked.log.includes("'LayoutLaw.failureBands'")) evidence.bands = bands;
  } catch (error) {
    return { status: 'inconclusive', ...evidence, detail: error.message };
  }
  if (!checked.success || !checked.log.includes("'LayoutLaw.result'") ||
      /sorryAx|declaration uses 'sorry'/.test(checked.log)) {
    return { status: 'inconclusive', ...evidence, detail: checked.log };
  }
  return { status: witness ? 'counterexample' : 'proved', ...evidence, detail: checked.log,
    witness: witness || null };
}

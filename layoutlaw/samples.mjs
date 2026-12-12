import { compile } from './public/constraints.mjs';
import { checkLean } from './check.mjs';

// Prove the submitted integer observations only. CSS model proofs use verify().
export async function proveSamples(tokens, rows) {
  const rule = compile(tokens);
  if (!Array.isArray(rows) || !rows.length || rows.length > 64 || rule.fields.length > 32) {
    throw new Error('Invalid measurement count.');
  }
  const failures = [];
  const instances = rows.map(({ width, height, scale, values, peer }, i) => {
    if (![width,height,scale].every(Number.isSafeInteger) || width < 320 || width > 3840 ||
        height < 480 || height > 2160 || scale < 100 || scale > 200) throw new Error('Invalid viewport.');
    const holds = rule.evaluate(values);
    if (!holds) failures.push(i);
    const numbers = rule.fields.map(key => '(' + values[key] + ')').join(' ');
    const note = rule.scan && typeof peer === 'string' && /^[a-zA-Z0-9.#_-]{1,80}$/.test(peer) ? ' vs ' + peer : '';
    return '  -- ' + width + ' × ' + height + ', ' + scale + '%' + note + '\n  ' + (holds ? '' : '¬ ') + 'Rule ' + numbers;
  });
  const params = rule.fields.map(key => key.replace('.', '_')).join(' ');
  const theorem = 'theorem result :\n' + instances.join(' ∧\n') + ' := by\n  simp [Rule] <;> decide';
  const source = [
    'import Lean', 'namespace LayoutLaw', '',
    '-- One conjunct per browser observation. Negation marks a failed check.',
    '-- Values are scaled by 64, including percentages and visibility (64 = shown).',
    'def Rule (' + params + ' : Int) : Prop := ' + rule.lean,
    '', theorem, '', '#print axioms result', 'end LayoutLaw', '',
  ].join('\n');
  const checked = await checkLean(source);
  const ok = checked.success && checked.log.includes("'LayoutLaw.result'") && !checked.log.includes('sorryAx');
  return { failures, source, theorem, detail:checked.log, ok };
}

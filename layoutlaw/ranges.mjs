import { compile } from './public/constraints.mjs';
import postcss from 'postcss';
import { readFile } from 'node:fs/promises';
import { checkLean } from './check.mjs';

// Each adapter states its assumptions about normal flow. Only matching CSS
// declarations and predicates are eligible for a full-range certificate.
const adapters = [
  {
    key:'repair-target', selector:'nav a:last-child', tokens:['checker.height','44','>='],
    assumption:'The rendered navigation hit area uses the declared height with border-box sizing.',
    make(base, override) {
      return {
        parameters:'', assumptions:'',
        rule:'(if affected s then ' + pixels(override.height) + ' else ' + pixels(base.height) + ' : Int) ≥ 44',
      };
    },
  },
  {
    key:'repair-link', selector:'.read', tokens:['follow','shown'],
    assumption:'The link and its ancestors are otherwise rendered. Visibility here means present in layout.',
    make(base, override) {
      if (override.display !== 'none') return;
      return {parameters:'', assumptions:'', rule:'¬ affected s'};
    },
  },
  {
    key:'repair-figure', selector:'.specimen', tokens:['figure','viewport','insideX'],
    assumption:'The natural diagram track lies inside the viewport. A minimum width can extend its right edge.',
    make(base, override) {
      return {
        parameters:' (left naturalRight : Int)',
        arguments:' left naturalRight',
        assumptions:' (_track : 0 ≤ left ∧ left ≤ naturalRight ∧ naturalRight ≤ 100 * s.W)',
        rule:'0 ≤ left ∧ (if affected s then max naturalRight (left + ' + pixels(override['min-width'])*100 +
          ') else naturalRight) ≤ 100 * s.W',
      };
    },
  },
  {
    key:'repair-copy', selector:'.lead', tokens:['lead','fits'],
    assumption:'Text wraps horizontally. In the affected laptop band the paragraph needs at least two lines (49 px in total). Outside the band it grows freely.',
    make(base, override) {
      if (override.overflow !== 'hidden') return;
      return {
        parameters:' (naturalHeight : Int)', arguments:' naturalHeight',
        assumptions:' (_wrap : affected s → naturalHeight ≥ 49)',
        rule:'naturalHeight ≤ (if affected s then min naturalHeight ' + pixels(override['max-height']) + ' else naturalHeight)',
      };
    },
  },
  // These models supply measurement expressions to the same typed rule used
  // by the browser. Lean must establish the proposed interval in both directions.
  {
    key:'repair-nav', selector:'nav a:first-child', base:'nav',
    assumption:'Both links remain rendered in a single flex row, below the logo on phones. The row has a nonnegative gap and uses the declared gap in the affected band.',
    make(base, override, stylesheet, fields) {
      // Older exports compare just the two edges. Continue proving that exact
      // predicate while excluding unrelated rules that only use viewport.width.
      if (!fields.includes('how.right') && !fields.includes('checker.left')) return;
      // Decline a full-range proof if a responsive override hides a link.
      // Browser checks also measure each link's actual visibility and size.
      const navRules = [];
      let hidden = false;
      stylesheet.walkRules(node => {
        if (!/(?:^|[\s,.-])(?:nav|project-nav|header|a)\b/.test(node.selector)) return;
        const style = declarations(node);
        if (style.display === 'none' || ['hidden','collapse'].includes(style.visibility) ||
            Number(style.opacity) === 0) hidden = true;
        if (node.selector === 'nav a' || node.selector.startsWith('.project-nav nav')) {
          navRules.push(node.parent.name === 'media' ? '@media ' + node.parent.params + ' { ' + node + ' }' : node);
        }
      });
      if (hidden || base.display !== 'flex') return;
      return {
        css:navRules.join('\n'),
        parameters:' (edge gap : Int)', arguments:' edge gap',
        assumptions:' (_order : 0 ≤ gap) (_flex : affected s → gap = ' + units(base.gap) + ')',
        fields:{
          'viewport.width':'s.W * 64',
          'checker.visible':'64',
          'how.visible':'64',
          'how.right':shift('edge',override.left),
          'checker.left':'edge + gap',
        },
      };
    },
  },
  {
    key:'repair-padding', selector:'.formula', base:'.formula',
    assumption:'The formula strip uses the declared left padding in CSS pixels.',
    make(base, override) {
      return {fields:{'formula.paddingLeft':'if affected s then ' + units(override['padding-left']) + ' else ' + units(base['padding-left'])}};
    },
  },
  {
    key:'repair-mark', selector:'.brand i',
    assumption:'The grid centers the logo before the relative offset. Rotation about its center preserves the horizontal midpoint.',
    make(base, override) {
      return {
        parameters:' (x frameRadius markRadius : Int)', arguments:' x frameRadius markRadius',
        fields:{
          'markFrame.left':'x - frameRadius', 'markFrame.right':'x + frameRadius',
          'mark.left':shift('x - markRadius',override.left), 'mark.right':shift('x + markRadius',override.left),
        },
      };
    },
  },
  {
    key:'repair-label', selector:'.label-slot', base:'.verify-label',
    assumption:'The label box is sized in rem from a 16 px root. Its slot shrink-wraps that box up to the CSS cap. This tests box widths, independent of glyph metrics.',
    make(base, override) {
      if (!/^\d{1,3}rem$/.test(base.width)) return;
      const natural = parseInt(base.width,10)*16;
      const cap = pixels(override['max-width']);
      if (!natural) return;
      const width = '(' + (natural*64) + ' * s.Z / 100)';
      return {
        minScale:Math.floor(cap*100/natural)+1,
        fields:{'verifyLabel.width':width, 'labelSlot.width':'if affected s then min ' + width + ' ' + cap*64 + ' else ' + width},
      };
    },
  },
  {
    key:'repair-edge', selector:'.wire-action', base:'.wire',
    assumption:'The action fits the content track before its relative offset. The auto left margin aligns its right edge with the inner padding edge.',
    make(base, override) {
      const inset = units(base.padding) + units(base.border.split(' ')[0]);
      return {
        parameters:' (l r a : Int)', arguments:' l r a',
        assumptions:' (_fits : l ≤ a ∧ a ≤ r - ' + inset + ')',
        fields:{
          'wire.left':'l', 'wire.right':'r',
          'actionA.left':shift('a',override.left), 'actionA.right':shift('r - ' + inset,override.left),
        },
      };
    },
  },
];

const units = css => pixels(css)*64;
const shift = (edge, css) => edge + ' + (if affected s then ' + units(css) + ' else 0)';

function pixels(css) {
  if (!/^\d{1,5}px$/.test(css)) throw new Error('Unsupported dimension');
  return Number(css.slice(0,-2));
}
function declarations(node) {
  return Object.fromEntries(node.nodes.map(n => [n.prop,n.value]));
}
function interval(media) {
  const limits = {W:[320,3840], H:[480,2160]};
  for (const condition of media.params.split(/\s+and\s+/)) {
    const [,side,axis,n] = /^\((min|max)-(width|height):\s*(\d{1,5})px\)$/.exec(condition);
    limits[axis === 'width' ? 'W' : 'H'][side === 'min' ? 0 : 1] = Number(n);
  }
  return limits;
}

export async function proveRange(tokens, repairs, rows, failures) {
  const expression = compile(tokens);
  const adapter = adapters.find(item => item.tokens?.join(' ') === tokens.join(' '));
  if (!Array.isArray(repairs)) return null;
  const css = await readFile(new URL('./public/demo.css',import.meta.url),'utf8');
  const rules = new Map();
  postcss.parse(css).walkRules(node => {
    if (node.parent.type === 'root' || node.selector.startsWith('html:not(')) rules.set(node.selector,node);
  });
  let selected, spec, base, override;
  for (const candidate of adapter ? [adapter] : adapters.filter(a => !a.tokens)) {
    base = rules.get(candidate.base || 'nav a');
    override = rules.get('html:not(.' + candidate.key + ') ' + candidate.selector);
    if (!override || !base || override.parent.name !== 'media') continue;
    const model = candidate.make(declarations(base),declarations(override),base.root(),expression.fields);
    if (!model) continue;
    if (model.fields) {
      if (!expression.fields.every(key => Object.hasOwn(model.fields,key))) continue;
      const bindings = expression.fields.map(key =>
        'let ' + key.replace('.','_') + ' : Int := ' + model.fields[key]);
      model.rule = [...bindings,expression.lean].join('\n  ');
    }
    selected = candidate;
    spec = {parameters:'', assumptions:'', ...model};
    break;
  }
  if (!selected) return null;
  const {W,H} = interval(override.parent);
  const repaired = repairs.includes(selected.key);
  const media = `${W[0]} ≤ s.W ∧ s.W ≤ ${W[1]} ∧ ${H[0]} ≤ s.H ∧ s.H ≤ ${H[1]}`;
  const minScale = Math.max(100,spec.minScale ?? 100);
  if (minScale > 200) return null;
  const bounds = media + (minScale > 100 ? ' ∧ ' + minScale + ' ≤ s.Z' : '');
  if (rows.some(({width,height,scale=100}, i) => failures.includes(i) !==
    (!repaired && width >= W[0] && width <= W[1] && height >= H[0] && height <= H[1] && scale >= minScale))) return null;
  const library = await readFile(new URL('./Layout.lean',import.meta.url),'utf8');
  const source = `${library}
namespace LayoutLaw
-- ${selected.assumption}
def affected (${repaired ? '_s' : 's'} : Screen) : Prop := ${repaired ? 'False' : media}
instance (s : Screen) : Decidable (affected s) := by unfold affected; infer_instance

def Rule (s : Screen)${spec.parameters} : Prop :=
  ${spec.rule}

theorem result (s : Screen)${spec.parameters} (_hs : Allowed s)${spec.assumptions} :
    ${repaired ? 'Rule s' + (spec.arguments || '') : '(¬ Rule s' + (spec.arguments || '') + ') ↔ (' + bounds + ')'} := by
  by_cases h : affected s
  · simp [Rule, h] <;> try omega
    all_goals simp only [affected] at *
    all_goals omega
  · simp [Rule, h] <;> try omega
    all_goals simp only [affected] at *
    all_goals omega

#print axioms result
end LayoutLaw
`;
  const result = await checkLean(source);
  if (!result.success || result.log.includes('sorryAx') || !result.log.includes("'LayoutLaw.result'")) return null;
  return {source,detail:result.log, assumption:selected.assumption, css:[base,spec.css,override.parent].filter(Boolean).join('\n'),
    bands:repaired ? [] : [{min:W[0],max:W[1],low:H[0],high:H[1],minScale}]};
}

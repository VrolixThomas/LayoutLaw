// Each name identifies one existing node. Only these public descriptions go to Codex.
export const targets = {
  viewport: [null, 'screen, window'],
  header: ['header', 'top bar'],
  brand: ['.brand', 'LayoutLaw logo'],
  mark: ['.brand i', 'orange logo mark'],
  markFrame: ['.brand-frame', 'square logo frame'],
  verifyLabel: ['.verify-label', 'Verify this page text label'],
  labelSlot: ['.label-slot', 'space for the Verify label inside the button'],
  nav: ['nav', 'navigation links'],
  how: ['nav a:first-child', 'How it works link'],
  checker: ['nav a:last-child', 'Rule checker link'],
  main: ['main', 'main content'],
  hero: ['.hero', 'hero section'],
  intro: ['.intro', 'hero text column'],
  title: ['h1', 'Will it overlap? headline'],
  lead: ['.lead', 'hero description paragraph'],
  follow: ['.read', 'Follow a rule link'],
  figure: ['figure', 'Figure 01, illustration, diagram panel'],
  caption: ['figcaption', 'Rectangle separation caption'],
  drawing: ['.drawing', 'grid behind diagram'],
  wire: ['.wire', 'illustrated viewport inside diagram'],
  actionA: ['.wire-action', 'A Action inside diagram'],
  footerB: ['.wire-footer', 'B Footer inside diagram'],
  formula: ['.formula', 'Rule equation strip'],
  equation: ['.formula code', 'A.bottom ≤ B.top equation text'],
  explanation: ['#translation', 'From a class to a proof section'],
  verify: ['.verify', 'Verify this page button, floating CTA'],
  dock: ['.action-dock', 'positioning parent of Verify'],
  footer: ['footer', 'actual bottom bar'],
};
export const metrics = ['left','right','top','bottom','width','height','clientWidth','scrollWidth','clientHeight','scrollHeight','fontSize','paddingLeft','paddingRight','paddingTop','paddingBottom','visible'];

// Type-check model output before it can read a measurement. No generated code is executed.
const comparisons = {
  '<=': (a,b) => a <= b, '>=': (a,b) => a >= b, '<': (a,b) => a < b,
  '>': (a,b) => a > b, '==': (a,b) => a === b,
};
const lean = { '<=':'≤', '>=':'≥', '==':'=', and:'∧', or:'∨', not:'¬' };

export function compile(tokens) {
  function invalid() { throw new Error('Unsupported expression. Try a single rule about two named elements.'); }
  if (!Array.isArray(tokens) || !tokens.length || tokens.length > 64) invalid();
  const stack = [];
  const fields = new Set();
  const ids = new Set();
  let scan;
  function take(type) {
    const node = stack.pop();
    if (node?.type !== type) invalid();
    return node;
  }
  function field(key) {
    fields.add(key);
    stack.push({ type: 'number', key });
  }
  function operation(op) {
    const logical = ['and','or','not'].includes(op);
    const type = logical || Object.hasOwn(comparisons, op) ? 'boolean' : 'number';
    const arg = logical ? 'boolean' : 'number';
    const right = take(arg);
    const left = op === 'not' || op === 'abs' ? null : take(arg);
    stack.push({type, op, left, right});
  }
  function compare(a, edge, b, other) {
    field(a + '.' + edge);
    field(b + '.' + other);
    operation('<=');
  }
  for (const token of tokens) {
    if (typeof token !== 'string' || token.length > 64) invalid();
    const [id, metric] = token.split('.');
    if (Object.hasOwn(targets, id)) {
      ids.add(id);
      if (token === id) stack.push({type:'box', id});
      else if (metrics.includes(metric) && token === id + '.' + metric) field(token);
      else invalid();
    } else if (token === 'scale') field(token);
    else if (/^\d{1,5}(\.\d{1,3})?$/.test(token)) stack.push({ type:'number', value: Math.round(Number(token)*64) });
    else if (['+','-','abs','not','and','or'].includes(token) || Object.hasOwn(comparisons, token)) operation(token);
    else if (token === 'shown') {
      field(take('box').id + '.visible');
      stack.push({type:'number', value:64});
      operation('==');
    } else if (token === 'fits') {
      const a = take('box').id;
      compare(a,'scrollWidth',a,'clientWidth');
      compare(a,'scrollHeight',a,'clientHeight');
      operation('and');
    } else {
      const b = token === 'clear' ? 'peer' : take('box').id;
      const a = take('box').id;
      if (token === 'clear') {
        if (scan || a === 'viewport') invalid();
        scan = a;
      }
      if (a === b) invalid();
      switch (token) {
        case 'centeredX':
        case 'centeredY': {
          const edges = token === 'centeredX' ? ['left','right'] : ['top','bottom'];
          for (const id of [a,b]) {
            for (const edge of edges) field(id + '.' + edge);
            operation('+');
          }
          operation('==');
          break;
        }
        case 'above': compare(a,'bottom',b,'top'); break;
        case 'leftOf': compare(a,'right',b,'left'); break;
        case 'insideX':
        case 'inside':
          compare(b,'left',a,'left');
          compare(a,'right',b,'right');
          operation('and');
          if (token === 'inside') {
            compare(b,'top',a,'top');
            compare(a,'bottom',b,'bottom');
            operation('and');
            operation('and');
          }
          break;
        case 'clear':
        case 'disjoint':
          compare(a,'right',b,'left');
          compare(b,'right',a,'left');
          operation('or');
          compare(a,'bottom',b,'top');
          compare(b,'bottom',a,'top');
          operation('or');
          operation('or');
          break;
        default: invalid();
      }
    }
  }
  const root = take('boolean');
  if (stack.length || !fields.size || !ids.size) invalid();
  function evaluate(row) {
    function visit(node) {
      if (node.key) {
        const value = row[node.key];
        if (!Number.isSafeInteger(value) || Math.abs(value) > 1e8) invalid();
        return value;
      }
      if (!node.op) return node.value;
      const a = node.left && visit(node.left);
      const b = visit(node.right);
      switch (node.op) {
        case 'abs': return Math.abs(b);
        case 'not': return !b;
        case 'and': return a && b;
        case 'or': return a || b;
        case '+': return a+b;
        case '-': return a-b;
        default: return comparisons[node.op](a,b);
      }
    }
    return visit(root);
  }
  function render(node, formal) {
    if (node.key) return formal ? node.key.replace('.', '_') : node.key;
    if (!node.op) return String(formal ? node.value : node.value / 64);
    const b = render(node.right, formal);
    if (node.op === 'abs') return formal ? '(Int.ofNat (Int.natAbs ' + b + '))' : 'abs(' + b + ')';
    const symbol = lean[node.op] || node.op;
    if (!node.left) return '(' + symbol + ' ' + b + ')';
    return '(' + render(node.left, formal) + ' ' + symbol + ' ' + b + ')';
  }
  return { scan, ids:[...ids], fields:[...fields], evaluate, formula:render(root,false), lean:render(root,true) };
}

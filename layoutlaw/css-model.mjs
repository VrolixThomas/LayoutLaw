import postcss from 'postcss';

// The input is a dedicated stylesheet for two fixed viewport rectangles.
// Only these selectors, declarations and length expressions have semantics here.
const selectors = new Map([
  ['.verify', 'buy'], ['footer', 'banner'], ['.action-dock', 'parent'],
  ['.layout-repaired .verify', 'fix'],
  ['[data-law="buy"]', 'buy'],
  ['[data-law="action"]', 'buy'],
  ['.layout-repaired [data-law="action"]', 'fix'],
  ['[data-law="banner"]', 'banner'],
  ['.fixed [data-law="buy"]', 'fix'],
]);
// Browser checks bind ordinary stylesheet selectors to the resolved DOM nodes.
// CLI checks can also use the example stylesheet conventions without a DOM.
export function selectorMap(bindings) {
  if (!bindings) return selectors;
  const result = new Map();
  for (const key of ['buy', 'banner', 'parent']) {
    const hints = bindings[key];
    if (!Array.isArray(hints)) continue;
    for (const hint of hints) {
      if (typeof hint !== 'string' || !/^(?:[.#]?[a-zA-Z][\w-]*|\[data-law="(?:buy|action|banner)"\])$/.test(hint)) continue;
      result.set(hint, result.has(hint) && result.get(hint) !== key ? null : key);
      if (key === 'buy') {
        result.set('.fixed ' + hint, 'fix');
        result.set('.layout-repaired ' + hint, 'fix');
      }
    }
  }
  return result;
}
const edges = ['left', 'right', 'bottom', 'height', 'width'];

function length(value) {
  const match = /^calc\((.+)\)$/.exec(value);
  const parts = match ? match[1].split(/\s+\+\s+/) : [value];
  const result = { px: 0, root: 0 };
  for (const part of parts) {
    const term = /^(\d{1,5}(?:\.\d{1,4})?)(px|rem)$/.exec(part);
    if (!term) throw new Error('Unsupported length: ' + value);
    const rem = term[2] === 'rem';
    const coefficient = Number(term[1]) * (rem ? 16 : 1);
    if (!Number.isSafeInteger(coefficient) || coefficient > 10000) throw new Error('Unsupported precision or magnitude: ' + value);
    result[rem ? 'root' : 'px'] += coefficient;
  }
  return result;
}

export function readGeometry(css, fixed, bound = selectors) {
  const blocks = new Map();
  let rest = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  while (rest) {
    const block = /^([^{}]+)\{([^{}]*)\}/.exec(rest);
    const target = block && bound.get(block[1].trim());
    if (!target || blocks.has(target)) throw new Error('Unsupported or duplicate layout selector.');
    const fields = {};
    for (const declaration of block[2].split(';').map(s => s.trim()).filter(Boolean)) {
      const pair = /^([\w-]+)\s*:\s*(.+)$/.exec(declaration);
      if (!pair || Object.hasOwn(fields, pair[1])) throw new Error('Invalid or duplicate layout declaration.');
      const [, name, raw] = pair;
      if (target === 'fix' && name !== 'bottom') throw new Error('The fix may override only bottom.');
      if (edges.includes(name)) fields[name] = length(raw.trim());
      else if ((name === 'position' && (raw.trim() === 'fixed' || (target === 'buy' && raw.trim() === 'absolute'))) ||
               (name === 'box-sizing' && raw.trim() === 'border-box')) fields[name] = raw.trim();
      else throw new Error('Unsupported layout declaration: ' + declaration);
    }
    blocks.set(target, fields);
    rest = rest.slice(block[0].length).trim();
  }
  const nested = blocks.get('buy')?.position === 'absolute';
  if (nested !== blocks.has('parent')) throw new Error('The absolute action needs exactly one modeled fixed container.');
  for (const target of nested ? ['parent', 'buy', 'banner'] : ['buy', 'banner']) {
    const fields = blocks.get(target);
    if (!fields || (Boolean(fields.left) === Boolean(fields.width)) || !['position', 'box-sizing', 'right', 'bottom', 'height'].every(key => Object.hasOwn(fields, key))) {
      throw new Error('Missing layout declarations for ' + target);
    }
    const maxInset = edge => fields[edge].px + fields[edge].root * 2;
    if ((fields.left && maxInset('left') + maxInset('right') >= 320) || (fields.width && !maxInset('width')) || !(fields.height.px + fields.height.root > 0)) {
      throw new Error('Boxes must have positive dimensions throughout the declared range.');
    }
  }
  const buy = { ...blocks.get('buy') };
  if (fixed) {
    if (!blocks.get('fix')?.bottom) throw new Error('Missing fixed-layout override.');
    buy.bottom = blocks.get('fix').bottom;
  }
  if (nested && !buy.width) throw new Error('A nested action needs an explicit width.');
  return { ...(nested ? { parent: blocks.get('parent') } : {}), buy, banner: blocks.get('banner') };
}

function leanLength({ px, root }) {
  const terms = [];
  if (px) terms.push(String(100 * px));
  if (root) terms.push(root + ' * s.Z');
  return terms.length ? terms.join(' + ') : '0';
}

// Split only on CSS viewport queries that this checker can translate exactly.
export function readRegions(css, fixed, bindings) {
  const bound = selectorMap(bindings);
  const rules = [];
  const cuts = new Set([320, 3841]);
  function collect(node, min, max) {
    if (node.type === 'comment') return;
    if (node.type === 'atrule' && node.name === 'media') {
      for (const condition of node.params.split(/\s+and\s+/)) {
        const match = /^\((min|max)-width:\s*(\d{1,5})px\)$/.exec(condition);
        if (!match) throw new Error('Unsupported viewport query: ' + node.params);
        const bound = Number(match[2]);
        if (match[1] === 'min') min = Math.max(min, bound);
        else max = Math.min(max, bound);
      }
      node.each(child => collect(child, min, max));
      return;
    }
    if (node.type !== 'rule' || !bound.get(node.selector)) throw new Error('Unsupported layout selector.');
    const declarations = [];
    node.each(child => {
      if (child.type === 'comment') return;
      if (child.type !== 'decl' || child.important) throw new Error('Unsupported CSS cascade.');
      declarations.push([child.prop, child.value]);
    });
    if (min <= max) {
      cuts.add(min);
      cuts.add(max + 1);
      rules.push({ selector: node.selector, min, max, declarations });
    }
  }
  postcss.parse(css).each(node => collect(node, 320, 3840));
  const starts = [...cuts].sort((a, b) => a - b);
  return starts.slice(0, -1).map((min, index) => {
    const active = new Map();
    for (const rule of rules) {
      if (rule.min > min || rule.max < min) continue;
      if (!active.has(rule.selector)) active.set(rule.selector, new Map());
      for (const [key, value] of rule.declarations) active.get(rule.selector).set(key, value);
    }
    const sheet = [...active].map(([selector, fields]) =>
      selector + '{' + [...fields].map(([key, value]) => key + ':' + value).join(';') + '}').join('\n');
    return { min, max: starts[index + 1] - 1, boxes: readGeometry(sheet, fixed, bound) };
  });
}

function boxExpression(box, parent) {
  const x = parent ? `(${parent} s).right` : '100 * s.W';
  const y = parent ? `(${parent} s).bottom` : '100 * s.H';
  const right = x + ' - (' + leanLength(box.right) + ')';
  const left = box.width ? right + ' - (' + leanLength(box.width) + ')' : leanLength(box.left);
  return `let bottom := ${y} - (${leanLength(box.bottom)})
  ⟨${left}, bottom - (${leanLength(box.height)}), ${right}, bottom⟩`;
}

export function leanBoxes(regions) {
  const parents = regions.flatMap((r, i) => r.boxes.parent
    ? [`def parentPart${i} (s : Screen) : Box :=\n  ${boxExpression(r.boxes.parent)}`] : []);
  return parents.join('\n') + '\n' + ['buy', 'banner'].map(key => {
    const name = key === 'buy' ? 'action' : key;
    const definitions = regions.map((r, i) =>
      `def ${name}Part${i} (s : Screen) : Box :=\n  ${boxExpression(r.boxes[key], key === 'buy' && r.boxes.parent ? 'parentPart' + i : null)}`);
    const branches = regions.slice(0, -1).map((r, i) =>
      `if s.W ≤ ${r.max} then ${name}Part${i} s else `);
    return definitions.join('\n') + `\ndef ${name} (s : Screen) : Box :=\n  ` +
      branches.join('') + `${name}Part${regions.length - 1} s`;
  }).join('\n\n');
}

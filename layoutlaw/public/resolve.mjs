function visible(element) {
  return !element.closest('[hidden],[inert],[aria-hidden="true"]') &&
    element.getClientRects().length > 0 && element.checkVisibility();
}

function name(element) {
  const labelled = (element.getAttribute('aria-labelledby') || '').split(/\s+/)
    .map(id => element.ownerDocument.getElementById(id)?.textContent || '').join(' ').trim();
  return (labelled || element.getAttribute('aria-label') || element.innerText || '')
    .toLowerCase().replace(/[^\p{L}\p{N} -]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function one(candidates, description) {
  if (candidates.length !== 1) throw new Error('Expected one visible ' + description + ', found ' + candidates.length + '. Use a more specific name or check the page state.');
  return candidates[0];
}

export function resolveElements(doc, rule) {
  const controls = [...doc.querySelectorAll('button,a[href],[role="button"],[role="link"]')].filter(visible);
  const exact = controls.filter(el => name(el) === rule.control);
  const buy = one(exact.length ? exact : controls.filter(el => name(el).startsWith(rule.control + ' ')), rule.control + ' control');
  const selector = rule.other === 'footer' ? 'footer,[role="contentinfo"]' : '[data-law="banner"],aside,[role="complementary"]';
  const banner = one([...doc.querySelectorAll(selector)].filter(visible), rule.other);
  return { buy, banner };
}

export function selectorHints(el) {
  const legacy = el.getAttribute('data-law');
  const hints = [el.localName, el.id && '#' + el.id, ...[...el.classList].map(c => '.' + c)]
    .filter(s => s && /^[.#]?[a-zA-Z][\w-]*$/.test(s));
  if (['buy','action','banner'].includes(legacy)) hints.push('[data-law="' + legacy + '"]');
  return hints;
}

export function dependencies(elements) {
  const { buy, banner } = elements;
  const view = buy.ownerDocument.defaultView;
  const computed = el => view.getComputedStyle(el);
  const absolute = computed(buy).position === 'absolute';
  const parent = absolute ? buy.offsetParent : null;
  if (computed(banner).position !== 'fixed' || (!absolute && computed(buy).position !== 'fixed') ||
      (absolute && (!parent || computed(parent).position !== 'fixed'))) {
    throw new Error('Unsupported positioning chain. This model supports viewport-fixed boxes and an absolute action inside a fixed container.');
  }
  for (const target of [buy, banner]) {
    for (let node = target; node; node = node.parentElement) {
      const s = computed(node);
      const altered = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdropFilter'].some(k => s[k] && s[k] !== 'none');
      if (altered || /layout|paint|strict|content/.test(s.contain) || s.willChange !== 'auto' ||
          s.contentVisibility !== 'visible' || s.containerType !== 'normal' || Number(s.zoom || 1) !== 1) {
        throw new Error('Unsupported coordinate system on ' + node.localName + '. The parent chain needs a different model.');
      }
      if (node !== target && node !== node.ownerDocument.documentElement && node !== node.ownerDocument.body &&
          (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none')) {
        throw new Error('Unsupported clipping or scrolling on ancestor ' + node.localName + '.');
      }
    }
  }
  if (parent) {
    const s = computed(parent);
    if (['Top','Right','Bottom','Left'].some(side => parseFloat(s['border' + side + 'Width']) !== 0)) {
      throw new Error('The positioned parent has a border. Its padding box needs a different model.');
    }
  }
  return parent ? { ...elements, parent } : elements;
}

export function describeNode(el) {
  return el.localName + (el.id ? '#' + el.id : [...el.classList].map(s => '.' + s).join(''));
}

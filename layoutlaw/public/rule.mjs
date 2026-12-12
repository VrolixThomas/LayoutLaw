// A deliberately small grammar. Only these constraints can produce Lean input.
export function interpretRule(input, project = false) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
  const explicit = /^(?:the )?(footer|promo banner|banner) (?:must never|should never|must not|cannot|may not) (?:cover|overlap) (?:the )?([\w -]+?) button$/.exec(text);
  const scoped = /^nothing (?:may|can|should) overlap (?:with )?(?:the )?([\w -]+?) button$/.exec(text);
  if (!explicit && !scoped) return null;
  const other = explicit ? explicit[1] : project ? 'footer' : 'banner';
  return { kind: 'disjoint', control: explicit ? explicit[2] : scoped[1], other: other === 'footer' ? 'footer' : 'banner' };
}

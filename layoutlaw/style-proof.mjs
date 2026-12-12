import postcss from 'postcss';
import { readFile } from 'node:fs/promises';
import { checkLean } from './check.mjs';
import { replayFor } from './public/model.mjs';

// Prove declared component dimensions under a small, explicit cascade.
// Each selector denotes a separate box. No inheritance or computed layout.
export async function proveStyle(file,{selector,kind,px}) {
  const field = {minPaddingLeft:'padding-left',maxWidth:'width',minTapSize:'size'}[kind];
  if (!['minPaddingLeft','maxWidth','minTapSize'].includes(kind) || !Number.isInteger(px) ||
      px < 0 || px>9999 || typeof selector!=='string' || !/^[.#]?[a-zA-Z][\w-]*$/.test(selector)) {
    throw Error('Expected a simple component selector, supported kind and whole pixels.');
  }
  const cuts = new Set([320,3841]), declarations = [];
  function collect(node,min,max) {
    if (node.type==='comment') return;
    if (node.type==='atrule' && node.name==='media' && node.nodes) {
      for (const condition of node.params.split(/\s+and\s+/)) {
        const match = /^\((min|max)-width:\s*(\d{1,5})px\)$/.exec(condition);
        if (!match) throw Error('Unsupported media query.');
        if (match[1]==='min') min=Math.max(min,Number(match[2]));
        else max=Math.min(max,Number(match[2]));
      }
      node.each(child=>collect(child,min,max));
      return;
    }
    if (node.type!=='rule' || !/^[.#]?[a-zA-Z][\w-]*$/.test(node.selector)) throw Error('Unsupported component selector.');
    if (node.selector!==selector || min>max) return;
    cuts.add(min); cuts.add(max+1);
    node.each(d=>{
      if (d.type==='comment') return;
      if (d.type!=='decl' || d.important) throw Error('Unsupported declaration.');
      if (['width','height','padding-left'].includes(d.prop) && /^\d{1,5}px$/.test(d.value)) {
        declarations.push({min,max,prop:d.prop,n:parseInt(d.value,10)});
      } else if (d.prop==='box-sizing' && d.value==='border-box') {
        declarations.push({min,max,prop:d.prop,n:true});
      } else throw Error('Use a dedicated component stylesheet with width, height, padding-left in whole px and border-box.');
    });
  }
  postcss.parse(await readFile(file,'utf8')).each(node=>collect(node,320,3840));
  const starts = [...cuts].sort((a,b)=>a-b);
  if (starts.length>33) throw Error('Too many media intervals.');
  const parts = starts.slice(0,-1).map((min,i)=>{
    const box = {};
    for (const d of declarations) if (d.min<=min && d.max>=min) box[d.prop] = d.n;
    if (field!=='padding-left' && (!box['box-sizing'] || (box['padding-left']||0)>box.width)) {
      throw Error('Specify border-box and a width that fits the padding.');
    }
    const size = field==='size' ? Math.min(box.width,box.height) : box[field];
    if (!Number.isInteger(size)) throw Error('Missing component declaration at '+min+' px.');
    return {min,max:starts[i+1]-1,size};
  });
  const upper = kind==='maxWidth';
  const bands = parts.filter(p=>upper?p.size>px:p.size<px).map(({min,max})=>({min,max}));
  const interval = p=>'('+p.min+' ≤ s.W ∧ s.W ≤ '+p.max+')';
  const rule = parts.map(p=>'('+interval(p)+' → '+p.size+(upper?' ≤ ':' ≥ ')+px+')').join(' ∧ ');
  const failure = bands.map(interval).join(' ∨ ') || 'False';
  const source = await readFile(new URL('./Layout.lean',import.meta.url),'utf8')+
    '\nnamespace LayoutLaw\ndef Rule (s : Screen) : Prop := '+rule+
    '\ntheorem classified (s : Screen) (h : Allowed s) : (¬ Rule s) ↔ ('+failure+
    ') := by\n  unfold Allowed at h\n  simp [Rule] <;> omega\n#print axioms classified\nend LayoutLaw\n';
  const result = await checkLean(source);
  if (!result.success || !result.log.includes("'LayoutLaw.classified'") || result.log.includes('sorryAx')) {
    throw Error('Lean could not certify these intervals. '+result.log);
  }
  return {status:bands.length?'counterexample':'proved',bands,witness:bands.length?replayFor(bands[0]):null,
    assumption:'Declared sizes only. Each selector represents a distinct box in the dedicated stylesheet.'};
}

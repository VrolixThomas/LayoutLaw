import { challenges } from './puzzle.mjs';

export const standards = {
  padding:{label:'Minimum left padding',subject:'Formula strip',example:16,
    tokens:n=>['formula.paddingLeft',n,'>=']},
  target:{label:'Minimum tap size',subject:'Verify button',example:48,
    tokens:n=>['verify.width',n,'>=','verify.height',n,'>=','and']},
  content:{label:'Maximum content width',subject:'Main content',example:1200,
    tokens:n=>['main.width',n,'<=']},
  gap:{label:'Minimum gap above footer',subject:'Verify button',example:8,
    tokens:n=>['footer.top','verify.bottom','-',n,'>=']},
};

export function rulesFor(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error('Expected design standards.');
  return Object.entries(values).map(([key,px])=>{
    if (!Object.hasOwn(standards,key) || !Number.isInteger(px) || px>9999 ||
        px<(['target','content'].includes(key)?1:0)) throw Error('Use whole pixels up to 9999 and positive sizes.');
    const {label,subject,tokens} = standards[key];
    return {key,summary:subject+' · '+label.toLowerCase()+' '+px+' px',tokens:tokens(String(px))};
  });
}

// Parse the supported design vocabulary into editable fields. Never guess a
// number from another clause or apply a partially understood sentence.
export function parseStandards(text) {
  const values = {};
  const clauses = text.toLowerCase().trim().replace(/[.!]$/,'').split(/\s*(?:[,;\n]\s*(?:and\s+)?|\s+and\s+)\s*/);
  for (const clause of clauses) {
    const number = clause.match(/\b(\d{1,4})\s*(?:px|pixels?)\b/);
    let matches = Object.entries({
      padding:/\bpadding\b/,target:/\b(?:tap|touch) targets?\b|\bbuttons?\b/,
      content:/\b(?:content|main) width\b|\bwidth of (?:the )?(?:main )?content\b/,
      gap:/\bgap\b|\b(?:above|from) (?:the )?footer\b/,
    }).filter(([,re])=>re.test(clause));
    if (matches.some(([k])=>k==='gap')) matches = matches.filter(([k])=>k!=='target');
    const key = matches[0]?.[0];
    if (!number || matches.length!==1 || Object.hasOwn(values,key) || (clause.match(/\d+/g)||[]).length!==1 ||
        /[.\-]\d|\b(?:except|ignore|never|not|below|right padding|top padding|bottom padding)\b/.test(clause) ||
        (key==='content' ? /\b(?:minimum|min|at least)\b/ : /\b(?:maximum|max|at most)\b/).test(clause)) {
      throw Error('Give one pixel value per standard. Separate padding, tap size, content width and footer gap with commas.');
    }
    values[key] = Number(number[1]);
  }
  rulesFor(values);
  return values;
}

export function suggestions(values,failures) {
  const personal = rulesFor(values);
  return Object.entries(failures).flatMap(([key,count])=>{
    const item = challenges.find(c=>c.key===key) || personal.find(c=>c.key===key);
    if (!item || !Number.isSafeInteger(Number(count)) || Number(count)<2) return [];
    return [{key,failures:Number(count),summary:item.rule || item.summary,tokens:item.tokens,fix:item.fix}];
  }).sort((a,b)=>b.failures-a.failures);
}

export function agentContext({standards:values,failures,learning=true}) {
  rulesFor(values);
  return {version:1,standards:values,suggestions:suggestions(values,learning ? failures : {})
    .map(({key,failures,summary,fix})=>({key,failures,summary,fix}))};
}

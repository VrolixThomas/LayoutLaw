import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verify, projectCSS } from './check.mjs';
import { proveRange } from './ranges.mjs';
import { challenges } from './public/puzzle.mjs';
import { compile } from './public/constraints.mjs';
import { coverage, replayFor } from './public/model.mjs';
import { proveStyle } from './style-proof.mjs';

function keys(obj,allowed) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || Object.keys(obj).some(k=>!allowed.includes(k))) {
    throw Error('Expected an object with only these fields: '+allowed.join(', '));
  }
}
async function check(rule,root) {
  if (typeof rule?.name !== 'string' || !rule.name.trim()) throw Error('Give the rule a name.');
  if (Object.hasOwn(rule,'stylesheet')) {
    if (typeof rule.stylesheet !== 'string' || !rule.stylesheet.endsWith('.css')) throw Error('Expected a CSS file.');
    if (Object.hasOwn(rule,'selector')) {
      keys(rule,['name','stylesheet','selector','kind','px']);
      return proveStyle(resolve(root,rule.stylesheet),rule);
    }
    keys(rule,['name','stylesheet','action','obstacle','parent','kind','px','fixed']);
    const {action,obstacle,parent,kind,px,fixed=false} = rule;
    const selectors = [action,obstacle,...(parent===undefined?[]:[parent])];
    if (new Set(selectors).size !== selectors.length || selectors.some(s=>typeof s!=='string' || !/^[.#]?[a-zA-Z][\w-]*$/.test(s))) {
      throw Error('Use distinct simple class, ID or tag selectors.');
    }
    if (typeof fixed !== 'boolean' || !['disjoint','above','minHeight'].includes(kind) ||
        (kind==='disjoint' && px!==undefined)) throw Error('Invalid fixed flag, kind or threshold.');
    return verify(fixed,resolve(root,rule.stylesheet),{kind,px},
      {buy:[action],banner:[obstacle],...(parent?{parent:[parent]}:{})});
  }
  keys(rule,['name','tokens','repairs']);
  const {tokens,repairs=[]} = rule;
  compile(tokens);
  if (!Array.isArray(repairs) || repairs.some(id=>!challenges.some(c=>c.key===id))) throw Error('Unknown demo variant.');
  if (tokens.length===3 && tokens[2]==='disjoint' && tokens.includes('verify') && tokens.includes('footer')) {
    return verify(repairs.includes('layout-repaired'),projectCSS);
  }
  const range = await proveRange(tokens,repairs,[],[]);
  if (!range) throw Error('No full-range certificate. Recheck this rule in the browser.');
  return {...range,status:range.bands.length ? 'counterexample' : 'proved',
    witness:range.bands.length ? replayFor(range.bands[0]) : null};
}

export async function verifySuite(file) {
  const suite = JSON.parse(await readFile(file,'utf8'));
  return verifyManifest(suite,dirname(resolve(file)));
}

export async function verifyManifest(suite,root) {
  keys(suite,['version','rules']);
  if (suite.version!==1 || !Array.isArray(suite.rules) || !suite.rules.length) throw Error('Expected version 1 and at least one rule.');
  const results = [];
  for (const rule of suite.rules) {
    const name = rule?.name;
    try {
      const {status,witness,detail,bands,assumption} = await check(rule,root);
      results.push({name,status,witness,bands,assumption,
        counts:bands ? coverage(bands) : status==='proved' ? coverage([]) : undefined,
        reason:status==='inconclusive' ? detail : undefined});
    } catch (error) { results.push({name,status:'inconclusive',reason:error.message}); }
  }
  const exitCode = results.some(r=>r.status==='inconclusive') ? 2 : results.some(r=>r.status==='counterexample') ? 1 : 0;
  return {exitCode,scope:'CSS model only',results};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length>3) throw Error('Usage: node verify-rules.mjs [layoutlaw.json]');
    const report = await verifySuite(process.argv[2] || 'layoutlaw.json');
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
    process.exitCode = report.exitCode;
  } catch (error) {
    process.stdout.write(JSON.stringify({exitCode:2,error:error.message})+'\n');
    process.exitCode = 2;
  }
}

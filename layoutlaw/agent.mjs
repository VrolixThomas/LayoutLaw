import { readFile,writeFile } from 'node:fs/promises';
import { dirname,resolve,join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rulesFor,standards } from './public/standards.mjs';
import { verifyManifest } from './verify-rules.mjs';

const read = async file=>JSON.parse(await readFile(file,'utf8'));
export async function context(file) {
  let profile;
  if (file) profile=await read(file);
  else {
    const key = process.env.LAYOUTLAW_AGENT_KEY;
    if (!/^ll_[a-f0-9]{64}$/.test(key)) throw Error('Set LAYOUTLAW_AGENT_KEY or supply --profile FILE.');
    const response = await fetch('https://layoutlaw.vercel.app/agent/context',{
      headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Profile lookup failed ('+response.status+'). Check your agent grant.');
    profile = await response.json();
  }
  if (profile?.version!==1 || !Array.isArray(profile.suggestions)) throw Error('Invalid agent profile.');
  rulesFor(profile.standards);
  return profile;
}

export function generate(profile,config) {
  if (!config || typeof config!=='object' || Object.keys(config).some(k=>!['bindings','rules'].includes(k))
      || !config.bindings || typeof config.bindings!=='object' || Array.isArray(config.bindings)
      || (config.rules!==undefined && !Array.isArray(config.rules))) throw Error('Expected bindings and optional rules.');
  const kinds = {padding:'minPaddingLeft',target:'minTapSize',content:'maxWidth',gap:'above'};
  const rules = rulesFor(profile.standards).map(({key})=>{
    const binding = config.bindings[key];
    if (!binding || typeof binding!=='object' || Array.isArray(binding)) throw Error('Missing binding for '+key+'.');
    const allowed = key==='gap'?['stylesheet','action','obstacle','parent']:['stylesheet','selector'];
    if (Object.keys(binding).some(k=>!allowed.includes(k)) || typeof binding.stylesheet!=='string') throw Error('Invalid '+key+' binding.');
    const px = profile.standards[key];
    return {...binding,kind:kinds[key],px,name:standards[key].label+' · '+px+' px'};
  });
  rules.push(...(config.rules || []));
  if (!rules.length) throw Error('No checks configured. Save standards or add project rules.');
  return {version:1,rules};
}

export async function agent(args) {
  const [command,...rest] = args;
  const config = ['plan','check'].includes(command) ? rest.shift() : undefined;
  let file,save=false;
  while (rest.length) {
    const arg = rest.shift();
    if (arg==='--profile' && !file && rest.length) file=rest.shift();
    else if (arg==='--save' && command==='check') save=true;
    else throw Error('Unexpected argument '+arg);
  }
  if (!config && command!=='context') throw Error('Usage: agent.mjs context | plan CONFIG | check CONFIG [--save] [--profile FILE]');
  const profile = await context(file);
  if (command==='context') return profile;
  const suite = generate(profile,await read(config));
  if (command==='plan') return {suite,suggestions:profile.suggestions};
  const root = dirname(resolve(config));
  const result = await verifyManifest(suite,root);
  if (!result.exitCode && save) {
    const target = join(root,'layoutlaw.json');
    await writeFile(target,JSON.stringify(suite,null,2)+'\n',{flag:'wx'});
    result.saved=target;
  }
  return {...result,suggestions:profile.suggestions};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const result = await agent(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    process.exitCode = result.exitCode || 0;
  } catch (error) {
    console.log(JSON.stringify({exitCode:2,error:error.message}));
    process.exitCode=2;
  }
}

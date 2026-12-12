import { createHash, randomBytes } from 'node:crypto';
import { sessionFor, cloudMemory, reserveTranslation, profileOperation, lookupAgent } from './supabase.mjs';
import { coere, designMemories, rememberDesign } from './coere.mjs';
import { rulesFor, standards, suggestions, agentContext } from './public/standards.mjs';
import { challenges } from './public/puzzle.mjs';

const digest = key=>createHash('sha256').update(key).digest('hex');
export async function agentRead(authorization) {
  const key = /^Bearer (ll_[a-f0-9]{64})$/.exec(authorization)?.[1];
  if (!key) return null;
  const data = await lookupAgent(digest(key));
  return data && agentContext(data);
}

export async function handleProfile(req,res,data) {
  const session = await sessionFor(req,res);
  if (!session) return [401,'Sign in to use design standards.'];
  if (session.user.id !== data.account) return [409,'Account changed. Reload the checker.'];
  const {operation,value} = data;
  if (Object.keys(data).some(k=>!['account','operation','value'].includes(k)) ||
      !['read','standards','learning','failed','issue','revoke','import'].includes(operation)) {
    return [422,'Invalid profile request.'];
  }
  if (operation==='standards' && !rulesFor(value).length) return [422,'Set at least one standard.'];
  if (operation==='learning' && typeof value!=='boolean') return [422,'Choose whether to learn from failures.'];
  if (operation==='failed' && !challenges.some(c=>c.key===value) && !Object.hasOwn(standards,value)) {
    return [422,'Unknown check.'];
  }
  const profile = await cloudMemory(session);
  if (operation==='import') {
    if (!coere) return [503,'Coere is unavailable.'];
    return [200,await designMemories(profile.id)];
  }
  const token = operation==='issue' ? 'll_'+randomBytes(32).toString('hex') : undefined;
  const payload = token ? digest(token) : ['failed','learning','standards'].includes(operation) ? value : {};
  const state = await profileOperation(session,profile.id,operation,payload);
  let text;
  if (operation==='standards') {
    text = 'My LayoutLaw design standards are '+rulesFor(state.standards).map(rule=>rule.summary).join(', ')+'.';
  } else if (operation==='failed' && state.promote) {
    const issue = suggestions(state.standards,state.failures).find(s=>s.key===value);
    if (issue) text = 'I have repeatedly found this layout violation. Remind me to check this rule on new pages. '+issue.summary;
  }
  if (text && coere) {
    state.sync = 'unavailable';
    try {
      if (await reserveTranslation(session)==='allowed' && await profile.current()) {
        const metadata = operation==='failed' ? {kind:operation,check:value} : {kind:operation,values:state.standards};
        const accepted = await rememberDesign(profile.id,text,metadata);
        if (accepted) state.sync = 'submitted';
      }
    } catch { /* Account storage remains authoritative during a provider outage. */ }
  }
  return [200,{...state,token}];
}

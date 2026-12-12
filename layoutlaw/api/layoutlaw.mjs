import { beginLogin, finishLogin, cloudLibrary, hosted, sessionFor, reserveTranslation, cloudMemory } from '../supabase.mjs';

import { isRule, makeRule, requestsPreference } from '../hosted-rules.mjs';
import { coere, deleteUser } from '../coere.mjs';
import { agentRead, handleProfile } from '../profile.mjs';

const limits = {
  minute:'Five AI checks per minute. Wait a minute or try a demo.',
  day:'You’ve reached 30 AI checks in 24 hours. Demos and saved tests still work.',
  project:'The shared AI allowance is used up. Demos and saved tests still work.',
};
const example = 'Describe one layout rule, such as “The Verify button must be at least 48 px tall.”';

async function ruleRequest(req,res,data,forget) {
  const session = await sessionFor(req,res);
  if (!session) return res.status(401).send('Sign in with GitHub to create custom rules.');
  if (data.account !== session.user.id) return res.status(409).send('Account changed. Reload the checker.');
  const fields = Object.keys(data).sort().join();
  if (forget) {
    if (fields !== 'account' || !coere) return res.json({deleted:false});
    const profile = await cloudMemory(session);
    const deleted = await deleteUser(profile.id);
    if (deleted) await profile.clear();
    return res.json({deleted});
  }
  if (fields !== 'account,rule' || !isRule(data.rule)) return res.status(422).send(example);
  if (!process.env.OPENAI_API_KEY) return res.status(503).send('AI is unavailable. Try a demo.');
  const quota = await reserveTranslation(session);
  if (quota !== 'allowed') return res.status(429).send(limits[quota] || 'AI is unavailable. Try a demo.');
  const profile = coere && await cloudMemory(session).catch(()=>null);
  try {
    const plan = await makeRule(data.rule.trim(),profile);
    if (!plan) return res.status(422).send(requestsPreference(data.rule)
      ? 'No unique Coere preference found for that rule. Include the pixel value or try again after processing.'
      : example);
    if (coere && !profile) plan.memory = 'unavailable';
    return res.json(plan);
  } catch {
    return res.status(503).send('AI could not check this rule. Try a demo or saved test.');
  }
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  const site = process.env.SITE_URL;
  if (!hosted || !site) return res.status(503).send('Accounts are unavailable.');
  if ('https://'+req.headers.host !== site) return res.redirect(303,site+'/checker');
  const {op,code} = req.query;
  if (op === 'agent' && req.method === 'GET') {
    try {
      const context = await agentRead(req.headers.authorization);
      return context ? res.json(context) : res.status(401).send('Invalid or expired agent key.');
    } catch { return res.status(503).send('Could not load agent context.'); }
  }
  if (op === 'callback' && req.method === 'GET') {
    const ok = typeof code === 'string' && await finishLogin(req,res,code).catch(()=>false);
    return res.redirect(303,ok ? '/checker?login=ok' : '/checker?login=failed');
  }
  if (req.method !== 'POST' || req.headers.origin !== site) return res.status(403).send('Open the LayoutLaw checker.');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return res.status(415).send('Expected JSON.');
  try {
    const data = req.body;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 4096) return res.status(400).send('Invalid request.');
    if (op === 'start' && data.provider === 'github') return res.json(await beginLogin(req,res,data));
    if (op === 'profile') {
      const [status,result] = await handleProfile(req,res,data);
      return status === 200 ? res.json(result) : res.status(status).send(result);
    }
    if (op === 'library') {
      const library = await cloudLibrary(req,res,data);
      if (library.id) {
        library.ai = Boolean(process.env.OPENAI_API_KEY);
        library.memory = Boolean(coere);
      }
      return res.json(library);
    }
    if (op === 'translate' || op === 'forget') return await ruleRequest(req,res,data,op === 'forget');
    return res.status(400).send('Unsupported request.');
  } catch {
    return res.status(422).send('Could not access your account. Reload and try again.');
  }
}

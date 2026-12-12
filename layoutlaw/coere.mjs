import { Coere, CoereError } from '@coere/forge';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Resolve relative to the app even when started from the repo root. Keep the
// local secret out of process.env so it isn't inherited by child processes.
function readKey() {
  if (process.env.COERE_API_KEY !== undefined) return process.env.COERE_API_KEY;
  try {
    return parseEnv(readFileSync(new URL('./.env', import.meta.url), 'utf8')).COERE_API_KEY;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Coere could not read the local configuration.');
  }
}
const apiKey = readKey();
export const coere = apiKey ? new Coere({ apiKey }) : null;

export function warn(operation, error) {
  const { code, requestId } = error instanceof CoereError ? error : { code: 'unexpected' };
  console.warn('Coere', operation, code, requestId ?? '');
  if (code === 'out_of_credits') console.warn('Coere is out of credits. Top up at coere.ai/developer.');
}

export async function getContext(userId, query, maxChars) {
  if (!coere || !userId) return '';
  try {
    const { context } = await coere.context({ userId, query, maxChars });
    return typeof context === 'string' ? context : '';
  } catch (error) {
    warn('context', error);
    return '';
  }
}

// Forge can rewrite a memory's text while keeping the original metadata.
// Treat a stale or ambiguous number as unavailable, even after a failed patch.
function matchesPixels(text, px) {
  const values = [...(text || '').matchAll(/\b(\d+(?:\.\d+)?)\s*(?:px|pixels?)\b/gi)];
  return values.length === 1 && Number(values[0][1]) === Number(px);
}

export async function addMemory(userId, messages, metadata) {
  if (!coere || !userId) return;
  try {
    // Wait for explicit preferences so the next check can recall them. For
    // other turns just wait for Forge to acknowledge the job before returning.
    const job = await coere.memories.add({ userId, messages, metadata, wait:Boolean(metadata) },
      {timeoutMs:metadata ? 12000 : 3500});
    if (job.status === 'done') {
      if (metadata && job.result?.updated) {
        const updates = job.result.events.filter(event=>event.event === 'update' &&
          matchesPixels(event.text,metadata.layoutlaw.px));
        if (updates.length !== 1) return 'unavailable';
        await coere.memories.update(updates[0].id,{metadata},{timeoutMs:3000});
      }
      return job.result?.added || job.result?.updated ? 'stored' : 'unchanged';
    }
    if (['queued','running'].includes(job.status)) return 'queued';
  } catch (error) {
    warn('add', error);
  }
  return 'unavailable';
}

export async function searchPreferences(userId, query) {
  if (!coere || !userId) return [];
  try {
    const {results} = await coere.memories.search({userId,query,limit:10});
    return results.filter(item=>item.user_id === userId && matchesPixels(item.text,item.metadata?.layoutlaw?.px))
      .map(item=>item.metadata.layoutlaw);
  } catch (error) {
    warn('search',error);
    return [];
  }
}

export async function deleteUser(userId) {
  if (!coere || !userId) return false;
  try {
    const result = await coere.users.delete(userId);
    return result.deleted === true && result.user_id === userId;
  } catch (error) {
    warn('delete', error);
    return false;
  }
}

// Account controls send only canonical standards and known failure categories.
export async function rememberDesign(userId,text,metadata) {
  try {
    const job = await coere.memories.add({userId,text,metadata},{timeoutMs:3500});
    return ['queued','running','done'].includes(job.status);
  } catch (error) {
    warn('design',error);
    return false;
  }
}

export async function designMemories(userId) {
  const {memories} = await coere.memories.list({userId,limit:50},{timeoutMs:4000});
  const candidates = new Map();
  function offer(key,px,text) {
    if (!key || !matchesPixels(text,px) || !/^[0-9]{1,4}$/.test(px)) return;
    if (!candidates.has(key)) candidates.set(key,new Set());
    candidates.get(key).add(Number(px));
  }
  const grouped = {target:/tap (?:target|size)/i,padding:/left padding/i,content:/content width/i,gap:/gap.*footer/i};
  const operations = new Map([
    ['minHeight:verify:none','target'],['minPaddingLeft:formula:none','padding'],
    ['maxWidth:main:none','content'],['gapY:verify:footer','gap'],
  ]);
  for (const {user_id,metadata,text} of memories) {
    if (user_id !== userId) continue;
    if (metadata?.kind==='standards') {
      for (const [key,pattern] of Object.entries(grouped)) {
        if (pattern.test(text)) offer(key,metadata.values?.[key],text);
      }
    }
    const m = metadata?.layoutlaw;
    if (m) {
      const key = operations.get([m.operation,m.first,m.second].join(':'));
      offer(key,m.px,text);
      // Only a stored height rule can be recalled by the number-free prompt.
      // A saved tap-size standard applies to both dimensions instead.
      if (key==='target') offer('height',m.px,text);
    }
  }
  const {height,...values} = Object.fromEntries([...candidates].filter(([,v])=>v.size===1).map(([k,v])=>[k,[...v][0]]));
  return {candidates:values,height};
}

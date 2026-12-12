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

export async function addMemory(userId, messages) {
  if (!coere || !userId) return;
  try {
    await coere.memories.add({ userId, messages });
  } catch (error) {
    warn('add', error);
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

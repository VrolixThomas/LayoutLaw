import { accountMemory } from './accounts.mjs';
import { hosted } from './supabase.mjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { addMemory, coere, deleteUser } from './coere.mjs';

// Signed-out users keep a separate anonymous browser token for a persistent
// LayoutLaw profile. Neither the cookie nor the request body supplies a Forge ID.
const directory = process.env.LAYOUTLAW_PROFILE_DIR || fileURLToPath(new URL('./.profiles/', import.meta.url));
const cookie = 'layoutlaw_profile';
const attributes = 'Path=/; HttpOnly; SameSite=Strict';
const pathFor = token => join(directory, createHash('sha256').update(token).digest('hex'));
const deleting = new Set();
const pending = new Map();

function lookup(req) {
  const account = hosted ? req.cloudMemory : accountMemory(req);
  if (account) return account;
  const token = req.headers.cookie?.match(/(?:^|;\s*)layoutlaw_profile=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return;
  const path = pathFor(token);
  try {
    return { path, id: readFileSync(path, 'utf8') };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function profileId(req, res) {
  if (!coere || req.cloudMemory === null) return;
  try {
    const profile = lookup(req);
    if (profile) return deleting.has(profile.id) ? undefined : profile.id;
    const token = randomBytes(32).toString('hex');
    const id = randomUUID();
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(pathFor(token), id, { flag: 'wx', mode: 0o600 });
    res.setHeader('Set-Cookie', cookie + '=' + token + '; Max-Age=31536000; ' + attributes);
    return id;
  } catch {
    console.warn('LayoutLaw memory profile unavailable.');
  }
}

// Track in-flight translations and background adds so deletion cannot race a
// late write. A second translation can start while the previous add is queued.
export async function translateTurn(req, res, text, signal, translate) {
  const id = profileId(req, res);
  if (!id) return translate(text, signal);
  const work = pending.get(id) || new Set();
  pending.set(id, work);
  const turn = translate(text, signal, id);
  const save = turn.then(reply => addMemory(id, [
    { role: 'user', content: text },
    { role: 'assistant', content: JSON.stringify(reply) },
  ]), () => {}).finally(() => {
    work.delete(save);
    if (!work.size) pending.delete(id);
  });
  work.add(save);
  return turn;
}

export async function forgetProfile(req, res) {
  const profile = lookup(req);
  if (!profile) return true;
  const { id, path } = profile;
  if (deleting.has(id)) return false;
  deleting.add(id);
  try {
    await Promise.all(pending.get(id) || []);
    if (!await deleteUser(id)) return false;
    if (profile.clear) { await profile.clear(); return true; }
    unlinkSync(path);
    res.setHeader('Set-Cookie', cookie + '=; Max-Age=0; ' + attributes);
    return true;
  } finally {
    deleting.delete(id);
  }
}

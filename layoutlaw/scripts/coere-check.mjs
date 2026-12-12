import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { coere, deleteUser, warn } from '../coere.mjs';

if (!coere) throw new Error('Set COERE_API_KEY on the server to run this live check.');
const userId = 'layoutlaw-check-' + randomUUID();
let step = 'add';
try {
  let job = await coere.memories.add({
    userId, text: 'I prefer all primary buttons in my projects to be at least 48 pixels tall.', wait: true,
  });
  if (['queued', 'running'].includes(job.status)) job = await coere.jobs.wait(job.job_id);
  assert.equal(job.status, 'done');
  assert.ok(job.result?.added > 0, 'No memory was added.');
  console.log('Add done, memories added:', job.result.added);
  step = 'search';
  const { results } = await coere.memories.search({ userId, query: 'Preferred height of primary buttons' });
  assert.ok(results.some(item => item.user_id === userId && /48/.test(item.text)), 'Preference missing from search.');
  console.log('Search matches:', results.length);
} catch (error) {
  if (error.code === 'ERR_ASSERTION') console.error('Check failed at', step, error.message);
  else warn(step, error);
  process.exitCode = 1;
} finally {
  if (await deleteUser(userId)) console.log('Throwaway user deleted.');
  else {
    console.error('Could not confirm deletion of throwaway user', userId);
    process.exitCode = 1;
  }
}

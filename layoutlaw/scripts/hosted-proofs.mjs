import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { verify, projectCSS } from '../check.mjs';
import { proveRange } from '../ranges.mjs';
import { challenges } from '../public/puzzle.mjs';

const file = new URL('../proofs.json',import.meta.url);
const hash = createHash('sha256');
for (const name of ['Layout.lean','check.mjs','ranges.mjs','css-model.mjs','public/constraints.mjs',
  'public/model.mjs','public/puzzle.mjs','public/demo.html','public/demo.css','public/demo.layout.css']) {
  hash.update(await readFile(new URL('../'+name,import.meta.url)));
}
const fingerprint = hash.digest('hex');
if (process.argv.includes('--check')) {
  const bundle = JSON.parse(await readFile(file,'utf8'));
  if (bundle.fingerprint !== fingerprint || challenges.some(({key})=>bundle.proofs[key]?.length !== 2)) {
    throw Error('Stale demo proofs. Run npm run proofs with Lean installed.');
  }
} else {
  const proofs = {};
  for (const {key,tokens} of challenges) {
    proofs[key] = [];
    for (const fixed of [false,true]) {
      // Only the CSS model is proved ahead of time. The browser independently
      // checks every measured row and replays witnesses against these bands.
      const proof = key === 'layout-repaired' ? await verify(fixed,projectCSS)
        : await proveRange(tokens,fixed ? [key] : [],[],[]);
      if (!proof || proof.status === 'inconclusive' || (!fixed && !proof.bands?.length) ||
          (fixed && (proof.bands?.length || proof.witness))) throw Error('Could not prove '+key);
      proofs[key].push(proof);
    }
    console.log('Verified both variants of',key);
  }
  await writeFile(file,JSON.stringify({fingerprint,proofs},null,2)+'\n');
}

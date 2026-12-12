import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist',{recursive:true});
await cp('public','dist',{recursive:true,filter:path=>!['public/index.html','public/app.mjs','public/landing.html'].includes(path)});
await cp('public/landing.html','dist/index.html');
const page = await readFile('public/hunt.html','utf8');
await writeFile('dist/hunt.html',page.replace('<html lang="en">','<html lang="en" data-hosted>'));
await cp('proofs.json','dist/proofs.json');
// Keep inline scripts disabled under the production content security policy.
const demo = await readFile('public/demo.html','utf8');
const [tag,script] = demo.match(/<script type="module">([\s\S]+?)<\/script>/);
await writeFile('dist/viewport.mjs',script);
await writeFile('dist/demo.html',demo.replace(tag,'<script type="module" src="./viewport.mjs"></script>'));

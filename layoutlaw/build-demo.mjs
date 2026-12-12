import { readFile, writeFile } from 'node:fs/promises';
import postcss from 'postcss';
import tailwind from 'tailwindcss';

const input = new URL('./demo.tailwind.css', import.meta.url);
const output = new URL('./public/demo.layout.css', import.meta.url);
const source = await readFile(input, 'utf8');
const result = await postcss([tailwind({ content: [{ raw: source }] })])
  .process(source, { from: input.pathname, to: output.pathname });
await writeFile(output, result.css);

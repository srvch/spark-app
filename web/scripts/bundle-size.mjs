import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = 'dist/assets';
const max = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '').replace('--max=', '')) || 0;
const rows = readdirSync(dir)
  .filter((f) => f.endsWith('.js'))
  .map((file) => ({ file, kb: gzipSync(readFileSync(join(dir, file))).length / 1024 }))
  .sort((a, b) => b.kb - a.kb);

let total = 0;
for (const r of rows) {
  total += r.kb;
  console.log(`${r.kb.toFixed(1).padStart(8)} KB gz  ${r.file}`);
}
const entry = rows.find((r) => r.file.startsWith('index-'));
console.log(`\n${total.toFixed(1)} KB gz total JS` + (entry ? ` · entry ${entry.kb.toFixed(1)} KB gz` : ''));
if (max && entry && entry.kb > max) {
  console.error(`Entry chunk exceeds ${max} KB gz`);
  process.exit(1);
}

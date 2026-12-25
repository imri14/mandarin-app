// Writes what the app needs to say, as JSON: node voices/list.mjs lines.json syllables.json
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { lines } = await vite.ssrLoadModule('/voices/lines.ts');
const all = lines();
writeFileSync(process.argv[2], `[\n${all.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
console.log(all.length, 'sound files');
if (process.argv[3]) {
  const { syllables } = await vite.ssrLoadModule('/voices/syllables.ts');
  writeFileSync(process.argv[3], JSON.stringify(syllables()));
}
await vite.close();

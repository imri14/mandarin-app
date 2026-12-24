import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** The 3,755 characters that are used most, in the order of the old Chinese standard GB 2312. */
function commonCharacters(): string[] {
  const text = new TextDecoder('gbk');
  const rows = Array.from({ length: 40 }, (_, i) => 0xb0 + i);
  const cells = Array.from({ length: 94 }, (_, i) => 0xa1 + i);
  return rows.flatMap((row) => cells.map((cell) => text.decode(Uint8Array.of(row, cell)))).filter((c) => /^\p{Script=Han}$/u.test(c));
}

/** How each character is written, in a small file of its own, so that a phone only loads the ones it shows. */
function strokes(): Plugin {
  const data = (name: string) => readFileSync(new URL(`node_modules/hanzi-writer-data/${name}`, import.meta.url), 'utf8');
  const fileOf = (char: string) => `strokes/${char.codePointAt(0)!.toString(16)}.json`;
  const source = (char: string) => {
    const { strokes, medians } = JSON.parse(data(`${char}.json`));
    return JSON.stringify({ strokes, medians });
  };
  return {
    name: 'strokes',
    generateBundle() {
      for (const char of commonCharacters()) this.emitFile({ type: 'asset', fileName: fileOf(char), source: source(char) });
      this.emitFile({ type: 'asset', fileName: 'strokes/LICENSE.txt', source: data('ARPHICPL.TXT') });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const code = /\/strokes\/([0-9a-f]+)\.json/.exec(request.url ?? '')?.[1];
        if (!code) return next();
        response.setHeader('Content-Type', 'application/json');
        response.end(source(String.fromCodePoint(parseInt(code, 16))));
      });
    },
  };
}

// A relative base lets the same build work on Netlify and under /repo-name/ on GitHub Pages.
// The two font files are small enough to go inside the styles, so letters never change while loading.
export default defineConfig({ base: './', build: { assetsInlineLimit: 100_000 }, plugins: [strokes()] });

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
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

/**
 * The program that runs the models for reading handwriting. It goes next to them and not to the other parts of the app,
 * because the iPhone app loads that folder last.
 */
function readerEngine(): Plugin {
  const name = 'audio/reader/engine.wasm';
  return {
    name: 'reader-engine',
    config: () => ({ build: { rolldownOptions: { output: { assetFileNames: ({ names }) => (names[0]?.endsWith('.wasm') ? name : 'assets/[name]-[hash][extname]') } } } }),
    configureServer(server) {
      server.middlewares.use(`/${name}`, (_, response) => {
        response.setHeader('Content-Type', 'application/wasm');
        response.end(readFileSync(new URL('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', import.meta.url)));
      });
    },
  };
}

/** Lists every file with the start of its hash. The iPhone app keeps a copy of them all, and loads only what has changed. */
function fileList(): Plugin {
  return {
    name: 'file-list',
    apply: 'build',
    writeBundle({ dir }) {
      const files = readdirSync(dir!, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort();
      const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
      writeFileSync(join(dir!, 'files.json'), JSON.stringify(Object.fromEntries(files.map((file) => [relative(dir!, file), hash(file)]))));
    },
  };
}

// A relative base lets the same build work on Netlify and under /repo-name/ on GitHub Pages.
// The two font files are small enough to go inside the styles, so letters never change while loading.
export default defineConfig({ base: './', build: { assetsInlineLimit: 100_000 }, plugins: [strokes(), readerEngine(), fileList()] });

import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { findLines, type Box } from './lib/reader/find';
import { judge, matchWords, readLine, secondLook, verdictOf, type CharacterResult, type Line, type Verdict } from './lib/reader/match';

/**
 * Reads handwriting on a photo. Everything happens on the phone, and the photo goes nowhere.
 * The files are in `audio/`, because the iPhone app loads that folder last and only over Wi-Fi.
 */
const FOLDER = `${import.meta.env.BASE_URL}audio/reader/`;

type Run = (data: Float32Array, height: number, width: number) => Promise<Tensor>;
interface Reader {
  find: Run;
  read: Run;
  characters: string[];
}

const load = async (name: string): Promise<Response> => {
  const answer = await fetch(FOLDER + name);
  if (!answer.ok) throw new Error(`${name} is not there`);
  return answer;
};

let reader: Promise<Reader> | null = null;
/** Loads everything that is needed, once. It can be called early, so that nobody has to wait for it later. */
export function prepareReader(): Promise<Reader> {
  reader ??= start().catch((error: unknown) => {
    // The next time it tries again.
    reader = null;
    throw error;
  });
  return reader;
}

async function start(): Promise<Reader> {
  const ort = await import('onnxruntime-web/wasm');
  const [engine, find, read, characters] = await Promise.all([
    ...['engine.wasm', 'find.onnx', 'read.onnx'].map(async (name) => (await load(name)).arrayBuffer()),
    load('characters.txt').then((answer) => answer.text()),
  ] as [Promise<ArrayBuffer>, Promise<ArrayBuffer>, Promise<ArrayBuffer>, Promise<string>]);
  // More than one thread needs headers that GitHub Pages does not send.
  Object.assign(ort.env.wasm, { numThreads: 1, wasmBinary: engine });
  const runner = async (model: ArrayBuffer): Promise<Run> => {
    const session: InferenceSession = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    return async (data, height, width) => (await session.run({ x: new ort.Tensor('float32', data, [1, 3, height, width]) }))[session.outputNames[0]!] as Tensor;
  };
  return { find: await runner(find), read: await runner(read), characters: [...characters] };
}

export const canvas = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const element = document.createElement('canvas');
  [element.width, element.height] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
  const brush = element.getContext('2d', { willReadFrequently: true })!;
  brush.fillStyle = '#fff';
  brush.fillRect(0, 0, element.width, element.height);
  return [element, brush];
};

/** Blue, green and red one after the other, from -1 to 1, the way the models have learned it. The rest of a wider one stays 0. */
function numbers(brush: CanvasRenderingContext2D, width = brush.canvas.width): Float32Array {
  const { width: own, height } = brush.canvas;
  const { data } = brush.getImageData(0, 0, own, height);
  const out = new Float32Array(3 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < own; x++) {
      const at = (y * own + x) * 4;
      for (let c = 0; c < 3; c++) out[(c * height + y) * width + x] = data[at + 2 - c]! / 127.5 - 1;
    }
  }
  return out;
}

/** The finder sees the photo at this size, and the reader gets its lines from a sharper one. */
const FIND_SIZE = 1280;
const READ_SIZE = 2400;
/** The height of a line for the reader, and the least width. */
const LINE = 48;
const LINE_WIDTH = 320;

/** A phone turns a photo by itself when it is drawn. */
async function open(photo: Blob): Promise<HTMLCanvasElement> {
  const image = new Image();
  const address = URL.createObjectURL(photo);
  try {
    image.src = address;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    const scale = Math.min(1, READ_SIZE / Math.max(w, h));
    const [page, brush] = canvas(w * scale, h * scale);
    brush.drawImage(image, 0, 0, page.width, page.height);
    return page;
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** A piece of the page, turned so that its line is level. */
function cut(page: HTMLCanvasElement, angle: number, { left, top, right, bottom }: Box, height: number): CanvasRenderingContext2D {
  const scale = height / (bottom - top);
  const [, brush] = canvas((right - left) * scale, height);
  brush.imageSmoothingQuality = 'high';
  brush.scale(scale, scale);
  brush.translate(-left, -top);
  brush.rotate(-angle);
  brush.drawImage(page, 0, 0);
  return brush;
}

export interface WordResult {
  word: string;
  /** `missing` if the word is not on the photo. */
  verdict: Verdict | 'missing';
  characters: CharacterResult[];
  /** The word as it was written. */
  picture?: HTMLCanvasElement;
}

/** Reads the photo and compares it with the words that should be on it, from top to bottom. */
export async function checkPhoto(photo: Blob, words: string[]): Promise<WordResult[]> {
  const { find, read, characters } = await prepareReader();
  const page = await open(photo);
  const scale = Math.min(1, FIND_SIZE / Math.max(page.width, page.height));
  const whole = (n: number) => Math.max(32, Math.round((n * scale) / 32) * 32);
  const [small, brush] = canvas(whole(page.width), whole(page.height));
  brush.imageSmoothingQuality = 'high';
  brush.drawImage(page, 0, 0, small.width, small.height);
  const map = await find(numbers(brush), small.height, small.width);
  const { angle, boxes } = findLines(map.data as Float32Array, small.width, small.height);
  // The sides were rounded a little differently, which does not matter for such small angles.
  const [sx, sy] = [page.width / small.width, page.height / small.height];
  const lines = boxes.map((b): Box => ({ left: b.left * sx, right: b.right * sx, top: b.top * sy, bottom: b.bottom * sy }));

  const readBox = async (box: Box): Promise<Line> => {
    const line = cut(page, angle, box, LINE);
    const width = Math.max(LINE_WIDTH, Math.ceil(line.canvas.width / 8) * 8);
    const odds = await read(numbers(line, width), LINE, width);
    const reading = readLine({ odds: odds.data as Float32Array, places: odds.dims[1]! }, characters);
    // Places are counted on the writing, without the empty rest.
    const share = width / line.canvas.width;
    return { glyphs: reading.glyphs.map((g) => ({ ...g, at: g.at * share })), odds: (char, at) => reading.odds(char, at / share) };
  };
  const all: Line[] = [];
  for (const box of lines) all.push(await readBox(box));

  const matches = matchWords(words, all.map((l) => l.glyphs));
  const results: WordResult[] = [];
  for (const [i, word] of words.entries()) {
    const match = matches[i];
    if (!match) {
      results.push({ word, verdict: 'missing', characters: [...word].map((char) => ({ char, verdict: 'unsure' })) });
      continue;
    }
    const line = all[match.line]!;
    const box = lines[match.line]!;
    const [length, height] = [box.right - box.left, box.bottom - box.top];
    const glyphs = match.glyphs.map((g) => (g === null ? null : line.glyphs[g]!));
    const checked: CharacterResult[] = [];
    for (const [n, char] of [...word].entries()) {
      const glyph = glyphs[n]!;
      let result = judge(char, glyph, glyph ? line.odds(char, glyph.at) : 0);
      if (glyph && result.verdict !== 'right') {
        // Once more, alone and with a little more around it, because a stroke may have been cut off.
        const centre = box.left + glyph.at * length;
        const next = line.glyphs.map((g) => box.left + g.at * length).filter((x) => x !== centre);
        const room = 0.6 * height;
        const alone = await readBox({
          left: Math.max(centre - room, ...next.filter((x) => x < centre).map((x) => (x + centre) / 2)),
          right: Math.min(centre + room, ...next.filter((x) => x > centre).map((x) => (x + centre) / 2)),
          top: box.top - 0.15 * height,
          bottom: box.bottom + 0.15 * height,
        });
        result = secondLook(result, alone);
      }
      checked.push(result);
    }
    const places = glyphs.flatMap((g) => (g ? [g.at * length] : []));
    const half = height * 0.62;
    const before = glyphs.findIndex((g) => g);
    const after = [...glyphs].reverse().findIndex((g) => g);
    const picture = cut(page, angle, {
      // A character that was not found is next to the others.
      left: Math.max(box.left - height * 0.1, box.left + Math.min(...places) - half - before * height),
      right: Math.min(box.right + height * 0.1, box.left + Math.max(...places) + half + after * height),
      top: box.top - height * 0.08,
      bottom: box.bottom + height * 0.08,
    }, 160).canvas;
    results.push({ word, verdict: verdictOf(checked), characters: checked, picture });
  }
  return results;
}

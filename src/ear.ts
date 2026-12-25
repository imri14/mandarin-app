import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { load, once, openModels, type Ort } from './engine';
import { checkLine, findLine, LEAD, type Found, type Line, type LineCheck } from './lib/ear/check';
import { fbank, HEIGHTS, RATE, SILENT } from './lib/ear/fbank';
import { melody } from './lib/ear/pitch';
import { listen, type Ask, type Hearing } from './lib/ear/score';
import { unpack, type PackedNet, type ToneNet } from './lib/ear/tones';

/** Checks what was said in a recording. Everything happens on the phone, and the recording goes nowhere. */
interface Ear {
  ort: Ort;
  /** Turns sound into what it could be, looks up the last two sounds, and says what comes next. */
  hear: InferenceSession;
  remember: InferenceSession;
  decide: InferenceSession;
  sounds: Map<string, number>;
  net: ToneNet;
}

/** Loads everything that is needed, once. It can be called early, so that nobody has to wait for it later. */
export const prepareEar = once(async (): Promise<Ear> => {
  const [[ort, hear, remember, decide], sounds, net] = await Promise.all([
    openModels('ear/hear.onnx', 'ear/remember.onnx', 'ear/decide.onnx'),
    load('ear/sounds.txt').then((answer) => answer.text()),
    load('ear/tones.json').then((answer) => answer.json() as Promise<PackedNet>),
  ]);
  const numbers = sounds.trim().split('\n').map((line) => line.split(' ')).map(([sound, number]): [string, number] => [sound!, Number(number)]);
  return { ort, hear: hear!, remember: remember!, decide: decide!, sounds: new Map(numbers), net: unpack(net) };
});

/** The model hears so many steps of 10 ms at once, and then goes on by so many. */
const LOOK = 45;
const STEP = 32;
/** Silence after a recording, so that its last sound gets out of the model. */
const TAIL = 50;
const HOP = RATE / 100;

/** What the model makes of a sound. */
async function hearSound({ ort, hear, remember, decide, sounds }: Ear, sound: Float32Array): Promise<Hearing> {
  const padded = new Float32Array(sound.length + (LEAD + TAIL) * HOP);
  padded.set(sound, LEAD * HOP);
  const rows = fbank(padded);
  const input = hear.inputNames[0]!;
  let memory: Record<string, Tensor> = Object.fromEntries(
    hear.inputMetadata.flatMap((about) => {
      if (!about.isTensor || about.name === input) return [];
      const shape = about.shape.map((n) => (typeof n === 'number' ? n : 1));
      const size = shape.reduce((a, b) => a * b, 1);
      return [[about.name, about.type === 'int64' ? new ort.Tensor('int64', new BigInt64Array(size), shape) : new ort.Tensor('float32', new Float32Array(size), shape)]];
    }),
  );
  const heard: Float32Array[] = [];
  let width = 0;
  for (let from = 0; from * HEIGHTS < rows.length; from += STEP) {
    const piece = new Float32Array(LOOK * HEIGHTS).fill(SILENT);
    piece.set(rows.subarray(from * HEIGHTS, (from + LOOK) * HEIGHTS));
    const out = await hear.run({ [input]: new ort.Tensor('float32', piece, [1, LOOK, HEIGHTS]), ...memory });
    const result = out[hear.outputNames[0]!]!;
    width = result.dims[2]!;
    heard.push(result.data as Float32Array);
    // What it keeps in mind has the same name with new_ before it.
    memory = Object.fromEntries(Object.keys(memory).map((name) => [name, out[`new_${name}`] as Tensor]));
  }
  const all = new Float32Array(heard.reduce((sum, part) => sum + part.length, 0));
  heard.reduce((at, part) => (all.set(part, at), at + part.length), 0);

  const remembered = new Map<string, Float32Array>();
  const size = sounds.size;
  async function odds(asks: Ask[]): Promise<Float32Array[]> {
    const fresh = [...new Map(asks.map(({ last }) => [last.join(), last])).entries()].filter(([key]) => !remembered.has(key));
    if (fresh.length) {
      const y = new ort.Tensor('int64', BigInt64Array.from(fresh.flatMap(([, last]) => last.map(BigInt))), [fresh.length, 2]);
      const { data } = (await remember.run({ [remember.inputNames[0]!]: y }))[remember.outputNames[0]!]!;
      fresh.forEach(([key], i) => remembered.set(key, (data as Float32Array).slice(i * width, (i + 1) * width)));
    }
    const count = asks.reduce((sum, { from, to }) => sum + to - from, 0);
    const [now, before] = [new Float32Array(count * width), new Float32Array(count * width)];
    let row = 0;
    for (const { last, from, to } of asks) {
      now.set(all.subarray(from * width, to * width), row * width);
      for (let t = from; t < to; t++) before.set(remembered.get(last.join())!, row++ * width);
    }
    const [one, two] = decide.inputNames as [string, string];
    const answer = await decide.run({ [one]: new ort.Tensor('float32', now, [count, width]), [two]: new ort.Tensor('float32', before, [count, width]) });
    const result = answer[decide.outputNames[0]!]!.data as Float32Array;
    for (let at = 0; at < result.length; at += size) {
      let [top, sum] = [-Infinity, 0];
      for (let i = at; i < at + size; i++) top = Math.max(top, result[i]!);
      for (let i = at; i < at + size; i++) sum += Math.exp(result[i]! - top);
      const all = top + Math.log(sum);
      for (let i = at; i < at + size; i++) result[i]! -= all;
    }
    let at = 0;
    return asks.map(({ from, to }) => result.subarray(at * size, (at += to - from) * size));
  }
  return { places: all.length / width, sounds, odds };
}

/** A recording as 16,000 numbers a second, without the silence around it, and always equally loud. */
async function open(recording: Blob): Promise<Float32Array> {
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recording.arrayBuffer());
  const sound = decoded.getChannelData(0).slice();
  const PIECE = 20 * (RATE / 1000);
  const loudness = Array.from({ length: Math.floor(sound.length / PIECE) }, (_, i) => Math.sqrt(sound.subarray(i * PIECE, (i + 1) * PIECE).reduce((sum, x) => sum + x * x, 0) / PIECE));
  const top = Math.max(0, ...loudness);
  // Too quiet for a voice.
  if (top < 0.002) return new Float32Array();
  const isLoud = (x: number) => x > top * 0.05;
  const from = Math.max(0, loudness.findIndex(isLoud) - 10) * PIECE;
  const to = (loudness.length - Math.max(0, [...loudness].reverse().findIndex(isLoud) - 15)) * PIECE;
  return sound.subarray(from, to).map((x) => (x * 0.15) / top);
}

const nothing: LineCheck = { clear: false, said: [] };
/** Checks a recording of one line. */
export async function checkReading(recording: Blob, line: Line): Promise<LineCheck> {
  const ear = await prepareEar();
  const sound = await open(recording);
  return sound.length ? checkSound(ear, sound, line) : nothing;
}
const checkSound = async (ear: Ear, sound: Float32Array, line: Line): Promise<LineCheck> => checkLine(await hearSound(ear, sound), melody(sound), ear.net, line);

/** Looks for one answer to each question in a longer recording, and checks those that are there. */
export async function checkAnswers<T extends Line>(recording: Blob, questions: T[][]): Promise<({ line: T; check: LineCheck } | null)[]> {
  /** Around an answer, in steps of 10 ms. */
  const AROUND = 25;
  const ear = await prepareEar();
  const sound = await open(recording);
  if (!sound.length) return questions.map(() => null);
  const { heard } = await listen(await hearSound(ear, sound));
  const names = new Map([...ear.sounds].map(([name, number]) => [number, name]));
  const results: ({ line: T; check: LineCheck } | null)[] = [];
  for (const answers of questions) {
    const [best] = answers
      .map((line) => ({ line, found: findLine(heard, names, line) }))
      .filter((x): x is { line: T; found: Found } => x.found !== null)
      .sort((a, b) => a.found.off - b.found.off || b.line.pinyin.length - a.line.pinyin.length);
    if (!best) {
      results.push(null);
      continue;
    }
    const [from, to] = [best.found.from * 4 - LEAD - AROUND, best.found.to * 4 - LEAD + AROUND];
    const check = await checkSound(ear, sound.slice(Math.max(0, from) * HOP, to * HOP), best.line);
    results.push(check.clear ? { line: best.line, check } : null);
  }
  return results;
}

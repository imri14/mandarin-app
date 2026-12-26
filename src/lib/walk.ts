import { exampleFor } from './examples';
import type { Line } from './plan';
import { shuffle, type Random } from './random';
import { englishSound, sentenceSound, wordSound } from './recordings';
import { isDue, isFresh, newWords } from './scheduler';
import type { State, Word } from './types';
import { weakToday } from './weak';
import { activeWords } from './words';

/**
 * Listening without the hands: a word, what it means, and a short sentence. Everything is joined to one long sound,
 * because a locked iPhone goes on with a sound but does not start another one.
 */

/** The English as it is said. Notes in brackets are said too, but not those about characters: two, before a measure word. */
export const inEnglish = (text: string): string =>
  text
    .replace(/ *\([^)]*\p{Script=Han}[^)]*\)/gu, '')
    .replace(/ *\(([^)]*)\)/g, ', $1')
    .replace(/([.!?]),/g, '$1');

/** All files are MP3 with 40 kbit/s and 24,000 samples a second, so every frame has the same length. voices/say.py makes them. */
const FRAME = 120;
const FRAME_SECONDS = 0.024;
export const secondsIn = (bytes: number): number => (bytes / FRAME) * FRAME_SECONDS;
/** The beginning of each frame. A frame with only zeros after it is silent. */
const HEAD = [0xff, 0xf3, 0x54, 0xc4];
export function silence(seconds: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(Math.round(seconds / FRAME_SECONDS) * FRAME);
  for (let at = 0; at < bytes.length; at += FRAME) bytes.set(HEAD, at);
  return bytes;
}

/** What is said, or a pause in seconds. */
export type Piece = string | number;
/** Time to remember what the word means, before the English comes. */
const THINK = 1.7;
const THINK_AGAIN = 2.4;
/** Between a word and the same word again. */
const BETWEEN = 0.9;

/** How often a word is said around its meaning, by choice of the learner. */
export const MOST_TIMES = 9;
export const timesSaid = (state: State): number => state.repeat ?? 3;

export interface Stop {
  word: Word;
  /** Null when the words are asked once more. */
  line: Line | null;
  pieces: Piece[];
}

const MEANINGS = 2;
/** This many words, and then all of them once more in short. */
const GROUP = 5;
/** Too few would only be the same again and again, so new words come on top. */
const LEAST = 10;

/** The words that are being learned, the ones that need it most first. `heard` are those that were played today. */
export function wordsToHear(state: State, today: string, heard: string[] = [], random: Random = Math.random): Word[] {
  const met = shuffle(activeWords(state).filter((w) => !isFresh(state.progress[w.id])), random);
  const weak = new Set(weakToday(state, today, 2 * LEAST).map((w) => w.word));
  const place = (w: Word): number => {
    const progress = state.progress[w.id];
    return (heard.includes(w.id) ? 10 + heard.indexOf(w.id) / heard.length : 0) + (weak.has(w) ? 0 : progress!.box <= 2 ? 1 : isDue(progress, today) ? 2 : 3);
  };
  const words = met.sort((a, b) => place(a) - place(b));
  return words.length < LEAST ? [...words, ...newWords(state, today, LEAST - words.length)] : words;
}

/** Null if the word or its English has no sound, as with some words that were added by hand. */
function stopFor(state: State, word: Word): { full: Stop; again: Stop } | null {
  const sound = wordSound(word);
  const meanings = word.meanings.map((m) => englishSound(inEnglish(m))).filter((s) => s !== null).slice(0, MEANINGS);
  if (!sound || !meanings.length) return null;
  const means = meanings.flatMap((m, i): Piece[] => (i ? [0.3, m] : [m]));
  const found = exampleFor(state, word);
  const [said, english] = found ? [sentenceSound(found.hanzi), englishSound(inEnglish(found.english))] : [];
  const line = said && english ? found : null;
  // One half before the meaning and the other half after it, with the odd one before.
  const times = timesSaid(state);
  const saying = (n: number): Piece[] => Array.from({ length: n }, (_, i): Piece[] => (i ? [BETWEEN, sound] : [sound])).flat();
  return {
    full: { word, line, pieces: [...saying(Math.ceil(times / 2)), THINK, ...means, ...(times > 1 ? [0.7, ...saying(Math.floor(times / 2))] : []), ...(line ? [1, said!, 0.9, english!, 0.7, said!] : []), 1.6] },
    again: { word, line: null, pieces: [sound, THINK_AGAIN, ...means, 1.2] },
  };
}

/** Everything in its order. The caller stops when it is long enough. */
export function* walk(state: State, words: Word[]): Generator<Stop[]> {
  let group: { full: Stop; again: Stop }[] = [];
  const all = () => [...group.map((s) => s.full), ...group.map((s) => s.again)];
  for (const word of words) {
    const stop = stopFor(state, word);
    if (stop) group.push(stop);
    if (group.length < GROUP) continue;
    yield all();
    group = [];
  }
  if (group.length) yield all();
}

/** Whether a word was learned that can be heard. */
export const canWalk = (state: State): boolean => activeWords(state).some((w) => !isFresh(state.progress[w.id]) && stopFor(state, w));

/** A part of the long sound, in seconds. */
export interface Part extends Stop {
  from: number;
  to: number;
}
export interface Walk {
  sound: Blob;
  parts: Part[];
}

/** Joins the sounds, up to about so many seconds. A word with a sound that is missing is left out. Null if there is nothing to hear. */
export async function joined(stops: Iterable<Stop[]>, most: number, load: (address: string) => Promise<ArrayBuffer | null>): Promise<Walk | null> {
  const files = new Map<string, Promise<ArrayBuffer | null>>();
  const get = (address: string) => files.get(address) ?? files.set(address, load(address)).get(address)!;
  const bytes: BlobPart[] = [];
  const parts: Part[] = [];
  let at = 0;
  for (const group of stops) {
    const loaded = await Promise.all(group.map((stop) => Promise.all(stop.pieces.map((p) => (typeof p === 'number' ? silence(p) : get(p))))));
    for (const [i, sounds] of loaded.entries()) {
      if (sounds.some((s) => s === null || s.byteLength % FRAME)) continue;
      const from = at;
      for (const s of sounds) {
        bytes.push(s!);
        at += secondsIn(s!.byteLength);
      }
      parts.push({ ...group[i]!, from, to: at });
    }
    if (at >= most) break;
  }
  return parts.length ? { sound: new Blob(bytes, { type: 'audio/mpeg' }), parts } : null;
}

/** The part that is played at this time. */
export const partAt = (parts: Part[], time: number): number => Math.max(0, parts.filter((p) => p.from <= time).length - 1);

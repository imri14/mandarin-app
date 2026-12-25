import examplesJson from '../data/examples.json';
import { canRead, cut } from './glossary';
import { hanOnly, splitPinyin, type Syllable } from './pinyin';
import { readLine, type Line } from './plan';
import type { State, Word } from './types';

/** An everyday sentence for each word of the plan. If two words have the same characters, the key has the pinyin too. */
const EXAMPLES: Record<string, string> = examplesJson;

const length = (syllables: Syllable[]): number => syllables.reduce((n, s) => n + s.letters.length, 0);

/** Where the pinyin of a word begins and ends in its sentence. Null if the characters are another word there. */
function placeIn({ hanzi, pinyin }: Line, word: Word): [from: number, to: number] | null {
  const before = hanOnly(hanzi.slice(0, hanzi.indexOf(word.hanzi))).length;
  const { syllables } = splitPinyin(pinyin, hanzi);
  const own = splitPinyin(word.pinyin, word.hanzi).syllables;
  const same = own.every((s, i) => {
    const said = syllables[before + i];
    // In a sentence a tone can get lost, as in yí ge, and 一 and 不 change theirs.
    return said?.letters === s.letters && (!said.tone || said.tone === s.tone || '一不'.includes(word.hanzi[i]!));
  });
  if (!same) return null;
  const letters = [...pinyin.matchAll(/\p{L}/gu)].map((letter) => letter.index);
  const from = length(syllables.slice(0, before));
  return [letters[from]!, letters[from + length(own) - 1]! + 1];
}

/** Null for a word that the learner added. */
export function exampleOf(word: Word): Line | null {
  const text = EXAMPLES[`${word.hanzi} ${word.pinyin}`] ?? EXAMPLES[word.hanzi];
  const line = text ? readLine(text) : null;
  return line && placeIn(line, word) ? line : null;
}

/** Such a sentence in which the learner knows all the other words: its own, or one that belongs to another word. */
export function exampleFor(state: State, word: Word): Line | null {
  const fits = (line: Line) => canRead(state, line.hanzi, word.hanzi);
  const own = exampleOf(word);
  if (own && fits(own)) return own;
  return Object.values(EXAMPLES)
    .filter((text) => text.includes(word.hanzi))
    .map(readLine)
    .find((line) => cut(state, line.hanzi).some((p) => p.text === word.hanzi) && line.hanzi.split(word.hanzi).length === 2 && placeIn(line, word) && fits(line)) ?? null;
}

/** The sentence without its word. */
export function gapOf(word: Word, line = exampleOf(word)): Line | null {
  if (!line) return null;
  const [from, to] = placeIn(line, word)!;
  return { ...line, hanzi: line.hanzi.replace(word.hanzi, '＿'), pinyin: `${line.pinyin.slice(0, from)}＿${line.pinyin.slice(to)}` };
}

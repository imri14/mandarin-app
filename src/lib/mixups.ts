import files from '../data/syllables.json';
import { toDate } from './dates';
import { markSyllable, readPinyin, splitPinyin, type Tone } from './pinyin';
import { shuffle, type Random } from './random';
import type { Pick } from './scheduler';
import { SYLLABLES } from './syllables';
import type { State } from './types';

/** Single syllables by a real person, in public/audio/syllables. voices/README.md tells where they come from. */
const FILES = new Set<string>(files);
export const hasSyllable = (name: string): boolean => FILES.has(name);

/** Sounds that a learner can take for each other. Other slips, such as he for tā, are not slips of the ear. */
const STARTS = groups('b p f, d t, g k h, n l r m, z zh j, c ch q, s sh x r, j q x, zh ch sh, z c s, f h');
const ENDS = groups('a e o, an en ang eng, in ing en eng, ian iang ie in, uan uang un ua, ong eng iong ou, ai ei, ao ou o, u uo ou o, u v ue, i e v, ia ie, iao iu ao, ui un ei iu, ua uo');
function groups(text: string): string[][] {
  return text.split(', ').map((group) => group.split(' '));
}
const alike = (sets: string[][], a: string, b: string): boolean => sets.some((set) => set.includes(a) && set.includes(b));

/** ben3 as b, en and 3. */
function cut(name: string): [start: string, end: string, tone: string] {
  const [, start = '', end = '', tone = ''] = /^([zcs]h|[bpmfdtnlgkhjqxrzcsyw]|)([a-z]*)(\d)$/.exec(name) ?? [];
  return [start, end, tone];
}
/** Two syllables that differ in one thing: how they begin, how they end, or the tone. */
export function soundAlike(one: string, other: string): boolean {
  const [a, b] = [cut(one), cut(other)];
  const same = a.map((part, i) => part === b[i]);
  if (same.filter(Boolean).length !== 2) return false;
  return !same[2] || (same[1] ? alike(STARTS, a[0], b[0]) : alike(ENDS, a[1], b[1]));
}

/** ben3 as běn. */
export const markName = (name: string): string => markSyllable(name.slice(0, -1), Number(name.at(-1)) as Tone);
/** běn as ben3. A syllable without a tone is said in tone 1. Empty if it is no syllable. */
export function nameOf(syllable: string): string {
  const { letters, tones } = readPinyin(syllable);
  return SYLLABLES.has(letters) ? `${letters}${tones[0]?.tone || 1}` : '';
}

/** What was missed, and what was typed or heard instead. */
const SLIP = /^(\S+) (?:typed|heard) as (\S+)$/;
/** The two syllables of a slip. Its letters come without a tone if the letters were the mistake, so the tone comes from the word. In a sound lesson there is no word, and the syllables have their tones. */
function syllablesOf(detail: string | undefined, word: { hanzi: string; pinyin: string } | undefined): string[] {
  const [, want, got] = SLIP.exec(detail ?? '') ?? [];
  if (!want || !got) return [];
  const [mine, theirs] = [readPinyin(want), readPinyin(got)];
  if (mine.letters === theirs.letters) {
    // A neutral tone has no recording of its own.
    return mine.tones.length && theirs.tones.length ? [nameOf(want), nameOf(got)] : [];
  }
  const tone = word ? splitPinyin(word.pinyin, word.hanzi).syllables.find((s) => s.letters === mine.letters)?.tone : mine.tones[0]?.tone;
  return tone === undefined ? [] : [nameOf(markSyllable(mine.letters, tone || 1)), nameOf(markSyllable(theirs.letters, tone || 1))];
}

/** Two syllables that the learner mixes up, such as ben3 and ban3. */
export type Mixup = [one: string, other: string];
export const mixupProgressId = (pair: string[]): string => `mix:${[...pair].sort().join('/')}`;

/** This many pairs in one round, and each of them this often. */
export const MIXUPS = 3;
const TIMES = 2;
/** Slips from the last two weeks. One counts half as much after a week. */
const DAYS = 14;
const HALF_LIFE = 7;
/** After so many days on which it was right a pair is told apart, until it is mixed up again. */
const LEARNED_RUN = 2;

/** The progress of the sound lessons begins with this. Their pairs, such as zhao3 and jiao3, are always easy to mix up. */
export const SOUND = 'sound:';

/** The sounds that are mixed up most, by the slips that were made with them. */
export function mixupsToday(state: State, today: string): Mixup[] {
  const pairs = new Map<string, { pair: Mixup; weight: number; last: string }>();
  const words = new Map(state.words.map((w) => [w.id, w]));
  for (const [id, progress] of Object.entries(state.progress)) {
    if (id.startsWith('mix:')) continue;
    for (const { detail, date } of progress.recentMistakes) {
      const days = (toDate(today).getTime() - toDate(date).getTime()) / 86_400_000;
      if (days > DAYS) continue;
      const [one = '', other = ''] = syllablesOf(detail, words.get(id));
      if (!hasSyllable(one) || !hasSyllable(other) || !(id.startsWith(SOUND) || soundAlike(one, other))) continue;
      const key = mixupProgressId([one, other]);
      const before = pairs.get(key);
      pairs.set(key, {
        pair: before?.pair ?? [one, other],
        weight: (before?.weight ?? 0) + 0.5 ** (Math.max(0, days) / HALF_LIFE),
        last: before && before.last > date ? before.last : date,
      });
    }
  }
  const open = [...pairs].filter(([key, { last }]) => {
    const p = state.progress[key];
    return !p || (p.run ?? 0) < LEARNED_RUN || last > p.lastSeen;
  });
  return open.map(([, x]) => x).sort((a, b) => b.weight - a.weight).slice(0, MIXUPS).map((x) => x.pair);
}

/** A question is the syllable that is said and the other one: ben3/ban3. Which one is said is left to chance, so that nobody can work it out. */
export const buildMixups = (pairs: Mixup[], random: Random = Math.random): Pick[] =>
  Array.from({ length: TIMES }, () => shuffle(pairs, random)).flat()
    .map((pair) => ({ mode: 'mixup', itemId: (random() < 0.5 ? pair : [...pair].reverse()).join('/') }));

/** What to listen for in these two. */
export function difference(one: string, other: string): string {
  const [a, b] = [cut(one), cut(other)];
  if (a[2] !== b[2]) return `Tone ${a[2]} and tone ${b[2]}.`;
  const show = (sound: string) => sound.replace('v', 'ü');
  return a[0] !== b[0] ? `Listen to how it begins: ${show(a[0])} or ${show(b[0])}.` : `Listen to how it ends: ${show(a[1])} or ${show(b[1])}.`;
}

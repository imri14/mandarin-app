import { hanOnly, markSyllable, splitPinyin, type Syllable, type Tone } from '../pinyin';
import type { Melody } from './pitch';
import { cutSyllable, listen, read, soundsLike, soundsOf, type Heard, type Hearing, type Reading } from './score';
import { tonesOf, type Span, type ToneNet } from './tones';

export interface Line {
  hanzi: string;
  pinyin: string;
}
/** One character of a line, and how it was said. */
export interface Said {
  char: string;
  /** How it should sound. */
  pinyin: string;
  verdict: 'right' | 'tone' | 'sound' | 'missing';
  /** What it sounded like, if that was something else. */
  like?: string;
}
export interface LineCheck {
  /** False if this was not the line, or the recording is too bad to say. */
  clear: boolean;
  said: Said[];
}

/** One place of the model in steps of 10 ms, and the silence that is put before a recording. */
const PLACE = 4;
export const LEAD = 30;
/**
 * Something else has to fit better by this much before the app calls it wrong. Of 100 syllables that real people said
 * right in sentences, one at most is then called wrong. ear/README.md has the numbers.
 */
const SURE = 1.8;
const SURE_MISSING = 9;
/** How much the melody counts next to the model. */
const MELODY = 1;
/** What nobody can follow: more wrong syllables than this, or a line that fits so much worse than what was heard. */
const MOST_WRONG = 0.5;
const WORST_FIT = 4;

/** All tones that are fine here. A neutral syllable can be said with a tone, and 一, 不 and a third tone change with what comes next. */
function fineTones(char: string, syllables: Syllable[], i: number): Tone[] {
  const { tone } = syllables[i]!;
  if (!tone) return [0, 1, 2, 3, 4];
  if (char === '一') return syllables[i + 1] ? [1, 2, 4] : [1];
  if (char === '不') return [2, 4];
  return tone === 3 && syllables[i + 1]?.tone === 3 ? [3, 2] : [tone];
}

const best = <T>(items: [T, number][]): [T, number] | undefined => items.reduce<[T, number] | undefined>((a, b) => (a && a[1] >= b[1] ? a : b), undefined);

/** Lays the line over the recording, and looks at each syllable whether another tone or another sound fits better. */
export async function checkLine(hearing: Hearing, melody: Melody, net: ToneNet, { hanzi, pinyin }: Line): Promise<LineCheck> {
  const chars = [...hanOnly(hanzi)];
  const { syllables } = splitPinyin(pinyin, hanzi);
  const said = syllables.map((s, i): Said => ({ char: chars[i] ?? '', pinyin: markSyllable(s.letters, s.tone), verdict: 'right' }));
  // The model writes some rare syllables in another way, and the r of 哪儿 is a part of the syllable before it.
  const heard = syllables.flatMap((s, i) => {
    const sounds = s.letters === 'r' ? null : soundsOf(said[i]!.pinyin, hearing.sounds);
    return sounds ? [{ ...s, i, sounds }] : [];
  });
  const reading = await read(hearing, heard.flatMap((s) => s.sounds));
  let first = 0;
  const places = heard.map(({ sounds }) => (first += sounds.length) - sounds.length);
  const spans = heard.map(({ sounds }, n): Span => [reading.at[places[n]!]! * PLACE - LEAD, reading.at[places[n]! + sounds.length - 1]! * PLACE - LEAD]);
  const tones = tonesOf(net, melody, spans);
  for (const [n, { i, letters, tone, sounds }] of heard.entries()) {
    const fine = fineTones(said[i]!.char, syllables, i);
    Object.assign(said[i]!, await judge(reading, hearing, places[n]!, sounds, { letters, tone, fine, melody: tones[n]!, alone: heard.length === 1 }));
  }
  const open = await listen(hearing);
  const wrong = said.filter((s) => s.verdict !== 'right').length;
  return { clear: heard.length > 0 && wrong <= said.length * MOST_WRONG && open.fit - reading.fit <= WORST_FIT * heard.length, said };
}

interface Wanted extends Syllable {
  fine: Tone[];
  /** How likely each tone is by the melody alone. */
  melody: number[] | null;
  /** The only syllable cannot be missing. */
  alone: boolean;
}
async function judge(reading: Reading, hearing: Hearing, at: number, sounds: number[], { letters, tone, fine, melody, alone }: Wanted): Promise<Pick<Said, 'verdict' | 'like'>> {
  const all = ([1, 2, 3, 4, 0] as Tone[]).map((t) => ({ letters, tone: t }));
  const others = soundsLike(letters).map((other) => ({ letters: other, tone }));
  const ways = [...all, ...others].flatMap((way) => {
    const sounding = soundsOf(markSyllable(way.letters, way.tone), hearing.sounds);
    return sounding ? [{ ...way, sounding }] : [];
  });
  const fits = await reading.others(at, sounds.length, [...ways.map((w) => w.sounding), []]);
  const scored = ways.map((way, k): [Syllable, number] => [way, fits[k]!]);
  const byTone = scored.filter(([way]) => way.letters === letters);
  const withMelody = byTone.map(([way, fit]): [Syllable, number] => [way, fit + MELODY * Math.log((melody?.[way.tone] ?? 1) + 1e-3)]);
  const isFine = ([way]: [Syllable, number]) => fine.includes(way.tone);

  const good = best(byTone.filter(isFine))![1];
  const goodMelody = best(withMelody.filter(isFine))![1];
  const sound = best(scored.filter(([way]) => way.letters !== letters));
  const slip = best(withMelody.filter((way) => !isFine(way) && way[0].tone));
  const [soundLead, toneLead] = [sound ? sound[1] - good : -Infinity, slip ? slip[1] - goodMelody : -Infinity];
  if (!alone && fits.at(-1)! - good > SURE_MISSING) return { verdict: 'missing' };
  if (Math.max(soundLead, toneLead) <= SURE) return { verdict: 'right' };
  const [verdict, way] = soundLead > toneLead ? (['sound', sound![0]] as const) : (['tone', slip![0]] as const);
  return { verdict, like: markSyllable(way.letters, way.tone) };
}

const bare = (sound: string): string => sound.normalize('NFD').replace(/[\u0300-\u0304\u030c]/g, '').normalize('NFC');
/** Where a line is in a longer recording. */
export interface Found {
  /** The places of its first and its last sound. */
  from: number;
  to: number;
  /** How many of its sounds were heard there, less two for each one that was not. */
  worth: number;
}
/** Finds the line in all that was heard, without looking at the tones. Null if hardly any of it is there. */
export function findLine(heard: Heard[], names: Map<number, string>, { hanzi, pinyin }: Line): Found | null {
  const MOST_OFF = 0.45;
  const wanted = splitPinyin(pinyin, hanzi).syllables.flatMap((s) => cutSyllable(markSyllable(s.letters, 0)));
  const sounds = heard.map(({ sound }) => bare(names.get(sound) ?? ''));
  type Cell = { cost: number; from: number };
  // The line may begin and end anywhere.
  let row = Array.from({ length: sounds.length + 1 }, (_, at): Cell => ({ cost: 0, from: at }));
  for (const want of wanted) {
    const next: Cell[] = [{ cost: row[0]!.cost + 1, from: 0 }];
    sounds.forEach((sound, at) => {
      const ways = [
        { ...row[at]!, cost: row[at]!.cost + (sound === want ? 0 : 1) },
        { ...row[at + 1]!, cost: row[at + 1]!.cost + 1 },
        { ...next[at]!, cost: next[at]!.cost + 1 },
      ];
      next.push(ways.reduce((a, b) => (b.cost < a.cost ? b : a)));
    });
    row = next;
  }
  const end = row.reduce((least, cell, at) => (cell.cost < row[least]!.cost ? at : least), 0);
  const { cost, from } = row[end]!;
  return end > from && cost <= wanted.length * MOST_OFF ? { from: heard[from]!.at, to: heard[end - 1]!.at, worth: wanted.length - 3 * cost } : null;
}
/** The answer that was said. The longest one that fits, so that the second half of 我会做饭。我会做饺子。 is checked too, but not one with words that nobody said. */
export function saidLine<T extends Line>(heard: Heard[], names: Map<number, string>, answers: T[]): { line: T; found: Found } | undefined {
  const there = answers.flatMap((line) => {
    const found = findLine(heard, names, line);
    return found ? [{ line, found }] : [];
  });
  return best(there.map((x) => [x, x.found.worth]))?.[0];
}

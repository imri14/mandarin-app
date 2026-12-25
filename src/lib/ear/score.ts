import { SYLLABLES } from '../syllables';

/** The model hears 25 places a second. At each it gives, after the two last sounds, how likely every sound comes next, or none. */
export interface Hearing {
  places: number;
  /** The number of each sound, such as zh or ǎng. */
  sounds: Map<string, number>;
  /** The logarithms, one row of numbers for each place from `from` to `to`. */
  odds: (asks: Ask[]) => Promise<Float32Array[]>;
}
export interface Ask {
  last: Last;
  from: number;
  to: number;
}
type Last = [number, number];
/** This number stands for no sound. */
const NONE = 0;
const START: Last = [-1, NONE];
const NEVER = -1e9;

const plus = (a: number, b: number): number => (a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));
const lastTwo = (sounds: number[], count: number): Last => [...START, ...sounds.slice(0, count)].slice(-2) as Last;

/** hǎo as h and ǎo. */
export function cutSyllable(syllable: string): string[] {
  const start = /^([zcs]h|[bpmfdtnlgkhjqxrzcsyw])?/.exec(syllable)![0];
  return [start, syllable.slice(start.length)].filter(Boolean);
}
/** Null if the model does not know one of its sounds. */
export function soundsOf(syllable: string, sounds: Map<string, number>): number[] | null {
  const numbers = cutSyllable(syllable).map((part) => sounds.get(part));
  return numbers.every((n) => n !== undefined) ? numbers : null;
}

/** What someone was meant to say, laid over what the model has heard. */
export interface Reading {
  /** How well the whole fits, as a logarithm. */
  fit: number;
  /** The place of each sound. */
  at: number[];
  /** How well it fits with other sounds in place of `count` of them, from number `first` on. */
  others: (first: number, count: number, instead: number[][]) => Promise<number[]>;
}

export async function read(hearing: Hearing, sounds: number[]): Promise<Reading> {
  const { places } = hearing;
  const size = hearing.sounds.size;
  const all = await hearing.odds(Array.from({ length: sounds.length + 1 }, (_, i) => ({ last: lastTwo(sounds, i), from: 0, to: places })));
  const row = (i: number, place: number, sound: number) => all[i]![place * size + sound]!;
  const table = () => Array.from({ length: sounds.length + 1 }, () => new Float64Array(places + 1).fill(NEVER));
  /** All ways to the first `i` sounds until a place, and all ways from there to the end. */
  const [before, after] = [table(), table()];
  before[0]![0] = 0;
  for (let i = 0; i <= sounds.length; i++) {
    for (let t = 0; t < places; t++) {
      const now = before[i]![t]!;
      before[i]![t + 1] = plus(before[i]![t + 1]!, now + row(i, t, NONE));
      if (i < sounds.length) before[i + 1]![t + 1] = plus(before[i + 1]![t + 1]!, now + row(i, t, sounds[i]!));
    }
  }
  after[sounds.length]![places] = 0;
  for (let i = sounds.length; i >= 0; i--) {
    for (let t = places - 1; t >= 0; t--) {
      const waits = after[i]![t + 1]! + row(i, t, NONE);
      after[i]![t] = i < sounds.length ? plus(waits, after[i + 1]![t + 1]! + row(i, t, sounds[i]!)) : waits;
    }
  }
  const at = sounds.map((sound, i) => {
    let [best, most] = [0, -Infinity];
    for (let t = 0; t < places; t++) {
      const here = before[i]![t]! + row(i, t, sound) + after[i + 1]![t + 1]!;
      if (here > most) [best, most] = [t, here];
    }
    return best;
  });

  /** Two sounds after a change, the model has forgotten it. So only the places around it have to be looked at again. */
  const MEMORY = 2;
  const [EARLY, LATE] = [8, 10];
  async function others(first: number, count: number, instead: number[][]): Promise<number[]> {
    const rest = sounds.slice(first + count, first + count + MEMORY);
    const isLast = rest.length < MEMORY;
    const from = Math.max(0, (at[first] ?? places) - EARLY);
    const to = isLast ? places : Math.min(places, at[first + count + rest.length - 1]! + LATE);
    const asks = new Map<string, Ask>();
    const askFor = (last: Last) => {
      asks.set(last.join(), { last, from, to });
      return last.join();
    };
    const ways = instead.map((sounding) => {
      const follow = [...sounding, ...rest];
      const line = [...sounds.slice(0, first), ...follow];
      return { follow, keys: Array.from({ length: follow.length + (isLast ? 1 : 0) }, (_, i) => askFor(lastTwo(line, first + i))) };
    });
    const rows = new Map((await hearing.odds([...asks.values()])).map((odds, i) => [[...asks.keys()][i]!, odds]));
    return ways.map(({ follow, keys }) => {
      /** How likely it is to come into the next state at each place. */
      let arrive = before[first]!.slice(from, to + 1);
      follow.forEach((sound, i) => {
        const odds = rows.get(keys[i]!)!;
        const next = new Float64Array(arrive.length).fill(NEVER);
        let here = NEVER;
        for (let t = 0; t < to - from; t++) {
          // The first of them already has all who wait.
          here = i ? plus(here, arrive[t]!) : arrive[t]!;
          next[t + 1] = here + odds[t * size + sound]!;
          here += odds[t * size + NONE]!;
        }
        arrive = next;
      });
      if (!isLast) return arrive.reduce((sum, a, t) => plus(sum, a + after[first + count + rest.length]![from + t]!), NEVER);
      // The change is at the end, so nothing may come after it.
      if (!follow.length) return before[first]![places]!;
      const odds = rows.get(keys.at(-1)!)!;
      let here = NEVER;
      for (let t = 0; t < to - from; t++) here = plus(here, arrive[t]!) + odds[t * size + NONE]!;
      return plus(here, arrive[to - from]!);
    });
  }
  return { fit: before[sounds.length]![places]!, at, others };
}

export interface Heard {
  sound: number;
  at: number;
}
/** What the model hears without knowing what was meant, and how well that fits. */
export async function listen(hearing: Hearing): Promise<{ heard: Heard[]; fit: number }> {
  const AHEAD = 24;
  const size = hearing.sounds.size;
  const heard: Heard[] = [];
  let fit = 0;
  let last = START;
  let [odds, from, to]: [Float32Array, number, number] = [new Float32Array(), 0, 0];
  for (let t = 0; t < hearing.places; t++) {
    if (t >= to) {
      [from, to] = [t, Math.min(hearing.places, t + AHEAD)];
      odds = (await hearing.odds([{ last, from, to }]))[0]!;
    }
    let best = NONE;
    const start = (t - from) * size;
    for (let i = 1; i < size; i++) if (odds[start + i]! > odds[start + best]!) best = i;
    fit += odds[start + best]!;
    if (best === NONE) continue;
    heard.push({ sound: best, at: t });
    last = [last[1], best];
    to = t + 1;
  }
  return { heard, fit };
}

/** Sounds that learners say in place of each other. */
const STARTS = groups('zh z j, ch c q, sh s x, b p, d t, g k h, j q x, n l r, r y zh, f h w, z c, m n, sh ch');
const ENDS = groups(
  'a an ang ai, e en eng, i in ing, ia ian iang iao, ian ie in, ua uan uang, un ong uan, o uo ou, u ou uo, ao a ou, e a uo er, ai ei an, ui ei, iu iong, e i, v u i iu, i ie ve ue, uai ai ui, ong eng, en ei',
);
function groups(text: string): string[][] {
  return text.split(', ').map((group) => group.split(' '));
}
const near = (sets: string[][], sound: string): string[] => [...new Set(sets.filter((set) => set.includes(sound)).flat())].filter((x) => x !== sound);

/** Syllables that sound almost like this one, without tones: ban, bang and pan for ben. "v" stands for ü. */
export function soundsLike(letters: string): string[] {
  const start = /^([zcs]h|[bpmfdtnlgkhjqxrzcsyw])?/.exec(letters)![0];
  const end = letters.slice(start.length);
  return [...near(STARTS, start).map((other) => other + end), ...near(ENDS, end).map((other) => start + other)].filter((x) => SYLLABLES.has(x));
}

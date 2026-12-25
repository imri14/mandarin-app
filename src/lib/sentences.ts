import patternsJson from '../data/patterns.json';
import { amountWays, DRILLS, drillProgressId, priceWays } from './drills';
import { canRead } from './glossary';
import type { Ways } from './numerals';
import { markSyllable, splitPinyin } from './pinyin';
import { phase } from './plan';
import { between, fixedSet, oneOf, pickWeighted, shuffle, type Random } from './random';
import type { Pick } from './scheduler';
import type { Answer, State } from './types';

/**
 * A sentence with gaps for random numbers, times and dates.
 * `zh` is the usual order, as 字/pinyin with spaces between the words. `or` lists other right orders, where {1} is the first gap.
 */
interface Pattern {
  id: string;
  /** The week of the plan whose words it needs. 0 is before the first week. */
  unit: number;
  en: string;
  zh: string;
  or?: string[];
  /** What to know about it, if it is not about the place of the time or the number. */
  why?: string;
}
const PATTERNS: Pattern[] = patternsJson;

export interface Sentence {
  english: string;
  /** The words to choose from, with one or two that do not belong. */
  tiles: Answer[];
  /** The right orders, the usual one first. */
  orders: Answer[];
  /** Every right sentence, without spaces or a full stop. */
  accepted: Set<string>;
  why: string;
}

/** Words as one sentence, with the full stop or question mark of its English. */
export function written(words: Answer[], english: string): Answer {
  const [stop, dot] = english.includes('?') ? ['？', '?'] : english.endsWith('!') ? ['！', '!'] : ['。', '.'];
  const pinyin = words.map((a) => a.pinyin).join(' ').replace(/ ,/g, ',');
  return { hanzi: words.map((a) => a.hanzi).join('') + stop, pinyin: pinyin[0]!.toUpperCase() + pinyin.slice(1) + dot };
}

const GAP = /\{([a-zA-Z0-9]+)(?: ([^}]*))?\}/g;
const gapsOf = (text: string): [kind: string, limits: string][] => [...text.matchAll(GAP)].map((m) => [m[1]!, m[2] ?? '']);

const kindOf = (id: string) => DRILLS.find((k) => k.id === id)!;
const range = (limits: string, random: Random): number => {
  const [low, high] = limits.split('-').map(Number) as [number, number];
  return between(low, high, random);
};
const MINUTES = ['00', '00', '05', '10', '15', '20', '30', '30', '45'];

/** A random value for a gap. */
function draw(kind: string, limits: string, random: Random): string {
  if (kind === 'part' && limits) return `${range(limits, random)}:${oneOf(MINUTES, random)}`;
  if (kind === 'n99' && limits) return String(range(limits, random));
  if (kind === 'yuan') return String(range(limits, random));
  if (kind === 'price') return `${range(limits, random)}.${oneOf(['00', '20', '50', '80'], random)}`;
  if (kind === 'count') return `${oneOf([2, 2, 3, 5, 12], random)} ${oneOf(limits.split(' '), random)}`;
  if (kind === 'weekday' && !limits) return String(between(1, 7, random));
  return kindOf(kind).draw(random);
}

/** How often a sentence comes back with other numbers. Each of them has a sound file. */
const VERSIONS = 8;
const versions = (pattern: Pattern): string[] =>
  fixedSet(pattern.id, VERSIONS, (random) => `${pattern.id}:${gapsOf(pattern.zh).map(([kind, limits]) => draw(kind, limits, random)).join('|')}`);
/** Every sentence that can come up, as ids for `readSentence`. */
export const allSentences = (): string[] => PATTERNS.flatMap(versions);

/** One of the versions of each sentence whose words are taught by this week of the plan. */
export const sentencesFor = (unit: number, random: Random): string[] => PATTERNS.filter((p) => p.unit <= unit).map((p) => oneOf(versions(p), random));
/** The numbers, times and dates in a sentence, with their kinds. Empty if the pattern is gone. */
export function gapValues(itemId: string): [kind: string, value: string][] {
  const at = itemId.indexOf(':');
  const pattern = PATTERNS.find((p) => p.id === itemId.slice(0, at));
  const values = itemId.slice(at + 1).split('|');
  return pattern ? gapsOf(pattern.zh).map(([kind], i) => [kind, values[i]!]) : [];
}

/** What a value looks like in English and in Chinese. */
function read(kind: string, value: string): Ways & { text: string } {
  if (kind === 'yuan') return { ...priceWays(Number(value), 0), text: `${value} yuan` };
  if (kind === 'n99') return { ...amountWays(Number(value)), text: value };
  return kindOf(kind).read(value);
}

/** Numbers up to 99 stay whole. Bigger ones are cut at 百, 千 and 万. */
const TOKENS = /星期|早上|上午|中午|下午|晚上|凌晨|学生|孩子|咖啡|[一三]刻|[零一二三四五六七八九十两百千万]+|./gu;
const PLACES = /零?[一二三四五六七八九两]?[十百千万]|零?[一二三四五六七八九]/gu;

function cut({ hanzi, pinyin }: Answer): Answer[] {
  const { syllables } = splitPinyin(pinyin, hanzi);
  let at = 0;
  return hanzi
    .match(TOKENS)!
    .flatMap((t) => (/[百千万]/.test(t) && t.length > 1 ? t.match(PLACES)! : [t]))
    .map((t) => {
      const mine = syllables.slice(at, at + t.length);
      at += t.length;
      // As in shí’èr: a second syllable that starts with a vowel gets an apostrophe.
      return { hanzi: t, pinyin: mine.map((s, i) => (i && /^[aeo]/.test(s.letters) ? '’' : '') + markSyllable(s.letters, s.tone)).join('') };
    });
}

const word = (token: string): Answer => {
  const [hanzi, pinyin] = token.split('/') as [string, string?];
  return { hanzi, pinyin: (pinyin ?? '').replace('|', ' ') };
};

/** Tiles that do not belong, but that are easy to mix up with the right ones. */
function strays(tiles: Answer[], accepted: Set<string>, random: Random): Answer[] {
  const has = (hanzi: string) => tiles.some((t) => t.hanzi === hanzi);
  const never = (hanzi: string) => ![...accepted].some((a) => a.includes(hanzi));
  const out: Answer[] = [];
  if (has('两')) out.push({ hanzi: '二', pinyin: 'èr' });
  else if (has('二')) out.push({ hanzi: '两', pinyin: 'liǎng' });
  const parts = [['早上', 'zǎoshang'], ['中午', 'zhōngwǔ'], ['下午', 'xiàwǔ'], ['晚上', 'wǎnshang']] as const;
  if (parts.some(([p]) => has(p)) || has('上午')) {
    const [hanzi, pinyin] = oneOf(parts.filter(([p]) => never(p)), random);
    out.push({ hanzi, pinyin });
  }
  if (!out.length) {
    const extra = ([['是', 'shì'], ['在', 'zài'], ['点', 'diǎn'], ['个', 'ge']] as const).filter(([x]) => never(x) && !has(x));
    const [hanzi, pinyin] = oneOf(extra, random);
    out.push({ hanzi, pinyin });
  }
  return out;
}

const TIME_KINDS = ['part', 'weekday', 'monthDay', 'dateTime'];

/** Rebuilds the sentence behind an id such as b4:3|18:30. Null if the pattern is gone. */
export function readSentence(itemId: string, random: Random = Math.random): Sentence | null {
  const at = itemId.indexOf(':');
  const pattern = PATTERNS.find((p) => p.id === itemId.slice(0, at));
  if (!pattern) return null;
  const values = itemId.slice(at + 1).split('|');
  const gaps = gapsOf(pattern.zh).map(([kind], i) => read(kind, values[i]!));
  let n = 0;
  // A time that ends in a.m. already has the full stop.
  const english = pattern.en.replace(GAP, () => gaps[n++]!.text).replace(/\.\.$/, '.');
  n = 0;
  // Gaps can hold spaces, so they become numbers before the words are split.
  const usual = pattern.zh.replace(GAP, () => `{${++n}}`).split(' ');
  const gapAt = (token: string) => (token.startsWith('{') ? gaps[Number(token[1]) - 1]! : null);
  const orders = [usual, ...(pattern.or ?? []).map((o) => o.split(' '))];
  // The other orders give the pinyin only for words that the usual one does not have.
  const known = new Map(orders.flat().filter((t) => t.includes('/')).map((t) => [word(t).hanzi, word(t)]));
  const whole = (tokens: string[]): Answer => written(tokens.flatMap((t) => gapAt(t)?.answers[0] ?? known.get(word(t).hanzi)!), pattern.en);
  const accepted = new Set(
    orders.flatMap((tokens) =>
      tokens.reduce<string[]>((texts, t) => {
        const gap = gapAt(t);
        const ways = gap ? [...gap.answers, ...gap.also].map((a) => a.hanzi) : [word(t).hanzi];
        return texts.flatMap((text) => ways.map((w) => text + w));
      }, ['']),
    ),
  );
  const needed = usual.flatMap((t) => (gapAt(t) ? cut(gapAt(t)!.answers[0]!) : [word(t)]));
  // A word that only another order uses, such as 是 in 今天是…, is there too.
  const optional = orders.slice(1).flat().filter((t) => t.includes('/')).map(word);
  return {
    english,
    tiles: shuffle([...needed, ...optional, ...strays([...needed, ...optional], accepted, random)], random),
    orders: orders.map(whole),
    accepted,
    why: pattern.why
      ?? (gapsOf(pattern.zh).some(([kind]) => TIME_KINDS.includes(kind))
        ? 'The time comes before the verb, and it goes from big to small: day, part of the day, clock.'
        : 'The number comes first, then the measure word or 块, then the thing.'),
  };
}

export const SENTENCE_PROGRESS = drillProgressId({ id: 'build' });

/** Random sentences with words that the learner knows, most of them from this week. None if there are no such sentences yet. */
export function buildSentences(state: State, count: number, today: string, random: Random): Pick[] {
  const { plan } = state;
  const now = plan && phase(plan, today) !== 'warmup' ? plan.unit + 1 : 0;
  let open = PATTERNS.filter((p) => p.unit <= now);
  const picks: Pick[] = [];
  let left: Pattern[] = [];
  while (open.length && picks.length < count) {
    if (!left.length) left = open;
    const [pattern] = pickWeighted(left, (p) => (p.unit === now ? 4 : p.unit === now - 1 ? 2 : 1), 1, random);
    left = left.filter((p) => p !== pattern);
    const itemId = shuffle(versions(pattern!), random).find((id) => canRead(state, readSentence(id)!.orders[0]!.hanzi));
    if (itemId) picks.push({ mode: 'build', itemId });
    else open = open.filter((p) => p !== pattern);
  }
  return picks;
}

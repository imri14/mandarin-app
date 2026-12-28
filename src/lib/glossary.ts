import soundLessons from '../data/phonics.json';
import { starterLessons } from './content';
import { numberWays, readNumber } from './numerals';
import { parseLine, type ParsedWord } from './parseVocab';
import { hanOnly, hasHan, pinyinKey, readPinyin, splitPinyin } from './pinyin';
import { readLine, UNITS } from './plan';
import type { State, Word } from './types';
import { showMeanings } from './words';

/** One way to read a word, and what it means then. */
export interface Meaning {
  pinyin: string;
  english: string;
}

/** Names in the conversations. Nobody has to learn them. */
const PEOPLE: Record<string, string> = { 小美: 'Xiǎoměi', 小明: 'Xiǎomíng', 大卫: 'Dàwèi', 安娜: 'Ānnà' };
const CITIES: Record<string, Meaning> = {
  上海: { pinyin: 'Shànghǎi', english: 'Shanghai' },
  北京: { pinyin: 'Běijīng', english: 'Beijing' },
  西安: { pinyin: 'Xī’ān', english: 'Xi’an, a city' },
};
export const NAMES = Object.keys(PEOPLE);

const DAYS = [['一', 'yī', 'Monday'], ['二', '’èr', 'Tuesday'], ['三', 'sān', 'Wednesday'], ['四', 'sì', 'Thursday'], ['五', 'wǔ', 'Friday'], ['六', 'liù', 'Saturday']] as const;
/** Words in sentences that are on no list, because nobody has to learn them. */
const EXTRA: Record<string, Meaning> = {
  ...Object.fromEntries(Object.entries(PEOPLE).map(([hanzi, pinyin]) => [hanzi, { pinyin, english: 'a name' }])),
  ...Object.fromEntries(DAYS.flatMap(([day, pinyin, english]) => [[`周${day}`, { pinyin: `zhōu${pinyin}`, english }], [`礼拜${day}`, { pinyin: `lǐbài${pinyin}`, english }]])),
  周日: { pinyin: 'zhōurì', english: 'Sunday' },
  礼拜天: { pinyin: 'lǐbàitiān', english: 'Sunday' },
  蛋糕: { pinyin: 'dàngāo', english: 'cake' },
  ...CITIES,
  周: { pinyin: 'zhōu', english: 'week' },
  礼拜: { pinyin: 'lǐbài', english: 'week' },
  凌晨: { pinyin: 'língchén', english: 'after midnight' },
  刻: { pinyin: 'kè', english: 'a quarter of an hour' },
  毛: { pinyin: 'máo', english: 'a tenth of a yuan' },
  幺: { pinyin: 'yāo', english: 'one, in phone and room numbers' },
  点儿: { pinyin: 'diǎnr', english: 'a little' },
  面条: { pinyin: 'miàntiáo', english: 'noodles' },
  可: { pinyin: 'kě', english: 'can (short for 可以)' },
  休: { pinyin: 'xiū', english: 'to rest (short for 休息)' },
  // Characters of the sound lessons, and their parts.
  码: { pinyin: 'mǎ', english: 'number, as in 号码' },
  访: { pinyin: 'fǎng', english: 'to visit' },
  晴: { pinyin: 'qíng', english: 'sunny' },
  抱: { pinyin: 'bào', english: 'to hug' },
  巴: { pinyin: 'bā', english: 'part of 爸 and 吧, for the sound' },
  父: { pinyin: 'fù', english: 'father' },
  户: { pinyin: 'hù', english: 'door / household' },
  足: { pinyin: 'zú', english: 'foot' },
  日: { pinyin: 'rì', english: 'sun / day' },
};

/** Every word that the app teaches, now or in a later week. */
const LISTED = (() => {
  const all = new Map<string, Meaning[]>(Object.entries(EXTRA).map(([hanzi, meaning]) => [hanzi, [meaning]]));
  const lines = UNITS.flatMap((u) => [...(u.small ?? []), ...(u.words ?? []), ...(u.phrases ?? []), ...(u.more ?? []), ...(u.later ?? [])]).map((l) => parseLine(l) as ParsedWord);
  for (const { hanzi, pinyin, english } of [...starterLessons.flatMap((l) => l.words), ...lines]) {
    const before = all.get(hanzi) ?? [];
    if (!before.some((m) => pinyinKey(m.pinyin, hanzi) === pinyinKey(pinyin, hanzi))) all.set(hanzi, [...before, { pinyin, english }]);
  }
  for (const { hanzi, pinyin, english } of soundLessons.flatMap((l) => l.cards.flatMap((c) => ('words' in c && c.words) || [])).map(readLine)) {
    if (!all.has(hanzi)) all.set(hanzi, [{ pinyin, english }]);
  }
  return all;
})();
const LONGEST = Math.max(...[...LISTED.keys()].map((hanzi) => hanzi.length));
/** Such as 四千四百三十万九千零九十. */
const LONGEST_NUMBER = 20;
const NUMERALS = /^[零〇一二两三四五六七八九十百千万]+$/;

/** A number of two or more characters. Null for digits one by one, as in a year. */
function numberIn(text: string): Meaning | null {
  const n = text.length > 1 && NUMERALS.test(text) ? readNumber(text) : null;
  if (!n || n > 99_999_999) return null;
  const { answers, also } = numberWays(n);
  const same = [...answers, ...also].find((a) => a.hanzi === text);
  return same ? { pinyin: same.pinyin, english: n.toLocaleString('en-US') } : null;
}

/** What a word means. Two words can have the same characters, such as 只. Empty if it is on no list. */
export function meaningsOf(state: State, hanzi: string): Meaning[] {
  const own = state.words.filter((w) => w.hanzi === hanzi).map((w) => ({ pinyin: w.pinyin, english: showMeanings(w) }));
  const others = (LISTED.get(hanzi) ?? []).filter((m) => !own.some((w) => pinyinKey(w.pinyin, hanzi) === pinyinKey(m.pinyin, hanzi)));
  if (own.length || others.length) return [...own, ...others];
  const number = numberIn(hanzi);
  return number ? [number] : [];
}

/** A part of a text: a word, or something between words. */
export interface Piece {
  text: string;
  isWord: boolean;
}
/** A text in words, as few of them as possible. All pieces together are the text. A number is one word. */
export function cut(state: State, text: string): Piece[] {
  const own = new Set(state.words.map((w) => w.hanzi));
  const longest = Math.max(LONGEST, LONGEST_NUMBER, ...[...own].map((hanzi) => hanzi.length));
  const isWord = (part: string) => own.has(part) || LISTED.has(part) || !!numberIn(part);
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= text.length; end++) {
    // A character that belongs to no word costs more than any number of words.
    let last = { cost: best[end - 1]!.cost + (hasHan(text[end - 1]!) ? 1000 : 0), from: end - 1 };
    for (let from = Math.max(0, end - longest); from < end; from++) {
      const cost = best[from]!.cost + 1;
      if (cost < last.cost && isWord(text.slice(from, end))) last = { cost, from };
    }
    best.push(last);
  }
  const pieces: Piece[] = [];
  for (let end = text.length; end; end = best[end]!.from) {
    const part = text.slice(best[end]!.from, end);
    const next = pieces[0];
    if (isWord(part)) pieces.unshift({ text: part, isWord: true });
    else if (next && !next.isWord) next.text = part + next.text;
    else pieces.unshift({ text: part, isWord: false });
  }
  return pieces;
}

/** A part of a line in pinyin, with the characters of its word. Between words there are none. */
export interface PinyinPiece {
  text: string;
  word?: string;
}
/** The pinyin of a text in the same words as its characters. Null if the two do not fit together. */
export function cutPinyin(state: State, hanzi: string, pinyin: string): PinyinPiece[] | null {
  const sizes = splitPinyin(pinyin, hanzi).syllables.map((s) => s.letters.length);
  // In 点儿 the 儿 is only the last letter of diǎnr.
  const together = sizes.length < hanOnly(hanzi).length;
  const sounds = (text: string) => hanOnly(together ? text.replace(/(?<=\p{Script=Han})儿/gu, '') : text).length;
  if (sizes.length !== sounds(hanzi)) return null;
  const text = pinyin.normalize('NFC');
  /** Where each letter stands in the text. */
  const letters = [...text].flatMap((c, i) => (readPinyin(c).letters ? [i] : []));
  if (letters.length !== sizes.reduce((a, b) => a + b, 0)) return null;
  const pieces: PinyinPiece[] = [];
  let at = 0;
  let letter = 0;
  let before = '';
  for (const { text: characters, isWord } of cut(state, hanzi)) {
    // 儿 may come after another word.
    const count = sounds(before + characters) - sounds(before);
    before += characters;
    const size = sizes.splice(0, count).reduce((a, b) => a + b, 0);
    if (!size) continue;
    const from = letters[letter]!;
    const to = letters[(letter += size) - 1]! + 1;
    if (!isWord) continue;
    if (from > at) pieces.push({ text: text.slice(at, from) });
    pieces.push({ text: text.slice(from, to), word: characters });
    at = to;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}

/** Right again after a day or more. Before that, a word in a sentence may be a riddle. */
const isUnderstood = (state: State, word: Word): boolean => (state.progress[word.id]?.box ?? 0) >= 2;
/** Who knows both words knows these. */
const PAIRS: Record<string, string[]> = { 喝水: ['喝', '水'], 看书: ['看', '书'], 看电影: ['看', '电影'], 听音乐: ['听', '音乐'] };

/**
 * The learner knows every word of this text, the small ones too. `except` is the word that it is an example of.
 * Names need not be known, and numbers are practised on their own.
 */
export function canRead(state: State, text: string, except = ''): boolean {
  const known = new Set([except, ...NAMES, ...Object.keys(CITIES), ...state.words.filter((w) => isUnderstood(state, w)).map((w) => w.hanzi)]);
  const isKnown = (word: string): boolean => known.has(word) || NUMERALS.test(word) || !!PAIRS[word]?.every(isKnown);
  return cut(state, text).every((p) => (p.isWord ? isKnown(p.text) : !hasHan(p.text)));
}

/** Every word of this text is on the learner's list, known or not. */
export function isListed(state: State, text: string): boolean {
  const own = new Set([...NAMES, ...Object.keys(CITIES), ...state.words.map((w) => w.hanzi)]);
  return cut(state, text).every((p) => (p.isWord ? own.has(p.text) || NUMERALS.test(p.text) : !hasHan(p.text)));
}

/** Someone who looks a word up does not know it well. So it is asked again soon, or taught first if it is new. */
export function lookedUp(state: State, hanzi: string, today: string): void {
  for (const word of state.words) {
    if (word.hanzi !== hanzi || word.later) continue;
    const progress = state.progress[word.id];
    if (!progress) word.wanted = true;
    else if (progress.dueDate > today) progress.dueDate = today;
  }
}

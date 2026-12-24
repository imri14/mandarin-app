import { LONGEST_SYLLABLE, SYLLABLES } from './syllables';

/** 1 to 4, or 0 for the neutral tone. */
export type Tone = 0 | 1 | 2 | 3 | 4;

/** Letters only, with ü written as "v", plus each tone and the letter it was typed on. */
export interface Typed {
  letters: string;
  tones: { at: number; tone: Tone }[];
}

export interface Syllable {
  letters: string;
  tone: Tone;
}

export interface SyllableCheck {
  /** The correct syllable, with its tone mark. */
  want: string;
  /** What was typed for it. Empty if it was left out. */
  got: string;
  status: 'ok' | 'spelling' | 'tone' | 'missing-tone';
}

export interface PinyinResult {
  verdict: 'correct' | 'tone' | 'spelling';
  tonesTyped: boolean;
  /** Correct, but typed the way it is said (ní hǎo for nǐ hǎo), or with a tone from the dictionary (yīxiē for yìxiē). */
  form?: 'spoken' | 'dictionary';
  syllables: SyllableCheck[];
  distance: number;
}

const MARK_TO_TONE: Record<string, Tone> = {
  '\u0304': 1, // macron ā
  '\u0301': 2, // acute á
  '\u030c': 3, // caron ǎ
  '\u0306': 3, // breve ă, a common stand-in for the caron
  '\u0300': 4, // grave à
};
const TONE_TO_MARK = ['', '\u0304', '\u0301', '\u030c', '\u0300'] as const;
const HAN = /\p{Script=Han}/u;

export const hanOnly = (text: string): string => [...text].filter((c) => HAN.test(c)).join('');
export const hasHan = (text: string): boolean => HAN.test(text);

/** Reads marks (hǎo), numbers (hao3) or neither, and ignores case, spaces and punctuation. */
export function readPinyin(input: string): Typed {
  const chars = [...input.toLowerCase().replace(/u:/g, 'ü').normalize('NFD')];
  const letters: string[] = [];
  const tones: Typed['tones'] = [];
  for (const c of chars) {
    const last = letters.length - 1;
    if (c >= 'a' && c <= 'z') letters.push(c);
    else if (c === '\u0308' && letters[last] === 'u') letters[last] = 'v';
    else if (c in MARK_TO_TONE && last >= 0) tones.push({ at: last, tone: MARK_TO_TONE[c]! });
    else if (c >= '0' && c <= '5' && last >= 0) tones.push({ at: last, tone: (Number(c) % 5) as Tone });
  }
  // After j, q, x and y the dots are not written: jü is ju.
  for (let i = 1; i < letters.length; i++) {
    if (letters[i] === 'v' && 'jqxy'.includes(letters[i - 1]!)) letters[i] = 'u';
  }
  return { letters: letters.join(''), tones };
}

/** Puts a tone mark on the correct vowel of one plain syllable. */
export function markSyllable(letters: string, tone: Tone): string {
  let at = letters.search(/[ae]/);
  if (at < 0) at = letters.indexOf('ou');
  if (at < 0) at = Math.max(...[...'iouv'].map((v) => letters.lastIndexOf(v)));
  const show = (s: string) => s.replace(/v/g, 'ü');
  if (at < 0) return show(letters);
  const marked = show(letters.slice(0, at + 1)) + TONE_TO_MARK[tone] + show(letters.slice(at + 1));
  return marked.normalize('NFC');
}

/** By the spelling rules, a later syllable that starts with a, o or e needs an apostrophe before it. */
const awkward = (s: Syllable[]) => s.slice(1).filter((x) => /^[aoe]/.test(x.letters)).length;

function splitChunk(chunk: Typed): Syllable[][] {
  const { letters, tones } = chunk;
  const found: Syllable[][] = [];
  const walk = (from: number, sofar: Syllable[]) => {
    if (from === letters.length) {
      found.push(sofar);
      return;
    }
    for (let to = Math.min(letters.length, from + LONGEST_SYLLABLE); to > from; to--) {
      const part = letters.slice(from, to);
      if (!SYLLABLES.has(part) || (part === 'r' && to !== letters.length)) continue;
      const inside = tones.filter((t) => t.at >= from && t.at < to);
      if (inside.length > 1) continue;
      walk(to, [...sofar, { letters: part, tone: inside[0]?.tone ?? 0 }]);
    }
  };
  walk(0, []);
  return found.sort((a, b) => awkward(a) - awkward(b) || a.length - b.length);
}

/** Splits correct pinyin into syllables. `valid` is false if some part is not standard pinyin. */
export function splitPinyin(pinyin: string, hanzi = ''): { syllables: Syllable[]; valid: boolean } {
  let valid = true;
  const options = pinyin
    .split(/[^\p{L}\p{M}\d:]+/u)
    .map(readPinyin)
    .filter((c) => c.letters)
    .map((c) => {
      const splits = splitChunk(c);
      if (splits.length) return splits.filter((s) => awkward(s) === awkward(splits[0]!));
      valid = false;
      return [[{ letters: c.letters, tone: c.tones[0]?.tone ?? 0 }]];
    });
  const best = options.map((o) => o[0]!);
  const target = hanOnly(hanzi).length;
  if (target && options.length === 1) {
    const exact = options[0]!.find((s) => s.length === target);
    if (exact) return { syllables: exact, valid };
  }
  // Several chunks: adjust one chunk at a time until the syllable count matches the characters.
  if (target) {
    for (let i = 0; i < options.length; i++) {
      const total = best.reduce((n, s) => n + s.length, 0);
      if (total === target) break;
      const fit = options[i]!.find((s) => total - best[i]!.length + s.length === target);
      if (fit) best[i] = fit;
    }
  }
  return { syllables: best.flat(), valid };
}

export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  let before: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Two swapped neighbours count as one slip.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      next.push(d);
    }
    before = row;
    row = next;
  }
  return row[b.length]!;
}

/** Cuts wrongly spelled letters into one piece per correct syllable, as closely as possible. */
function align(typed: string, want: Syllable[]): string[] {
  const n = typed.length;
  let costs = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : Infinity));
  const cuts: number[][] = [];
  for (const syllable of want) {
    const next = new Array<number>(n + 1).fill(Infinity);
    const cut = new Array<number>(n + 1).fill(0);
    for (let to = 0; to <= n; to++) {
      for (let from = 0; from <= to; from++) {
        if (costs[from] === Infinity) continue;
        const piece = typed.slice(from, to);
        // The small extra costs prefer pieces that are the right syllable, and then those that are a real one.
        const cost = costs[from]! + editDistance(piece, syllable.letters) + (piece === syllable.letters ? 0 : 0.5) + (SYLLABLES.has(piece) ? 0 : 0.1);
        if (cost < next[to]!) {
          next[to] = cost;
          cut[to] = from;
        }
      }
    }
    costs = next;
    cuts.push(cut);
  }
  const pieces: string[] = [];
  let end = n;
  for (let k = want.length - 1; k >= 0; k--) {
    const from = cuts[k]![end]!;
    pieces.unshift(typed.slice(from, end));
    end = from;
  }
  return pieces;
}

/** Words whose second syllable is commonly written both with and without a tone. */
const TWO_WAYS: Record<string, Tone> = { 喜欢: 1, 晚上: 4, 早上: 4, 休息: 1 };
/** Characters that change their tone in context, with the tone they have in the dictionary. */
const CHANGING: Record<string, Tone> = { 一: 1, 不: 4, 个: 4 };
const dictionaryTone = (chars: string[], i: number): Tone | undefined =>
  CHANGING[chars[i]!] ?? TWO_WAYS[`${chars[i - 1] ?? ''}${chars[i]}`];

/** The tones accepted for each syllable: the stored one, plus how it is said in context. */
function acceptedTones(want: Syllable[], hanzi: string): Set<Tone>[] {
  const chars = [...hanOnly(hanzi)];
  const known = chars.length === want.length;
  return want.map(({ tone }, i) => {
    const ok = new Set<Tone>([tone]);
    const next = want[i + 1];
    if (tone === 3 && next?.tone === 3) ok.add(2);
    if (!known) return ok;
    const nextTone = chars[i + 1] === '个' ? 4 : next?.tone;
    const own = dictionaryTone(chars, i);
    if (own === undefined) return ok;
    ok.add(own);
    if (chars[i] === '一') {
      if (nextTone !== undefined) ok.add(nextTone === 4 ? 2 : 4);
    } else if (chars[i] === '不') {
      if (nextTone === 4) ok.add(2);
    } else {
      ok.add(0);
    }
    return ok;
  });
}

export interface CheckOptions {
  /** The characters. They allow spoken tones such as yí ge for 一个. */
  hanzi?: string;
  /** For the tone sandhi quiz: every tone must be typed, and only the exact tones count. */
  exactTones?: boolean;
}

/** Compares spelling first and tones second, so the result says which one went wrong. */
export function checkPinyin(input: string, answer: string, options: CheckOptions = {}): PinyinResult {
  const typed = readPinyin(input);
  const want = splitPinyin(answer, options.hanzi).syllables;
  const wantLetters = want.map((s) => s.letters).join('');
  const marked = want.map((s) => markSyllable(s.letters, s.tone));
  const tonesTyped = typed.tones.length > 0;

  if (typed.letters !== wantLetters) {
    const pieces = align(typed.letters, want);
    return {
      verdict: 'spelling',
      tonesTyped,
      distance: editDistance(typed.letters, wantLetters),
      syllables: want.map((s, i) => ({
        want: marked[i]!,
        got: pieces[i]!.replace(/v/g, 'ü'),
        status: pieces[i] === s.letters ? 'ok' : 'spelling',
      })),
    };
  }

  const accepted = options.exactTones ? want.map((s) => new Set([s.tone])) : acceptedTones(want, options.hanzi ?? '');
  const chars = [...hanOnly(options.hanzi ?? '')];
  let start = 0;
  let form: PinyinResult['form'];
  const syllables = want.map((s, i): SyllableCheck => {
    // A tone typed after the r of nǎr (nar3) belongs to nǎ.
    const end = start + s.letters.length + (want[i + 1]?.letters === 'r' ? 1 : 0);
    const tone = typed.tones.filter((t) => t.at >= start && t.at < end).at(-1)?.tone;
    start = end;
    if (tone === undefined) {
      const missing = options.exactTones && s.tone !== 0;
      return { want: marked[i]!, got: markSyllable(s.letters, 0), status: missing ? 'missing-tone' : 'ok' };
    }
    const fine = accepted[i]!.has(tone);
    if (fine && tone !== s.tone) form = chars.length === want.length && tone === dictionaryTone(chars, i) ? (form ?? 'dictionary') : 'spoken';
    return { want: marked[i]!, got: markSyllable(s.letters, tone), status: fine ? 'ok' : 'tone' };
  });
  const verdict = syllables.every((s) => s.status === 'ok') ? 'correct' : 'tone';
  return { verdict, tonesTyped, syllables, distance: 0, ...(form && verdict === 'correct' ? { form } : {}) };
}

/** Checks against several accepted answers and keeps the closest. */
export function checkAnyPinyin(
  input: string,
  answers: { pinyin: string; hanzi?: string }[],
  exactTones = false,
): PinyinResult & { index: number } {
  const rank = { correct: 0, tone: 1, spelling: 2 };
  return answers
    .map((a, index) => ({ ...checkPinyin(input, a.pinyin, { hanzi: a.hanzi, exactTones }), index }))
    .sort((a, b) => rank[a.verdict] - rank[b.verdict] || a.distance - b.distance)[0]!;
}

/** Whether a text in pinyin has this word in it, syllable by syllable. Tones only matter where they were typed. */
export function hasWord(text: string, word: { hanzi: string; pinyin: string }): boolean {
  const want = splitPinyin(word.pinyin, word.hanzi).syllables;
  const typed = splitPinyin(text).syllables;
  return typed.some((_, at) => want.every((w, i) => {
    const t = typed[at + i];
    return t?.letters === w.letters && (!t.tone || !w.tone || t.tone === w.tone);
  }));
}

/** A comparison key that keeps tones, so dōngxī and dōngxi stay different words. */
export function pinyinKey(pinyin: string, hanzi = ''): string {
  return splitPinyin(pinyin, hanzi)
    .syllables.map((s) => s.letters + s.tone)
    .join('');
}

/** Sets the tone of the syllable just before the cursor. Used by the tone buttons and typed numbers. */
export function toneBefore(text: string, tone: Tone): string {
  return setTone(text, tone) ?? text;
}

function setTone(text: string, tone: Tone): string | null {
  const run = /[\p{L}\p{M}:]+$/u.exec(text)?.[0];
  if (!run || hasHan(run)) return null;
  // Work in whole typed letters so that an existing mark is replaced, not doubled.
  const units = run.replace(/u:/gi, 'ü').normalize('NFC').match(/\P{M}\p{M}*/gu) ?? [];
  // A whole syllable first. If there is none, one with an r added, as in nǎr.
  for (const ending of ['', 'r']) {
    for (let size = Math.min(LONGEST_SYLLABLE + ending.length, units.length); size > ending.length; size--) {
      const tail = units.slice(-size).join('');
      const { letters } = readPinyin(tail);
      const syllable = letters.slice(0, letters.length - ending.length);
      if (!letters.endsWith(ending) || !SYLLABLES.has(syllable) || syllable === 'r') continue;
      const capital = tail[0] !== tail[0]!.toLowerCase();
      let marked = markSyllable(syllable, tone) + ending;
      if (capital) marked = marked[0]!.toUpperCase() + marked.slice(1);
      return text.slice(0, text.length - run.length) + units.slice(0, -size).join('') + marked;
    }
  }
  return null;
}

/** Turns hao3 into hǎo. Digits that do not follow a syllable are left alone. */
export function numbersToMarks(text: string): string {
  let out = '';
  for (const c of text) {
    const marked = c >= '0' && c <= '5' ? setTone(out, (Number(c) % 5) as Tone) : null;
    out = marked ?? out + c;
  }
  return out;
}

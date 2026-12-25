/** What the reader says about one line: for each place from left to right, how likely each character is. */
export interface Reading {
  /** One row of `characters.length + 1` numbers for each place. The first number is for no character at all. */
  odds: Float32Array;
  places: number;
}
/** One character that was read. */
export interface Glyph {
  char: string;
  sure: number;
  /** Its place in the line, from 0 to 1. */
  at: number;
}
/** What a line says, and how likely some other character is at one of its places. */
export interface Line {
  glyphs: Glyph[];
  odds: (char: string, at: number) => number;
}

/** What each place says, without the doubles: the same character twice in a row is one. */
export function readLine({ odds, places }: Reading, characters: string[]): Line {
  const size = characters.length + 1;
  const glyphs: Glyph[] = [];
  let last = 0;
  for (let place = 0; place < places; place++) {
    const row = odds.subarray(place * size, (place + 1) * size);
    let best = 0;
    for (let i = 1; i < size; i++) if (row[i]! > row[best]!) best = i;
    if (best && best === last) glyphs.at(-1)!.sure = Math.max(glyphs.at(-1)!.sure, row[best]!);
    else if (best) glyphs.push({ char: characters[best - 1]!, sure: row[best]!, at: (place + 0.5) / places });
    last = best;
  }
  /** The reader may see it a little to the left or to the right. */
  const NEAR = 2;
  return {
    glyphs,
    odds(char, at) {
      const column = characters.indexOf(char) + 1;
      const middle = Math.floor(at * places);
      let most = 0;
      for (let place = Math.max(0, middle - NEAR); column && place <= Math.min(places - 1, middle + NEAR); place++) most = Math.max(most, odds[place * size + column]!);
      return most;
    },
  };
}

/** Signs that look like a character when they are written by hand. */
const LIKE: Record<string, string> = { 一: '-_~', 二: '=', 十: '+t', 口: '0Oo', 人: '^', 了: '3', 个: '^', 小: '', 八: '', 丁: 'T', 下: 'T', 工: 'I', 七: 't', 儿: '', 千: '', 不: '' };
export const isLike = (wanted: string, read: string): boolean => wanted === read || !!LIKE[wanted]?.includes(read);

/** Where a word is in a line. Each of its characters has the one that was read in its place, or none. */
interface Place {
  cost: number;
  hits: number;
  glyphs: (number | null)[];
}

/** Finds the word anywhere in the line, with as few differences as possible. */
export function locate(word: string[], line: Glyph[]): Place {
  type Cell = Place;
  /** A character that was read, but is not in the word, such as half of one. */
  const EXTRA = 0.6;
  let row: Cell[] = Array.from({ length: line.length + 1 }, () => ({ cost: 0, hits: 0, glyphs: [] }));
  for (const wanted of word) {
    const next: Cell[] = [{ cost: row[0]!.cost + 1, hits: 0, glyphs: [...row[0]!.glyphs, null] }];
    line.forEach((glyph, i) => {
      const same = isLike(wanted, glyph.char);
      const [before, above, left] = [row[i]!, row[i + 1]!, next[i]!];
      const ways: Cell[] = [
        { cost: before.cost + (same ? 0 : 0.9), hits: before.hits + (same ? 1 : 0), glyphs: [...before.glyphs, i] },
        { cost: above.cost + 1, hits: above.hits, glyphs: [...above.glyphs, null] },
        { cost: left.cost + EXTRA, hits: left.hits, glyphs: left.glyphs },
      ];
      next.push(ways.reduce((a, b) => (b.cost < a.cost ? b : a)));
    });
    row = next;
  }
  return row.reduce((a, b) => (b.cost < a.cost ? b : a));
}

/** The line of a word, and the characters of that line that belong to it. */
export interface Match {
  line: number;
  glyphs: (number | null)[];
}

/**
 * Which line has which word. The surest ones come first, and a word of which nothing was read gets the line between
 * those of its neighbours, because the words are written in the order of the list. Null for a word that is not there.
 */
export function matchWords(words: string[], lines: Glyph[][]): (Match | null)[] {
  const matches: (Match | null)[] = words.map(() => null);
  const used = lines.map(() => new Set<number>());
  const all = words.flatMap((word, w) => lines.map((line, l) => ({ w, l, size: [...word].length, place: locate([...word], line) })));
  const worth = ({ w, l, size, place }: (typeof all)[number]): number =>
    place.hits / size
    // A line with only this word is better than a part of a longer one, and one in the right place better than another.
    - 0.1 * Math.min(1, (lines[l]!.length - size) / 4)
    - 0.05 * Math.abs(w / words.length - l / Math.max(1, lines.length))
    + 0.05 * (place.glyphs.reduce<number>((sum, g) => sum + (g === null ? 0 : lines[l]![g]!.sure), 0) / size);
  for (const { w, l, size, place } of all.filter(({ place }) => place.hits).sort((a, b) => worth(b) - worth(a))) {
    const mine = place.glyphs.filter((g) => g !== null);
    // One of three is a coincidence.
    if (matches[w] || place.hits / size < 0.4 || mine.some((g) => used[l]!.has(g))) continue;
    matches[w] = { line: l, glyphs: place.glyphs };
    mine.forEach((g) => used[l]!.add(g));
  }
  for (let from = 0; from < words.length; from++) {
    if (matches[from]) continue;
    let to = from;
    while (to < words.length && !matches[to]) to++;
    const [above, below] = [matches[from - 1]?.line ?? -1, matches[to]?.line ?? lines.length];
    const free = lines.map((_, l) => l).filter((l) => l > above && l < below && !used[l]!.size && lines[l]!.length);
    if (free.length === to - from) free.forEach((l, i) => (matches[from + i] = { line: l, glyphs: locate([...words[from + i]!], lines[l]!).glyphs }));
    from = to;
  }
  return matches;
}

/**
 * How well a column is cut: the characters of the words that are in their place, where a line counts for only one word.
 * Of two that are equal, the one that was read more surely is better.
 */
export function fitOf(words: string[], lines: Glyph[][]): number {
  const best = lines.map(() => 0);
  matchWords(words, lines).forEach((match, w) => {
    if (!match) return;
    const read = match.glyphs.map((g) => (g === null ? null : lines[match.line]![g]!));
    const fit = [...words[w]!].reduce((sum, char, i) => sum + (read[i] && isLike(char, read[i].char) ? 1 + read[i].sure / 100 : 0), 0);
    best[match.line] = Math.max(best[match.line]!, fit);
  });
  return best.reduce((sum, fit) => sum + fit, 0);
}

/** `unsure` is for one that cannot be read well enough to say anything. */
export type Verdict = 'right' | 'wrong' | 'unsure';
export interface CharacterResult {
  char: string;
  verdict: Verdict;
  /** What it looks like, if that is another character. */
  read?: string;
}

/** As sure as this, the reader is believed. */
const BELIEVED = 0.6;
/** With more than this for the right character, a wrong one is only a guess. */
const DOUBT = 0.1;

/** About one character: what was read there, and how likely the right one is. */
export function judge(char: string, glyph: Glyph | null, odds: number): CharacterResult {
  if (glyph && isLike(char, glyph.char)) return { char, verdict: 'right' };
  if (odds >= 0.5) return { char, verdict: 'right' };
  const isChinese = !!glyph && /^\p{Script=Han}$/u.test(glyph.char);
  if (!isChinese || glyph.sure < BELIEVED || odds > DOUBT) return { char, verdict: 'unsure' };
  return { char, verdict: 'wrong', read: glyph.char };
}

/** Read once more, without the rest of its line. It is only wrong if it looks wrong both times. */
export function secondLook(first: CharacterResult, alone: Line): CharacterResult {
  const { char } = first;
  const odds = Math.max(0, ...alone.glyphs.map((g) => (isLike(char, g.char) ? g.sure : alone.odds(char, g.at))));
  if (odds >= 0.8) return { char, verdict: 'right' };
  return odds > DOUBT ? { char, verdict: 'unsure' } : first;
}

/** One wrong character makes the word wrong, and one that cannot be read makes it unsure. */
export const verdictOf = (all: CharacterResult[]): Verdict => (['wrong', 'unsure'] as const).find((v) => all.some((c) => c.verdict === v)) ?? 'right';

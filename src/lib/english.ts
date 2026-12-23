import { editDistance } from './pinyin';

const FILLER = new Set(['to', 'be', 'a', 'an', 'the', 'for', 'of']);
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Different ways to write the same word. */
const SAME = new Map([
  ['elder', 'older'],
  ['film', 'movie'],
  ['films', 'movies'],
  ['mum', 'mom'],
  ...NUMBERS.map((word, n): [string, string] => [String(n), word]),
  ['100', 'hundred'],
  ['1000', 'thousand'],
]);

/** "to have / own (something)" becomes ["to have", "own"]. */
export function splitMeanings(text: string): string[] {
  return text
    .replace(/[(（][^)）]*[)）]/g, ' ')
    .split(/[/;,；，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function words(text: string): string[] {
  const all = text
    .toLowerCase()
    .replace(/[(（][^)）]*[)）]/g, ' ')
    .replace(/['’‘`.]/g, '')
    .replace(/\b(do not|does not|dont|doesnt)\b/g, 'not')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => SAME.get(w) ?? w);
  const useful = all.filter((w) => !FILLER.has(w));
  // "to be" is all filler, and there the "be" is the answer.
  return useful.length ? useful : all.filter((w) => w !== 'to');
}

function sameWord(typed: string, want: string): boolean {
  if (typed === want) return true;
  const [short, long] = typed.length < want.length ? [typed, want] : [want, typed];
  if (short.length >= 3 && (long === `${short}s` || long === `${short}es`)) return true;
  return want.length >= 5 && typed.length >= 4 && editDistance(typed, want) <= 1;
}

/** True if the typed English is close to any one of the meanings. */
export function matchEnglish(input: string, meanings: string[]): boolean {
  const accepted = meanings.flatMap(splitMeanings).map(words).filter((w) => w.length);
  return [input, ...splitMeanings(input)].map(words).some(
    (typed) =>
      typed.length > 0 &&
      accepted.some((want) => want.length === typed.length && want.every((w, i) => sameWord(typed[i]!, w))),
  );
}

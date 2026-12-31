import alikeJson from '../data/alike.json';
import { isFresh } from './progress';
import type { GrammarItem, State, Word } from './types';
import { activeWords } from './words';

/** Words with the same English that are used differently, and when each of them is right. */
export const ALIKE: { english: string; words: Partial<Record<string, string>> }[] = alikeJson;

export interface Difference {
  english: string;
  rows: { word: Word; use: string }[];
}

/**
 * How a word differs from others with the same English. Only those that were met count, because a new word says nothing.
 * `other` is a word that was mixed up with it. Null if there is nothing to tell apart.
 */
export function differenceOf(state: State, word: Word, other?: Word): Difference | null {
  const words = new Map(activeWords(state).filter((w) => w === word || w === other || !isFresh(state.progress[w.id])).map((w) => [w.hanzi, w]));
  const found = ALIKE.filter((group) => group.words[word.hanzi] && (!other || group.words[other.hanzi]))
    .map(({ english, words: uses }) => ({
      english,
      rows: Object.entries(uses).flatMap(([hanzi, use]) => (words.has(hanzi) ? [{ word: words.get(hanzi)!, use: use! }] : [])),
    }))
    .sort((a, b) => b.rows.length - a.rows.length)[0];
  return found && found.rows.length > 1 ? found : null;
}

/** A gap in which only one of such words fits. */
export const isAboutAlike = ({ choices }: GrammarItem): boolean => ALIKE.some(({ words }) => choices.every((c) => words[c.hanzi]));

import { dayRecord } from './plan';
import { shuffle, type Random } from './random';
import { isDue, isFresh, newWords, roomForNew, updateProgress } from './scheduler';
import type { State, Word } from './types';
import { activeWords } from './words';

/** A few words at a time, so that a set is done in two minutes. */
export const SET = 5;
export const MINUTES = 2;
/** So many more than the day has room for, because whoever opens the cards wants more. */
export const ON_TOP = 10;

export interface CardSet {
  words: Word[];
  /** They were never met. Without new ones, the cards go over the last ones again. */
  fresh: boolean;
}

/** The next cards. They come from the same list as the new words of the day, so that a word is never taught twice. */
export function cardsNow(state: State, today: string, random: Random = Math.random): CardSet {
  const words = newWords(state, today, Math.min(SET, roomForNew(state, today, ON_TOP)));
  if (words.length) return { words, fresh: true };
  /** Those of today first, then those that are waiting, then the ones that sit least well. */
  const place = (w: Word) => {
    const { lastSeen, box } = state.progress[w.id]!;
    return (lastSeen === today && box <= 2 ? 0 : isDue(state.progress[w.id], today) ? 10 : 20) + box;
  };
  const seen = shuffle(activeWords(state).filter((w) => !isFresh(state.progress[w.id])), random);
  return { words: seen.sort((a, b) => place(a) - place(b)).slice(0, SET), fresh: false };
}

/** They know what a new word means. That is enough to have met it, and it is asked from now on. It is not enough to count as known. */
export function met(state: State, word: Word, today: string): void {
  if (!isFresh(state.progress[word.id])) return;
  state.progress[word.id] = updateProgress(state.progress[word.id], 'correct', { meaning: true }, null, today, true);
  const day = dayRecord(state, today);
  day.taught = (day.taught ?? 0) + 1;
}

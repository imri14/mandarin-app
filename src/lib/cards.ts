import { addDays } from './dates';
import { dayRecord } from './plan';
import { isDue, isFresh, newWords, roomForNew, updateProgress } from './scheduler';
import type { State, Word } from './types';
import { unsureWords, weakToday } from './weak';
import { levelOf } from './wordCheck';

/** A few words at a time, so that a set is done in two minutes. */
export const SET = 5;
export const MINUTES = 2;
/** So many more than the day has room for, because whoever opens the cards wants more. */
export const ON_TOP = 10;

/** The next new words. They come from the same list as the new words of the day, so that a word is never taught twice. */
export const cardsNow = (state: State, today: string): Word[] => newWords(state, today, Math.min(SET, roomForNew(state, today, ON_TOP)));

/** They know what a new word means. That is enough to have met it, and it is asked from now on. It is not enough to count as known. */
export function met(state: State, word: Word, today: string): void {
  if (!isFresh(state.progress[word.id])) return;
  state.progress[word.id] = updateProgress(state.progress[word.id], 'correct', { meaning: true }, null, today, true);
  const day = dayRecord(state, today);
  day.taught = (day.taught ?? 0) + 1;
}

/** All words that are not known for sure, by what is missing. */
export interface Unsure {
  /** Went wrong lately, the worst first. */
  missed: Word[];
  learning: Word[];
  /** Known by their characters, but never written from memory. */
  almost: Word[];
}
export function unsureNow(state: State, today: string): Unsure {
  const all = new Set(unsureWords(state));
  const missed = weakToday(state, today, Infinity).filter((w) => w.missed && all.has(w.word)).map((w) => w.word);
  const rest = [...all].filter((w) => !missed.includes(w));
  return { missed, learning: rest.filter((w) => !almostKnown(state, w)), almost: rest.filter((w) => almostKnown(state, w)) };
}
/** Its card asks for the word from its English, because that is the part that is missing. */
export const almostKnown = (state: State, word: Word): boolean => levelOf(state.progress[word.id]) === 'known';

/** A word that they knew on its card lets the others go first for so many days. */
const RESTS = 3;
/** The words that are not known for sure and had no card today. */
export const withoutCard = (state: State, today: string): Word[] => unsureWords(state).filter((w) => state.progress[w.id]!.card !== today);

/** The next cards of these words. The ones of today come last, so that every set has other words. */
export function studyNow(state: State, today: string): Word[] {
  const { missed, learning, almost } = unsureNow(state, today);
  const turn = (w: Word): number => {
    const { card } = state.progress[w.id]!;
    if (card === today) return 2;
    return card && card > addDays(today, -RESTS) && !isDue(state.progress[w.id], today) ? 1 : 0;
  };
  const seen = (w: Word) => state.progress[w.id]!.lastSeen;
  const oldest = (words: Word[]) => words.sort((a, b) => seen(a).localeCompare(seen(b)));
  return [...missed, ...oldest(learning), ...oldest(almost)].sort((a, b) => turn(a) - turn(b)).slice(0, SET);
}

/** What they say about a card is not proof, so a word does not move up by it. One that they did not know is asked again today. */
export function studied(state: State, word: Word, known: boolean, today: string): void {
  const progress = state.progress[word.id]!;
  progress.card = today;
  if (!known && progress.dueDate > today) progress.dueDate = today;
}

import { addDays, weekStart } from './dates';
import { dayRecord, weekday } from './plan';
import { shuffle, type Random } from './random';
import type { Outcome, Pick } from './scheduler';
import type { State, Word } from './types';
import { levelOf } from './wordCheck';
import { activeWords } from './words';

/** The weekly check asks at most this many words a day, about 12 minutes. The rest comes on the next day. */
const ROUND = 60;
/** A few more than that are asked in one go, so that no tiny round is left over. */
const STRETCH = 10;
/** Typing a word from its English takes about twelve seconds. */
const WORDS_A_MINUTE = 5;
export const weeklyMinutes = (words: number): number => Math.max(1, Math.round(words / WORDS_A_MINUTE));

/** Each check belongs to a Sunday. One that was missed goes on during the week. */
export const checkDay = (today: string): string => (weekday(today) === 7 ? today : addDays(weekStart(today), -1));

/**
 * The known words that were not written from memory in the week up to that Sunday. The others have proved themselves
 * already. Those that never did come first, and then the ones that were not seen for longest.
 */
export function wordsToProve(state: State, today: string): Word[] {
  const sunday = checkDay(today);
  if (state.plan?.checks?.[sunday]?.done) return [];
  const monday = addDays(sunday, -6);
  const place = (w: Word) => `${state.progress[w.id]!.recalled ? 1 : 0} ${state.progress[w.id]!.lastSeen}`;
  return activeWords(state)
    .filter((w) => levelOf(state.progress[w.id]) === 'known' && (state.progress[w.id]!.checked ?? '') < monday)
    .sort((a, b) => place(a).localeCompare(place(b)));
}

/** How many of them are asked in one day. */
export const weeklySize = (words: number): number => (words <= ROUND + STRETCH ? words : ROUND);

/** All of them from English, because a word that is really in comes to mind without seeing it. */
export const buildWeekly = (state: State, today: string, random: Random = Math.random): Pick[] => {
  const words = wordsToProve(state, today);
  return shuffle(words.slice(0, weeklySize(words.length)), random).map((w): Pick => ({ mode: 'fromEnglish', itemId: w.id }));
};

/**
 * What the first answer in the check does to a word, on top of what every answer does. A word that did not come, or
 * only with help, is not known any more. It has to be written from memory on another day to be known again.
 */
export function settle(state: State, id: string, outcome: Outcome, helped: boolean, today: string): void {
  const p = state.progress[id]!;
  const check = ((state.plan!.checks ??= {})[checkDay(today)] ??= { asked: 0, back: 0 });
  p.checked = today;
  check.asked++;
  const day = dayRecord(state, today);
  day.weekly = (day.weekly ?? 0) + 1;
  if (outcome !== 'wrong' && !helped) return;
  check.back++;
  p.box = outcome === 'wrong' ? 1 : 2;
  p.dueDate = outcome === 'wrong' ? today : addDays(today, 1);
  delete p.recalled;
}
/** Takes back a wrong answer that they counted as right. */
export function unsettle(state: State, today: string): void {
  const check = state.plan!.checks![checkDay(today)]!;
  check.asked--;
  state.days[today]!.weekly!--;
  check.back--;
}

/** The check is over once no word is left. On a Sunday that can be so from the start. */
export function closeCheck(state: State, today: string): void {
  if (wordsToProve(state, today).length) return;
  ((state.plan!.checks ??= {})[checkDay(today)] ??= { asked: 0, back: 0 }).done = true;
}

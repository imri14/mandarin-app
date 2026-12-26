import { addDays } from './dates';
import { dayRecord, weekday } from './plan';
import { isFresh } from './scheduler';
import type { State, Word, Written } from './types';
import { knowsWell, levelOf } from './wordCheck';
import { activeWords } from './words';

/** Words for one page. */
export const PAGE = 6;
/** With fewer than this, it is not worth a photo. */
export const LEAST = 3;
/** Words that went well come back after so many days, longer each time. */
const GAPS = [2, 5, 12, 30, 60] as const;
/** This many places are for words that were on paper before, so that there is always something new. */
const AGAIN = 4;

/** 一 and 二 alone look like a line of the paper on a photo. */
const isWritable = ({ hanzi }: Word): boolean => /^\p{Script=Han}{1,4}$/u.test(hanzi) && !/^[一二]$/.test(hanzi);
const writtenOf = (state: State, word: Word): Written | undefined => state.plan?.written?.[word.id];

/** Whether the word is written from memory, because the last time went well. The others are shown first. */
export const fromMemory = (state: State, word: Word): boolean => (writtenOf(state, word)?.run ?? 0) > 0;

/**
 * The words to write today: first those that could not be read the last time, then those that are due again, and then
 * new ones that the learner knows already, the best known and the shortest first. None is on the page twice.
 */
export function wordsToWrite(state: State, today: string): Word[] {
  const words = activeWords(state).filter((w) => isWritable(w) && !isFresh(state.progress[w.id]));
  const written = words.flatMap((word) => {
    const last = writtenOf(state, word);
    return last ? [{ word, last }] : [];
  });
  const missed = written.filter(({ last }) => !last.run && last.day < today);
  const due = written
    .filter(({ last }) => last.run && addDays(last.day, GAPS[Math.min(last.run, GAPS.length) - 1]!) <= today)
    .sort((a, b) => a.last.day.localeCompare(b.last.day));
  const known = (w: Word) => (knowsWell(state.progress[w.id]) ? 0 : levelOf(state.progress[w.id]) === 'known' ? 1 : 2);
  const fresh = words.filter((w) => !writtenOf(state, w)).sort((a, b) => known(a) - known(b) || a.hanzi.length - b.hanzi.length);
  const again = [...missed, ...due].map(({ word }) => word);
  const places = Math.max(AGAIN, PAGE - fresh.length);
  const page: Word[] = [];
  // Two words with the same characters, such as 长, cannot be told apart on paper.
  for (const word of [...again.slice(0, places), ...fresh]) if (page.length < PAGE && !page.some((w) => w.hanzi === word.hanzi)) page.push(word);
  return page;
}

/** Writes down how it went. Only a word that was written without looking moves up. */
export function saveWritten(state: State, word: Word, today: string, right: boolean, looked = false): void {
  const before = writtenOf(state, word);
  const run = !right ? 0 : before?.run && looked ? before.run : (before?.run ?? 0) + 1;
  state.plan!.written = { ...state.plan!.written, [word.id]: { day: today, run } };
}

/** What the page takes the place of, so that the day does not get longer. Sunday is only for words. */
export const paperTakes = (today: string): 'numbers' | 'write' | null => (weekday(today) === 7 ? null : weekday(today) % 2 ? 'numbers' : 'write');

/** Words can be written wherever there is a screen. */
export const canWrite = (): boolean => typeof document !== 'undefined';

/**
 * Whether a photo can be taken here. The iPhone app closes at once if a page asks for the camera without the text that
 * Apple wants, and its first versions did not have it. Those with the text say so.
 */
export const canTakePhoto = (): boolean =>
  canWrite() && (location.protocol !== 'mandarin:' || !!(globalThis as { phone?: { camera?: boolean } }).phone?.camera);

/**
 * Whether words are written with the finger on the screen, and not on paper. Write by hand stays the way it was chosen
 * last. Homework is for the tutor, so without paper it changes only for the day.
 */
export const onScreen = (state: State, today: string, part: 'paper' | 'homework'): boolean =>
  !!state.days[today]?.noPaper || (part === 'paper' && (!!state.finger || !canTakePhoto()));
export function chooseScreen(state: State, today: string, part: 'paper' | 'homework'): void {
  dayRecord(state, today).noPaper = true;
  if (part === 'paper') state.finger = true;
}
export function choosePaper(state: State, today: string): void {
  delete dayRecord(state, today).noPaper;
  delete state.finger;
}

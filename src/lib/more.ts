import { dialogueToday, checkMinutes, CHECK_ROUND, recallMode, tonesText, uncheckedCount, weakText } from './goals';
import { canWrite, LEAST, onScreen, wordsToWrite } from './paper';
import { dayRecord, drillsToday, partMinutes } from './plan';
import { dueCount, isFresh, newWords } from './scheduler';
import { soundLessonToday } from './phonics';
import { TONES_PROGRESS } from './tones';
import type { Part, State } from './types';
import { weakestKind, weakToday } from './weak';
import { wordsToProve } from './weekly';
import { activeWords } from './words';

/** One thing to do after everything of the day is done. */
export interface More {
  part: Part;
  title: string;
  /** Why it helps most now. */
  why: string;
  minutes: number;
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Fewer words than this can wait for tomorrow. */
const WORTH_A_ROUND = 5;
const GOOD_TONES = 0.8;

/** Everything that helps now, the most useful first. Words come before all else. The last ones always help. */
function helpful(state: State, today: string, canListen: boolean, writes: boolean): More[] {
  const more: More[] = [];
  const unchecked = uncheckedCount(state, today);
  if (unchecked) more.push({ part: 'check', title: 'Word check', why: `${count(unchecked, 'word')} ${unchecked === 1 ? 'is' : 'are'} not checked yet`, minutes: checkMinutes(Math.min(unchecked, CHECK_ROUND)) });

  const fresh = newWords(state, today).length;
  const due = dueCount(state, today);
  if (fresh || due >= WORTH_A_ROUND) {
    const what = [fresh && count(fresh, 'new word'), due && `${due} to review`].filter(Boolean).join(' and ');
    more.push({ part: 'session', title: fresh ? 'New words' : 'Review words', why: `There ${(fresh || due) === 1 ? 'is' : 'are'} ${what}`, minutes: 10 });
  }

  const unproven = state.days[today]?.done?.weekly ? wordsToProve(state, today).length : 0;
  if (unproven >= WORTH_A_ROUND) more.push({ part: 'weekly', title: 'Weekly word check', why: `${count(unproven, 'known word')} still to check`, minutes: 10 });
  if (weakToday(state, today).length) more.push({ part: 'weak', title: 'Weak words', why: weakText(state, today), minutes: 10 });
  const page = writes ? wordsToWrite(state, today).length : 0;
  if (page >= LEAST) more.push({ part: 'paper', title: 'Write by hand', why: `${count(page, 'word')} ${onScreen(state, today, 'paper') ? 'with your finger' : 'on paper or on the screen'}`, minutes: 5 });

  const kind = weakestKind(state, drillsToday(state.plan, today));
  if (kind) more.push({ part: 'numbers', title: 'Numbers', why: `You miss these most: ${kind.name}`, minutes: 5 });
  const tones = state.progress[TONES_PROGRESS]?.recent ?? [];
  const sound = canListen && soundLessonToday(state, today);
  if (sound) more.push({ part: 'listening', title: 'Tones and listening', why: `A short lesson on a new sound: ${sound.short}`, minutes: 5 });
  else if (canListen && tones.length >= 10 && tones.filter(Boolean).length < tones.length * GOOD_TONES) more.push({ part: 'listening', title: 'Tones and listening', why: tonesText(state), minutes: 5 });

  if (activeWords(state).some((w) => !isFresh(state.progress[w.id]))) {
    const reading = recallMode(today) === 'toPinyin';
    more.push({ part: 'recall', title: reading ? 'Read the characters' : 'Words from memory', why: reading ? 'Read words without pinyin, to need it less' : 'Words you write from memory come faster when you talk', minutes: partMinutes(state, 'recall') });
  }
  more.push({ part: 'dialogue', title: 'Dialogue', why: `Listen to “${dialogueToday(state, today).title}” and say it`, minutes: 10 });
  return more;
}

/**
 * The one thing to do with more time. What was done least on top of today comes first, so that it is not always the same.
 * Steps of the day that wait are left out, because they cannot be done now.
 */
export function moreToday(state: State, today: string, canListen: boolean, writes = canWrite(), waiting: Part[] = []): More {
  const { more = {} } = state.days[today] ?? {};
  const all = helpful(state, today, canListen, writes);
  const now = all.filter(({ part }) => !waiting.includes(part));
  return (now.length ? now : all).reduce((best, x) => ((more[x.part] ?? 0) < (more[best.part] ?? 0) ? x : best));
}

export function noteMore(state: State, part: Part, today: string): void {
  const day = dayRecord(state, today);
  day.more = { ...day.more, [part]: (day.more?.[part] ?? 0) + 1 };
}

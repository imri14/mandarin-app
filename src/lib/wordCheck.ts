import { addDays } from './dates';
import { alike, overlaps } from './english';
import { between, shuffle, type Random } from './random';
import { BOX_DAYS, updateProgress } from './scheduler';
import type { Progress, State, Word } from './types';

/** How a word came out of the word check. "reading" means only with the pinyin shown. */
export type CheckResult = 'known' | 'reading' | 'study';

/** Words to check, lesson by lesson and shuffled inside a lesson. */
export function inLessonOrder(state: State, words: Word[], random: Random = Math.random): Word[] {
  const order = new Map(state.lessons.map((l, i) => [l.id, i]));
  const lesson = (w: Word) => order.get(w.lessonIds[0]!) ?? 0;
  return shuffle(words, random).sort((a, b) => lesson(a) - lesson(b));
}

/** Two choices that could both be right. */
const clash = (a: Word, b: Word): boolean => a.hanzi === b.hanzi || overlaps(a.meanings, b.meanings);

/** The word and up to three others to choose from, as close to it as they can be without a clash. */
export function choicesFor(word: Word, words: Word[], random: Random = Math.random): Word[] {
  const isVerb = (w: Word) => !!w.meanings[0]?.startsWith('to ');
  const closeness = (o: Word) =>
    (alike(o.meanings, word.meanings) ? 2 : 0) +
    ([...o.hanzi].some((c) => word.hanzi.includes(c)) ? 1 : 0) +
    (isVerb(o) === isVerb(word) ? 1 : 0) +
    (o.lessonIds.some((id) => word.lessonIds.includes(id)) ? 0.5 : 0) +
    random();
  const choices = [word];
  const nearest = words.map((o) => ({ o, closeness: closeness(o) })).sort((a, b) => b.closeness - a.closeness);
  for (const { o } of nearest) {
    if (choices.length < 4 && !choices.some((c) => clash(c, o))) choices.push(o);
  }
  return shuffle(choices, random);
}

/** Known from the characters alone, a word skips ahead to this box. */
const KNOWN_BOX = 4;
/** Known words come back over two weeks, not all on one day. */
const SPREAD_DAYS = 13;

export function checkedProgress(result: CheckResult, today: string, random: Random = Math.random): Progress {
  if (result === 'study') {
    return updateProgress(undefined, 'wrong', { meaning: false }, { date: today, mode: 'meaning', skill: 'meaning', typed: '' }, today);
  }
  const progress = updateProgress(undefined, 'correct', { meaning: true }, null, today);
  if (result === 'reading') return progress;
  const soonest = BOX_DAYS[KNOWN_BOX - 1]!;
  return { ...progress, box: KNOWN_BOX, dueDate: addDays(today, between(soonest, soonest + SPREAD_DAYS, random)) };
}

export type Level = 'known' | 'study' | 'new';

/** A word is known if the word check says so, or once it was right on two different days. */
export const levelOf = (p: Progress | undefined): Level => (!p ? 'new' : p.box >= 3 ? 'known' : 'study');

/** Good enough to build and say sentences with. The word check alone is not enough, because it only asks for the meaning. */
export const knowsWell = (p: Progress | undefined): boolean => levelOf(p) === 'known' && !!p!.recalled;

export type Shelf = Level | 'later';
/** Where a word is on the Words page. One that is known counts as known, also while it waits. */
export function shelfOf(state: State, word: Word): Shelf {
  const level = levelOf(state.progress[word.id]);
  return word.later && level !== 'known' ? 'later' : level;
}
export const wordsAt = (state: State, shelf: Shelf): Word[] => state.words.filter((w) => shelfOf(state, w) === shelf);

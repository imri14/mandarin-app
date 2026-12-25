import { CONVERSATIONS, levelsOf, lookAt } from './conversations';
import { weekStart } from './dates';
import type { Target } from './goals';
import { LESSONS } from './lessons';
import { hoursSoFar } from './plan';
import type { State, Word } from './types';
import { knowsWell, levelOf } from './wordCheck';

/** Words that are really in: known, and written from English without help. */
export const sureWords = (state: State): Word[] => state.words.filter((w) => knowsWell(state.progress[w.id]));
/** Words that count as known, but were never written from memory. The weekly check asks them. */
export const unprovenWords = (state: State): Word[] =>
  state.words.filter((w) => !w.later && levelOf(state.progress[w.id]) === 'known' && !state.progress[w.id]!.recalled);

const MARKS = [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5400];
/** The next round number to reach. */
export const nextMark = (words: number): number => MARKS.find((m) => m > words) ?? words;

/** How many more words are in than when the week began. Null in the first week, because there is nothing to compare with. */
export function gainThisWeek(state: State, today: string): number | null {
  const monday = weekStart(today);
  const before = Object.keys(state.days).filter((day) => day < monday && state.days[day]!.known !== undefined).sort().at(-1);
  return before === undefined ? null : sureWords(state).length - state.days[before]!.known!;
}

/** Three parts of the road. The words are those of HSK 2, 4 and 6, and the hours are estimates for a normal learner. */
export const STAGES = [
  { title: 'Simple chats', words: 500, hours: 250 },
  { title: 'Everyday conversation', words: 2000, hours: 500 },
  { title: 'Fluent', words: 5400, hours: 1300 },
] as const;

export interface FluencyPart extends Target {
  /** How much of the part of the road it makes, together 1. */
  weight: number;
}
export interface Fluency {
  /** Position in STAGES. */
  stage: number;
  /** From 0 to 1, for this part of the road. */
  share: number;
  parts: FluencyPart[];
}

/** From where the last part of the road ended to where this one does. */
const between = (have: number, from: number, to: number): number => Math.min(1, Math.max(0, (have - from) / (to - from)));

/**
 * How far it is to the next kind of conversation. It is an estimate: the app sees words, time, sentences and its own
 * conversations, but not how someone talks to people. Words and time count most, because they grow all the way.
 */
export function fluency(state: State): Fluency {
  const words = sureWords(state).length;
  const hours = hoursSoFar(state);
  const reached = STAGES.findIndex((s) => words < s.words || hours < s.hours);
  const stage = reached < 0 ? STAGES.length - 1 : reached;
  const to = STAGES[stage]!;
  const from = STAGES[stage - 1] ?? { words: 0, hours: 0 };
  const parts: FluencyPart[] = [
    { title: 'Words you know', have: words, need: to.words, weight: stage ? 0.5 : 0.4 },
    { title: 'Hours of Chinese', have: Math.floor(hours), need: to.hours, weight: stage ? 0.5 : 0.4, note: 'With about 30 hours from before this app.' },
  ];
  let share = parts[0]!.weight * between(words, from.words, to.words) + parts[1]!.weight * between(hours, from.hours, to.hours);
  // The app has only enough sentences and conversations for the first part of the road.
  if (!stage) {
    const asked = CONVERSATIONS.map((c) => ({ all: lookAt(state, c).all, levels: levelsOf(state, c) }));
    const more: FluencyPart[] = [
      { title: 'Questions you answer by ear', have: asked.reduce((n, { all, levels }) => n + all.filter((i) => levels[i] === 2).length, 0), need: asked.reduce((n, { all }) => n + all.length, 0), weight: 0.1 },
      { title: 'Sentence lessons', have: Object.keys(state.plan?.lessons ?? {}).length, need: LESSONS.length, weight: 0.1 },
    ];
    parts.push(...more);
    for (const { have, need, weight } of more) share += weight * between(have, 0, need);
  }
  return { stage, share: Math.min(1, share), parts };
}

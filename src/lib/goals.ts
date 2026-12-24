import dialoguesJson from '../data/dialogues.json';
import { addDays, weekStart } from './dates';
import { dayCounts, daysDone, daysToStart, MONTH_DAYS, MONTH_GOAL, phase, strongKinds, UNITS, unitOf, unitWords, weekday, type Unit } from './plan';
import { dueCount, isFresh, learnedCount, newWords, streak } from './scheduler';
import type { Mode, Part, State, Word } from './types';

export interface Dialogue {
  /** The week of the plan it belongs to. 0 is the warm-up. */
  unit: number;
  title: string;
  /** Speaker, characters, pinyin and English, separated by |. */
  lines: string[];
  /** A question, the right answer and two wrong ones. */
  ask: string[][];
}
export const DIALOGUES: Dialogue[] = dialoguesJson;

/** The dialogues of a week. A review week goes back to those of its lessons. */
export const dialoguesOf = (unit: Unit): Dialogue[] =>
  unit.kind === 'lesson'
    ? DIALOGUES.filter((d) => d.unit === UNITS.indexOf(unit) + 1)
    : DIALOGUES.filter((d) => d.unit > 0 && (!unit.reviews || unit.reviews.includes(UNITS[d.unit - 1]!.lesson!)));

/** Another dialogue on Monday, Wednesday and Thursday. Friday starts again. */
const TURN = [0, 0, 1, 1, 2, 3, 4, 5];
export function dialogueToday(state: State, today: string): Dialogue {
  const { plan } = state;
  if (!plan || phase(plan, today) === 'warmup') return DIALOGUES.filter((d) => d.unit === 0)[weekday(today) % 2]!;
  const mine = dialoguesOf(unitOf(plan));
  const list = mine.length ? mine : DIALOGUES;
  return list[TURN[weekday(today)]! % list.length]!;
}

export interface Step {
  part: Part;
  label: string;
  minutes: number;
  need: number;
  have: number;
}
export interface Goal {
  id: string;
  title: string;
  what: string;
  steps: Step[];
}

export const goalMinutes = (g: Goal): number => g.steps.reduce((n, s) => n + s.minutes * s.need, 0);
export const goalDone = (g: Goal): boolean => g.steps.every((s) => s.have >= s.need);
export const nextStep = (goals: Goal[]): { goal: Goal; step: Step } | null => {
  for (const goal of goals) {
    const step = goal.steps.find((s) => s.have < s.need);
    if (step) return { goal, step };
  }
  return null;
};

/** Words that were never asked. This week's are left out, because each of them gets its card. */
export function wordsToCheck(state: State, today: string): Word[] {
  const { plan } = state;
  const week = plan && phase(plan, today) !== 'warmup' ? new Set(unitWords(state, unitOf(plan)).map((w) => w.id)) : new Set<string>();
  return state.words.filter((w) => !state.progress[w.id] && !week.has(w.id));
}
export const uncheckedCount = (state: State, today: string): number => wordsToCheck(state, today).length;

const ever = (state: State, part: Part): boolean => Object.values(state.days).some((d) => d.done?.[part]);
export const isShortDay = (state: State, today: string): boolean =>
  state.days[today]?.short ?? (state.plan!.minutes <= 15 || weekday(today) === 7);

/** Once a week the round from English becomes one from the characters, for reading. */
export const recallMode = (today: string): Mode => (weekday(today) === 5 ? 'toPinyin' : 'fromEnglish');
const VIDEO_DAYS: Record<number, string> = { 2: 'A beginner video', 6: 'One short video and three new words' };
export const isVideoDay = (state: State, today: string): boolean =>
  !!state.plan && phase(state.plan, today) !== 'warmup' && weekday(today) in VIDEO_DAYS;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function wordsLine(state: State, today: string): string {
  const { done, taught } = state.days[today] ?? {};
  if (done?.session) return taught ? `${count(taught, 'new word')} today` : 'Words reviewed';
  const fresh = newWords(state, today).length;
  const due = dueCount(state, today);
  if (state.plan?.paused) return `${due} to review, no new ones until it is under 60`;
  return [fresh && `${fresh} new`, due && `${due} to review`].filter(Boolean).join(', ') || 'All caught up, so a mix';
}

/** The goals of a day, in the order to do them. */
export function goalsFor(state: State, today: string, canListen: boolean): Goal[] {
  const plan = state.plan!;
  const done = state.days[today]?.done ?? {};
  const step = (part: Part, label: string, minutes: number, need = 1): Step => ({ part, label, minutes, need, have: Math.min(need, done[part] ?? 0) });
  const unchecked = uncheckedCount(state, today);
  const check = step('check', 'Word check', Math.max(1, Math.ceil(unchecked / 15)));
  const checkFirst = unchecked >= 20;
  const recording: Goal = { id: 'record', title: 'Record yourself', what: 'Two minutes about you, to compare in a month', steps: [step('record', 'Recording', 5)] };

  if (phase(plan, today) === 'warmup') {
    return [
      {
        id: 'check',
        title: 'Word check',
        what: unchecked ? `${count(unchecked, 'word')}, one tap each` : `All ${count(state.words.length, 'word')} checked`,
        steps: [unchecked ? { ...check, have: 0 } : { ...check, have: 1 }],
      },
      { id: 'known', title: 'Words you know', what: 'Write them, to see which ones stick', steps: [step('known', 'Words you know', 10)] },
      { id: 'numbers', title: 'Numbers', what: 'A mix, then in sentences', steps: [step('numbers', 'Numbers', 5)] },
      ...(done.record || !ever(state, 'record') ? [recording] : []),
    ];
  }

  const unit = unitOf(plan);
  const short = isShortDay(state, today);
  const half = plan.minutes === 30 && !short;
  const main = checkFirst && !done.session ? { ...check, have: 0 } : step('session', 'New words and reviews', 10);
  const recall = recallMode(today) === 'toPinyin' ? 'Character to pinyin' : 'English to Chinese';
  const words: Goal = {
    id: 'words',
    title: 'Words',
    what: main.part === 'check' ? `Word check first: ${count(unchecked, 'word')}` : wordsLine(state, today),
    steps: short || half ? [main] : [main, step('listening', canListen ? 'Tones and listening' : 'Meaning', 5), step('recall', recall, 5)],
  };
  const talk: Goal = {
    id: 'talk',
    title: 'Talk',
    what: unit.kind === 'review' ? 'One of your two weakest talks' : unit.talk.topic,
    steps: [step('talk', 'Talk', 5, short ? 1 : half ? 2 : 3)],
  };
  const first = done.record || !ever(state, 'record') ? [recording] : [];
  if (short) return [words, talk, ...first];
  const listen: Goal = {
    id: 'listen',
    title: 'Listen and copy',
    what: VIDEO_DAYS[weekday(today)] ?? dialogueToday(state, today).title,
    steps: [step('dialogue', 'Listen and copy', half ? 10 : 15)],
  };
  if (half) return [words, listen, talk, ...first];
  return [
    words,
    listen,
    { id: 'numbers', title: 'Numbers', what: `${unit.numbers.focus}, then in sentences`, steps: [step('numbers', 'Numbers', 5)] },
    talk,
    { id: 'write', title: 'Write', what: 'Three sentences with this week’s words', steps: [step('write', 'Write', 5)] },
    ...first,
  ];
}

export interface Target {
  title: string;
  have: number;
  need: number;
  note?: string;
}

/** What this week asks for, whichever days it is done on. */
export function weekTargets(state: State, today: string): Target[] {
  const plan = state.plan!;
  const monday = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => state.days[addDays(monday, i)]);
  const sum = (value: (d: NonNullable<(typeof days)[number]>) => number) => days.reduce((n, d) => n + (d ? value(d) : 0), 0);
  const words = unitWords(state, unitOf(plan));
  return [
    { title: 'Days done', have: days.filter((d) => dayCounts(d) || d?.saved).length, need: 7, note: 'Short days count, and two emergency days a week are fine.' },
    { title: 'This week’s new words', have: words.filter((w) => !isFresh(state.progress[w.id])).length, need: words.length },
    { title: 'Lessons', have: sum((d) => d.done?.lesson ?? 0), need: Math.max(1, plan.lessonDays.length) },
    { title: 'This week’s talk, three times in a row', have: plan.talks[plan.unit] ? 1 : 0, need: 1 },
  ];
}

/** What the month should bring. */
export function monthTargets(state: State, today: string): Target[] {
  const plan = state.plan!;
  const [strong, kinds] = strongKinds(state);
  const smooth = [0, 2].some((u) => plan.talks[u] === 3);
  const waiting = dueCount(state, today);
  return [
    { title: 'Days done', have: daysDone(state, today), need: MONTH_GOAL, note: `A good month is ${MONTH_GOAL} of its ${MONTH_DAYS} days. Short days count.` },
    { title: 'Words learned', have: learnedCount(state), need: 220, note: `${waiting} waiting for review. Under 100 is good.` },
    { title: 'Kinds of numbers with nine of ten right', have: strong, need: kinds, note: 'Dates, clock times, phone numbers, and numbers up to 999.' },
    { title: 'A talk about your day or week without stopping', have: smooth ? 1 : 0, need: 1 },
    { title: 'Lesson 8 finished', have: Math.min(4, plan.unit), need: 4, note: 'With one lesson a week, Lesson 6 is on track.' },
  ];
}

/** Small moments worth a cheer. Each is shown once. */
export const MILESTONES: { id: string; title: string; reached: (state: State, today: string) => boolean }[] = [
  { id: 'check', title: 'Every word checked', reached: (s, t) => s.words.length > 0 && uncheckedCount(s, t) === 0 },
  { id: 'record', title: 'First recording saved', reached: (s) => ever(s, 'record') },
  { id: 'full', title: 'An hour of Chinese in one day', reached: (s) => Object.values(s.days).some((d) => (d.minutes ?? 0) >= 60) },
  { id: 'streak3', title: 'Three days in a row', reached: (s, t) => streak(s, t) >= 3 },
  { id: 'streak7', title: 'A whole week without a gap', reached: (s, t) => streak(s, t) >= 7 },
  { id: 'words100', title: '100 words learned', reached: (s) => learnedCount(s) >= 100 },
  { id: 'streak14', title: 'Two weeks without a gap', reached: (s, t) => streak(s, t) >= 14 },
  { id: 'words150', title: '150 words learned', reached: (s) => learnedCount(s) >= 150 },
  { id: 'smooth', title: 'A talk without stopping', reached: (s) => Object.values(s.plan?.talks ?? {}).includes(3) },
  { id: 'words200', title: '200 words learned', reached: (s) => learnedCount(s) >= 200 },
  { id: 'month', title: '24 days in one month', reached: (s, t) => daysDone(s, t) >= MONTH_GOAL },
];

/** Milestones reached since the last look. */
export function newMilestones(state: State, today: string): string[] {
  const plan = state.plan!;
  const fresh = MILESTONES.filter((m) => !plan.reached.includes(m.id) && m.reached(state, today));
  plan.reached.push(...fresh.map((m) => m.id));
  return fresh.map((m) => m.title);
}

/** This week's words, those that still need work first. */
export function wordsToUse(state: State, today: string): Word[] {
  const plan = state.plan!;
  const mine = phase(plan, today) === 'warmup' ? [] : unitWords(state, unitOf(plan)).filter((w) => !isFresh(state.progress[w.id]));
  const rest = state.words.filter((w) => !isFresh(state.progress[w.id]) && !mine.includes(w));
  return [...mine, ...rest];
}

export const startsIn = (state: State, today: string): string => {
  const days = daysToStart(state.plan!, today);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
};

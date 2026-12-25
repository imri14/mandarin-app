import dialoguesJson from '../data/dialogues.json';
import { CONVERSATIONS, conversationOf, conversationToday, isHeld, levelsOf, lookAt, roundNow } from './conversations';
import { addDays, weekStart } from './dates';
import { homeworkToday, partsToday } from './homework';
import { daysDone, daysToStart, MONTH_DAYS, MONTH_GOAL, PART_MINUTES, phase, strongKinds, UNITS, unitOf, unitWords, weekday, type Unit } from './plan';
import { dueCount, isFresh, learnedCount, newWords, streak } from './scheduler';
import type { Mode, Part, Round, State, Word } from './types';
import { activeWords } from './words';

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

/** One thing to do today. A day is a list of these, always in the same order. */
export interface Step {
  part: Part;
  title: string;
  /** What is in it today, in a few words. */
  what: string;
  /** For doing it once. */
  minutes: number;
  /** How often it belongs to the day, such as the three takes of a talk. */
  need: number;
  have: number;
}

export const stepMinutes = (s: Step): number => s.minutes * s.need;
export const stepDone = (s: Step): boolean => s.have >= s.need;
/**
 * The first step that is open. After one part of a step, the rest of it comes first, also when it was done out of turn.
 * The lesson has its own time of day, so nothing waits for it.
 */
export function nextStep(steps: Step[], after?: Part): Step | null {
  const open = steps.filter((s) => s.part !== 'lesson' && !stepDone(s));
  return open.find((s) => s.part === after) ?? open[0] ?? null;
}

/** Words that were never asked. This week's are left out, because each of them gets its card. */
export function wordsToCheck(state: State, today: string): Word[] {
  const { plan } = state;
  const week = plan && phase(plan, today) !== 'warmup' ? new Set(unitWords(state, unitOf(plan)).map((w) => w.id)) : new Set<string>();
  return activeWords(state).filter((w) => !state.progress[w.id] && !week.has(w.id));
}
export const uncheckedCount = (state: State, today: string): number => wordsToCheck(state, today).length;

const ever = (state: State, part: Part): boolean => Object.values(state.days).some((d) => d.done?.[part]);
export const isShortDay = (state: State, today: string): boolean =>
  state.days[today]?.short ?? (state.plan!.minutes <= 15 || weekday(today) === 7);

/** Once a week the round from English becomes one from the characters, for reading. */
export const recallMode = (today: string): Mode => (weekday(today) === 5 ? 'toPinyin' : 'fromEnglish');
const VIDEO_DAYS: Record<number, string> = { 2: 'Easy Chinese, spoken slowly', 6: 'A short one, and three new words' };
export const isVideoDay = (state: State, today: string): boolean =>
  !!state.plan && phase(state.plan, today) !== 'warmup' && weekday(today) in VIDEO_DAYS;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The title of the main round, and what is in it. */
function wordsToday(state: State, today: string): [title: string, what: string] {
  const { done, taught } = state.days[today] ?? {};
  if (done?.session) return taught ? ['New words', `${count(taught, 'new word')} today`] : ['Review words', 'All reviewed'];
  const fresh = newWords(state, today).length;
  const due = dueCount(state, today);
  if (state.plan?.paused) return ['Review words', `${due} to review, no new ones today`];
  const what = [fresh && `${fresh} new`, due && `${due} to review`].filter(Boolean).join(', ');
  return [fresh ? 'New words' : 'Review words', what || 'A mix of all your words'];
}

/** What a round after the first one is about. */
const ROUND_TEXT: Partial<Record<Round, string>> = { ear: 'Now only by ear', alone: 'Now a minute on your own' };

/** The title of the conversation, and how much of it the words are enough for. */
function conversationText(state: State, today: string, rounds: number): string {
  const conversation = conversationToday(state, today);
  const done = state.days[today]?.conversation?.done.length ?? 0;
  const next = done > 0 && done < rounds && ROUND_TEXT[roundNow(state, today, rounds)];
  if (next) return next;
  const { open, all } = lookAt(state, conversation);
  return open.length < all.length ? `${conversation.title}: ${open.length} of ${all.length} questions are open` : conversation.title;
}

/** The word check comes in rounds of this many words, so that it never feels endless. */
export const CHECK_ROUND = 40;
/** One tap per word takes about four seconds. */
export const checkMinutes = (words: number): number => Math.max(1, Math.round(words / 15));

/** Everything to do on a day, in the order to do it. */
export function stepsFor(state: State, today: string, canListen: boolean): Step[] {
  const plan = state.plan!;
  const done = state.days[today]?.done ?? {};
  const step = (part: Part, title: string, what: string, minutes: number, need = 1): Step => ({ part, title, what, minutes, need, have: Math.min(need, done[part] ?? 0) });
  const unchecked = uncheckedCount(state, today);
  const checks = done.check ? `${count(unchecked, 'word')} left for the next days` : `${unchecked > CHECK_ROUND ? `${CHECK_ROUND} of ${unchecked} words` : count(unchecked, 'word')}, one tap each`;
  const check = step('check', 'Word check', unchecked ? checks : `All ${count(activeWords(state).length, 'word')} checked`, checkMinutes(Math.min(unchecked, CHECK_ROUND)));
  const record = done.record || !ever(state, 'record') ? [step('record', 'Record yourself', 'Two minutes about you, to compare later', 5)] : [];
  // It happens outside the app, so it is ticked by hand.
  const lesson = plan.lessonDays.includes(weekday(today)) ? [step('lesson', 'Lesson with your tutor', 'Begin with the talk you practised.', 50)] : [];
  const given = homeworkToday(state, today);
  const homework = given ? [step('homework', 'Homework', given.title, PART_MINUTES.homework, partsToday(state, given, today))] : [];
  /** Homework takes the place of steps like it, so that the day does not get longer. One that is done already stays. */
  const unlessHomework = (s: Step): Step[] => (given && !s.have ? [] : [s]);

  /** What all the words are for. */
  const talk = (rounds: number) => step('talk', 'Conversation', conversationText(state, today, rounds), 5, rounds);

  if (phase(plan, today) === 'warmup') {
    return [
      ...(unchecked || done.check ? [check] : []),
      ...homework,
      step('known', 'Words you know', 'Type them, to see which ones stick', 10),
      talk(1),
      ...unlessHomework(step('numbers', 'Numbers', 'Numbers, times and dates, mixed', 5)),
      ...record,
      ...lesson,
    ];
  }

  const unit = unitOf(plan);
  const short = isShortDay(state, today);
  const half = plan.minutes === 30 && !short;
  const main = [...(unchecked >= 20 || done.check ? [check] : []), step('session', ...wordsToday(state, today), 10)];
  if (short) return [...main, talk(1), ...record, ...lesson];
  const video = isVideoDay(state, today);
  const dialogue = step('dialogue', video ? 'Watch a video' : 'Dialogue', video ? VIDEO_DAYS[weekday(today)]! : dialogueToday(state, today).title, half ? 10 : 15);
  if (half) return [...main, ...homework, ...unlessHomework(dialogue), talk(given ? 1 : 2), ...record, ...lesson];
  return [
    ...main,
    ...homework,
    canListen ? step('listening', 'Tones and listening', 'Hear it, then answer', 5) : step('listening', 'Meanings', 'What does each word mean?', 5),
    ...unlessHomework(recallMode(today) === 'toPinyin' ? step('recall', 'Read the characters', 'Ten words without pinyin', 5) : step('recall', 'English to Chinese', 'Ten words from memory', 5)),
    dialogue,
    ...unlessHomework(step('numbers', 'Numbers', unit.numbers.focus, 5)),
    talk(3),
    ...unlessHomework(step('write', 'Write', 'Three sentences of your own', 5)),
    ...record,
    ...lesson,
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
  const conversation = conversationOf(unitOf(plan));
  const levels = conversation && levelsOf(state, conversation);
  return [
    { title: 'New words', have: words.filter((w) => !isFresh(state.progress[w.id])).length, need: words.length },
    { title: 'Lessons', have: sum((d) => d.done?.lesson ?? 0), need: Math.max(1, plan.lessonDays.length) },
    ...(conversation ? [{ title: `“${conversation.title}”`, have: levels!.filter((level) => level === 2).length, need: lookAt(state, conversation).all.length, note: 'Questions of this week’s conversation that you answered by ear.' }] : []),
  ];
}

/** What the month should bring. */
export function monthTargets(state: State, today: string): Target[] {
  const plan = state.plan!;
  const [strong, kinds] = strongKinds(state);
  const smooth = [0, 2].some((u) => plan.talks[u] === 3);
  return [
    { title: 'Days with a flower', have: daysDone(state, today), need: MONTH_GOAL, note: `${MONTH_GOAL} of the ${MONTH_DAYS} days make a good month.` },
    { title: 'Conversations you can hold', have: CONVERSATIONS.filter((c) => isHeld(state, c)).length, need: 4, note: 'You understand every question by ear, and you answer it.' },
    { title: 'Words learned', have: learnedCount(state), need: 200 },
    { title: 'Numbers you know well', have: strong, need: kinds, note: 'Dates, times, phone numbers and more, with nine of ten right.' },
    { title: 'Book lessons finished', have: Math.min(4, plan.unit), need: 4 },
    { title: 'A talk about your day without stopping', have: smooth ? 1 : 0, need: 1 },
  ];
}

/** Small moments worth a cheer. Each is shown once. */
export const MILESTONES: { id: string; title: string; reached: (state: State, today: string) => boolean }[] = [
  { id: 'check', title: 'Every word checked', reached: (s, t) => s.words.length > 0 && uncheckedCount(s, t) === 0 },
  { id: 'record', title: 'First recording saved', reached: (s) => ever(s, 'record') },
  { id: 'full', title: 'Your first full day', reached: (s) => Object.values(s.days).some((d) => (d.minutes ?? 0) >= 60) },
  { id: 'streak3', title: 'Three days in a row', reached: (s, t) => streak(s, t) >= 3 },
  { id: 'streak7', title: 'A whole week without a gap', reached: (s, t) => streak(s, t) >= 7 },
  { id: 'conversation', title: 'Your first whole conversation', reached: (s) => CONVERSATIONS.some((c) => isHeld(s, c)) },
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
  const rest = activeWords(state).filter((w) => !isFresh(state.progress[w.id]) && !mine.includes(w));
  return [...mine, ...rest];
}

export const startsIn = (state: State, today: string): string => {
  const days = daysToStart(state.plan!, today);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
};

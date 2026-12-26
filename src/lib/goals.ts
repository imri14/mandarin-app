import dialoguesJson from '../data/dialogues.json';
import { CONVERSATIONS, conversationOf, conversationToday, isHeld, levelsOf, lookAt, roundNow } from './conversations';
import { addDays, weekStart } from './dates';
import { homeworkToday, nextPart, partsToday, type HomeworkPart } from './homework';
import { lessonToday } from './lessons';
import { sureWords } from './meter';
import { canWrite, fromMemory, LEAST, onScreen, paperTakes, wordsToWrite } from './paper';
import { dayRecord, daysDone, daysToStart, drillsToday, MONTH_DAYS, MONTH_GOAL, moveOn, PART_MINUTES, partMinutes, phase, speaks, strongKinds, UNITS, unitOf, unitWords, weekday, weekIsOver, wordsToCheck, type Unit } from './plan';
import { CHECK_FROM, daysToSave, dueCount, isFresh, newWords, roomForNew, streak } from './scheduler';
import { openSpeaking, speakFrom } from './speaking';
import { soundLessonToday } from './phonics';
import { TONES_PROGRESS } from './tones';
import type { Day, Mode, Part, PlanRecord, Round, State, Word } from './types';
import { weakestKind, weakToday } from './weak';
import { closeCheck, weeklyMinutes, weeklySize, wordsToProve } from './weekly';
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

/** Another one every day, and from the start again after the last one. */
export function dialogueToday(state: State, today: string): Dialogue {
  const { plan } = state;
  if (!plan || phase(plan, today) === 'warmup') return DIALOGUES.filter((d) => d.unit === 0)[weekday(today) % 2]!;
  const mine = dialoguesOf(unitOf(plan));
  const list = mine.length ? mine : DIALOGUES;
  return list[(weekday(today) - 1) % list.length]!;
}

/** One thing to do today. A day is a list of these. They come in this order, but each can be done at any time. */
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
 * The lesson has its own time of day, so nothing waits for it. There is none if everything that is left has to wait now.
 */
export function nextStep(steps: Step[], after?: Part, day?: Day): Step | null {
  const open = openSteps(steps).filter((s) => !day?.waiting?.includes(s.part));
  return open.find((s) => s.part === after) ?? open[0] ?? null;
}
export const openSteps = (steps: Step[]): Step[] => steps.filter((s) => s.part !== 'lesson' && !stepDone(s));

/** What was put off goes to the end, but not behind the lesson. Once it is done, it has its place again. */
export function inOrder(steps: Step[], later: Part[] = []): Step[] {
  const place = (s: Step): number => (s.part === 'lesson' ? Infinity : stepDone(s) ? 0 : later.indexOf(s.part) + 1);
  // Not a subtraction, because the lesson has no number.
  return [...steps].sort((a, b) => (place(a) === place(b) ? 0 : place(a) < place(b) ? -1 : 1));
}
/** Something else first. When everything that is left was put off, the day waits, and there is other practice until then. */
export function putOff(state: State, part: Part, today: string): void {
  const day = dayRecord(state, today);
  const last = (list: Part[] = []): Part[] => [...list.filter((p) => p !== part), part];
  day.later = last(day.later);
  day.waiting = last(day.waiting);
}
/** Goes on with the steps that were waiting. */
export function backToSteps(state: State, today: string): void {
  delete dayRecord(state, today).waiting;
}

export const uncheckedCount = (state: State, today: string): number => wordsToCheck(state, today).length;

const ever = (state: State, part: Part): boolean => Object.values(state.days).some((d) => d.done?.[part]);
/** Only words, on Sunday or for a learner who has little time. */
export const isShortDay = (state: State, today: string): boolean => state.plan!.minutes <= 15 || weekday(today) === 7;

/** Once a week the last round of words is from the characters, for reading. */
export const recallMode = (today: string): Mode => (weekday(today) === 5 ? 'toPinyin' : 'fromEnglish');

/** Saturday. */
const LONG_TALK = 6;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The title of the main round, and what is in it. */
function wordsToday(state: State, today: string, rounds: number): [title: string, what: string] {
  const { done, taught } = state.days[today] ?? {};
  if ((done?.session ?? 0) >= rounds) return taught ? ['New words', `${count(taught, 'new word')} today`] : ['Review words', 'All reviewed'];
  const fresh = newWords(state, today).length;
  const due = dueCount(state, today);
  if (!roomForNew(state, today) && !taught) return ['Review words', `${due} to review, no new ones today`];
  const what = [fresh && `${fresh} new`, due && `${due} to review`].filter(Boolean).join(', ') || 'A mix of all your words';
  return [fresh ? 'New words' : 'Review words', state.plan && weekStarts(state.plan, today) ? `${weekText(state.plan)}: ${what}` : what];
}

/** The first day of a week in the month, but not of the first one. */
const weekStarts = (plan: PlanRecord, today: string): boolean => phase(plan, today) === 'month' && today === plan.since && today > plan.start;
const weekText = (plan: PlanRecord): string => {
  const { lesson } = unitOf(plan);
  const name = lesson ? `Lesson ${lesson}` : 'review';
  return plan.again ? `One more week of ${name}` : lesson ? name : 'A week of review';
};

/** This much of a week's words have to be learned before the next week brings more. */
const LEARNED = 0.8;
/**
 * What the app settles by itself when a day begins. A week that is over makes place for the next one, or goes on
 * if too many of its words are still new. Missed days become rest days, as long as there are some left.
 */
export function beginDay(state: State, today: string, now: Date): void {
  const plan = state.plan!;
  openSpeaking(state);
  if (weekIsOver(plan, today) && phase(plan, today) === 'month') {
    const words = unitWords(state, unitOf(plan));
    const learned = words.filter((w) => !isFresh(state.progress[w.id])).length;
    const next = plan.unit + 1 < UNITS.length && learned >= words.length * LEARNED;
    moveOn(state, plan.unit + (next ? 1 : 0), today, now);
    if (next) delete plan.again;
    else plan.again = true;
  }
  for (const day of daysToSave(state, today)) dayRecord(state, day).saved = true;
  // Words from the word check may still come today.
  if (weekday(today) === 7 && !uncheckedCount(state, today)) closeCheck(state, today);
}

/** Why these words come now. */
export function weakText(state: State, today: string): string {
  const weak = weakToday(state, today);
  const missed = weak.filter((w) => w.missed).length;
  const others = weak.length - missed;
  if (!weak.length) return 'The words that are hard for you';
  if (!others) return missed > 1 ? `${missed} words you got wrong lately` : 'A word you got wrong lately';
  if (!missed) return `${count(others, 'word')} you don’t know from memory yet`;
  return `${count(missed, 'word')} you got wrong lately, and ${others} you don’t know from memory yet`;
}

/** Few words leave time for the step that the weekly check takes the place of. */
const SMALL_CHECK = 15;
/** The weekly check, on Sunday and until it is done. It is no second round on top of `instead` once that is done. */
function weeklyStep(state: State, today: string, instead: Part): { step: Step; small: boolean } | null {
  const { done = {}, weekly: asked = 0 } = state.days[today] ?? {};
  const left = wordsToProve(state, today).length;
  if (!done.weekly && (!left || done[instead])) return null;
  // The size of the round stays the same while it is under way.
  const all = asked + left;
  const size = done.weekly ? asked : weeklySize(all);
  const what = done.weekly
    ? left ? `${count(left, 'word')} left for tomorrow` : 'Every known word checked'
    : `Are they really in? ${size < all ? `${size} of ${all}` : size} known ${all === 1 ? 'word' : 'words'}, from memory`;
  return { step: { part: 'weekly', title: 'Weekly word check', what, minutes: weeklyMinutes(size), need: 1, have: Math.min(1, done.weekly ?? 0) }, small: size < SMALL_CHECK };
}

/** How the last tones went, once there are enough of them. */
export function tonesText(state: State): string {
  const recent = state.progress[TONES_PROGRESS]?.recent ?? [];
  return recent.length < 10 ? 'Hear it, then answer' : `You got ${recent.filter(Boolean).length} of the last ${recent.length} tones right`;
}

/** The sound lesson of the day, or how the tones went. */
function listeningText(state: State, today: string): string {
  const lesson = soundLessonToday(state, today);
  return lesson ? `Today’s sound: ${lesson.short}` : tonesText(state);
}

function numbersText(state: State, today: string): string {
  const weakest = weakestKind(state, drillsToday(state.plan, today));
  if (weakest) return `You miss these most: ${weakest.name}`;
  return phase(state.plan!, today) === 'warmup' ? 'Numbers, times and dates, mixed' : unitOf(state.plan!).numbers.focus;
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

const HOMEWORK_PARTS: Record<HomeworkPart, string> = { copy: 'Words to write by hand', questions: 'Questions', read: 'Reading out loud', talk: 'Answering out loud' };

/** What there is to write by hand, and with what. */
function paperText(state: State, today: string, page: Word[]): string {
  if (!page.length) return 'All written';
  const memory = page.filter((w) => fromMemory(state, w)).length;
  return `${count(page.length, 'word')} ${onScreen(state, today, 'paper') ? 'with your finger' : 'on paper or on the screen'}${memory ? `. ${memory} from memory` : ''}`;
}

/** The word check comes in rounds of this many words, so that it never feels endless. */
export const CHECK_ROUND = 75;
/** One tap per word takes about four seconds. */
export const checkMinutes = (words: number): number => Math.max(1, Math.round(words / 15));

/** Everything to do on a day, in the order to do it. */
export function stepsFor(state: State, today: string, canListen: boolean, writes = canWrite()): Step[] {
  const plan = state.plan!;
  const done = state.days[today]?.done ?? {};
  const step = (part: Part, title: string, what: string, minutes: number, need = 1): Step => ({ part, title, what, minutes, need, have: Math.min(need, done[part] ?? 0) });
  const unchecked = uncheckedCount(state, today);
  const checks = done.check ? `${count(unchecked, 'word')} left for the next days` : `${unchecked > CHECK_ROUND ? `${CHECK_ROUND} of ${unchecked} words` : count(unchecked, 'word')}, one tap each`;
  const check = step('check', 'Word check', unchecked ? checks : `All ${count(activeWords(state).length, 'word')} checked`, checkMinutes(Math.min(unchecked, CHECK_ROUND)));
  // What was done today stays, also when speaking waits from now on.
  const speaking = speaks(state);
  const record = done.record || (speaking && !ever(state, 'record')) ? [step('record', 'Record yourself', 'Two minutes about you, to compare later', 5)] : [];
  // It happens outside the app, so it is ticked by hand.
  const lesson = plan.lessonDays.includes(weekday(today)) ? [step('lesson', 'Lesson with your tutor', speaking ? 'Begin with the talk you practised.' : 'Read the book lesson before it.', 50)] : [];
  const given = homeworkToday(state, today);
  const part = given && nextPart(state, given);
  const homework = given ? [step('homework', 'Homework', part ? `${given.title}. ${HOMEWORK_PARTS[part]}` : given.title, PART_MINUTES.homework, partsToday(state, given, today))] : [];
  /** Homework takes the place of steps like it, so that the day does not get longer. One that is done already stays. */
  const unlessHomework = (s: Step): Step[] => (given && !s.have ? [] : [s]);
  const sentences = step('write', 'Sentences', lessonToday(state, today), PART_MINUTES.write);

  const long = weekday(today) === LONG_TALK;
  /** Until speaking begins, a full day has two rounds of new words. Once a week the second one makes place for a dialogue. */
  const rounds = !speaking && plan.minutes === 60 && !isShortDay(state, today) && !(long && phase(plan, today) !== 'warmup') ? 2 : 1;
  const session = step('session', ...wordsToday(state, today, rounds), 10, rounds);
  const weak = step('weak', 'Weak words', weakText(state, today), 10);
  const numbers = step('numbers', 'Numbers', numbersText(state, today), 5);
  const recall = recallMode(today) === 'toPinyin'
    ? step('recall', 'Read the characters', 'Words without pinyin', partMinutes(state, 'recall'))
    : step('recall', 'Today’s words again', 'The new ones and the hard ones, from memory', partMinutes(state, 'recall'));
  const page = done.paper || !writes ? [] : wordsToWrite(state, today);
  const paper = done.paper || page.length >= LEAST ? step('paper', 'Write by hand', paperText(state, today, page), PART_MINUTES.paper) : null;
  /** On some days the page takes the place of a short step. One that is done already stays. Homework may have taken it before. */
  const orPaper = (s: Step): Step[] => (paper && paperTakes(today) === s.part ? [...(s.have ? [s] : []), paper] : unlessHomework(s));
  /** What all the words are for. */
  const talk = (rounds: number): Step[] => (speaking || done.talk ? [step('talk', 'Conversation', conversationText(state, today, rounds), 5, rounds)] : []);

  // Words come first every day, because everything after them needs them.
  if (phase(plan, today) === 'warmup') {
    return [
      ...(unchecked || done.check ? [check] : []),
      session,
      weeklyStep(state, today, 'known')?.step ?? step('known', 'Words you know', 'Type them, to see which ones stick', 10),
      weak,
      ...homework,
      ...orPaper(numbers),
      ...(paper && paperTakes(today) === 'write' ? orPaper(sentences) : [sentences]),
      ...talk(1),
      ...record,
      ...lesson,
    ];
  }

  const weekly = weeklyStep(state, today, 'weak');
  const main = [...(unchecked >= CHECK_FROM || done.check ? [check] : []), session, ...(weekly ? [weekly.step] : []), ...(!weekly || weekly.small || done.weak ? [weak] : [])];
  if (isShortDay(state, today)) return [...main, ...record, ...lesson];
  const listening = canListen ? step('listening', 'Tones and listening', listeningText(state, today), 5) : step('listening', 'Meanings', 'What does each word mean?', 5);
  if (plan.minutes === 30) return [...main, ...unlessHomework(listening), ...homework, ...(speaking || done.talk ? talk(1) : [sentences]).flatMap(unlessHomework), ...record, ...lesson];
  const dialogue = step('dialogue', 'Dialogue', dialogueToday(state, today).title, 10);
  return [
    ...main,
    listening,
    ...homework,
    ...orPaper(numbers),
    ...unlessHomework(recall),
    ...orPaper(sentences),
    ...(speaking !== long || done.dialogue ? [dialogue] : []),
    // Speaking stays short while the words grow. Once a week it is longer: with help, by ear, and a minute alone.
    ...talk(long ? 3 : 1),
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
  const conversation = speaks(state) ? conversationOf(unitOf(plan)) : undefined;
  const levels = conversation && levelsOf(state, conversation);
  return [
    { title: 'New words', have: sum((d) => d.taught ?? 0), need: plan.minutes === 60 ? 50 : 25 },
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
    ...(speaks(state) ? [{ title: 'Conversations you can hold', have: CONVERSATIONS.filter((c) => isHeld(state, c)).length, need: 4, note: 'You understand every question by ear, and you answer it.' }] : []),
    { title: 'Words you know', have: sureWords(state).length, need: 250, note: 'You wrote each one from memory.' },
    { title: 'Numbers you know well', have: strong, need: kinds, note: 'Dates, times, phone numbers and more, with nine of ten right.' },
    { title: 'Book lessons finished', have: Math.min(4, plan.unit), need: 4 },
    ...(speaks(state) ? [{ title: 'A talk about your day without stopping', have: smooth ? 1 : 0, need: 1 }] : []),
  ];
}

/** Small moments worth a cheer. Each is shown once. */
export const MILESTONES: { id: string; title: string; reached: (state: State, today: string) => boolean }[] = [
  { id: 'check', title: 'Every word checked', reached: (s, t) => s.words.length > 0 && uncheckedCount(s, t) === 0 },
  { id: 'record', title: 'First recording saved', reached: (s) => ever(s, 'record') },
  { id: 'full', title: 'Your first full day', reached: (s) => Object.values(s.days).some((d) => (d.minutes ?? 0) >= 60) },
  { id: 'streak3', title: 'Three days in a row', reached: (s, t) => streak(s, t) >= 3 },
  { id: 'streak7', title: 'A whole week without a gap', reached: (s, t) => streak(s, t) >= 7 },
  { id: 'speaks', title: 'You know enough words to start speaking', reached: (s) => speaks(s) && speakFrom(s) > 0 },
  { id: 'conversation', title: 'Your first whole conversation', reached: (s) => CONVERSATIONS.some((c) => isHeld(s, c)) },
  { id: 'words100', title: 'You know 100 words', reached: (s) => sureWords(s).length >= 100 },
  { id: 'streak14', title: 'Two weeks without a gap', reached: (s, t) => streak(s, t) >= 14 },
  { id: 'words150', title: 'You know 150 words', reached: (s) => sureWords(s).length >= 150 },
  { id: 'smooth', title: 'A talk without stopping', reached: (s) => Object.values(s.plan?.talks ?? {}).includes(3) },
  { id: 'words200', title: 'You know 200 words', reached: (s) => sureWords(s).length >= 200 },
  { id: 'words250', title: 'You know 250 words', reached: (s) => sureWords(s).length >= 250 },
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

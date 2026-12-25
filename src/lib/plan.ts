import conversationsJson from '../data/conversations.json';
import unitsJson from '../data/units.json';
import { starterLessons } from './content';
import { addDays, toDate, weekStart } from './dates';
import { DRILLS, drillProgressId, earProgressId, type DrillKind } from './drills';
import { parseLine, type ParsedWord } from './parseVocab';
import type { Day, Part, PlanRecord, State, Word } from './types';
import { activeWords, addWords, bringBack, lessonNamed, putOff, wordKey } from './words';

/** A line of Chinese with its pinyin and English, kept as one text in the data files. */
export interface Line {
  hanzi: string;
  pinyin: string;
  english: string;
}
export function readLine(text: string): Line {
  const [hanzi, pinyin, english] = text.split('|') as [string, string, string];
  return { hanzi, pinyin, english };
}

/** One week of the plan. Most have a lesson of the HSK 1 book. */
export interface Unit {
  kind: 'lesson' | 'review' | 'test';
  title: string;
  lesson?: number;
  /** The lessons a review week goes back to. */
  reviews?: number[];
  link?: string;
  /** Words of the book lesson, as on the Add screen. Lesson 5 is already in vocab.json. */
  words?: string[];
  /** Words that people use all the time, in the order of how often. */
  small?: string[];
  /** Things to say when a conversation gets stuck. */
  phrases?: string[];
  /** Another meaning for a word from an earlier lesson. */
  also?: string[];
  /** Words of the book lesson that people rarely say. They wait. */
  later?: string[];
  talk: { topic: string; minutes: number; cover: string[]; lines: string[] };
  /** No kinds means all of them. */
  numbers: { focus: string; kinds: string[] };
}
export const UNITS = unitsJson as Unit[];

const FIRST_DAY = '2026-12-28';
export const MONTH_DAYS = 31;
/** The day counts from here on, whatever was done in it. */
export const DAY_MINUTES = 15;
/** The good sign after a month: this many days done. */
export const MONTH_GOAL = 24;

export function newPlan(today: string): PlanRecord {
  const start = today < addDays(FIRST_DAY, 7) ? FIRST_DAY : today;
  return { start, month: 1, unit: 0, since: weekStart(start), minutes: 60, lessonDays: [], talks: {}, notes: {}, sentences: [], reached: [] };
}

export const unitOf = (plan: PlanRecord): Unit => UNITS[plan.unit]!;
export const unitName = (unit: Unit): string => (unit.lesson ? `Lesson ${unit.lesson}: ${unit.title}` : unit.title);
export const courseLink = (unit: Unit): string =>
  unit.link ?? `https://chinesemocktest.com/course/hsk1/lesson-${unit.lesson ?? unit.reviews![0]}`;
export const drillKinds = (unit: Unit): DrillKind[] =>
  unit.numbers.kinds.length ? DRILLS.filter((k) => unit.numbers.kinds.includes(k.id)) : DRILLS;
/** Before the first week only the short ones, because nothing about the long ones has been explained yet. */
const EASY = ['n99', 'n999', 'hour', 'weekday', 'monthDay'];
export const drillsToday = (plan: PlanRecord | undefined, today: string): DrillKind[] =>
  plan && phase(plan, today) !== 'warmup' ? drillKinds(unitOf(plan)) : DRILLS.filter((k) => EASY.includes(k.id));

const parse = (lines: string[] = []): ParsedWord[] => lines.map((l) => parseLine(l) as ParsedWord);

/** Words in the order in which the conversations of these weeks need them, and then the others. Week 0 is before the plan. */
export function byNeed<T extends { hanzi: string }>(words: T[], weeks: number[]): T[] {
  const said = JSON.stringify(conversationsJson.filter((c) => weeks.includes(c.unit)));
  const place = ({ hanzi }: T) => (said.includes(hanzi) ? said.indexOf(hanzi) : Infinity);
  return [...words].sort((a, b) => place(a) - place(b) || 0);
}

/** Lesson 5 is one of the starter lessons. */
const starterWords = (unit: Unit) => (unit.words || !unit.lesson ? [] : (starterLessons.find((l) => l.lesson.startsWith(`Lesson ${unit.lesson}:`))?.words ?? []));

/** The words a unit brings in, by key. */
function unitKeys(unit: Unit): string[] {
  const words = [...parse(unit.small), ...parse(unit.words), ...starterWords(unit).filter((w) => !w.later), ...parse(unit.phrases)];
  return byNeed(words, [UNITS.indexOf(unit) + 1]).map(wordKey);
}
/** The words to learn in a week, those of its conversation first. */
export function unitWords(state: State, unit: Unit): Word[] {
  const words = new Map(activeWords(state).map((w) => [wordKey(w), w]));
  return unitKeys(unit).flatMap((key) => words.get(key) ?? []);
}
/** The words of the book lesson that wait. */
export function waitingWords(state: State, unit: Unit): Word[] {
  const keys = [...unitKeys(unit), ...[...starterWords(unit), ...parse(unit.later)].map(wordKey)];
  return state.words.filter((w) => w.later && keys.includes(wordKey(w)));
}

/** The list for words that belong to no lesson of the book. */
const EVERYDAY = 'Everyday words';
/** Adds the words of every unit that has begun. Words that were deleted stay deleted. */
export function addUnitWords(state: State, today: string, now: Date): void {
  const { plan } = state;
  if (!plan || today < plan.start) return;
  UNITS.slice(0, plan.unit + 1).forEach((unit, i) => {
    const add = (lesson: string, lines: string[] = [], mark = '', later = false) => {
      const words = parse(lines).map((w) => ({ ...w, later }));
      const fresh = words.filter((w) => !state.seeded.includes(mark + wordKey(w)));
      if (!fresh.length) return;
      state.seeded.push(...fresh.map((w) => mark + wordKey(w)));
      const have = new Set(state.words.map(wordKey));
      // A second meaning goes to a word that is there, and a new word is only added if it is not.
      const wanted = fresh.filter((w) => have.has(wordKey(w)) === !!mark);
      const at = new Date(now.getTime() + i);
      if (wanted.length) addWords(state, lessonNamed(state, lesson, at).id, wanted, at);
    };
    const own = unit.lesson ? unitName(unit) : EVERYDAY;
    add(EVERYDAY, unit.small);
    add('Useful phrases', unit.phrases);
    add(own, unit.words);
    add(own, unit.also, 'also ');
    add(own, unit.later, '', true);
    putOff(state, parse(unit.later).map(wordKey));
    bringBack(state, unitKeys(unit));
  });
}

export type Phase = 'warmup' | 'month' | 'over';
/** Where today is: before the month, in it, or after its last day. */
export function phase(plan: PlanRecord, today: string): Phase {
  if (today < plan.start) return 'warmup';
  return today < addDays(plan.start, MONTH_DAYS) ? 'month' : 'over';
}

const daysBetween = (from: string, to: string): number => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
/** 1 for the first day of the month. */
export const dayNumber = (plan: PlanRecord, today: string): number => daysBetween(plan.start, today) + 1;
export const daysToStart = (plan: PlanRecord, today: string): number => daysBetween(today, plan.start);

/** 1 is Monday and 7 is Sunday. */
export const weekday = (day: string): number => toDate(day).getDay() || 7;

/** A new week has begun, so the learner chooses: the next lesson, or one more week on this one. */
export const weekIsOver = (plan: PlanRecord, today: string): boolean => phase(plan, today) !== 'warmup' && today >= addDays(plan.since, 7);

export function moveOn(state: State, unit: number, today: string, now: Date): void {
  const plan = state.plan!;
  plan.unit = Math.min(UNITS.length - 1, Math.max(0, unit));
  plan.since = weekStart(today < plan.start ? plan.start : today);
  addUnitWords(state, today, now);
}

/** Minutes for finishing a part once. The word check counts its own, because its length differs. Homework has several parts. */
export const PART_MINUTES: Record<Part, number> = {
  check: 0, known: 10, session: 10, homework: 4, listening: 5, recall: 5, dialogue: 15, numbers: 5, talk: 5, write: 5, record: 5, lesson: 50, review: 15, extra: 5,
};

export const dayRecord = (state: State, day: string): Day => (state.days[day] ??= { answered: 0, correct: 0, minutes: 0 });

export function finishPart(state: State, part: Part, today: string, times = 1): void {
  const day = dayRecord(state, today);
  day.done = { ...day.done, [part]: Math.max(0, (day.done?.[part] ?? 0) + times) };
  day.minutes = Math.max(0, (day.minutes ?? 0) + times * PART_MINUTES[part]);
}

export const dayCounts = (day: Day | undefined): boolean => (day?.minutes ?? 0) >= DAY_MINUTES;

/** Days from before the plan have no minutes. Ten answers made a day then, and they still count. */
export function addOldMinutes(state: State): void {
  for (const day of Object.values(state.days)) day.minutes ??= day.answered >= 10 ? DAY_MINUTES : 0;
}

/** The minutes this phone knows about, on top of what was learned before the app. */
export const hoursSoFar = (state: State): number => 30 + Object.values(state.days).reduce((n, d) => n + (d.minutes ?? 0), 0) / 60;

export interface MonthDay {
  day: string;
  state: 'full' | 'done' | 'saved' | 'missed' | 'today' | 'later';
}
export function monthDays(state: State, today: string): MonthDay[] {
  const plan = state.plan!;
  return Array.from({ length: MONTH_DAYS }, (_, i) => addDays(plan.start, i)).map((day) => {
    const record = state.days[day];
    if (dayCounts(record)) return { day, state: (record!.minutes ?? 0) >= plan.minutes ? 'full' : 'done' };
    if (record?.saved) return { day, state: 'saved' };
    return { day, state: day === today ? 'today' : day < today ? 'missed' : 'later' };
  });
}
export const daysDone = (state: State, today: string): number => monthDays(state, today).filter((d) => d.state === 'full' || d.state === 'done').length;

/** Every day that ever counted, the warm-up too. */
export const flowersSoFar = (state: State): number => Object.values(state.days).filter(dayCounts).length;

/** The kinds of numbers that the first month is about. */
const MONTH_KINDS = ['weekday', 'monthDay', 'fullDate', 'hour', 'minute', 'part', 'phone', 'n99', 'n999'];
/** Nine of ten right, with writing and hearing taken together. */
export const strongKinds = (state: State): [strong: number, all: number] => [
  MONTH_KINDS.filter((id) => {
    const recent = [drillProgressId({ id }), earProgressId({ id })].flatMap((key) => state.progress[key]?.recent ?? []);
    return recent.length >= 10 && recent.filter(Boolean).length >= recent.length * 0.9;
  }).length,
  MONTH_KINDS.length,
];

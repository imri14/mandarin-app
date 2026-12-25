import conversationsJson from '../data/conversations.json';
import unitsJson from '../data/units.json';
import { starterLessons } from './content';
import { addDays, toDate, weekStart } from './dates';
import { DRILLS, drillProgressId, earProgressId, type DrillKind } from './drills';
import { parseLine, type ParsedWord } from './parseVocab';
import { isFresh } from './progress';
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
  /** Other words that people say a lot. They come after those of the week, and the next week does not wait for them. */
  more?: string[];
  /** Another meaning for a word from an earlier lesson. */
  also?: string[];
  /** Words of the book lesson that people rarely say. They wait. */
  later?: string[];
  talk: { topic: string; minutes: number; cover: string[]; lines: string[] };
  /** No kinds means all of them. */
  numbers: { focus: string; kinds: string[] };
}
export const UNITS = unitsJson as Unit[];

export const FIRST_DAY = '2026-12-28';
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

type UnitWord = ParsedWord & { key: string };
/** Each line of the units is read only once, because there are many. */
const read = new Map<string, UnitWord>();
function parseUnitLine(line: string): UnitWord {
  const known = read.get(line);
  if (known) return known;
  const word = parseLine(line) as ParsedWord;
  const found = { ...word, key: wordKey(word) };
  read.set(line, found);
  return found;
}
const parse = (lines: string[] = []): UnitWord[] => lines.map(parseUnitLine);
const keysOf = (lines?: string[]): string[] => parse(lines).map((w) => w.key);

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
const KEYS = new Map(UNITS.map((unit) => [unit, { week: unitKeys(unit), more: keysOf(unit.more) }]));
/** The words to learn in a week, those of its conversation first. */
export function unitWords(state: State, unit: Unit): Word[] {
  const words = new Map(activeWords(state).map((w) => [wordKey(w), w]));
  return KEYS.get(unit)!.week.flatMap((key) => words.get(key) ?? []);
}
/** All words that the units bring, in the order to learn them: this week's, what is left of the weeks before it, and then those of the next weeks. */
export function planWords(state: State): Word[] {
  const words = new Map(activeWords(state).map((w) => [wordKey(w), w]));
  const now = state.plan?.unit ?? 0;
  return [now, ...UNITS.keys()].flatMap((i) => Object.values(KEYS.get(UNITS[i]!)!).flat()).flatMap((key) => {
    const word = words.get(key);
    return word && words.delete(key) ? word : [];
  });
}
/** Words that come with a card, so the word check leaves them out. The starter words are not among them. */
const WITH_CARD = new Set(UNITS.flatMap((u) => [u.small, u.words, u.phrases, u.more].flatMap((lines) => keysOf(lines))));
/** Words that were never asked. This week's are left out, because each of them gets its card. */
export function wordsToCheck(state: State, today: string): Word[] {
  const { plan } = state;
  const week = new Set(plan && phase(plan, today) !== 'warmup' ? KEYS.get(unitOf(plan))!.week : []);
  return activeWords(state).filter((w) => !state.progress[w.id] && !WITH_CARD.has(wordKey(w)) && !week.has(wordKey(w)));
}

/** The list for words that belong to no lesson of the book. */
const EVERYDAY = 'Everyday words';
/** So many new words are always there, enough for two days. */
const READY = 30;
/** Adds the words of every unit that has begun, and of the next ones as soon as few new words are left. Words that were deleted stay deleted. */
export function addUnitWords(state: State, now: Date): void {
  const { plan } = state;
  if (!plan) return;
  const few = () => planWords(state).filter((w) => isFresh(state.progress[w.id])).length < READY;
  UNITS.forEach((unit, i) => {
    if (i > plan.unit && !few()) return;
    const add = (lesson: string, lines: string[] = [], mark = '', later = false) => {
      const words = parse(lines).map((w) => ({ ...w, later }));
      const fresh = words.filter((w) => !state.seeded.includes(mark + w.key));
      if (!fresh.length) return;
      state.seeded.push(...fresh.map((w) => mark + w.key));
      const have = new Set(state.words.map(wordKey));
      // A second meaning goes to a word that is there, and a new word is only added if it is not.
      const wanted = fresh.filter((w) => have.has(w.key) === !!mark);
      const at = new Date(now.getTime() + i);
      if (wanted.length) addWords(state, lessonNamed(state, lesson, at).id, wanted, at);
    };
    const own = unit.lesson ? unitName(unit) : EVERYDAY;
    add(EVERYDAY, unit.small);
    add('Useful phrases', unit.phrases);
    add(EVERYDAY, unit.more);
    add(own, unit.words);
    add(own, unit.also, 'also ');
    add(own, unit.later, '', true);
    putOff(state, keysOf(unit.later));
    bringBack(state, Object.values(KEYS.get(unit)!).flat());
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

/** Seven days on one lesson, so another week begins. */
export const weekIsOver = (plan: PlanRecord, today: string): boolean => phase(plan, today) !== 'warmup' && today >= addDays(plan.since, 7);

export function moveOn(state: State, unit: number, today: string, now: Date): void {
  const plan = state.plan!;
  plan.unit = Math.min(UNITS.length - 1, Math.max(0, unit));
  plan.since = weekStart(today < plan.start ? plan.start : today);
  addUnitWords(state, now);
}

/** Minutes for finishing a part once. The word checks count their own, because their length differs. Homework has several parts. */
export const PART_MINUTES: Record<Part, number> = {
  check: 0, weekly: 0, known: 10, session: 10, weak: 10, homework: 4, listening: 5, recall: 10, dialogue: 10, numbers: 5, talk: 5, write: 5, paper: 5, record: 5, lesson: 50, review: 15, cards: 2, extra: 5,
};

/** Conversations and recordings of yourself wait until there are enough words. lib/speaking.ts decides when. */
export const speaks = (state: State): boolean => !!state.plan?.speaks;

/** Until speaking begins, its time goes to words. */
export const partMinutes = (state: State, part: Part): number => PART_MINUTES[part] + (part === 'recall' && !speaks(state) ? 5 : 0);

export const dayRecord = (state: State, day: string): Day => (state.days[day] ??= { answered: 0, correct: 0, minutes: 0 });

export function finishPart(state: State, part: Part, today: string, times = 1): void {
  const day = dayRecord(state, today);
  day.done = { ...day.done, [part]: Math.max(0, (day.done?.[part] ?? 0) + times) };
  day.minutes = Math.max(0, (day.minutes ?? 0) + times * partMinutes(state, part));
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

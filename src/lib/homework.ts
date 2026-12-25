import homeworkJson from '../data/homework.json';
import { translations } from './content';
import { addDays, shortDate, toDate } from './dates';
import { WEEKDAYS } from './drills';
import { readLine, unitOf, weekday, type Line } from './plan';
import { shuffle, type Random } from './random';
import type { Pick } from './scheduler';
import { monthDayWays, weekdayWays } from './timesAndDates';
import type { Answer, Mode, State, Word } from './types';

/** Homework that the tutor gave. It always ends with a talk, and the other parts can be left out. */
export interface Homework {
  id: string;
  /** It belongs to the week of this lesson. */
  lesson: number;
  title: string;
  /** Words from vocab.json to copy by hand. */
  copy?: string[];
  /** Exercises by their id, and dates or numbers such as monthDay:3-8. Each group is shuffled, their order stays. */
  questions?: { mode: Mode; items: string[] }[];
  /** Ids of translations. Their Chinese is read out loud. */
  read?: string[];
  /** Something else to read out loud, that is not in the app. */
  readAlso?: string;
  /** Each has a question to answer out loud, and then right answers. {date}, {day} and {tomorrow} depend on the day. */
  talk: string[][];
}
export const HOMEWORK = homeworkJson as Homework[];

/** The parts in the usual order. Reading out loud comes before the talk, because it helps with it. */
const PARTS = ['copy', 'questions', 'read', 'talk'] as const;
export type HomeworkPart = (typeof PARTS)[number];
export const partsOf = (homework: Homework): HomeworkPart[] => PARTS.filter((part) => homework[part]);

/** The day on which each finished part was finished. */
const finished = (state: State, { id }: Homework): string[] => state.plan?.homework?.[id] ?? [];
function finishedParts(state: State, homework: Homework): string[] {
  const count = finished(state, homework).length;
  const parts = state.plan?.homeworkParts?.[homework.id];
  return parts?.length === count ? parts : partsOf(homework).slice(0, count);
}
/** The first part that is open. On a day without paper, copying words comes after everything else. */
export function nextPart(state: State, homework: Homework, today?: string): HomeworkPart | undefined {
  const done = finishedParts(state, homework);
  const open = partsOf(homework).filter((part) => !done.includes(part));
  return (today && state.days[today]?.noPaper && open.find((part) => part !== 'copy')) || open[0];
}
export const lastDay = (state: State, homework: Homework): string | undefined => finished(state, homework).at(-1);
export const partsLeft = (state: State, homework: Homework): number => partsOf(homework).length - finished(state, homework).length;
/** How many parts there were to do when the day began. */
export const partsToday = (state: State, homework: Homework, today: string): number =>
  partsOf(homework).length - finished(state, homework).filter((day) => day !== today).length;

export const homeworkOfWeek = (state: State): Homework[] => (state.plan ? HOMEWORK.filter((x) => x.lesson === unitOf(state.plan!).lesson) : []);
/** The homework that is on the list today, one at a time. It leaves the list on the day after its last part. */
export const homeworkToday = (state: State, today: string): Homework | undefined =>
  homeworkOfWeek(state).find((x) => nextPart(state, x) || lastDay(state, x) === today);

export function finishHomeworkPart(state: State, homework: Homework, today: string): void {
  const part = nextPart(state, homework, today);
  if (!part) return;
  const plan = state.plan!;
  plan.homeworkParts = { ...plan.homeworkParts, [homework.id]: [...finishedParts(state, homework), part] };
  plan.homework = { ...plan.homework, [homework.id]: [...finished(state, homework), today] };
}

export const homeworkPicks = (homework: Homework, random: Random = Math.random): Pick[] =>
  (homework.questions ?? []).flatMap(({ mode, items }) => shuffle(items, random).map((itemId) => ({ mode, itemId })));

/** Characters, pinyin and English of a line, with today's date and day in its gaps. */
function onDay(text: string, today: string): Line {
  const date = toDate(today);
  const dayGap = (day: string): [Answer, string] => [weekdayWays(weekday(day)).answers[0]!, WEEKDAYS[weekday(day) - 1]!];
  const gaps: Record<string, [Answer, string]> = {
    date: [monthDayWays(date.getMonth() + 1, date.getDate()).answers[0]!, shortDate(today)],
    day: dayGap(today),
    tomorrow: dayGap(addDays(today, 1)),
  };
  const fill = (part: string, read: (gap: [Answer, string]) => string) => part.replace(/\{(\w+)\}/g, (_, name: string) => read(gaps[name]!));
  const { hanzi, pinyin, english } = readLine(text);
  return { hanzi: fill(hanzi, ([a]) => a.hanzi), pinyin: fill(pinyin, ([a]) => a.pinyin), english: fill(english, ([, e]) => e) };
}
export const talkQuestions = ({ talk }: Homework): Line[] => talk.map(([question]) => readLine(question!));
/** The right answers to each question. */
export const answersToTalk = ({ talk }: Homework, today: string): Line[][] => talk.map(([, ...answers]) => answers.map((a) => onDay(a, today)));
export const talkAnswers = (homework: Homework, today: string): Line[] => answersToTalk(homework, today).flat();

/** As they are on the learner's own list. */
export const wordsToCopy = (state: State, { copy = [] }: Homework): Word[] => copy.flatMap((hanzi) => state.words.find((w) => w.hanzi === hanzi) ?? []);
export const linesToRead = ({ read = [] }: Homework): Line[] =>
  read.map((id) => {
    const { english, answers } = translations.find((t) => t.id === id)!;
    return { ...answers[0]!, english };
  });

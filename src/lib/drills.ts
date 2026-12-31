import { DIGITS, joinWays, LIANG, numberWays, numberWhy, say, type Ways } from './numerals';
import { between, fixedSet, oneOf, pickWeighted, type Random } from './random';
import type { Pick } from './scheduler';
import {
  clockWays, clockWhy, everydayWays, monthDayWays, monthDayWhy, monthWays, partsAt, partWays, partWhy, timetableWays, weekdayWays, weekdayWhy, yearWays,
  type Part,
} from './timesAndDates';
import type { Answer, Mode, Progress, State } from './types';

/** Which keys fit the answer: characters to write it, or digits to type what was heard. */
export type KeySet =
  | 'number' | 'clock' | 'time' | 'weekday' | 'date' | 'dayTime' | 'dateTime' | 'price' | 'count'
  | 'numberDigits' | 'digits' | 'clockDigits' | 'halfDigits' | 'pointDigits' | 'dayDigits' | 'days';

/** One random number, time or date to write in Chinese. */
export interface Drill extends Ways {
  ask: string;
  /** What is shown, such as 35,020 or 8:05 p.m. */
  text: string;
  why: string;
  keys: KeySet;
  /** Only for numbers, so that a wrong answer can be told which number it was. */
  number?: number;
  /** What the voice has to read, if the characters alone would sound different. */
  voice?: string;
}
/** What the voice says for the usual answer. */
export const spoken = (drill: Drill): string => drill.voice ?? drill.answers[0]!.hanzi;

export type DrillGroup = 'small' | 'big' | 'times' | 'dates' | 'daily';
export const GROUP_NAMES: Record<DrillGroup, string> = {
  small: 'Small numbers',
  big: 'Big numbers',
  times: 'Times',
  dates: 'Dates',
  daily: 'Phone, prices, counting',
};

export interface DrillKind {
  id: string;
  group: DrillGroup;
  name: string;
  /** All values that can come up, as text. */
  values: () => string[];
  /** One of them. `read` makes the same question from it every time. */
  draw: (random: Random) => string;
  read: (value: string) => Drill;
}

const lines = (...notes: (string | string[])[]): string => notes.flat().join('\n');

/** The digits that trip people up, 0 and 2, come up more often. */
const TRICKY = [0, 0, 0, 1, 2, 2, 3, 4, 5, 6, 7, 8, 9];

/** `round` is the share of numbers with only the first digits filled in, such as 250,000. */
function randomNumber(length: number, round: number, random: Random): string {
  const filled = random() < round ? between(1, 3, random) : length;
  return Array.from({ length }, (_, i) => (i < filled ? oneOf(i ? TRICKY : TRICKY.slice(3), random) : 0)).join('');
}

/** A kind as it is written below, with a free draw and the number of values to take from it. */
type Free = Omit<DrillKind, 'values'> & { size: number };

const numbers = (id: string, group: DrillGroup, name: string, size: number, draw: DrillKind['draw']): Free => ({
  id,
  group,
  name,
  size,
  draw,
  read: (value) => {
    const number = Number(value);
    return { ...numberWays(number), ask: 'Write this number in Chinese', text: number.toLocaleString('en-US'), why: numberWhy(number), keys: 'number', number };
  },
});

const two = (n: number): string => String(n).padStart(2, '0');
const readClock = (value: string): [number, number] => value.split(':').map(Number) as [number, number];
const clockText = (hour: number, minute: number): string =>
  hour === 12 && !minute ? '12:00 noon' : `${hour % 12 || 12}:${two(minute)} ${hour < 12 ? 'a.m.' : 'p.m.'}`;
/** The minutes people say most. */
const COMMON_MINUTES = [0, 0, 5, 10, 15, 15, 20, 30, 30, 30, 40, 45, 45, 50];

/** The part of the day only needs a note where the choice is not obvious. */
const everydayWhy = (hour: number, minute: number): string[] => [partWhy(partsAt(hour)[0]!), ...clockWhy(hour % 12 || 12, minute)];

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_PARTS: Record<string, Part[]> = { morning: ['上午', '早上'], afternoon: ['下午'], evening: ['晚上'] };

/** A number in front of a measure word: 2 is 两, but 12 and 22 end in 二. */
export const amountWays = (n: number): Ways => (n === 2 ? { answers: [LIANG], also: [] } : numberWays(n));

/** Phone, room and bus numbers go digit by digit, and 1 is yāo. */
function digitWays(digits: string): Ways {
  const read = (one: string): Answer => {
    const said = [...digits].map((d) => (d === '1' ? say('一', one) : DIGITS[Number(d)]!));
    return say(said.map((d) => d.hanzi).join(''), said.map((d) => d.pinyin).join(' '));
  };
  return { answers: [read('yāo')], also: digits.includes('1') ? [read('yī')] : [] };
}

const and = (a: Answer, b: Answer): Answer => say(a.hanzi + b.hanzi, `${a.pinyin} ${b.pinyin}`);
/** 12.5 is 十二块五, or 十二块五毛. The unit said last can be left out. */
export function priceWays(yuan: number, jiao: number, fen = 0): Ways {
  const digit = (n: number, unit: Answer) => and(n === 2 ? LIANG : DIGITS[n]!, unit);
  const kuai = say('块', 'kuài');
  const mao = say('毛', 'máo');
  const small = fen ? [and(digit(jiao, mao), DIGITS[fen]!), and(and(digit(jiao, mao), DIGITS[fen]!), say('分', 'fēn'))] : [digit(jiao, mao)];
  if (!yuan) return { answers: small, also: small.map((a) => and(a, say('钱', 'qián'))) };
  const whole = amountWays(yuan).answers.map((a) => and(a, kuai));
  const change = !jiao ? [] : fen ? small : [DIGITS[jiao]!, ...small];
  const answers = change.length ? whole.flatMap((w) => change.map((c) => and(w, c))) : whole;
  const long = change.length ? whole.map((w) => and(w, small.at(-1)!)) : whole;
  const written = amountWays(yuan).answers.map((a) => and(a, say('元', 'yuán')));
  return { answers, also: [...long.map((a) => and(a, say('钱', 'qián'))), ...(change.length ? [] : written)] };
}

/** Things to count, all from the first lessons: English for one, for many, measure word and noun. */
const THINGS: Record<string, [string, string, Answer, Answer]> = {
  tea: ['cup of tea', 'cups of tea', say('杯', 'bēi'), say('茶', 'chá')],
  coffee: ['cup of coffee', 'cups of coffee', say('杯', 'bēi'), say('咖啡', 'kāfēi')],
  water: ['cup of water', 'cups of water', say('杯', 'bēi'), say('水', 'shuǐ')],
  book: ['book', 'books', say('本', 'běn'), say('书', 'shū')],
  person: ['person', 'people', say('个', 'ge'), say('人', 'rén')],
  student: ['student', 'students', say('个', 'ge'), say('学生', 'xuésheng')],
  child: ['child', 'children', say('个', 'ge'), say('孩子', 'háizi')],
  cat: ['cat', 'cats', say('只', 'zhī'), say('猫', 'māo')],
};
export function countWays(n: number, thing: string): Ways {
  const [, , measure, noun] = THINGS[thing]!;
  const counted = and(measure, noun);
  const amounts = n === 1 ? [say('一', measure.hanzi === '个' ? 'yí' : 'yì')] : amountWays(n).answers;
  return { answers: amounts.map((a) => and(a, counted)), also: [] };
}
export const countText = (n: number, thing: string): string => `${n} ${THINGS[thing]![n === 1 ? 0 : 1]}`;

export const utc = (year: number, month: number, day: number): Date => new Date(Date.UTC(year, month - 1, day));
/** The day and its month stay on one line. */
const english = (date: Date, options: Intl.DateTimeFormatOptions): string =>
  date.toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' }).replace(/(\d) /, '$1\u00a0');

const FREE: Free[] = [
  numbers('n99', 'small', '11 to 99', 89, (r) => String(between(11, 99, r))),
  numbers('n999', 'small', '100 to 999', 100, (r) => randomNumber(3, 0.2, r)),
  numbers('n9999', 'big', '1,000 to 9,999', 100, (r) => randomNumber(4, 0.3, r)),
  numbers('n99999', 'big', '10,000 to 99,999', 100, (r) => randomNumber(5, 0.35, r)),
  numbers('millions', 'big', '100,000 to 99,999,999', 100, (r) => randomNumber(between(6, 8, r), 0.65, r)),
  {
    id: 'hour',
    group: 'times',
    name: 'Full, half and quarter hours',
    size: 48,
    draw: (r) => `${between(1, 12, r)}:${oneOf(['00', '15', '30', '45'], r)}`,
    read: (value) => {
      const [hour, minute] = readClock(value);
      const why = clockWhy(hour, minute);
      return { ...clockWays(hour, minute), ask: 'Write this time in Chinese', text: value, why: lines(why.length ? why : 'Number + 点.'), keys: 'clock' };
    },
  },
  {
    id: 'minute',
    group: 'times',
    name: 'Hours and minutes',
    size: 60,
    draw: (r) => {
      const minute = r() < 0.5 ? between(1, 9, r) : oneOf([10, 20, 25, 35, 40, 50, 55, between(11, 14, r), between(16, 29, r), between(31, 44, r), between(46, 59, r)], r);
      return `${between(1, 12, r)}:${two(minute)}`;
    },
    read: (value) => {
      const [hour, minute] = readClock(value);
      return { ...clockWays(hour, minute), ask: 'Write this time in Chinese', text: value, why: lines(clockWhy(hour, minute)), keys: 'clock' };
    },
  },
  {
    id: 'part',
    group: 'times',
    name: 'Morning, afternoon and evening',
    size: 60,
    draw: (r) => `${r() < 0.1 ? between(1, 4, r) : between(5, 23, r)}:${two(oneOf(COMMON_MINUTES, r))}`,
    read: (value) => {
      const [hour, minute] = readClock(value);
      return {
        ...everydayWays(hour, minute),
        ask: 'Write this time with the part of the day',
        text: clockText(hour, minute),
        why: lines('The part of the day comes first.', everydayWhy(hour, minute)),
        keys: 'time',
      };
    },
  },
  {
    id: 'timetable',
    group: 'times',
    name: '24-hour clock',
    size: 50,
    draw: (r) => `${r() < 0.1 ? 0 : between(13, 23, r)}:${two(r() < 0.5 ? oneOf(COMMON_MINUTES, r) : between(1, 59, r))}`,
    read: (value) => {
      const [hour, minute] = readClock(value);
      return {
        ...timetableWays(hour, minute),
        ask: 'Write this 24-hour time in Chinese',
        text: `${two(hour)}:${two(minute)}`,
        why: lines(
          `Say the hour as it is on a timetable. In everyday speech it is ${everydayWays(hour, minute).answers[0]!.hanzi}.`,
          minute && minute < 10 ? clockWhy(hour, minute) : [],
        ),
        keys: 'clock',
      };
    },
  },
  {
    id: 'weekday',
    group: 'dates',
    name: 'Days of the week',
    size: 28,
    draw: (r) => `${between(1, 7, r)}${r() < 0.4 ? '' : ` ${oneOf(Object.keys(DAY_PARTS), r)}`}`,
    read: (value) => {
      const [day, part] = value.split(' ');
      const weekday = weekdayWays(Number(day));
      return {
        ...(part ? joinWays(weekday, partWays(DAY_PARTS[part]!)) : weekday),
        ask: 'Write this day in Chinese',
        text: [WEEKDAYS[Number(day) - 1], part].filter(Boolean).join(' '),
        why: lines(weekdayWhy(Number(day)), part ? 'The part of the day comes after it.' : []),
        keys: 'weekday',
      };
    },
  },
  {
    id: 'month',
    group: 'dates',
    name: 'Months',
    size: 12,
    draw: (r) => String(between(1, 12, r)),
    read: (value) => {
      const month = Number(value);
      return {
        ...monthWays(month),
        ask: 'Write this month in Chinese',
        text: english(utc(2024, month, 1), { month: 'long' }),
        why: `The months have numbers: ${month} + 月.`,
        keys: 'date',
      };
    },
  },
  {
    id: 'monthDay',
    group: 'dates',
    name: 'Month and day',
    size: 366,
    draw: (r) => {
      const month = between(1, 12, r);
      return `${month}-${between(1, utc(2024, month + 1, 0).getUTCDate(), r)}`;
    },
    read: (value) => {
      const [month, day] = value.split('-').map(Number) as [number, number];
      return {
        ...monthDayWays(month, day),
        ask: 'Write this date in Chinese',
        text: english(utc(2024, month, day), { month: 'long', day: 'numeric' }),
        why: lines(monthDayWhy(month, day)),
        keys: 'date',
      };
    },
  },
  {
    id: 'year',
    group: 'dates',
    name: 'Years',
    size: 60,
    draw: (r) => String(r() < 0.5 ? between(1950, 1999, r) : between(2000, 2035, r)),
    read: (value) => ({
      ...yearWays(Number(value)),
      ask: 'Write this year in Chinese',
      text: value,
      why: 'Read a year digit by digit, then add 年.',
      keys: 'date',
    }),
  },
  {
    id: 'fullDate',
    group: 'dates',
    name: 'Full dates',
    size: 40,
    draw: (r) => `${utc(between(2020, 2032, r), 1, between(1, 365, r)).toISOString().slice(0, 10)}${r() < 0.5 ? ' weekday' : ''}`,
    read: (value) => {
      const [date, weekday] = value.split(' ');
      const [year, month, day] = date!.split('-').map(Number) as [number, number, number];
      const at = utc(year, month, day);
      const monthDay = monthDayWays(month, day);
      return {
        ...(weekday ? joinWays(monthDay, weekdayWays(at.getUTCDay() || 7)) : joinWays({ answers: yearWays(year).answers, also: [] }, monthDay)),
        ask: 'Write this date in Chinese',
        text: english(at, { month: 'long', day: 'numeric', ...(weekday ? { weekday: 'long' } : { year: 'numeric' }) }),
        why: lines('From big to small: year, month, day, day of the week.', weekday ? weekdayWhy(at.getUTCDay() || 7) : 'The year is read digit by digit.'),
        keys: 'date',
      };
    },
  },
  {
    id: 'dayTime',
    group: 'dates',
    name: 'Day and time',
    size: 40,
    draw: (r) => `${between(1, 7, r)} ${between(6, 22, r)}:${two(oneOf(COMMON_MINUTES, r))}`,
    read: (value) => {
      const [day, time] = value.split(' ');
      const [hour, minute] = readClock(time!);
      return {
        ...joinWays(weekdayWays(Number(day)), everydayWays(hour, minute)),
        ask: 'Write this day and time in Chinese',
        text: `${WEEKDAYS[Number(day) - 1]}, ${clockText(hour, minute)}`,
        why: lines('From big to small: day, part of the day, time on the clock.', everydayWhy(hour, minute)),
        keys: 'dayTime',
      };
    },
  },
  {
    id: 'dateTime',
    group: 'dates',
    name: 'Date and time',
    size: 40,
    draw: (r) => {
      const month = between(1, 12, r);
      return `${month}-${between(1, utc(2024, month + 1, 0).getUTCDate(), r)} ${between(6, 22, r)}:${two(oneOf(COMMON_MINUTES, r))}`;
    },
    read: (value) => {
      const [date, time] = value.split(' ');
      const [month, day] = date!.split('-').map(Number) as [number, number];
      const [hour, minute] = readClock(time!);
      return {
        ...joinWays(monthDayWays(month, day), everydayWays(hour, minute)),
        ask: 'Write this date and time in Chinese',
        text: `${english(utc(2024, month, day), { month: 'long', day: 'numeric' })}, ${clockText(hour, minute)}`,
        why: lines('From big to small: month, day, part of the day, time on the clock.', everydayWhy(hour, minute)),
        keys: 'dateTime',
      };
    },
  },
  {
    id: 'phone',
    group: 'daily',
    name: 'Phone and room numbers',
    size: 50,
    // Mostly short ones, because a full phone number has eleven digits.
    draw: (r) => {
      const digits = (n: number) => Array.from({ length: n }, () => oneOf([0, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9], r)).join('');
      return r() < 0.35 ? `1${oneOf([3, 5, 7, 8, 9], r)}${digits(9)}` : `${between(1, 9, r)}${digits(between(2, 4, r))}`;
    },
    read: (value) => {
      const long = value.length === 11;
      const groups = long ? [value.slice(0, 3), value.slice(3, 7), value.slice(7)] : [value];
      return {
        ...digitWays(value),
        ask: long ? 'Write this phone number in Chinese' : 'Write this room number, digit by digit',
        text: groups.join(' '),
        // 幺 is always read yāo, and the commas are short stops.
        voice: groups.map((g) => digitWays(g).answers[0]!.hanzi.replace(/一/g, '幺')).join('，'),
        why: lines('Say it digit by digit, with no 十 or 百.', value.includes('1') ? '1 is yāo here, so that nobody hears 七 qī.' : [], value.includes('2') ? '2 is 二, never 两.' : []),
        keys: 'number',
      };
    },
  },
  {
    id: 'price',
    group: 'daily',
    name: 'Prices',
    size: 80,
    draw: (r) => {
      const yuan = r() < 0.12 ? 0 : oneOf([2, between(1, 9, r), between(10, 99, r), between(10, 99, r), between(100, 999, r)], r);
      const cents = !yuan || r() < 0.55 ? between(1, 9, r) * 10 + (yuan && r() < 0.12 ? 5 : 0) : 0;
      return `${yuan}.${two(cents)}`;
    },
    read: (value) => {
      const [yuan, cents] = value.split('.').map(Number) as [number, number];
      const jiao = Math.floor(cents / 10);
      return {
        ...priceWays(yuan, jiao, cents % 10),
        ask: 'Write this price in Chinese',
        text: cents ? `${yuan}.${two(cents)} yuan` : `${yuan} yuan`,
        why: lines(
          '块 is a yuan. 毛 is a tenth of it.',
          yuan && jiao ? 'After 块, the 毛 at the end can be left out.' : [],
          yuan === 2 || jiao === 2 ? '2 is 两 before 块 and 毛, but 二 at the end: 三块二.' : [],
        ),
        keys: 'price',
      };
    },
  },
  {
    id: 'count',
    group: 'daily',
    name: 'Counting things',
    size: 60,
    draw: (r) => `${oneOf([2, 2, 2, 12, 20, 22, between(1, 10, r), between(11, 99, r)], r)} ${oneOf(Object.keys(THINGS), r)}`,
    read: (value) => {
      const [n, thing] = value.split(' ') as [string, string];
      const [, , measure] = THINGS[thing]!;
      return {
        ...countWays(Number(n), thing),
        ask: 'Write this in Chinese',
        text: countText(Number(n), thing),
        why: lines(`Number + ${measure.hanzi} + the thing.`, n === '2' ? '2 is 两 before a measure word.' : n.endsWith('2') ? 'Only 2 on its own is 两. 12 and 22 end in 二.' : []),
        keys: 'count',
      };
    },
  },
];

/** A kind draws from a fixed set of values, because a sound file for every number there is would be too many. */
export const DRILLS: DrillKind[] = FREE.map(({ size, draw, ...kind }) => {
  let set: string[] | undefined;
  const values = () => (set ??= fixedSet(kind.id, size, draw));
  return { ...kind, values, draw: (random) => oneOf(values(), random) };
});

const kindOf = (itemId: string): DrillKind | undefined => DRILLS.find((k) => itemId.startsWith(`${k.id}:`));

/** The question behind an id such as n99999:35020. Null if there is no such kind. */
export function readDrill(itemId: string): Drill | null {
  const kind = kindOf(itemId);
  return kind ? kind.read(itemId.slice(kind.id.length + 1)) : null;
}

/** A random value never comes back, so progress is kept for the whole kind: once for writing it, once for hearing it. */
export const drillProgressId = (kind: { id: string }): string => `drill:${kind.id}`;
export const earProgressId = (kind: { id: string }): string => `ear:${kind.id}`;
export const progressIdOf = (itemId: string): string => drillProgressId(kindOf(itemId)!);

/** From 0 to 1, over the last ten answers. A kind with fewer than five answers cannot be strong yet. */
export function strength(p: Progress | undefined): number {
  const recent = p?.recent ?? [];
  return recent.filter(Boolean).length / Math.max(5, recent.length);
}

/** The two ways to practise a kind: writing it, or hearing it. */
export interface Way {
  mode: Mode;
  progressId: (kind: { id: string }) => string;
  draw: (kind: DrillKind, random: Random) => string;
}
const WRITING: Way = { mode: 'drill', progressId: drillProgressId, draw: (kind, random) => kind.draw(random) };

/**
 * Random questions. The weakest kinds come up about six times as often as the strongest.
 * The same kind can come up several times, the same value only once.
 */
export function drawDrills(state: State, kinds: DrillKind[], count: number, random: Random, way = WRITING): Pick[] {
  const weight = (kind: DrillKind) => 1.2 - strength(state.progress[way.progressId(kind)]);
  const picks = new Map<string, Pick>();
  for (let tries = 0; picks.size < count && tries < count * 20; tries++) {
    const kind = pickWeighted(kinds, weight, 1, random)[0]!;
    const itemId = `${kind.id}:${way.draw(kind, random)}`;
    picks.set(itemId, { mode: way.mode, itemId });
  }
  return [...picks.values()];
}

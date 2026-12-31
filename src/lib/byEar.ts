import { drawDrills, earProgressId, readDrill, strength, utc, WEEKDAYS, type Drill, type DrillKind, type KeySet, type Way } from './drills';
import { between, oneOf, type Random } from './random';
import type { Pick } from './scheduler';
import type { State } from './types';

/** Numbers, times and dates the other way round: the voice says them, and the learner types them in digits. */
interface EarKind {
  /** What to do after listening. */
  task: string;
  /** Digits to answer with, or words to choose from. */
  keys?: KeySet;
  options?: string[];
  /** What was typed, written like the values of this kind. Null if it is not an answer yet. */
  read: (typed: string, value: string) => string | null;
  /** How an answer looks, shown in the empty field. */
  example?: string;
  /** Shown if it is not an answer yet. */
  hint: string;
  /** For a kind that is not drawn as it is for writing. */
  draw?: (random: Random) => string;
  /** A long one is typed in two steps, in the order in which it is heard: this one first, and then the rest. */
  first?: FirstStep;
}
interface FirstStep {
  keys: KeySet;
  example?: string;
  hint: string;
  /** The day or date at the beginning, as another drill, and what was typed after it. */
  split: (typed: string, value: string) => { day: string; rest: string } | null;
}

const groups = (typed: string): string[] => typed.match(/\d+/g) ?? [];

const number: EarKind = {
  task: 'type the number',
  keys: 'numberDigits',
  // Commas, points and spaces between the digits don't matter.
  read: (typed) => String(Number(groups(typed).join(''))).replace(/^0$/, '') || null,
  example: 'For example 350',
  hint: 'Type the number in digits, such as 350.',
};

/** 8:05, 805 and 8.05 are all the same time, and 8 is eight o’clock. */
function readTime(typed: string): [hour: number, minute: number] | null {
  const [first = '', second, more] = groups(typed);
  const [hour, minute] = second !== undefined ? [first, second] : first.length > 2 ? [first.slice(0, -2), first.slice(-2)] : [first, '0'];
  return !hour || more !== undefined || Number(hour) > 24 || Number(minute) > 59 ? null : [Number(hour), Number(minute)];
}
const timeText = (hour: number, minute: number): string => `${hour}:${String(minute).padStart(2, '0')}`;

const clock: EarKind = {
  task: 'type the time',
  keys: 'clockDigits',
  // 20:05 is right too.
  read: (typed) => {
    const time = readTime(typed);
    return time && timeText(time[0] % 12 || 12, time[1]);
  },
  example: 'For example 8:05',
  hint: 'Hour, then minutes: 8:05',
};

/** Month and day. Null if one is missing, or if 5.12 stands for 5 December: that was heard right, only the order is the one of other countries. */
function readMonthDay([month, day, more]: number[], right: string): [month: number, day: number] | null {
  if (!month || !day || more !== undefined || month > 12 || day > 31) return null;
  return `${day}-${month}` === right && month !== day ? null : [month, day];
}

/** The value of a full date. Empty for a day that does not exist, such as 30 February. */
function fullDate(year: number, month: number, day: number, weekday = false): string {
  const at = utc(year, month, day);
  return at.getUTCMonth() + 1 === month ? `${at.toISOString().slice(0, 10)}${weekday ? ' weekday' : ''}` : '';
}
/** Month and day of a full date, as in 12-25. */
const monthDayOf = (value: string): string => value.slice(5, 10).split('-').map(Number).join('-');

/** 十二月二十五号星期五. The other full dates have the year in place of the day of the week. */
const dateWithDay: EarKind = {
  task: 'type the date and the day',
  keys: 'dayDigits',
  read: (typed, value) => {
    const date = readMonthDay(groups(typed).map(Number), monthDayOf(value));
    const weekday = WEEKDAYS.findIndex((day) => day.slice(0, 2).toLowerCase() === /[a-z]{2}/i.exec(typed)?.[0].toLowerCase()) + 1;
    if (!date || !weekday) return null;
    // The year is not said, so any year in which this date is on this day will do. After 28 years the calendar is the same again.
    const years = [Number(value.slice(0, 4)), ...Array.from({ length: 28 }, (_, i) => 2020 + i)];
    const year = years.find((y) => fullDate(y, ...date) && (utc(y, ...date).getUTCDay() || 7) === weekday);
    return year ? fullDate(year, ...date, true) : '';
  },
  example: '25 December is 12.25',
  hint: 'Month and day, then the day of the week: 12.25 Fr',
};

const WEEKDAY = /\b(mo|tu|we|th|fr|sa|su)[a-z]*/i;
/** Fr 7:30 p.m. is Friday, and then the time. */
function splitWeekday(typed: string): { day: string; rest: string } | null {
  const name = WEEKDAY.exec(typed)?.[1]!.toLowerCase();
  return name ? { day: `weekday:${WEEKDAYS.findIndex((d) => d.toLowerCase().startsWith(name)) + 1}`, rest: typed.replace(WEEKDAY, ' ') } : null;
}
/** 12.25 7:30 p.m. is a date, and then the time. */
function splitDate(typed: string, value: string): { day: string; rest: string } | null {
  const [, month, day, rest = ''] = /^\s*(\d{1,2})[./ -]+(\d{1,2})(?![\d:])(.*)$/.exec(typed) ?? [];
  const date = readMonthDay([Number(month), Number(day)], value.split(' ')[0]!);
  return date && fullDate(2024, ...date) ? { day: `monthDay:${date.join('-')}`, rest } : null;
}

/** 13 and 30, 14 and 40: the same two syllables the other way round. */
const ALIKE = [3, 4, 5, 6, 7, 8, 9].flatMap((n) => [10 + n, n * 10]);

const half: EarKind = {
  task: 'type the time',
  keys: 'halfDigits',
  // 2:30 p.m. and 14:30 are the same time. 2:30 alone could be both halves of the day.
  read: (typed) => {
    const time = readTime(typed);
    if (!time) return null;
    const [hour, minute] = time;
    const half = /([ap])\.?\s*m/i.exec(typed)?.[1]!.toLowerCase();
    if (hour > 12 || !hour) return half === 'a' && hour > 12 && hour < 24 ? null : timeText(hour % 24, minute);
    return half ? timeText((hour % 12) + (half === 'p' ? 12 : 0), minute) : null;
  },
  example: 'For example 8:05 p.m.',
  hint: 'The time, then a.m. or p.m. You can also type 20:05.',
};

/** A day or a date with a time. The time is typed like any other with a part of the day. */
const withTime = (task: string, first: FirstStep): EarKind => ({
  ...half,
  task,
  first,
  read: (typed, value) => {
    const { day, rest = '' } = first.split(typed, value) ?? {};
    const time = half.read(rest, '');
    return day && time ? `${day.split(':')[1]} ${time}` : null;
  },
});

const EAR: Record<string, EarKind> = {
  n99: { ...number, draw: (r) => String(r() < 0.5 ? oneOf(ALIKE, r) : between(11, 99, r)) },
  n999: number,
  n9999: number,
  n99999: number,
  millions: number,
  hour: clock,
  minute: clock,
  part: half,
  timetable: {
    task: 'type the time',
    keys: 'clockDigits',
    read: (typed, value) => {
      const time = readTime(typed);
      if (!time) return null;
      const got = timeText(time[0] % 24, time[1]);
      // 2:30 for 14:30 was heard right, only the clock is the everyday one.
      const everyday = time[0] <= 12 && got !== value && got === clock.read(value, value);
      return everyday ? null : got;
    },
    example: 'For example 20:05',
    hint: 'Use the 24-hour clock, such as 20:05.',
  },
  weekday: {
    task: 'tap the day',
    options: WEEKDAYS,
    read: (typed) => (WEEKDAYS.includes(typed) ? String(WEEKDAYS.indexOf(typed) + 1) : null),
    hint: 'Choose a day.',
    draw: (r) => String(between(1, 7, r)),
  },
  monthDay: {
    task: 'type month and day',
    keys: 'pointDigits',
    read: (typed, value) => {
      const date = readMonthDay(groups(typed).map(Number), value);
      return date && date.join('-');
    },
    example: '25 December is 12.25',
    hint: 'First the month, then the day: 12.25',
  },
  year: {
    task: 'type the year',
    keys: 'digits',
    read: (typed) => (/^\d{4}$/.test(typed.trim()) ? typed.trim() : null),
    example: 'For example 1998',
    hint: 'Four digits, such as 1998',
  },
  fullDate: {
    task: 'type year, month and day',
    keys: 'pointDigits',
    // 20261225 is right too.
    read: (typed, value) => {
      const [year = '', ...rest] = groups(typed.replace(/^\s*(\d{4})(\d\d)(\d\d)\s*$/, '$1.$2.$3'));
      const date = year.length === 4 && readMonthDay(rest.map(Number), monthDayOf(value));
      return date ? fullDate(Number(year), ...date) : null;
    },
    example: '25 December 2026 is 2026.12.25',
    hint: 'Year, month, day: 2026.12.25',
  },
  dayTime: withTime('type the day and the time', { keys: 'days', example: 'For example Fr', hint: 'Choose a day first.', split: splitWeekday }),
  dateTime: withTime('type the date and the time', { keys: 'pointDigits', example: '25 December is 12.25', hint: 'First the month and the day: 12.25', split: splitDate }),
  phone: {
    task: 'type the digits',
    keys: 'digits',
    // A digit that is missing is a mistake, so any digits are an answer.
    read: (typed) => groups(typed).join('') || null,
    hint: 'Type every digit that you hear.',
  },
  price: {
    task: 'type the price',
    keys: 'pointDigits',
    // 12.5, 12.50 and 12,50 are the same price, with or without the word yuan.
    read: (typed) => {
      const [, yuan = '', cents = ''] = /^(\d*)(?:[.,: ](\d{0,2}))?$/.exec(typed.replace(/[^\d.,: ]/g, '').trim()) ?? [];
      const value = `${Number(yuan)}.${cents.padEnd(2, '0')}`;
      return Number(value) ? value : null;
    },
    example: 'For example 12.50',
    hint: 'Yuan, then the rest: 12.50',
  },
};

const split = (itemId: string): [id: string, value: string] => {
  const at = itemId.indexOf(':');
  return [itemId.slice(0, at), itemId.slice(at + 1)];
};

export const earKind = (itemId: string): EarKind | undefined => (/^fullDate:.* weekday$/.test(itemId) ? dateWithDay : EAR[split(itemId)[0]]);
export const canHear = (kind: { id: string }): boolean => kind.id in EAR;

/** What was typed, as a question of the same kind, so that it can be shown and said in Chinese. */
function asDrill(id: string, value: string): Drill | null {
  const tooBig = id !== 'phone' && Number(value) > 99_999_999;
  // 12.05 has a gap where the 毛 should be, and prices are never drawn like that.
  const gap = id === 'price' && /\.0[1-9]$/.test(value);
  return !value || tooBig || gap ? null : readDrill(`${id}:${value}`);
}

/** What to type now. The first step is over once `day` is there. */
export const earStep = (itemId: string, typed: string): { keys?: KeySet; example?: string; hint: string } => {
  const { first, ...rest } = earKind(itemId)!;
  const day = first?.split(typed, split(itemId)[1])?.day;
  return first && !day ? first : { ...rest, ...(day ? { hint: `${readDrill(day)!.text}. The time with a.m. or p.m.` } : {}) };
};
/** The day or date that was typed, in English, if only the time is missing now. */
export function dayTyped(itemId: string, typed: string): string | null {
  const half = earKind(itemId)!.first?.split(typed, split(itemId)[1]);
  return half && !half.rest.trim() ? readDrill(half.day)!.text : null;
}

export interface EarResult {
  right: boolean;
  typed: Drill | null;
}
/** Null if what was typed is not an answer yet, so that a slip of the finger is not a mistake. */
export function judgeByEar(itemId: string, typed: string): EarResult | null {
  const [id, value] = split(itemId);
  const got = earKind(itemId)!.read(typed, value);
  return got === null ? null : { right: got === value, typed: asDrill(id, got) };
}

/** From here on, a kind is said at normal speed. */
const STRONG = 0.8;
export const isFast = (state: State, itemId: string): boolean => strength(state.progress[earProgressId({ id: split(itemId)[0] })]) >= STRONG;

const HEARING: Way = { mode: 'numberEar', progressId: earProgressId, draw: (kind, random) => (EAR[kind.id]!.draw ?? kind.draw)(random) };

/** Questions that are all heard. None if the kinds can only be written. */
export function buildByEar(state: State, kinds: DrillKind[], count = 10, random: Random = Math.random): Pick[] {
  const heard = kinds.filter(canHear);
  return heard.length ? drawDrills(state, heard, count, random, HEARING) : [];
}

/** A round of numbers, times and dates. With a voice, every second one is heard, starting with the first. */
export function buildNumbers(state: State, kinds: DrillKind[], canListen: boolean, count = 10, random: Random = Math.random): Pick[] {
  const heard = canListen ? buildByEar(state, kinds, Math.ceil(count / 2), random) : [];
  const written = drawDrills(state, kinds, count - heard.length, random);
  return Array.from({ length: Math.max(heard.length, written.length) }, (_, i) => [...heard.slice(i, i + 1), ...written.slice(i, i + 1)]).flat();
}

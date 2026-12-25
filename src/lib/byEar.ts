import { drawDrills, earProgressId, readDrill, strength, WEEKDAYS, type Drill, type DrillKind, type KeySet, type Way } from './drills';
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

/** 13 and 30, 14 and 40: the same two syllables the other way round. */
const ALIKE = [3, 4, 5, 6, 7, 8, 9].flatMap((n) => [10 + n, n * 10]);

const EAR: Record<string, EarKind> = {
  n99: { ...number, draw: (r) => String(r() < 0.5 ? oneOf(ALIKE, r) : between(11, 99, r)) },
  n999: number,
  n9999: number,
  n99999: number,
  millions: number,
  hour: clock,
  minute: clock,
  part: {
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
  },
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
      const [month, day, more] = groups(typed).map(Number);
      if (!month || !day || more !== undefined || month > 12 || day > 31) return null;
      // 5.12 for 5 December was heard right, only the order is the one of other countries.
      const turned = `${day}-${month}` === value && month !== day;
      return turned ? null : `${month}-${day}`;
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

export const earKind = (itemId: string): EarKind | undefined => EAR[split(itemId)[0]];
export const canHear = (kind: { id: string }): boolean => kind.id in EAR;

/** What was typed, as a question of the same kind, so that it can be shown and said in Chinese. */
function asDrill(id: string, value: string): Drill | null {
  const tooBig = id !== 'phone' && Number(value) > 99_999_999;
  // 12.05 has a gap where the 毛 should be, and prices are never drawn like that.
  const gap = id === 'price' && /\.0[1-9]$/.test(value);
  return tooBig || gap ? null : readDrill(`${id}:${value}`);
}

export interface EarResult {
  right: boolean;
  typed: Drill | null;
}
/** Null if what was typed is not an answer yet, so that a slip of the finger is not a mistake. */
export function judgeByEar(itemId: string, typed: string): EarResult | null {
  const [id, value] = split(itemId);
  const got = EAR[id]!.read(typed, value);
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

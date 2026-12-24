import { belowHundred, DIGITS, join, joinWays, LIANG, numberWays, say, ZERO, type Ways } from './numerals';
import type { Answer } from './types';

const only = (...answers: Answer[]): Ways => ({ answers, also: [] });

const O_CLOCK = say('点', 'diǎn');
const MINUTES = say('分', 'fēn');
const QUARTER = say('一刻', 'yí kè');
const SHORT: Record<number, Answer> = { 15: QUARTER, 30: say('半', 'bàn'), 45: say('三刻', 'sān kè') };

const atHour = (hour: number): Answer[] =>
  join([hour === 2 ? LIANG : hour === 1 ? say('一', 'yì') : hour ? belowHundred(hour) : ZERO], [O_CLOCK]);

/** 差五分九点 and 九点差五分, for 8:55. */
function toTheHour(hour: number, minute: number): Answer[] {
  if (minute <= 30 || hour > 12) return [];
  const left = 60 - minute;
  const next = atHour((hour % 12) + 1);
  const missing = [...(left === 15 ? [QUARTER] : []), ...join([left === 2 ? LIANG : belowHundred(left)], [MINUTES])];
  const less = join([say('差', 'chà')], missing);
  return [...join(less, next), ...join(next, less)];
}

/** The time on the clock, without the part of the day. A timetable says 三十分 and not 半. */
export function clockWays(hour: number, minute: number, timetable = false): Ways {
  const at = atHour(hour);
  if (!minute) return { answers: at, also: join(at, [say('整', 'zhěng'), say('钟', 'zhōng')]) };
  const number = minute < 10 ? join([ZERO], [DIGITS[minute]!]) : [belowHundred(minute)];
  const long = join(number, [MINUTES]);
  const short = SHORT[minute] ? [SHORT[minute]] : [];
  const loose = minute < 10 ? join([DIGITS[minute]!], [MINUTES]) : [];
  return {
    answers: join(at, timetable || minute === 45 ? [...long, ...short] : [...short, ...long]),
    also: [...join(at, [...number, ...loose]), ...toTheHour(hour, minute)],
  };
}

const PARTS = { 凌晨: 'língchén', 早上: 'zǎoshang', 上午: 'shàngwǔ', 中午: 'zhōngwǔ', 下午: 'xiàwǔ', 晚上: 'wǎnshang' };
export type Part = keyof typeof PARTS;

/** The parts of the day that fit an hour, the usual one first. */
export function partsAt(hour: number): Part[] {
  if (hour === 0) return ['凌晨', '晚上'];
  if (hour < 5) return ['凌晨', '早上'];
  if (hour < 9) return ['早上', '上午'];
  if (hour < 12) return ['上午', '早上'];
  if (hour === 12) return ['中午', '下午'];
  if (hour === 13) return ['下午', '中午'];
  if (hour === 18) return ['下午', '晚上'];
  return [hour < 18 ? '下午' : '晚上'];
}
export const partWays = (parts: Part[]): Ways => only(...parts.map((p) => say(p, PARTS[p])));

/** 下午两点半, for 14:30. */
export const everydayWays = (hour: number, minute: number): Ways =>
  joinWays(partWays(partsAt(hour)), clockWays(hour % 12 || 12, minute));

/** 十四点三十分, or the everyday way for the same time. */
export function timetableWays(hour: number, minute: number): Ways {
  const formal = clockWays(hour, minute, true);
  const everyday = everydayWays(hour, minute);
  return { answers: [...formal.answers, ...everyday.answers], also: [...formal.also, ...everyday.also] };
}

export function clockWhy(hour: number, minute: number): string[] {
  const notes: string[] = [];
  if (hour % 12 === 2 && hour < 12) notes.push('2 o’clock is 两点, not 二点.');
  if (minute === 15) notes.push('一刻 is a quarter of an hour. 十五分 is right too.');
  else if (minute === 30) notes.push('半 is half an hour. 三十分 is right too.');
  else if (minute === 45) notes.push('Three quarters, 三刻, is right too.');
  else if (minute && minute < 10) notes.push('Minutes under ten start with 零.');
  else if (minute) notes.push('Hour + 点, then minutes + 分.');
  return notes;
}

const PART_NOTES: Record<Part, string> = {
  凌晨: '凌晨 is after midnight, until about 5 a.m.',
  早上: '早上 is early in the morning. 上午 is right too.',
  上午: '上午 is the morning, until noon.',
  中午: '中午 is the middle of the day, around 12.',
  下午: '下午 is the afternoon, until about 6.',
  晚上: '晚上 is the evening and the night.',
};
export const partWhy = (part: Part): string => PART_NOTES[part];

/** 1 is Monday and 7 is Sunday. */
export function weekdayWays(day: number): Ways {
  const named = (week: Answer): Answer[] =>
    day < 7
      ? [say(week.hanzi + DIGITS[day]!.hanzi, `${week.pinyin}${day === 2 ? '’' : ''}${DIGITS[day]!.pinyin}`)]
      : [say(`${week.hanzi}天`, `${week.pinyin}tiān`), say(`${week.hanzi}日`, `${week.pinyin}rì`)];
  return { answers: named(say('星期', 'xīngqī')), also: [...named(say('周', 'zhōu')), ...named(say('礼拜', 'lǐbài'))] };
}
export const weekdayWhy = (day: number): string =>
  day < 7 ? `Days are numbered from Monday, so this is day ${day}.` : 'Sunday has no number: 星期天, or 星期日.';

export const monthWays = (month: number): Ways => ({
  answers: join([belowHundred(month)], [say('月', 'yuè')]),
  also: join([belowHundred(month)], [say('月份', 'yuèfèn')]),
});

export const monthDayWays = (month: number, day: number): Ways =>
  only(...join(monthWays(month).answers, join([belowHundred(day)], [say('号', 'hào'), say('日', 'rì')])));
export const monthDayWhy = (month: number, day: number): string[] => [
  'Number + 月, then number + 号. 日 is the written form of 号.',
  ...(month === 2 || day === 2 ? ['Dates use 二, not 两.'] : []),
];

export function yearWays(year: number): Ways {
  const digits = [...String(year)].map((d) => [DIGITS[Number(d)]!]).reduce((a, b) => join(a, b));
  const ending = [say('年', 'nián')];
  // 两千年 and 两千零五年 are heard too, but only for these years.
  const counted = year >= 2000 && year < 2010 ? join(numberWays(year).answers, ending) : [];
  return { answers: join(digits, ending), also: [...digits, ...counted] };
}

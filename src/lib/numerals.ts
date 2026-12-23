import { hanOnly, hasHan, readPinyin } from './pinyin';
import type { Answer } from './types';

/** All the right ways to say something. */
export interface Ways {
  /** The usual way first, then others that are just as good. */
  answers: Answer[];
  /** Also right, but never shown as the model. */
  also: Answer[];
}

export const say = (hanzi: string, pinyin: string): Answer => ({ hanzi, pinyin });

/** Every way to say the first part, followed by every way to say the next. The usual way stays first. */
export const join = (first: Answer[], next: Answer[], gap = ' '): Answer[] =>
  first.flatMap((a) => next.map((b) => say(a.hanzi + b.hanzi, a.pinyin + gap + b.pinyin)));

/** The same for parts that have less usual ways too. */
export const joinWays = (first: Ways, next: Ways): Ways => ({
  answers: join(first.answers, next.answers),
  also: [...join(first.also, [...next.answers, ...next.also]), ...join(first.answers, next.also)],
});

const DIGIT_PINYIN = ['líng', 'yī', 'èr', 'sān', 'sì', 'wǔ', 'liù', 'qī', 'bā', 'jiǔ'];
export const DIGITS = [...'零一二三四五六七八九'].map((hanzi, i) => say(hanzi, DIGIT_PINYIN[i]!));
export const ZERO = DIGITS[0]!;
export const LIANG = say('两', 'liǎng');

/** 1 to 99. Inside a bigger number, 10 is 一十. */
export function belowHundred(n: number, inside = false): Answer {
  const tens = Math.floor(n / 10);
  const ones = DIGITS[n % 10]!;
  if (!tens) return ones;
  const lead = tens > 1 || inside ? DIGITS[tens]! : say('', '');
  const ten = say(`${lead.hanzi}十`, `${lead.pinyin}shí`);
  if (ones === ZERO) return ten;
  // èr starts with a vowel, so inside a word it needs an apostrophe: shí’èr.
  return say(ten.hanzi + ones.hanzi, `${ten.pinyin}${ones.hanzi === '二' ? '’' : ''}${ones.pinyin}`);
}

const UNITS = { 百: 'bǎi', 千: 'qiān', 万: 'wàn' };

/** One digit with its unit. 2 is 两 here, and `either` allows 二 as well. */
function counted(digit: number, unit: keyof typeof UNITS, either: boolean): Answer[] {
  const one = say('一', unit === '万' ? 'yí' : 'yì');
  const ways = digit === 1 ? [one] : digit === 2 ? [LIANG, ...(either ? [DIGITS[2]!] : [])] : [DIGITS[digit]!];
  return ways.map((d) => say(d.hanzi + unit, d.pinyin + UNITS[unit]));
}

/** 1 to 9,999, which is one group in Chinese. `start` is false if 万 was said before it. */
function group(n: number, start: boolean): Answer[] {
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor(n / 100) % 10;
  const tens = Math.floor(n / 10) % 10;
  const parts: Answer[][] = [];
  let gap = false;
  const add = (part: Answer[]) => {
    if (gap && (parts.length || !start)) parts.push([ZERO]);
    parts.push(part);
    gap = false;
  };
  // 二千 is only usual in the middle of a number. 二百 is fine anywhere.
  if (thousands) add(counted(thousands, '千', !start));
  else gap = true;
  if (hundreds) add(counted(hundreds, '百', true));
  else gap = true;
  if (!tens) gap = true;
  if (n % 100) add([belowHundred(n % 100, !start || parts.length > 0)]);
  return parts.reduce((a, b) => join(a, b));
}

/** 一百五十 can be cut to 一百五, as long as the 5 comes straight after the hundreds. */
function cut(n: number, full: Answer[]): Answer[] {
  const zeros = /0*$/.exec(String(n))![0].length;
  const above = Math.floor(n / 10 ** (zeros + 1)) % 10;
  if (zeros < 1 || zeros > 3 || !above) return [];
  return full.map((a) =>
    say(
      a.hanzi.slice(0, -1).replace(/两$/, '二'),
      a.pinyin.replace(/(shí|bǎi|qiān)$/, '').replace(/liǎng$/, 'èr').replace(/yì$/, 'yī'),
    ),
  );
}

/** 1 to 99,999,999. */
export function numberWays(n: number): Ways {
  const high = Math.floor(n / 10_000);
  const low = n % 10_000;
  if (!high) {
    const answers = group(n, true);
    return { answers, also: cut(n, answers) };
  }
  const wan = high < 10 ? counted(high, '万', false) : join(group(high, true), [say('万', 'wàn')], high === 10 ? '' : ' ');
  if (!low) return { answers: wan, also: [] };
  const answers = join(wan, group(low, false));
  // 四十万二千 is the school rule, but many people also mark the empty place before 万: 四十万零二千.
  const marked = high % 10 === 0 && low >= 1000 ? join(join(wan, [ZERO]), group(low, false)) : [];
  return { answers, also: [...marked, ...cut(n, [...answers, ...marked])] };
}

/** Why the number is said that way, one note per line. */
export function numberWhy(n: number): string {
  const { hanzi } = numberWays(n).answers[0]!;
  const high = Math.floor(n / 10_000);
  const low = n % 10_000;
  const places = [
    [high, '万'],
    [Math.floor(low / 1000), '千'],
    [Math.floor(low / 100) % 10, '百'],
    [Math.floor(low / 10) % 10, '十'],
    [low % 10, ''],
  ] as const;
  // 15 is 十五, with no 一 in front.
  const sum = places.filter(([count]) => count).map(([count, unit]) => (n < 20 && unit ? unit : `${count} ${unit}`.trim()));
  const split = `${high} | ${String(low).padStart(4, '0')}`;
  return [
    high ? `Split it before the last four digits: ${split}. That is ${sum.join(' + ')}.` : `${sum.join(' + ')}.`,
    hanzi.includes('零') && 'Each gap in the middle gets one 零, however many zeros it has.',
    hanzi.includes('两') && '两 before 百, 千 and 万 (二百 is fine too). 二 before 十 and at the end.',
    hanzi.includes('一十') && 'Inside a bigger number, 10 is 一十.',
  ]
    .filter(Boolean)
    .join('\n');
}

const VALUES: Record<string, number> = { 〇: 0, 两: 2, 十: 10, 百: 100, 千: 1000, 万: 10_000 };
DIGITS.forEach((d, i) => (VALUES[d.hanzi] = i));

/** Syllables without tones. Longer ones come first, so that qian is not read as qi. */
const SOUNDS: Record<string, string> = {
  liang: '两', ling: '零', liu: '六', yi: '一', er: '二', san: '三', shi: '十', si: '四', wu: '五',
  qian: '千', qi: '七', bai: '百', ba: '八', jiu: '九', wan: '万',
};
const SOUND = new RegExp(Object.keys(SOUNDS).join('|'), 'g');

/** The number that was written, even if it was put together wrongly. Null if it is not a number. */
export function readNumber(input: string): number | null {
  const letters = readPinyin(input).letters;
  const text = hasHan(input) ? hanOnly(input) : letters.replace(SOUND, (s) => SOUNDS[s]!);
  let total = 0;
  let section = 0;
  let digit = 0;
  /** The unit said last, which is what a single digit after it is a tenth of: 一百五 is 150. */
  let last = 0;
  for (const c of text) {
    const value = VALUES[c];
    if (value === undefined) return null;
    if (value < 10) {
      if (digit) return null;
      digit = value;
      if (!value) last = 0;
    } else if (value === 10_000) {
      total = (total + section + digit || 1) * value;
      section = digit = 0;
      last = value;
    } else {
      // 三十五千 makes no sense in Chinese, but it is clear what was meant.
      if (section && value > last && last) section = (section + digit) * value;
      else section += (digit || 1) * value;
      digit = 0;
      last = value;
    }
  }
  return text ? total + section + digit * Math.max(1, last / 10) : null;
}

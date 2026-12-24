import type { KeySet } from './lib/drills';
import { h, icon } from './ui';

const CLOCK = ['一 二 三 十 点 半', '四 五 六 零 分 刻'];
const PARTS = '早上 上午 中午 下午 晚上 ⌫';
const PAD = ['1 2 3', '4 5 6', '7 8 9'];

/**
 * One string per row. The last key fills the space that is left in its row. ⌫ deletes, and an empty place is _.
 * The numbers, 十, 零, 两 and ⌫ have the same place everywhere, so that the fingers learn it.
 */
export const LAYOUTS: Record<KeySet, { columns: number; rows: string[] }> = {
  number: { columns: 6, rows: ['一 二 三 十 百 千', '四 五 六 零 万', '七 八 九 两 ⌫'] },
  clock: { columns: 6, rows: [...CLOCK, '七 八 九 两 ⌫'] },
  time: { columns: 6, rows: [...CLOCK, '七 八 九 两 凌晨', PARTS] },
  weekday: { columns: 4, rows: ['一 二 三 星期', '四 五 六 天', '上午 下午 晚上 ⌫'] },
  date: { columns: 6, rows: ['一 二 三 十 年 月', '四 五 六 零 号 日', '七 八 九 星期 天 ⌫'] },
  dayTime: { columns: 6, rows: [...CLOCK, '七 八 九 两 星期 天', PARTS] },
  dateTime: { columns: 6, rows: [...CLOCK, '七 八 九 两 月 号', PARTS] },
  price: { columns: 6, rows: ['一 二 三 十 百 块', '四 五 六 零 毛 分', '七 八 九 两 ⌫'] },
  count: { columns: 6, rows: ['一 二 三 十 杯 本', '四 五 六 茶 个 只', '七 八 九 两 水 书', '人 学生 孩子 咖啡 猫 ⌫'] },
  numberDigits: { columns: 3, rows: [...PAD, '000 0 ⌫'] },
  digits: { columns: 3, rows: [...PAD, '_ 0 ⌫'] },
  clockDigits: { columns: 3, rows: [...PAD, ': 0 ⌫'] },
  pointDigits: { columns: 3, rows: [...PAD, '. 0 ⌫'] },
};
/** The answer is typed in digits, not in characters. */
export const isDigits = (set: KeySet): boolean => LAYOUTS[set].rows[0] === PAD[0];

/** 35020 becomes 35,020. */
export const withCommas = (digits: string): string => digits.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, ',');

const DELETE = 'M9 6h11.5v12H9l-6-6zM12 9.5l5 5M17 9.5l-5 5';

/** Buttons that write characters or digits into a field, so that numbers need no keyboard. */
export function characterKeys(set: KeySet, input: HTMLInputElement): HTMLElement {
  const { columns, rows } = LAYOUTS[set];
  const write = (text: string) => {
    input.value = set === 'numberDigits' ? withCommas(text) : text;
    input.scrollLeft = input.scrollWidth;
  };
  const key = (label: string, at: number, row: string[]) => {
    if (label === '_') return h('span');
    const width = at === row.length - 1 ? columns - at : 1;
    const style = width > 1 && `grid-column:span ${width}`;
    if (label === '⌫') return h('button', { type: 'button', style, 'aria-label': 'Delete the last character', onclick: () => write(input.value.slice(0, -1)) }, icon(DELETE));
    return h('button', { type: 'button', style, lang: !isDigits(set) && 'zh-CN', class: label.length > 1 ? 'pair' : '', onclick: () => write(input.value + label) }, label);
  };
  return h(
    'div',
    { class: `keys ${isDigits(set) ? 'pad' : ''}`.trim(), role: 'group', 'aria-label': isDigits(set) ? 'Digits' : 'Characters', style: `grid-template-columns: repeat(${columns}, 1fr)` },
    ...rows.flatMap((row) => row.split(' ').map(key)),
  );
}

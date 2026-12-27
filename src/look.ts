import glyphs from './data/glyphs.json';
import { recallMode } from './lib/goals';
import type { Part } from './lib/types';
import { h, icon, ICONS, svg } from './ui';

/** The colours are in styles.css. An element with `hue` and one of these gets its own set. */
export type Colour = 'blue' | 'violet' | 'pink' | 'coral' | 'amber' | 'green' | 'teal' | 'red';

/** A character that stands for something to do, so that it is learned by seeing it every day. */
export interface Look {
  char: keyof typeof glyphs;
  colour: Colour;
}

const LOOKS: Record<Part, Look> = {
  check: { char: '认', colour: 'blue' },
  known: { char: '会', colour: 'violet' },
  weekly: { char: '会', colour: 'violet' },
  session: { char: '词', colour: 'blue' },
  weak: { char: '弱', colour: 'pink' },
  homework: { char: '作', colour: 'amber' },
  listening: { char: '音', colour: 'violet' },
  recall: { char: '中', colour: 'blue' },
  dialogue: { char: '听', colour: 'coral' },
  numbers: { char: '数', colour: 'amber' },
  talk: { char: '说', colour: 'green' },
  write: { char: '句', colour: 'teal' },
  paper: { char: '写', colour: 'violet' },
  record: { char: '我', colour: 'green' },
  lesson: { char: '课', colour: 'blue' },
  review: { char: '月', colour: 'red' },
  cards: { char: '学', colour: 'violet' },
  study: { char: '记', colour: 'coral' },
  free: { char: '练', colour: 'pink' },
  extra: { char: '词', colour: 'blue' },
};

export function lookOf(part: Part, today: string): Look {
  const look = LOOKS[part];
  if (part === 'recall' && recallMode(today) === 'toPinyin') return { ...look, char: '读' };
  return look;
}

/** Drawn from the font LXGW WenKai, which shows characters the way they are written by hand. */
export const glyph = (char: Look['char'], cls = ''): SVGElement =>
  svg('svg', { viewBox: '0 0 200 200', class: `glyph ${cls}`.trim(), 'aria-hidden': 'true' }, svg('path', { d: glyphs[char] }));

export const tile = (look: Look, done = false): HTMLElement => h('span', { class: `tile hue ${look.colour}` }, done ? icon(ICONS.check) : glyph(look.char));

const PETAL = 'M24 23C13 19 11.5 5 19.5 3.6 22 3.2 23.4 4.4 24 6c.6-1.6 2-2.8 4.5-2.4C36.5 5 35 19 24 23z';
/** The little red flower that children in China get for good work. With `opens`, it opens petal by petal. */
export const flower = (cls = ''): SVGElement =>
  svg('svg', { viewBox: '0 0 48 48', class: `flower ${cls}`.trim(), 'aria-hidden': 'true' },
    ...Array.from({ length: 5 }, (_, i) =>
      svg('g', { transform: `rotate(${i * 72} 24 24)` },
        svg('path', { d: PETAL, style: `animation-delay:${0.35 + i * 0.12}s` }),
        svg('path', { d: 'M24 18v-5.5', class: 'vein', style: `animation-delay:${0.35 + i * 0.12}s` }))),
    svg('circle', { cx: 24, cy: 24, r: 5.2 }));

let current: Colour = 'blue';
/**
 * The whole screen takes the colour of what is being done, and so does the phone's own bar above it.
 * Without a colour, it keeps the one it has.
 */
export function paint(colour: Colour = current, field = false): void {
  current = colour;
  document.body.className = `hue ${colour} ${field ? 'coloured' : ''}`.trim();
  matchBar();
}

/** The bar gets the colour in a form that every phone reads. */
export function matchBar(): void {
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!dot) return;
  dot.fillStyle = getComputedStyle(document.body).backgroundColor;
  dot.fillRect(0, 0, 1, 1);
  const [red, green, blue] = dot.getImageData(0, 0, 1, 1).data;
  document.querySelector('meta[name="theme-color"]')!.setAttribute('content', `rgb(${red}, ${green}, ${blue})`);
}

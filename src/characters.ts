import { cut } from './lib/glossary';
import { save, state } from './lib/store';
import { button, fitted, h, icon, ICONS, svg, zh } from './ui';

/** A character as it is written by hand: the outline of each stroke in order, and the line that the brush follows. */
export interface Drawing {
  strokes: string[];
  medians: [number, number][][];
}

const drawings = new Map<string, Drawing | null>();
const loading = new Map<string, Promise<void>>();

function load(char: string): Promise<void> {
  const before = loading.get(char);
  if (before) return before;
  const file = `${import.meta.env.BASE_URL}strokes/${char.codePointAt(0)!.toString(16)}.json`;
  const now = fetch(file)
    .then((answer) => (answer.ok ? (answer.json() as Promise<Drawing>) : null))
    .then((drawing) => void drawings.set(char, drawing))
    // Without a connection the phone's own font is used, and the next time it tries again.
    .catch(() => void loading.delete(char));
  loading.set(char, now);
  return now;
}

const isWord = (hanzi: string): boolean => [...hanzi].length <= 4 && /^\p{Script=Han}+$/u.test(hanzi);

/** Loads how these words are written, before they are shown. */
export const readyToDraw = (words: string[]): Promise<unknown> => Promise.all(words.filter(isWord).flatMap((word) => [...word].map(load)));

/** All of them or none, because two styles in one word look like a mistake. */
export const drawingsOf = (hanzi: string): Drawing[] | null => {
  const all = [...hanzi].map((c) => drawings.get(c));
  return all.every((d) => !!d) ? (all as Drawing[]) : null;
};

/** The data counts from the bottom left, and a drawing from the top left. */
const PAPER = 'translate(0 900) scale(1 -1)';
export const outline = (d: string, cls = ''): SVGElement => svg('path', { d, class: cls });
export const drawn = (...inside: SVGElement[]): SVGElement => svg('svg', { viewBox: '0 0 1024 1024', 'aria-hidden': 'true' }, svg('g', { transform: PAPER }, ...inside));

/** Seconds for one stroke, by its length, and between two of them. That is about as fast as a teacher writes on the board. */
const secondsFor = (length: number): number => 0.22 + length / 1300;
const REST = 0.16;
/** The learner chooses how fast it goes. A tap on the button takes the next one. */
const PACES = [['Normal', 1], ['Slow', 0.5], ['Fast', 2]] as const;
const paceNow = (): number => Math.max(0, PACES.findIndex(([, pace]) => pace === state.writing));

let clips = 0;

/** The whole word in a pale colour, and then every stroke of it in ink, one after the other. */
function writing(all: Drawing[]): SVGElement[] {
  const lengths = all.map(({ medians }) => medians.map((m) => m.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - m[i]![0], y - m[i]![1]), 0)));
  const [, pace] = PACES[paceNow()]!;
  let at = 0.25;
  return all.map(({ strokes, medians }, n) => {
    const ink = strokes.flatMap((stroke, i) => {
      const length = Math.round(lengths[n]![i]!);
      const time = secondsFor(length) / pace;
      const id = `stroke-${++clips}`;
      const clip = svg('clipPath', { id }, outline(stroke));
      const brush = svg('path', {
        class: 'brush',
        d: `M${medians[i]!.map((point) => point.join(' ')).join('L')}`,
        'clip-path': `url(#${id})`,
        style: `--length:${length + 200};animation-duration:${time.toFixed(2)}s;animation-delay:${at.toFixed(2)}s`,
      });
      at += time;
      const dry = outline(stroke, 'dry');
      dry.setAttribute('style', `animation-delay:${at.toFixed(2)}s`);
      at += REST / pace;
      return [clip, brush, dry];
    });
    return drawn(...strokes.map((stroke) => outline(stroke, 'pale')), ...ink);
  });
}

/** A square with a character in the phone's font, or as a drawing. The text stays there for screen readers. */
export const cell = (char: string, drawing?: SVGElement, word?: string): HTMLElement =>
  h('span', { class: 'cell', 'data-word': word }, ...(drawing ? [drawing, h('span', { class: 'visually-hidden' }, char)] : [char]));

/**
 * A word in large characters, each in its square as in a Chinese exercise book. A sentence is only large.
 * With `write`, the word is written in front of the learner, once more with every tap.
 */
export function big(hanzi: string, write = false): HTMLElement {
  if (!isWord(hanzi)) return fitted(zh(hanzi, 'huge long'));
  const chars = [...hanzi];
  // Each word can be tapped, also when a few are together, such as 很好. Next to its meaning a single one is written again instead.
  const words = cut(state, hanzi);
  const wordOf = write && words.length === 1 ? [] : words.flatMap((w) => [...w.text].map(() => (w.isWord ? w.text : undefined)));
  const view = h('span', { lang: 'zh-CN', class: 'huge cells', style: `--count:${chars.length}` });
  const draw = (): boolean => {
    const all = drawingsOf(hanzi);
    const pictures = all && (write ? writing(all) : all.map(({ strokes }) => drawn(...strokes.map((stroke) => outline(stroke)))));
    view.replaceChildren(...chars.map((c, i) => cell(c, pictures?.[i], wordOf[i])));
    return !!all;
  };
  // A word that is only read does not change any more once it is there.
  if (!draw() && write) void readyToDraw([hanzi]).then(() => drawingsOf(hanzi) && draw());
  if (write) view.addEventListener('click', draw);
  return view;
}

/** A word that is written, and a button for how fast. The button is only there if the strokes are. */
export function written(hanzi: string): { word: HTMLElement; pace: HTMLElement } {
  const word = big(hanzi, true);
  const pace = h('span', { class: 'pace', hidden: true });
  const draw = (): void => {
    const [name] = PACES[paceNow()]!;
    const next = button('', () => {
      state.writing = PACES[(paceNow() + 1) % PACES.length]![1];
      save();
      draw();
      word.click();
    }, 'small', { 'aria-label': `Writing speed: ${name}. Change it` });
    next.append(icon(ICONS.pen), name);
    pace.replaceChildren(next);
  };
  draw();
  if (isWord(hanzi)) void readyToDraw([hanzi]).then(() => (pace.hidden = !drawingsOf(hanzi)));
  return { word, pace };
}

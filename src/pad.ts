import { drawn, outline, type Drawing } from './characters';
import { isTouch, judge, type Drawn, type Line, type Point } from './lib/strokes';
import { h, svg } from './ui';

/** What to say about a stroke that was not right. */
const REMARKS: Record<Exclude<Drawn, 'right'>, string> = {
  later: 'That stroke comes later.',
  backwards: 'Start at the other end.',
  short: 'This stroke goes on. Keep your finger down.',
  wrong: 'Not this stroke. Try again.',
};
/** After so many mistakes in one stroke, it is shown. */
const MISSES = 2;
/** The square of the drawing is this wide, and its top is at 900. */
const WIDTH = 1024;
const TOP = 900;

const path = (line: Line): string => `M${line.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join('L')}`;
const ink = (line: Line, cls: string): SVGElement => svg('path', { d: path(line), class: cls });

/** What the learner drew, in small. */
export const ownWriting = (lines: Line[]): SVGElement => drawn(...lines.map((line) => ink(line, 'own')));

interface Pad {
  drawing: Drawing;
  /** The character is there in a pale colour, and each stroke shows where it starts. */
  shown: boolean;
  /** Says something about the last stroke, or nothing. */
  say: (remark: string) => void;
  /** After every right stroke, with all lines so far. */
  drew: (lines: Line[]) => void;
  /** After the last stroke. */
  done: (helped: boolean) => void;
}
/**
 * A square to write one character in with the finger. Every stroke is checked when the finger goes up. A right one
 * turns into ink in its right form, so that the next one finds its place.
 */
export function pad({ drawing, shown, say, drew, done }: Pad): { view: HTMLElement; help: () => void } {
  const { strokes, medians } = drawing;
  const lines: Line[] = [];
  let misses = 0;
  let helped = false;

  const under = svg('g', {}, ...(shown ? strokes.map((stroke) => outline(stroke, 'pale')) : []));
  const hint = svg('g', { class: 'hint' });
  const written = svg('g', {});
  const now = svg('g', {});
  const board = drawn(under, hint, written, now);
  const view = h('div', { class: 'pad', role: 'img', 'aria-label': 'Write here with your finger' }, board);

  const showNext = (): void => {
    const stroke = strokes[lines.length]!;
    const [x, y] = medians[lines.length]![0]!;
    hint.replaceChildren(outline(stroke), svg('circle', { cx: x, cy: y, r: 38 }));
  };
  const help = (): void => {
    if (lines.length === strokes.length) return;
    helped = true;
    showNext();
  };
  if (shown) showNext();

  /** Null while no finger is down. */
  let line: Line | null = null;
  let trace: SVGElement | null = null;
  const place = (e: PointerEvent): Point => {
    const box = board.getBoundingClientRect();
    const scale = WIDTH / box.width;
    return [(e.clientX - box.left) * scale, TOP - (e.clientY - box.top) * scale];
  };
  const forget = (): void => {
    trace?.remove();
    line = trace = null;
  };

  view.addEventListener('pointerdown', (e) => {
    // A second finger or the hand on the screen does not write.
    if (!e.isPrimary || line || lines.length === strokes.length) return;
    view.setPointerCapture(e.pointerId);
    line = [place(e)];
    trace = ink(line, 'own');
    now.append(trace);
  });
  view.addEventListener('pointermove', (e) => {
    if (!line || !e.isPrimary) return;
    const between = e.getCoalescedEvents?.() ?? [];
    line.push(...(between.length ? between : [e]).map(place));
    trace!.setAttribute('d', path(line));
  });
  view.addEventListener('pointercancel', forget);
  view.addEventListener('pointerup', (e) => {
    if (!line || !e.isPrimary) return;
    const drawnLine = line;
    const old = trace!;
    line = trace = null;
    if (isTouch(drawnLine)) return old.remove();
    const verdict = judge(drawnLine, medians, lines.length);
    old.addEventListener('animationend', () => old.remove());
    // Without movement on the screen there is no such event.
    setTimeout(() => old.remove(), 900);
    if (verdict !== 'right') {
      old.classList.add('off');
      say(REMARKS[verdict]);
      if (++misses >= MISSES) help();
      return;
    }
    old.classList.add('gone');
    written.append(outline(strokes[lines.length]!, 'ink'));
    lines.push(drawnLine);
    misses = 0;
    hint.replaceChildren();
    say('');
    drew(lines);
    if (lines.length === strokes.length) return done(helped);
    if (shown) showNext();
  });
  return { view, help };
}

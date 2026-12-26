/** A place in a character. The square is 1024 wide, and y grows upwards, from -124 to 900. */
export type Point = [x: number, y: number];
/** The line that the brush follows in one stroke, from its start to its end. */
export type Line = Point[];

/**
 * What was drawn: the stroke that comes now, one that comes later, the right one from its end to its start,
 * only the first part of it, or something else.
 */
export type Drawn = 'right' | 'later' | 'backwards' | 'short' | 'wrong';

const POINTS = 32;
/** A finger that only rested on the screen. */
export const isTouch = (line: Line): boolean => lengthOf(line) < 30;

const apart = ([ax, ay]: Point, [bx, by]: Point): number => Math.hypot(ax - bx, ay - by);
export const lengthOf = (line: Line): number => line.slice(1).reduce((sum, p, i) => sum + apart(line[i]!, p), 0);

/** The same line with points that are equally far apart. */
export function evenly(line: Line, points = POINTS): Line {
  const step = lengthOf(line) / (points - 1);
  if (!step) return Array.from({ length: points }, () => line[0]!);
  const result: Line = [line[0]!];
  let left = step;
  for (let i = 1; i < line.length && result.length < points - 1; i++) {
    let from = line[i - 1]!;
    const to = line[i]!;
    let far = apart(from, to);
    while (far >= left && result.length < points - 1) {
      from = [from[0] + ((to[0] - from[0]) * left) / far, from[1] + ((to[1] - from[1]) * left) / far];
      result.push(from);
      far = apart(from, to);
      left = step;
    }
    left -= far;
  }
  return [...result, line.at(-1)!];
}

/** How far two lines are from each other on average, point by point. */
const distance = (a: Line, b: Line): number => a.reduce((sum, p, i) => sum + apart(p, b[i]!), 0) / a.length;
/** The same after the middle of one is moved onto the middle of the other, so only the form counts. */
function difference(a: Line, b: Line): number {
  const middle = (line: Line): Point => [line.reduce((n, p) => n + p[0], 0) / line.length, line.reduce((n, p) => n + p[1], 0) / line.length];
  const [ma, mb] = [middle(a), middle(b)];
  const centred = (line: Line, [x, y]: Point): Line => line.map((p) => [p[0] - x, p[1] - y]);
  return distance(centred(a, ma), centred(b, mb));
}

/** How far a stroke may be from its place. The first one may be further, because nothing is there yet to show the place. */
const PLACE = 210;
const FIRST_PLACE = 290;
/** How far its form may be off, by its length. A dot may look like anything short. */
const form = (length: number): number => 55 + 0.15 * length;

/** How well a line fits a stroke. Up to 1 is good enough. */
function misfit(drawn: Line, stroke: Line, place: number): number {
  const even = evenly(stroke);
  return Math.max(distance(drawn, even) / place, difference(drawn, even) / form(lengthOf(stroke)));
}
/** Without the small waves of a finger that trembles, which would make a dot look long. */
const smooth = (line: Line): number => lengthOf(evenly(line, 10));
/** How long it is next to the stroke. A little more or less makes no difference for short ones. */
const share = (line: Line, stroke: Line): number => (smooth(line) + 60) / (smooth(stroke) + 60);
const SHORT = 0.62;
const LONG = 1.9;

/** Compares a line that was drawn with the strokes of a character, from the one at `now` on. */
export function judge(line: Line, strokes: Line[], now: number): Drawn {
  const drawn = evenly(line);
  const stroke = strokes[now]!;
  const place = now ? PLACE : FIRST_PLACE;
  const fits = (s: Line) => (share(line, s) < SHORT || share(line, s) > LONG ? Infinity : misfit(drawn, s, place));
  const fit = fits(stroke);
  const later = Math.min(...strokes.slice(now + 1).map(fits), Infinity);
  const turned = share(line, stroke) > LONG ? Infinity : misfit([...drawn].reverse(), stroke, place);
  // One that comes later has to fit clearly better, because no place is exact.
  if (fit <= 1) return fit > 0.6 && later < fit * 0.45 ? 'later' : turned < fit * 0.5 ? 'backwards' : 'right';
  if (later <= 0.6) return 'later';
  if (share(line, stroke) < SHORT) {
    // The first part of a stroke with a corner looks like a stroke of its own.
    const part = evenly(stroke, 64).slice(0, Math.max(4, Math.round((64 * lengthOf(line)) / lengthOf(stroke))));
    if (misfit(drawn, part, place) <= 1) return 'short';
  }
  if (turned <= 1) return 'backwards';
  return later <= 1 ? 'later' : 'wrong';
}

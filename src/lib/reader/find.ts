/** A piece of writing on a photo. All boxes of a photo are turned by the same angle, that of its lines. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Found {
  /** How far the lines of the page go down to the right, in radians. The boxes are measured after turning them back. */
  angle: number;
  boxes: Box[];
}

/** From here on, a point counts as writing. */
const INK = 0.3;
/** A whole piece needs more than that, on average. */
const SURE = 0.5;
/** Smaller than this is a speck. */
const SPECK = 12;
/** The finder marks only the heart of the writing, so its boxes grow by this much of their size. */
const GROW = 1.6;
/** A piece has to be this much longer than high to tell which way the lines go. */
const LONG = 2;

type Point = [x: number, y: number];

/** The points at both ends of each row of every piece. They are enough to measure it. */
function pieces(map: Float32Array, width: number, height: number): Point[][] {
  const seen = new Uint8Array(map.length);
  const all: Point[][] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start]! < INK) continue;
    const rows = new Map<number, [number, number]>();
    const todo = [start];
    seen[start] = 1;
    let [size, sum] = [0, 0];
    while (todo.length) {
      const at = todo.pop()!;
      const [x, y] = [at % width, Math.floor(at / width)];
      size++;
      sum += map[at]!;
      const row = rows.get(y);
      if (row) [row[0], row[1]] = [Math.min(row[0], x), Math.max(row[1], x)];
      else rows.set(y, [x, x]);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          const next = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[next] || map[next]! < INK) continue;
          seen[next] = 1;
          todo.push(next);
        }
      }
    }
    if (size >= SPECK && sum / size >= SURE) all.push([...rows].flatMap(([y, [from, to]]): Point[] => [[from, y], [to, y]]));
  }
  return all;
}

const turn = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) + y * Math.sin(angle), y * Math.cos(angle) - x * Math.sin(angle)];

function measure(points: Point[], angle: number): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const point of points) {
    const [x, y] = turn(point, angle);
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x + 1);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y + 1);
  }
  return box;
}

const STEP = Math.PI / 180;
/** Nobody holds the phone further off than this. */
const MOST = 30;
/** The angle at which a line is lowest. Null for something that is about as high as long. */
function slope(points: Point[]): { angle: number; length: number } | null {
  let best = { angle: 0, height: Infinity, length: 0 };
  for (let i = -MOST; i <= MOST; i++) {
    const { left, right, top, bottom } = measure(points, i * STEP);
    if (bottom - top < best.height) best = { angle: i * STEP, height: bottom - top, length: right - left };
  }
  return best.length > best.height * LONG ? best : null;
}

/** The one in the middle, where a long line counts more than a short one. */
function middle(lines: { angle: number; length: number }[]): number {
  const sorted = [...lines].sort((a, b) => a.angle - b.angle);
  let rest = sorted.reduce((sum, l) => sum + l.length, 0) / 2;
  return sorted.find((l) => (rest -= l.length) <= 0)?.angle ?? 0;
}

/** Whether two boxes stand next to each other, as characters of one line do. */
function besides(a: Box, b: Box): boolean {
  const low = Math.min(a.bottom - a.top, b.bottom - b.top);
  const high = Math.max(a.bottom - a.top, b.bottom - b.top);
  const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const gap = Math.max(a.left, b.left) - Math.min(a.right, b.right);
  return shared > low * 0.55 && gap < high * 1.5;
}

/** Pieces of one line become one box, so that a word with a wide gap in it is read as a whole. */
export function join(boxes: Box[]): Box[] {
  const lines: Box[] = [];
  for (let box of [...boxes].sort((a, b) => a.left - b.left)) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]!;
      if (!besides(line, box)) continue;
      box = { left: Math.min(line.left, box.left), top: Math.min(line.top, box.top), right: Math.max(line.right, box.right), bottom: Math.max(line.bottom, box.bottom) };
      lines.splice(i, 1);
    }
    lines.push(box);
  }
  return lines.sort((a, b) => a.top + a.bottom - b.top - b.bottom);
}

/** Which boxes are next to each other, however far apart they are. Each row has their places in the list, from left to right. */
export function rowsOf(boxes: Box[]): number[][] {
  const rows: { top: number; bottom: number; all: number[] }[] = [];
  const middleOf = (i: number) => boxes[i]!.top + boxes[i]!.bottom;
  for (const i of boxes.map((_, i) => i).sort((a, b) => middleOf(a) - middleOf(b))) {
    const { top, bottom } = boxes[i]!;
    const row = rows.at(-1);
    if (row && Math.min(row.bottom, bottom) - Math.max(row.top, top) > Math.min(row.bottom - row.top, bottom - top) * 0.55) row.all.push(i);
    else rows.push({ top, bottom, all: [i] });
  }
  return rows.map(({ all }) => all.sort((a, b) => boxes[a]!.left - boxes[b]!.left));
}

/** Where the writing is, line by line from the top. The map says for each point how likely it belongs to some. */
export function findLines(map: Float32Array, width: number, height: number): Found {
  const all = pieces(map, width, height);
  const angle = middle(all.flatMap((points) => slope(points) ?? []));
  const boxes = all.map((points) => {
    const { left, top, right, bottom } = measure(points, angle);
    const [w, h] = [right - left, bottom - top];
    const more = (w * h * GROW) / (2 * (w + h));
    return { left: left - more, top: top - more, right: right + more, bottom: bottom + more };
  });
  return { angle, boxes: join(boxes) };
}

/**
 * Characters under each other look like one line from top to bottom to the finder. Whether a box may be one of those.
 * Even a single character that is a little higher than wide is not.
 */
export const isColumn = ({ left, top, right, bottom }: Box): boolean => bottom - top > (right - left) * 1.2;

/**
 * Cuts a column into so many lines, where there is the least ink near an even cut. It gets the ink of each row, and gives
 * the first row of each line and the one after its last. Null if there is a line without ink.
 */
export function cutColumn(ink: number[], count: number): [from: number, to: number][] | null {
  const least = Math.max(...ink) * 0.03;
  const trim = (from: number, to: number): [number, number] => {
    while (from < to && ink[from]! <= least) from++;
    while (to > from && ink[to - 1]! <= least) to--;
    return [from, to];
  };
  const [first, last] = trim(0, ink.length);
  const step = (last - first) / count;
  const cuts = [first];
  for (let i = 1; i < count; i++) {
    const even = first + i * step;
    let best = { row: Math.round(even), cost: Infinity };
    for (let row = Math.ceil(even - step * 0.35); row <= even + step * 0.35; row++) {
      const around = (ink[row - 1] ?? 0) + (ink[row] ?? 0) + (ink[row + 1] ?? 0);
      const cost = around + (least * Math.abs(row - even)) / step;
      if (cost < best.cost) best = { row, cost };
    }
    cuts.push(best.row);
  }
  const rows = cuts.map((from, i) => trim(from, cuts[i + 1] ?? last));
  return rows.every(([from, to]) => to > from) ? rows : null;
}

/** Like Math.random. Passed in, so that tests can repeat a draw. */
export type Random = () => number;

/** A whole number from `low` to `high`, both included. */
export const between = (low: number, high: number, random: Random): number => low + Math.floor(random() * (high - low + 1));

export const oneOf = <T>(items: readonly T[], random: Random): T => items[between(0, items.length - 1, random)]!;

/** Draws without putting back, so nothing comes twice. */
export function pickWeighted<T>(items: T[], weight: (item: T) => number, count: number, random: Random): T[] {
  const left = [...items];
  const out: T[] = [];
  while (left.length && out.length < count) {
    let at = random() * left.reduce((n, x) => n + weight(x), 0);
    let i = 0;
    while (i < left.length - 1 && (at -= weight(left[i]!)) >= 0) i++;
    out.push(...left.splice(i, 1));
  }
  return out;
}

/** A number for a text. The same text always gives the same one. */
export function hash(text: string): number {
  let n = 0x811c9dc5;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0)!, 0x01000193);
  // The last steps spread the difference between two short texts over the whole number.
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return (n ^ (n >>> 15)) >>> 0;
}

/** The first `size` different values of a draw, always the same ones. Each of them has a sound file. */
export function fixedSet(name: string, size: number, draw: (random: Random) => string): string[] {
  const values = new Set<string>();
  const most = 60 * size;
  for (let i = 0, step = 0; values.size < size && i < most; i++) values.add(draw(() => hash(`${name} ${step++}`) / 2 ** 32));
  return [...values];
}

export const shuffle = <T>(items: T[], random: Random = Math.random): T[] => pickWeighted(items, () => 1, items.length, random);

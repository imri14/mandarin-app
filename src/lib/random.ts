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

export const shuffle = <T>(items: T[], random: Random = Math.random): T[] => pickWeighted(items, () => 1, items.length, random);

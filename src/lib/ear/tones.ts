import type { Melody } from './pitch';

/** A small net that hears the tone of a syllable from the melody. It was trained on single words and on sentences, see ear/README.md. */
export interface ToneNet {
  mean: number[];
  scale: number[];
  layers: { weights: Int8Array; step: number; bias: number[] }[];
}
/** The net as it is in its file. The weights are whole numbers from -127 to 127, one byte each, in lines of text. */
export interface PackedNet extends Omit<ToneNet, 'layers'> {
  layers: { weights: string[]; step: number; bias: number[] }[];
}
export const unpack = ({ mean, scale, layers }: PackedNet): ToneNet => ({
  mean, scale, layers: layers.map((layer) => ({ ...layer, weights: Int8Array.from(atob(layer.weights.join('')), (c) => c.charCodeAt(0)) })),
});

const range = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
/** The places around a syllable that count, in steps of 10 ms: close to it, and further away. */
const CLOSE = range(-30, 30, 2);
const WIDE = range(-80, 80, 8);
/** The time to the next syllable, if there is none. */
const FAR = 60;

/** Where the first and the last sound of a syllable are, in steps of 10 ms. */
export type Span = [first: number, last: number];

const share = (sorted: number[], part: number): number => {
  const at = part * (sorted.length - 1);
  const [low, high] = [sorted[Math.floor(at)]!, sorted[Math.ceil(at)]!];
  return low + (high - low) * (at - Math.floor(at));
};

/** Null if there is hardly any voice. */
function featuresOf({ height, loudness }: Melody, spans: Span[], i: number): number[] | null {
  const voice = [...height].filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (voice.length < 5) return null;
  const middle = share(voice, 0.5);
  const [first, last] = spans[i]!;
  const near = (x: number) => Math.min(x, FAR) / 30;
  const pick = (places: number[], value: (at: number) => number) => places.map((p) => (last + p >= 0 && last + p < height.length ? value(last + p) : 0));
  const tall = (at: number) => (Number.isNaN(height[at]!) ? 0 : Math.max(-14, Math.min(14, height[at]! - middle)) / 5);
  const voiced = (at: number) => (Number.isNaN(height[at]!) ? 0 : 1);
  const [before, after] = [spans[i - 1], spans[i + 1]];
  return [
    ...pick(CLOSE, tall), ...pick(CLOSE, voiced), ...pick(CLOSE, (at) => (loudness[at]! + 60) / 30),
    ...pick(WIDE, tall), ...pick(WIDE, voiced),
    near(before ? last - before[1] : FAR), near(after ? after[1] - last : FAR), near(last - first), near(after ? after[0] - last : FAR),
    (share(voice, 0.1) - middle) / 5, (share(voice, 0.9) - middle) / 5,
  ];
}

/** How likely each tone is for each syllable, from 0 for the neutral one to 4. */
export function tonesOf(net: ToneNet, melody: Melody, spans: Span[]): (number[] | null)[] {
  return spans.map((_, i) => {
    const features = featuresOf(melody, spans, i);
    if (!features) return null;
    let values = features.map((x, k) => (x - net.mean[k]!) / net.scale[k]!);
    net.layers.forEach(({ weights, step, bias }, layer) => {
      values = bias.map((b, to) => values.reduce((sum, v, from) => sum + v * step * weights[from * bias.length + to]!, b));
      if (layer < net.layers.length - 1) values = values.map((v) => Math.max(0, v));
    });
    const top = Math.max(...values);
    const odds = values.map((v) => Math.exp(v - top));
    const all = odds.reduce((a, b) => a + b);
    return odds.map((o) => o / all);
  });
}

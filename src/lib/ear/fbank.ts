/**
 * What the speech model gets: for each 10 ms of a sound with 16,000 numbers a second, how loud it is at 80 heights,
 * the way Kaldi works it out.
 */
export const RATE = 16_000;
export const HEIGHTS = 80;
const LENGTH = 400;
const STEP = 160;
const SIZE = 512;
/** The smallest number that is still different from 0, for silence. */
const FLOOR = 1.1920928955078125e-7;
export const SILENT = Math.log(FLOOR);

const windowed = Float64Array.from({ length: LENGTH }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (LENGTH - 1))) ** 0.85);
const mel = (hertz: number): number => 1127 * Math.log(1 + hertz / 700);
/** For each height, where it begins in the spectrum and how much of each place counts. */
const filters = (() => {
  const [low, high] = [mel(20), mel(RATE / 2 - 400)];
  const width = (high - low) / (HEIGHTS + 1);
  return Array.from({ length: HEIGHTS }, (_, i) => {
    const [left, right] = [low + i * width, low + (i + 2) * width];
    const weights: number[] = [];
    let start = 0;
    for (let k = 0; k < SIZE / 2; k++) {
      const m = mel((k * RATE) / SIZE);
      if (m <= left || m >= right) continue;
      if (!weights.length) start = k;
      weights.push(m <= left + width ? (m - left) / width : (right - m) / width);
    }
    return { start, weights };
  });
})();

const [cosines, sines] = [Math.cos, Math.sin].map((f) => Float64Array.from({ length: SIZE / 2 }, (_, i) => f((-2 * Math.PI * i) / SIZE))) as [Float64Array, Float64Array];
/** Turns a piece of sound into its spectrum, in place. */
function fourier(re: Float64Array, im: Float64Array): void {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j]!, re[i]!, im[j]!, im[i]!];
  }
  for (let size = 2; size <= SIZE; size *= 2) {
    for (let start = 0; start < SIZE; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const [a, b, at] = [start + k, start + k + size / 2, (k * SIZE) / size];
        const x = re[b]! * cosines[at]! - im[b]! * sines[at]!;
        const y = re[b]! * sines[at]! + im[b]! * cosines[at]!;
        re[b] = re[a]! - x;
        im[b] = im[a]! - y;
        re[a]! += x;
        im[a]! += y;
      }
    }
  }
}

/** One row of `HEIGHTS` numbers after the other. */
export function fbank(sound: Float32Array): Float32Array {
  const count = Math.floor((sound.length + STEP / 2) / STEP);
  const out = new Float32Array(count * HEIGHTS);
  const piece = new Float64Array(LENGTH);
  for (let t = 0; t < count; t++) {
    const from = t * STEP + STEP / 2 - LENGTH / 2;
    let mean = 0;
    for (let i = 0; i < LENGTH; i++) {
      let at = from + i;
      // Both ends are mirrored.
      while (at < 0 || at >= sound.length) at = at < 0 ? -at - 1 : 2 * sound.length - 1 - at;
      piece[i] = sound[at]!;
      mean += piece[i]! / LENGTH;
    }
    const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)];
    for (let i = LENGTH - 1; i >= 0; i--) re[i] = (piece[i]! - mean - 0.97 * (piece[Math.max(0, i - 1)]! - mean)) * windowed[i]!;
    fourier(re, im);
    filters.forEach(({ start, weights }, height) => {
      let sum = 0;
      weights.forEach((w, i) => (sum += w * (re[start + i]! ** 2 + im[start + i]! ** 2)));
      out[t * HEIGHTS + height] = Math.log(Math.max(sum, FLOOR));
    });
  }
  return out;
}

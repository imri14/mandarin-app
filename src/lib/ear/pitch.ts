/** How high and how loud a voice is, for each 10 ms of a sound with 16,000 numbers a second. */
export interface Melody {
  /** In semitones. Not a number where there is no voice. */
  height: Float64Array;
  /** Compared with the loudest place, in decibels. */
  loudness: Float64Array;
}

/** The sound is halved first, so there are 8,000 numbers a second. */
const RATE = 8000;
/** The shortest and the longest wave of a voice: 500 and 67 hertz. */
const SHORTEST = 16;
const LONGEST = 120;
const WAVES = LONGEST - SHORTEST;
const WINDOW = 240;
const STEP = 80;
/** What it costs to have no voice, to begin or end one, and to jump by an octave. */
const NO_VOICE = 0.45;
const SWITCH = 0.3;
const JUMP = 4;
/** Short waves are a little better, or a voice is taken for one that is an octave lower. */
const LONGER = 0.0015;

const FILTER = [-1, 0, 9, 16, 9, 0, -1].map((x) => x / 32);
function half(sound: Float32Array): Float64Array {
  return Float64Array.from({ length: Math.ceil(sound.length / 2) }, (_, i) => FILTER.reduce((sum, w, k) => sum + w * (sound[2 * i + k - 3] ?? 0), 0));
}

/** Follows the voice on the way that costs least. At each place it repeats itself after one wave. */
export function melody(sound: Float32Array): Melody {
  const small = half(sound);
  const count = Math.floor(small.length / STEP);
  const y = new Float64Array(small.length + WINDOW + LONGEST);
  y.set(small);
  const alike = new Float64Array(count * WAVES);
  const energy = new Float64Array(count);
  for (let t = 0; t < count; t++) {
    const from = t * STEP;
    let mean = 0;
    for (let i = 0; i < WINDOW; i++) mean += y[from + i]! / WINDOW;
    for (let i = 0; i < WINDOW; i++) energy[t]! += (y[from + i]! - mean) ** 2;
    let [sum, squares] = [0, 0];
    for (let i = 0; i < WINDOW; i++) {
      const v = y[from + SHORTEST + i]!;
      sum += v;
      squares += v * v;
    }
    for (let w = 0; w < WAVES; w++) {
      const other = from + SHORTEST + w;
      let product = 0;
      for (let i = 0; i < WINDOW; i++) product += (y[from + i]! - mean) * y[other + i]!;
      alike[t * WAVES + w] = product / Math.sqrt(energy[t]! * Math.max(0, squares - (sum * sum) / WINDOW) + 1e-9);
      const [gone, come] = [y[other]!, y[other + WINDOW]!];
      sum += come - gone;
      squares += come * come - gone * gone;
    }
  }
  const top = energy.reduce((a, b) => Math.max(a, b), 0) + 1e-12;
  const jumps = Float64Array.from({ length: WAVES * WAVES }, (_, i) => Math.abs(Math.log2((SHORTEST + Math.floor(i / WAVES)) / (SHORTEST + (i % WAVES)))) * JUMP);

  /** The last place of a row stands for no voice. */
  const before = new Int16Array(count * (WAVES + 1));
  let costs = new Float64Array(WAVES);
  let silent = 0;
  for (let t = 0; t < count; t++) {
    const quiet = energy[t]! < top * 1e-4;
    const own = (w: number) => 1 - alike[t * WAVES + w]! + LONGER * w + (quiet ? 1 : 0);
    const next = new Float64Array(WAVES);
    let best = 0;
    for (let w = 0; w < WAVES; w++) {
      if (costs[w]! < costs[best]!) best = w;
      if (!t) continue;
      let [from, least] = [WAVES, silent + SWITCH];
      for (let v = 0; v < WAVES; v++) {
        const cost = costs[v]! + jumps[v * WAVES + w]!;
        if (cost <= least) [from, least] = [v, cost];
      }
      next[w] = least;
      before[t * (WAVES + 1) + w] = from;
    }
    const stays = !t || silent <= costs[best]! + SWITCH;
    before[t * (WAVES + 1) + WAVES] = stays ? WAVES : best;
    silent = (stays ? silent : costs[best]! + SWITCH) + (quiet ? 0 : NO_VOICE);
    costs = next.map((cost, w) => cost + own(w));
  }

  const height = new Float64Array(count).fill(NaN);
  let state = costs.reduce((best, cost, w) => (cost < (best === WAVES ? silent : costs[best]!) ? w : best), WAVES);
  for (let t = count - 1; t >= 0; t--) {
    if (state < WAVES) {
      const at = (w: number) => alike[t * WAVES + w]!;
      let shift = 0;
      if (state > 0 && state < WAVES - 1) {
        const bend = at(state - 1) - 2 * at(state) + at(state + 1);
        if (bend < 0) shift = Math.max(-1, Math.min(1, (0.5 * (at(state - 1) - at(state + 1))) / bend));
      }
      height[t] = 12 * Math.log2(RATE / (SHORTEST + state + shift) / 100);
    }
    state = before[t * (WAVES + 1) + state]!;
  }
  return { height, loudness: energy.map((e) => 10 * Math.log10(e / top + 1e-6)) };
}

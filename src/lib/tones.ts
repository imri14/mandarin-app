import { drillProgressId } from './drills';
import { markSyllable, splitPinyin, type Tone } from './pinyin';
import { oneOf, type Random } from './random';
import type { Pick } from './scheduler';
import type { State } from './types';

/** Tone 2 is rare among the first words, so these fill it up. The phone reads each of them in one way only. */
export const EXTRA = '来/lái 鱼/yú 门/mén 年/nián 前/qián 南/nán 红/hóng 牛/niú 床/chuáng 国/guó 学/xué'.split(' ');
/** Read in two ways, so the voice may say the other one. */
const TWO_WAYS = '只还都得给长觉几没了地着教行重乐便空';

export const TONES_PROGRESS = drillProgressId({ id: 'tones' });

export interface Tones {
  hanzi: string;
  /** The syllable in tones 1 to 4. */
  choices: string[];
  tone: Tone;
}
export function readTones(itemId: string): Tones {
  const [hanzi, pinyin] = itemId.split('/') as [string, string];
  const { letters, tone } = splitPinyin(pinyin, hanzi).syllables[0]!;
  return { hanzi, tone, choices: ([1, 2, 3, 4] as Tone[]).map((t) => markSyllable(letters, t)) };
}

/** One syllable each. The tone is drawn first, so that all four come up equally often. */
export function buildTones(state: State, count: number, random: Random = Math.random): Pick[] {
  const own = state.words.filter((w) => [...w.hanzi].length === 1 && !TWO_WAYS.includes(w.hanzi)).map((w) => `${w.hanzi}/${w.pinyin.trim()}`);
  const pool = [...new Set([...own, ...EXTRA])].map((itemId) => ({ itemId, tone: readTones(itemId).tone }));
  const picks: Pick[] = [];
  while (picks.length < count) {
    const tone = 1 + (Math.floor(random() * 4) % 4);
    const last = picks.at(-1)?.itemId;
    const options = pool.filter((x) => x.tone === tone && x.itemId !== last);
    if (options.length) picks.push({ mode: 'tones', itemId: oneOf(options, random).itemId });
  }
  return picks;
}

import { starterLessons } from '../src/lib/content';
import { nameOf, soundAlike } from '../src/lib/mixups';
import { parseLine } from '../src/lib/parseVocab';
import { markSyllable, splitPinyin } from '../src/lib/pinyin';
import { UNITS } from '../src/lib/plan';
import { SYLLABLES } from '../src/lib/syllables';

const TONES = [1, 2, 3, 4] as const;

/** The syllables that a learner of these words can mix up, by name: those of the words, and all that sound like one of them. */
export function syllables(): string[] {
  const words = [
    ...starterLessons.flatMap((l) => l.words),
    ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? []), ...(u.more ?? [])]).map((l) => parseLine(l) as unknown as { hanzi: string; pinyin: string }),
  ];
  const own = new Set(words.flatMap((w) => splitPinyin(w.pinyin, w.hanzi).syllables).filter((s) => s.letters !== 'r').map((s) => nameOf(markSyllable(s.letters, s.tone))));
  const every = [...SYLLABLES].flatMap((letters) => TONES.map((tone) => `${letters}${tone}`));
  return every.filter((name) => own.has(name) || [...own].some((o) => soundAlike(o, name))).sort();
}

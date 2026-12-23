import { describe, expect, it } from 'vitest';
import { grammar, numbers, sandhi, starterLessons, translations } from '../src/lib/content';
import { hanOnly, splitPinyin } from '../src/lib/pinyin';
import { wordKey } from '../src/lib/words';

const words = starterLessons.flatMap((l) => l.words);

/** Each character has one syllable, and every syllable is real pinyin. */
function fits(hanzi: string, pinyin: string): void {
  const { syllables, valid } = splitPinyin(pinyin, hanzi);
  expect({ pinyin, valid, count: syllables.length }).toEqual({ pinyin, valid: true, count: hanOnly(hanzi).length });
}

describe('starter content', () => {
  it('has pinyin that fits the characters', () => {
    words.forEach((w) => fits(w.hanzi, w.pinyin));
    [...numbers, ...translations].flatMap((x) => x.answers).forEach((a) => fits(a.hanzi, a.pinyin));
    sandhi.forEach((s) => [s.written, ...s.spoken].forEach((p) => fits(s.hanzi, p)));
    for (const g of grammar) {
      for (const c of g.choices) fits(g.sentence.replace('＿', c.hanzi), g.pinyin.replace('＿', c.pinyin));
    }
  });
  it('has no duplicate words or ids', () => {
    expect(new Set(words.map(wordKey)).size).toBe(words.length);
    const ids = [...grammar, ...numbers, ...sandhi, ...translations].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('has answers that are among the choices', () => {
    for (const g of grammar) {
      expect(g.sentence.split('＿')).toHaveLength(2);
      expect(g.pinyin.split('＿')).toHaveLength(2);
      g.answers.forEach((a) => expect(g.choices.map((c) => c.hanzi)).toContain(a));
    }
  });
});

import { describe, expect, it } from 'vitest';
import { grammar, sandhi, starterLessons, translations } from '../src/lib/content';
import { wordKey } from '../src/lib/words';
import { fits } from './helpers';

const words = starterLessons.flatMap((l) => l.words);

describe('starter content', () => {
  it('has pinyin that fits the characters', () => {
    words.forEach((w) => fits(w.hanzi, w.pinyin));
    translations.flatMap((x) => x.answers).forEach((a) => fits(a.hanzi, a.pinyin));
    sandhi.forEach((s) => [s.written, ...s.spoken].forEach((p) => fits(s.hanzi, p)));
    for (const g of grammar) {
      for (const c of g.choices) fits(g.sentence.replace('＿', c.hanzi), g.pinyin.replace('＿', c.pinyin));
    }
  });
  it('has no duplicate words or ids', () => {
    expect(new Set(words.map(wordKey)).size).toBe(words.length);
    const ids = [...grammar, ...sandhi, ...translations].map((x) => x.id);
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

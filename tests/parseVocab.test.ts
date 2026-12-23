import { describe, expect, it } from 'vitest';
import { parseLine, parseVocab } from '../src/lib/parseVocab';

describe('good lines', () => {
  it('reads the three example lines', () => {
    const { words, problems } = parseVocab('孩子 háizi,child\n姐姐 jiějie,older sister\n兄弟姐妹 xiōngdì jiěmèi,siblings');
    expect(problems).toEqual([]);
    expect(words.map((w) => [w.hanzi, w.pinyin, w.english])).toEqual([
      ['孩子', 'háizi', 'child'],
      ['姐姐', 'jiějie', 'older sister'],
      ['兄弟姐妹', 'xiōngdì jiěmèi', 'siblings'],
    ]);
    expect(words.every((w) => !w.warning)).toBe(true);
  });
  it.each([
    ['  书   shū ,  book  '],
    ['书 shū，book'],
    ['书shū,book'],
    ['书 shu1,book'],
  ])('is relaxed about "%s"', (line) => expect(parseLine(line)).toMatchObject({ hanzi: '书', pinyin: 'shū', english: 'book' }));
  it('skips blank lines and keeps line numbers', () => {
    expect(parseVocab('\r\n书 shū,book\r\n\r\n茶 chá,tea\r\n').words.map((w) => w.line)).toEqual([2, 4]);
  });
});

describe('flagged lines', () => {
  it.each([
    ['书 shū book', /No comma/],
    ['shū,book', /No Chinese/],
    ['书,book', /pinyin is missing/],
    ['书 shū,', /English is missing/],
    ['shū 书,book', /start with/],
    ['书 shū 茶,book', /inside the pinyin/],
  ])('%s', (line, reason) => expect(parseLine(line)).toMatchObject({ text: line, reason: expect.stringMatching(reason) }));
  it('suggests a fix for commas in the English', () => {
    expect(parseLine('看 kàn,watch, read')).toMatchObject({ reason: expect.stringContaining('看 kàn,watch / read') });
  });
});

describe('warnings', () => {
  it.each([
    ['书 shu,book', /No tone/],
    ['学生 xué,student', /2 characters but 1/],
    ['书 shxū,book', /unusual/],
  ])('%s', (line, warning) => expect(parseLine(line)).toMatchObject({ warning: expect.stringMatching(warning) }));
  it('does not warn about 吗', () => expect(parseLine('吗 ma,question word')).not.toHaveProperty('warning'));
});

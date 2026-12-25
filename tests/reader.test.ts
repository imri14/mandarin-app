import { describe, expect, it } from 'vitest';
import { cutColumn, findLines, isColumn, join, rowsOf } from '../src/lib/reader/find';
import { fitOf, judge, locate, matchCopies, matchWords, readLine, secondLook, verdictOf, verdictOfCopies, type Glyph, type Line } from '../src/lib/reader/match';

const glyphs = (text: string, sure = 0.95): Glyph[] => [...text].map((char, i, all) => ({ char, sure, at: (i + 0.5) / all.length }));
const lines = (...texts: string[]) => texts.map((t) => glyphs(t));
const found = (words: string[], ...texts: string[]) => matchWords(words, lines(...texts)).map((m) => m && [m.line, m.glyphs]);

describe('finding the lines on a photo', () => {
  /** A map with filled boxes, turned around the corner of the page. */
  function map(boxes: [left: number, top: number, right: number, bottom: number][], angle = 0): Float32Array {
    const out = new Float32Array(300 * 200);
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 300; x++) {
        const [u, v] = [x * Math.cos(angle) + y * Math.sin(angle), y * Math.cos(angle) - x * Math.sin(angle)];
        if (boxes.some(([l, t, r, b]) => u >= l && u < r && v >= t && v < b)) out[y * 300 + x] = 0.9;
      }
    }
    return out;
  }
  it('gives the boxes from top to bottom, a little larger than the writing', () => {
    const { angle, boxes } = findLines(map([[50, 100, 150, 120], [50, 40, 110, 60]]), 300, 200);
    expect(angle).toBe(0);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]!.top).toBeLessThan(40);
    expect(boxes[0]!.bottom).toBeLessThan(80);
    expect(boxes[1]!.right).toBeGreaterThan(150);
  });
  it('turns a page back that was not held straight', () => {
    const { angle, boxes } = findLines(map([[60, 20, 200, 40], [60, 80, 180, 100]], 0.12), 300, 200);
    expect(angle).toBeCloseTo(0.12, 1);
    expect(boxes[0]!.bottom - boxes[0]!.top).toBeLessThan(52);
  });
  it('leaves out specks and an empty page', () => {
    expect(findLines(map([[10, 10, 13, 13]]), 300, 200).boxes).toEqual([]);
    expect(findLines(new Float32Array(300 * 200), 300, 200).boxes).toEqual([]);
  });
  it('joins the parts of one line, but not two lines', () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
    expect(join([box(0, 0, 50, 20), box(70, 2, 90, 22), box(0, 30, 50, 50)])).toEqual([box(0, 0, 90, 22), box(0, 30, 50, 50)]);
  });
});

describe('characters under each other', () => {
  it('are a column, and a line or a single character is not', () => {
    const box = (right: number, bottom: number) => ({ left: 0, top: 0, right, bottom });
    expect([box(100, 300), box(100, 110), box(300, 100)].map(isColumn)).toEqual([true, false, false]);
  });
  const ink = (...rows: [length: number, ink: number][]) => rows.flatMap(([length, n]) => Array.from({ length }, () => n));
  it('are cut where there is no ink, also when they are not even', () => {
    expect(cutColumn(ink([5, 0], [20, 9], [4, 0], [28, 9], [6, 0], [18, 9], [9, 0]), 3)).toEqual([[5, 25], [29, 57], [63, 81]]);
  });
  it('are not cut in a gap inside a character, if the cuts are even without it', () => {
    expect(cutColumn(ink([8, 9], [4, 0], [8, 9], [6, 0], [20, 9]), 2)).toEqual([[0, 20], [26, 46]]);
  });
  it('are not cut when there is no ink', () => {
    expect(cutColumn(ink([30, 0]), 2)).toBeNull();
  });
  it('are as many as fit the words best', () => {
    const words = ['书', '茶', '人'];
    expect(fitOf(words, lines('书', '茶', '大'))).toBeCloseTo(2, 1);
    expect(fitOf(words, lines('书', '茶', '人'))).toBeGreaterThan(fitOf(words, lines('书', '人')));
    expect(fitOf(words, lines('书', '茶', '人'))).toBeGreaterThan(fitOf(words, lines('书茶', '人')));
    expect(fitOf(words, [])).toBe(0);
  });
});

describe('reading a line', () => {
  const characters = ['人', '大'];
  const odds = Float32Array.from([[0.9, 0.1, 0], [0.1, 0.8, 0.1], [0.05, 0.9, 0.05], [0.9, 0.1, 0], [0.2, 0.1, 0.7], [1, 0, 0]].flat());
  it('takes doubles together', () => {
    const line = readLine({ odds, places: 6 }, characters);
    expect(line.glyphs.map((g) => g.char)).toEqual(['人', '大']);
    expect(line.glyphs[0]!.sure).toBeCloseTo(0.9);
    expect(line.odds('人', line.glyphs[1]!.at)).toBeCloseTo(0.9);
    expect(line.odds('太', 0.5)).toBe(0);
  });
});

describe('finding the words', () => {
  it('finds each on its line', () => {
    expect(found(['九点', '学生'], '九点', '学生')).toEqual([[0, [0, 1]], [1, [0, 1]]]);
  });
  it('does not mind another order, numbers in front or two words on a line', () => {
    expect(found(['九点', '学生', '茶'], '2.学生', '茶九点')).toEqual([[1, [1, 2]], [0, [2, 3]], [1, [0]]]);
  });
  it('sees which character is a different one', () => {
    expect(found(['九点一刻', '十点半'], '九点一到', '十点半')).toEqual([[0, [0, 1, 2, 3]], [1, [0, 1, 2]]]);
  });
  it('prefers a line with only the word', () => {
    expect(found(['十'], '十二点', '十')[0]).toEqual([1, [0]]);
  });
  it('knows by the order which line was meant, when nothing on it could be read', () => {
    expect(found(['书', '茶', '人'], '书', '荼', '人')[1]).toEqual([1, [0]]);
  });
  it('says so when a word is not there', () => {
    expect(found(['书', '茶', '人'], '书', '人')[1]).toBeNull();
    expect(found(['书'])).toEqual([null]);
  });
  it('takes a sign that looks the same', () => {
    expect(locate(['十', '二'], glyphs('+=')).hits).toBe(2);
  });
});

describe('words that are written three times', () => {
  const copies = (words: string[], ...texts: string[]) =>
    matchCopies(words, 3, lines(...texts)).map((all) => all.map((m) => m && `${m.line}: ${m.glyphs.map((g) => (g === null ? '-' : texts[m.line]![g])).join('')}`));
  it('are found next to each other, also the one that is wrong', () => {
    expect(copies(['号', '今天'], '号另号', '今天今夫今天')).toEqual([['0: 号', '0: 另', '0: 号'], ['1: 今天', '1: 今夫', '1: 今天']]);
  });
  it('are not taken from a longer word', () => {
    expect(copies(['星期', '星期天'], '星斯星期星期', '星期天星期天星期天')[0]).toEqual(['0: 星斯', '0: 星期', '0: 星期']);
    expect(copies(['日', '星期日'], '日目日', '星期日星期日星期日')[0]).toEqual(['0: 日', '0: 目', '0: 日']);
  });
  it('have an empty place at the end for each that is not there', () => {
    expect(copies(['号', '休息'], '号号', '休息休息休息')[0]).toEqual(['0: 号', '0: 号', null]);
  });
  it('can go on in the next line', () => {
    expect(copies(['星期天', '休息'], '星期天星期天', '星期天', '休息休息休息')[0]).toEqual(['0: 星期天', '0: 星期天', '1: 星期天']);
  });
  it('can be below each other, but then half a word is not enough', () => {
    expect(copies(['号', '休息'], '号', '号', '号', '休息', '体息', '休息')).toEqual([['0: 号', '1: 号', '2: 号'], ['3: 休息', '5: 休息', null]]);
  });
  it('are one row, however far apart they are', () => {
    const box = (left: number, top: number) => ({ left, top, right: left + 50, bottom: top + 50 });
    expect(rowsOf([box(400, 5), box(0, 0), box(10, 80), box(200, 2), box(300, 85)])).toEqual([[1, 3, 0], [2, 4]]);
  });
  it('make the word right if most can be read, and wrong if one is', () => {
    expect(verdictOfCopies(['right', 'unsure', 'right'], 3)).toBe('right');
    expect(verdictOfCopies(['right', 'unsure', 'unsure'], 3)).toBe('unsure');
    expect(verdictOfCopies(['right', 'right'], 3)).toBe('unsure');
    expect(verdictOfCopies(['right', 'right', 'wrong'], 3)).toBe('wrong');
  });
});

describe('judging a character', () => {
  const as = (char: string, sure = 0.9): Glyph => ({ char, sure, at: 0.5 });
  it('is right, wrong, or not sure', () => {
    expect(judge('刻', as('刻'), 0.9).verdict).toBe('right');
    expect(judge('刻', as('到'), 0.01)).toEqual({ char: '刻', verdict: 'wrong', read: '到' });
    expect(judge('刻', as('到', 0.4), 0.01).verdict).toBe('unsure');
    expect(judge('刻', as('到', 0.7), 0.25).verdict).toBe('unsure');
    expect(judge('刻', as('x'), 0).verdict).toBe('unsure');
    expect(judge('刻', null, 0).verdict).toBe('unsure');
  });
  const wrong = { char: '点', verdict: 'wrong', read: '占' } as const;
  const alone = (text: string, odds: number): Line => ({ glyphs: glyphs(text), odds: () => odds });
  it('is only wrong if it looks wrong alone too', () => {
    expect(secondLook(wrong, alone('点', 0.9)).verdict).toBe('right');
    expect(secondLook(wrong, alone('占', 0.3)).verdict).toBe('unsure');
    expect(secondLook(wrong, alone('占', 0.01))).toBe(wrong);
    expect(secondLook(wrong, alone('', 0))).toBe(wrong);
  });
  it('makes a word as good as its worst character', () => {
    expect(verdictOf([{ char: '一', verdict: 'right' }, wrong, { char: '半', verdict: 'unsure' }])).toBe('wrong');
    expect(verdictOf([{ char: '一', verdict: 'right' }, { char: '半', verdict: 'unsure' }])).toBe('unsure');
    expect(verdictOf([{ char: '一', verdict: 'right' }])).toBe('right');
  });
});

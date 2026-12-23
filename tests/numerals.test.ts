import { describe, expect, it } from 'vitest';
import { numberWays, numberWhy, readNumber } from '../src/lib/numerals';
import { between } from '../src/lib/random';
import { fits, seeded } from './helpers';

describe('numbers in Chinese', () => {
  it.each([
    [7, '七', 'qī'],
    [10, '十', 'shí'],
    [12, '十二', 'shí’èr'],
    [40, '四十', 'sìshí'],
    [99, '九十九', 'jiǔshíjiǔ'],
    [100, '一百', 'yìbǎi'],
    [102, '一百零二', 'yìbǎi líng èr'],
    [110, '一百一十', 'yìbǎi yīshí'],
    [115, '一百一十五', 'yìbǎi yīshíwǔ'],
    [200, '两百', 'liǎngbǎi'],
    [365, '三百六十五', 'sānbǎi liùshíwǔ'],
    [1005, '一千零五', 'yìqiān líng wǔ'],
    [1050, '一千零五十', 'yìqiān líng wǔshí'],
    [1500, '一千五百', 'yìqiān wǔbǎi'],
    [2222, '两千两百二十二', 'liǎngqiān liǎngbǎi èrshí’èr'],
    [10_000, '一万', 'yíwàn'],
    [10_005, '一万零五', 'yíwàn líng wǔ'],
    [10_015, '一万零一十五', 'yíwàn líng yīshíwǔ'],
    [10_500, '一万零五百', 'yíwàn líng wǔbǎi'],
    [20_000, '两万', 'liǎngwàn'],
    [22_012, '两万两千零一十二', 'liǎngwàn liǎngqiān líng yīshí’èr'],
    [35_020, '三万五千零二十', 'sānwàn wǔqiān líng èrshí'],
    [100_000, '十万', 'shíwàn'],
    [120_000, '十二万', 'shí’èr wàn'],
    [105_000, '十万五千', 'shíwàn wǔqiān'],
    [1_000_000, '一百万', 'yìbǎi wàn'],
    [1_250_000, '一百二十五万', 'yìbǎi èrshíwǔ wàn'],
    [10_000_000, '一千万', 'yìqiān wàn'],
    [10_050_026, '一千零五万零二十六', 'yìqiān líng wǔ wàn líng èrshíliù'],
    [98_765_432, '九千八百七十六万五千四百三十二', 'jiǔqiān bābǎi qīshíliù wàn wǔqiān sìbǎi sānshí’èr'],
  ])('%i is %s', (n, hanzi, pinyin) => expect(numberWays(n).answers[0]).toEqual({ hanzi, pinyin }));

  it('gives every way with the right value and matching pinyin', () => {
    const random = seeded();
    const small = Array.from({ length: 1200 }, (_, i) => i + 1);
    const big = Array.from({ length: 3000 }, () => between(1, 10 ** between(4, 8, random) - 1, random));
    const round = [3, 4, 5, 6, 7].flatMap((zeros) => [1, 2, 12, 15, 20, 25, 99].map((n) => n * 10 ** zeros)).filter((n) => n < 1e8);
    for (const n of [...small, ...big, ...round]) {
      const { answers, also } = numberWays(n);
      for (const { hanzi, pinyin } of [...answers, ...also]) {
        fits(hanzi, pinyin);
        expect([hanzi, readNumber(hanzi)]).toEqual([hanzi, n]);
        expect([pinyin, readNumber(pinyin)]).toEqual([pinyin, n]);
      }
    }
  });

  it('knows which ways are not usual', () => {
    const all = (n: number) => [...numberWays(n).answers, ...numberWays(n).also].map((a) => a.hanzi);
    expect(all(2000)).toEqual(['两千']);
    expect(all(20_000)).toEqual(['两万']);
    expect(all(115)).not.toContain('一百十五');
    expect(all(402_000)).toEqual(['四十万两千', '四十万二千', '四十万零两千', '四十万零二千']);
    expect(all(1005)).not.toContain('一千五');
    expect(all(1500)).toContain('一千五');
  });
});

it('explains how a number is put together', () => {
  expect(numberWhy(35_020).split('\n')).toEqual([
    'Split it before the last four digits: 3 | 5020. That is 3 万 + 5 千 + 2 十.',
    'Each gap in the middle gets one 零, however many zeros it has.',
  ]);
  expect(numberWhy(15)).toBe('十 + 5.');
});

describe('reading a number back', () => {
  it.each([
    ['三万五千二十', 35_020],
    ['三十五千', 35_000],
    ['一百五', 150],
    ['一百零五', 105],
    ['sanshiwu', 35],
    ['yīqiān wàn', 10_000_000],
  ])('%s is %i', (text, n) => expect(readNumber(text)).toBe(n));
  it.each(['', '你好', '三点', 'ni hao', '三五'])('%s is not a number', (text) => expect(readNumber(text)).toBeNull());
});

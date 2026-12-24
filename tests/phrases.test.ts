import { expect, it } from 'vitest';
import { phrases } from '../src/lib/phrases';

it('keeps a number with what it counts, and a comma with the word before it', () => {
  expect(phrases('十二月三十号，星期三。')).toEqual(['十二月', '三十号，', '星期三。']);
  expect(phrases('我八点一刻起床，十二点半吃饭。')).toEqual(['我', '八点一刻', '起床，', '十二点半', '吃饭。']);
});

it('leaves short text in one piece and loses nothing', () => {
  expect(phrases('你好吗？')).toEqual(['你好吗？']);
  const long = '小朋友说：“在你前边！”火车开了！';
  expect(phrases(long).join('')).toBe(long);
});

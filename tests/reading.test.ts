import { expect, it, vi } from 'vitest';
import { checkedProgress } from '../src/lib/wordCheck';
import { stateWith, TODAY } from './helpers';

vi.stubGlobal('document', undefined);

it('shows only the pinyin of words that are not known', async () => {
  const { state } = await import('../src/lib/store');
  const { partsOf } = await import('../src/reading');
  state.words = stateWith('你 nǐ,you\n每天 měitiān,every day\n几点 jǐ diǎn,what time\n起床 qǐchuáng,to get up\n二 èr,two\n十 shí,ten').words;
  state.progress = {};
  const know = (...words: string[]) => words.forEach((hanzi) => (state.progress[state.words.find((w) => w.hanzi === hanzi)!.id] = checkedProgress('known', TODAY)));
  /** The pinyin that is left, or all of it. */
  const neededPinyin = (l: { hanzi: string; pinyin: string }) => partsOf(l)!.flatMap((p) => p.pinyin ?? []).join('  ');
  const line = { hanzi: '你每天几点起床？', pinyin: 'Nǐ měitiān jǐ diǎn qǐchuáng?' };
  expect(neededPinyin(line)).toBe('Nǐ  měitiān  jǐ  diǎn  qǐchuáng');
  know('你', '每天');
  expect(neededPinyin(line)).toBe('jǐ  diǎn  qǐchuáng');
  know('几点');
  expect(neededPinyin(line)).toBe('qǐchuáng');
  know('起床');
  expect(neededPinyin(line)).toBe('');
  // A name that is not on the list keeps its pinyin.
  expect(neededPinyin({ hanzi: '你好，小美！', pinyin: 'Nǐ hǎo, Xiǎoměi!' })).toBe('hǎo  Xiǎoměi');
  know('二', '十');
  expect(neededPinyin({ hanzi: '二十', pinyin: 'èrshí' })).toBe('');
  expect(partsOf({ hanzi: '你好，小美！', pinyin: 'Nǐ hǎo, Xiǎoměi!' })!.map((p) => p.hanzi + p.after)).toEqual(['你', '好，', '小美！']);
  // One slip and it is there again.
  state.progress[state.words[0]!.id]!.box = 2;
  expect(neededPinyin({ hanzi: '你', pinyin: 'nǐ' })).toBe('nǐ');
});

import { describe, expect, it } from 'vitest';
import { grade, makeQuestion } from '../src/lib/questions';
import type { Mode } from '../src/lib/types';
import { stateWith } from './helpers';

const state = stateWith(
  '学生 xuésheng,student\n本 běn,measure word for books\n他 tā,he / him\n她 tā,she / her\n半 bàn,half\n两 liǎng,two (before a measure word)\n二 èr,two (in numbers and after 第)\n几 jǐ,how many\n多少 duōshao,how many',
);
const word = (mode: Mode, hanzi: string, typed: string) => {
  const itemId = state.words.find((w) => w.hanzi === hanzi)!.id;
  return grade(state, makeQuestion(state, { mode, itemId })!, typed);
};
const item = (mode: Mode, itemId: string, typed: string) => grade(state, makeQuestion(state, { mode, itemId })!, typed);

describe('word questions', () => {
  it('calls out the spelling mix-ups from real lessons', () => {
    expect(word('toPinyin', '学生', 'xueshang')).toMatchObject({ outcome: 'wrong', message: 'Wrong spelling: syllable 2 is sheng, not shang.' });
    expect(word('toPinyin', '他', 'he')).toMatchObject({ outcome: 'wrong', message: '“he” is the English. The pinyin is tā.' });
    const ban = word('toPinyin', '本', 'ban');
    expect(ban).toMatchObject({ outcome: 'wrong', mistake: { skill: 'spelling', detail: 'ben typed as ban' } });
    expect(ban.message).toContain('You typed 半 bàn, half.');
  });
  it('treats a wrong tone as almost right and logs it', () => {
    expect(word('toPinyin', '本', 'bèn')).toMatchObject({ outcome: 'almost', skills: { spelling: true, tone: false }, mistake: { skill: 'tone' } });
  });
  it('accepts no tones without logging anything about tones', () => {
    const f = word('toPinyin', '本', 'ben');
    expect(f.outcome).toBe('correct');
    expect(f.skills).toEqual({ spelling: true });
  });
  it('accepts characters for an English prompt but not when asking for pinyin', () => {
    expect(word('fromEnglish', '学生', '学生').outcome).toBe('correct');
    expect(word('toPinyin', '学生', '学生').outcome).toBe('wrong');
  });
  it('accepts another word with the same meaning, but keeps 两 and 二 apart', () => {
    expect(word('fromEnglish', '几', 'duōshao').outcome).toBe('correct');
    expect(word('fromEnglish', '两', 'èr').outcome).toBe('wrong');
  });
  it('accepts 她 for 他 by ear only', () => {
    expect(word('listening', '他', '她').outcome).toBe('correct');
    expect(word('fromEnglish', '他', '她').outcome).toBe('wrong');
  });
  it('lets a wrong English answer be overruled', () => expect(word('meaning', '学生', 'pupil')).toMatchObject({ outcome: 'wrong', canOverrule: true }));
});

describe('exercises', () => {
  it('does not always put the right choice in the same place', () => {
    const places = Array.from({ length: 60 }, () => makeQuestion(state, { mode: 'blank', itemId: 'g05' })!.choices!.map((c) => c.hanzi).join());
    expect(new Set(places).size).toBeGreaterThan(1);
  });
  it('accepts 没 and 没有 before a noun', () => {
    expect(item('blank', 'g05', '没').answer.hanzi).toBe('我没哥哥。');
    expect(item('blank', 'g05', '没有').outcome).toBe('correct');
    expect(item('blank', 'g05', '有')).toMatchObject({ outcome: 'wrong', why: expect.any(String) });
  });
  it.each([
    ['n22', '二十二', 'correct'],
    ['n102', 'yi1 bai3 ling2 er4', 'correct'],
    ['n200', '二百', 'correct'],
    ['n2000', 'liangqian', 'correct'],
    ['n2000', '二千', 'wrong'],
    ['n20000', 'èrwàn', 'wrong'],
  ])('number %s: %s is %s', (id, typed, outcome) => expect(item('number', id, typed).outcome).toBe(outcome));
  it.each([
    ['t01', '我有两个姐姐', 'correct'],
    ['t01', 'wo you liang ge jiejie', 'correct'],
    ['t01', 'Wǒ yǒu liǎng gè jiějie.', 'correct'],
    ['t02', 'wo mei didi', 'correct'],
    ['t01', 'wo you er ge jiejie', 'wrong'],
    ['t10', 'wǒ bù xǐhuan diànyǐng', 'correct'],
  ])('translation %s: %s is %s', (id, typed, outcome) => expect(item('translation', id, typed).outcome).toBe(outcome));
  it('tone sandhi needs the spoken tones', () => {
    expect(item('sandhi', 's01', 'ní hǎo').outcome).toBe('correct');
    expect(item('sandhi', 's01', 'nǐ hǎo')).toMatchObject({ outcome: 'wrong', message: expect.stringContaining('how it is written') });
    expect(item('sandhi', 's01', 'ni hao').outcome).toBe('wrong');
    expect(item('sandhi', 's08', 'yi2 ge').outcome).toBe('correct');
  });
});

it('does not pick at syllables when the answer is completely different', () => {
  expect(item('number', 'n2000', 'ni hao').message).toBe('That is quite different from the answer.');
});

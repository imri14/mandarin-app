import { describe, expect, it } from 'vitest';
import { alsoFits, grade, makeQuestion } from '../src/lib/questions';
import type { Mode } from '../src/lib/types';
import { expert, stateWith } from './helpers';

const state = stateWith(
  '学生 xuésheng,student\n本 běn,measure word for books\n他 tā,he / him\n她 tā,she / her\n半 bàn,half\n两 liǎng,two (before a measure word)\n二 èr,two (in numbers and after 第)\n几 jǐ,how many\n多少 duōshao,how many\n面条儿 miàntiáor,noodles\n哪儿 nǎr,where\n哪 nǎ,which',
);
const word = (mode: Mode, hanzi: string, typed: string) => {
  const itemId = state.words.find((w) => w.hanzi === hanzi)!.id;
  return grade(state, makeQuestion(state, { mode, itemId })!, typed);
};
const item = (mode: Mode, itemId: string, typed: string) => grade(state, makeQuestion(state, { mode, itemId })!, typed);
/** What is underlined in the right answer, and in what was written. */
const underlined = (mode: Mode, itemId: string, typed: string) => {
  const { answer, yours, missing, extra } = item(mode, itemId, typed);
  const pick = (text: string, marked: boolean[] = []) => [...text].filter((_, i) => marked[i]).join('');
  return [pick(answer.hanzi!, missing), pick(yours?.hanzi ?? typed, extra)];
};

describe('word questions', () => {
  it('calls out the spelling mix-ups from real lessons', () => {
    expect(word('toPinyin', '学生', 'xueshang')).toMatchObject({ outcome: 'wrong', message: 'Syllable 2 is sheng, not shang.' });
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
  it('says when another word with the same meaning fits, but keeps 两 and 二 apart', () => {
    const fits = (hanzi: string, typed: string, mode: Mode = 'fromEnglish') => alsoFits(state, makeQuestion(state, { mode, itemId: state.words.find((w) => w.hanzi === hanzi)!.id })!, typed)?.hanzi;
    for (const typed of ['duōshao', 'duoshao', '多少']) expect(fits('几', typed)).toBe('多少');
    expect(fits('多少', 'ji3')).toBe('几');
    // The word itself, a wrong tone in it, no answer, and a word that only looks alike in English.
    for (const typed of ['jǐ', 'ji', 'jí', '几', '?', 'shénme']) expect(fits('几', typed)).toBeUndefined();
    expect(fits('两', 'èr')).toBeUndefined();
    expect(fits('几', 'duōshao', 'toPinyin')).toBeUndefined();
    expect(word('fromEnglish', '两', 'èr').outcome).toBe('wrong');
  });
  it('accepts 她 for 他 by ear only', () => {
    expect(word('listening', '他', '她').outcome).toBe('correct');
    expect(word('fromEnglish', '他', '她').outcome).toBe('wrong');
  });
  it('accepts 面条 for 面条儿, but not 哪 for 哪儿', () => {
    for (const typed of ['面条儿', '面条', 'miàntiáor', 'miantiaor', 'miàntiáo', 'mian4tiao2']) {
      expect(word('fromEnglish', '面条儿', typed)).toMatchObject({ outcome: 'correct', answer: { hanzi: '面条儿', pinyin: 'miàntiáor' } });
    }
    expect(word('fromEnglish', '面条儿', 'miǎntiáo').outcome).toBe('almost');
    expect(word('toPinyin', '面条儿', 'miàntiáo')).toMatchObject({ outcome: 'wrong', message: 'r is missing.' });
    expect(word('fromEnglish', '哪儿', '哪').outcome).toBe('wrong');
    expect(word('fromEnglish', '哪儿', 'nǎ').outcome).toBe('wrong');
  });
  it('asks for the meaning with choices, and names the word that was mixed up', () => {
    const { input, options } = makeQuestion(state, { mode: 'meaning', itemId: state.words[0]!.id })!;
    expect(input).toBe('options');
    expect(options).toHaveLength(4);
    expect(options).toContain('student');
    expect(word('meaning', '学生', 'student').outcome).toBe('correct');
    expect(word('meaning', '学生', 'noodles')).toMatchObject({ outcome: 'wrong', message: '“noodles” is 面条儿 miàntiáor.' });
    expect(word('meaning', '学生', '?')).toMatchObject({ outcome: 'wrong' });
  });
  it('lets a wrong translation be overruled', () => expect(item('translation', 't01', 'wo you er ge jiejie')).toMatchObject({ outcome: 'wrong', canOverrule: true }));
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
  it('shows the whole sentence with the word that was chosen', () => {
    expect(item('blank', 'g01', '没')).toMatchObject({ answer: { hanzi: '我有一个姐姐。' }, yours: { hanzi: '我没一个姐姐。' } });
    expect(underlined('blank', 'g01', '没')).toEqual(['有', '没']);
    // Only 没 is missing here.
    expect(underlined('blank', 'g05', '有')).toEqual(['没', '']);
  });
  it.each([
    ['n99:22', '二十二', 'correct'],
    ['n999:102', 'yi1 bai3 ling2 er4', 'correct'],
    ['n999:200', '二百', 'correct'],
    ['n9999:2000', 'liangqian', 'correct'],
    ['n9999:2000', '二千', 'wrong'],
    ['n99999:20000', 'èrwàn', 'wrong'],
    ['n99999:35020', '三万五千零二十', 'correct'],
    ['n99999:35020', 'san1 wan4 wu3 qian1 ling2 er4 shi2', 'correct'],
    ['n99999:35020', 'sānwàn wǔqiān líng ěrshí', 'almost'],
    ['n99999:35020', '三万五千二十', 'wrong'],
    ['n99999:35020', '35020', 'wrong'],
    ['minute:8:05', '八点零五分', 'correct'],
    ['hour:2:30', '两点三十分', 'correct'],
    ['hour:2:30', '二点半', 'wrong'],
    ['part:15:15', '下午三点一刻', 'correct'],
    ['part:15:15', '三点一刻', 'wrong'],
    ['part:15:15', '上午三点一刻', 'wrong'],
    ['timetable:14:05', '十四点零五分', 'correct'],
    ['weekday:7', '星期日', 'correct'],
    ['weekday:4', '周四', 'correct'],
    ['weekday:7', 'xingqitian', 'correct'],
    ['monthDay:2-2', '二月二日', 'correct'],
    ['monthDay:2-2', '两月两号', 'wrong'],
    ['year:2026', '二〇二六年', 'correct'],
    ['fullDate:2026-12-25', '二零二六年十二月二十五号', 'correct'],
    ['fullDate:2026-12-25', '十二月二十五号二零二六年', 'wrong'],
    ['dayTime:5 19:30', '星期五晚上七点半', 'correct'],
  ])('drill %s: %s is %s', (id, typed, outcome) => expect(item('drill', id, typed).outcome).toBe(outcome));
  it('says which number was written instead', () => {
    expect(item('drill', 'n99999:35020', '三万五千二百').amount).toBe('35,200');
    expect(item('drill', 'n99999:35020', 'sanwan wuqian erbai').amount).toBe('35,200');
    expect(item('drill', 'n99999:35020', 'sanwan wuqian erbai').message).toBeUndefined();
    // Counting in thousands, as English does.
    expect(item('drill', 'n99999:35020', '三十五千零二十').message).toBe('The amount is right, but it is said a little differently.');
    expect(item('drill', 'n99999:35020', '35020').message).toBe('Write it in characters or pinyin, without digits.');
  });
  it('underlines the characters that are missing', () => {
    expect(item('drill', 'n99999:35020', '三万五千二十').missing).toEqual([false, false, false, false, true, false, false]);
    expect(item('drill', 'part:15:15', '上午三点一刻')).toMatchObject({ missing: [true, false, false, false, false, false], extra: [true, false, false, false, false, false] });
    expect(item('drill', 'monthDay:12-25', '十二月二五日')).toMatchObject({ answer: { hanzi: '十二月二十五日' }, missing: [false, false, false, false, true, false, false] });
  });
  it('underlines the wrong words of a sentence, but no punctuation', () => {
    expect(underlined('translation', 't05', '你有两个兄弟姐妹?')).toEqual(['几', '两']);
    expect(underlined('build', 'a7:2 cat', '我有二只猫')).toEqual(['两', '二']);
    // 明天我有课 is right too, so only 两 is wrong.
    expect(underlined('translation', 't13', '明天我有两课')).toEqual(['', '两']);
    expect(item('translation', 't13', 'mingtian wo you ka')).toMatchObject({ answer: { hanzi: '明天我有课。' }, message: 'Syllable 5 is ke, not ka.' });
  });
  it('compares a wrong one with an answer that the learner can read', () => {
    const learner = expert();
    const day = (typed: string) => grade(learner, makeQuestion(learner, { mode: 'translation', itemId: 't16' })!, typed);
    // 周 is on no list, so nobody has to know it.
    expect(day('jintian shenma hao').answer.hanzi).not.toMatch(/周|礼拜/);
    expect(day('今天什么号').answer.hanzi).not.toMatch(/周|礼拜/);
    // Also for someone who does not know 星期 yet.
    const beginner = expert();
    beginner.progress = {};
    expect(grade(beginner, makeQuestion(beginner, { mode: 'translation', itemId: 't16' })!, 'jintian shenma hao').answer.hanzi).not.toMatch(/周|礼拜/);
    // Whoever writes it gets it back, right or with a slip.
    expect(day('jintian shi zhou ji')).toMatchObject({ outcome: 'correct', answer: { hanzi: '今天是周几？' } });
    expect(day('jintian shi zhuo ji')).toMatchObject({ outcome: 'wrong', answer: { hanzi: '今天是周几？' }, message: 'Syllable 4 is zhou, not zhuo.' });
  });
  it('gives no letters as the reason when a whole other word stands there', () => {
    const learner = expert();
    const graded = grade(learner, makeQuestion(learner, { mode: 'translation', itemId: 't16' })!, 'jintian shenma hao');
    expect(graded.outcome).toBe('wrong');
    expect(graded.message).toBeUndefined();
  });
  it('underlines the word that is in the wrong place', () => {
    expect(item('build', 'b4:3|18:30', '我下午六点半星期三下班').message).toBe('The right words, in another order.');
    expect(underlined('build', 'b4:3|18:30', '我下午六点半星期三下班')).toEqual(['星期三', '星期三']);
    expect(underlined('blank', 'g31', '八半点')).toEqual(['点', '点']);
    // In one piece, although 十, 月 and 二 would be as many characters.
    expect(underlined('drill', 'monthDay:12-25', '二十五号十二月')).toEqual(['十二月', '十二月']);
    // The day can come first too, so only the part of the day is wrong here.
    expect(item('build', 'b4:3|18:30', '星期三我早上六点半下班').answer).toMatchObject({ hanzi: '星期三我下午六点半下班。', pinyin: 'Xīngqīsān wǒ xiàwǔ liù diǎn bàn xiàbān.' });
    expect(underlined('build', 'b4:3|18:30', '星期三我早上六点半下班')).toEqual(['下午', '早上']);
  });
  it('underlines what was heard wrong', () => expect(underlined('numberEar', 'n999:350', '351')).toEqual(['', '一']));
  it('underlines nothing if most of it is wrong', () => expect(underlined('translation', 't05', '我是学生')).toEqual(['', '']));
  it('accepts a less usual way, and shows the usual one', () => {
    expect(item('drill', 'n999:150', '一百五')).toMatchObject({ outcome: 'correct', answer: { hanzi: '一百五十' }, message: 'That is right too. The usual way is below.' });
    expect(item('drill', 'hour:8:45', '差一刻九点')).toMatchObject({ outcome: 'correct', answer: { hanzi: '八点四十五分' } });
  });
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
  expect(item('drill', 'n9999:2000', 'ni hao').message).toBeUndefined();
});

describe('help for a word that does not come back', () => {
  const state = expert();
  const w = state.words.find((x) => x.hanzi === '朋友')!;
  const clues = (mode: Mode) => makeQuestion(state, { mode, itemId: w.id })!.clues;

  it('says what the word means before how it begins', () => {
    expect(clues('toPinyin')).toEqual({ meaning: 'friend', begins: 'p… y…' });
    expect(clues('listening')).toEqual({ meaning: 'friend', begins: 'p… y…' });
  });

  it('does not repeat the meaning when the question already says it', () => {
    expect(clues('fromEnglish')).toEqual({ begins: 'p… y…' });
  });

  it('is not given when the meaning is the answer', () => {
    expect(clues('meaning')).toBeUndefined();
    expect(clues('hear')).toBeUndefined();
  });
});

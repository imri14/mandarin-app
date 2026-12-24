import { describe, expect, it } from 'vitest';
import { checkAnyPinyin, checkPinyin, hasWord, markSyllable, numbersToMarks, pinyinKey, readPinyin, splitPinyin, toneBefore } from '../src/lib/pinyin';

const verdict = (typed: string, answer: string, hanzi?: string) => checkPinyin(typed, answer, { hanzi }).verdict;
const split = (p: string, h?: string) => splitPinyin(p, h).syllables.map((s) => s.letters + s.tone).join(' ');

describe('reading typed pinyin', () => {
  it('ignores case, spaces, hyphens, apostrophes and punctuation', () => {
    for (const s of ['xuésheng', 'Xué sheng', "xué'sheng", 'xué-sheng.']) expect(readPinyin(s).letters).toBe('xuesheng');
  });
  it('reads marks in composed, decomposed and breve form', () => {
    for (const s of ['hǎo', 'ha\u030co', 'hăo', 'hao3']) expect(readPinyin(s).tones[0]?.tone).toBe(3);
  });
  it('treats ü, v and u: as the same letter', () => {
    for (const s of ['nǚ', 'nü3', 'nv3', 'nu:3']) expect(readPinyin(s)).toMatchObject({ letters: 'nv', tones: [{ tone: 3 }] });
  });
  it('drops the dots after j, q, x and y', () => {
    expect(readPinyin('jü qü xü yü').letters).toBe('juquxuyu');
  });
});

describe('splitting into syllables', () => {
  it.each([
    ['xuésheng', '学生', 'xue2 sheng0'],
    ['xiōngdì jiěmèi', '兄弟姐妹', 'xiong1 di4 jie3 mei4'],
    ["shí'èr", '十二', 'shi2 er4'],
    ['shí’èr', '十二', 'shi2 er4'],
    ['nǚ’ér', '女儿', 'nv3 er2'],
    ['xiànzài', '现在', 'xian4 zai4'],
    ["Xī'ān", '西安', 'xi1 an1'],
    ['xiān', '先', 'xian1'],
    ['nǎr', '哪儿', 'na3 r0'],
    ["fāng'àn", '方案', 'fang1 an4'],
  ])('%s', (p, h, want) => expect(split(p, h)).toBe(want));
  it('reports text that is not pinyin', () => expect(splitPinyin('xblorg').valid).toBe(false));
});

describe('accepted answers', () => {
  it.each([
    ['xuésheng', 'xuésheng'],
    ['xue2sheng5', 'xuésheng'],
    ['xue sheng', 'xuésheng'],
    ['XUESHENG', 'xuésheng'],
    ['hao3', 'hǎo'],
    ['hao', 'hǎo'],
    ['nv3er2', "nǚ'ér"],
    ['nǚér', "nǚ'ér"],
    ['haǒ', 'hǎo'],
    ['nar3', 'nǎr'],
    ['na3r', 'nǎr'],
    ['yi4dianr3', 'yìdiǎnr'],
  ])('%s for %s', (typed, answer) => expect(verdict(typed, answer)).toBe('correct'));
  it('does not penalise a syllable left without a tone', () => expect(verdict('xiōngdi jiemei', 'xiōngdì jiěmèi')).toBe('correct'));
  it('says when no tones were typed', () => {
    expect(checkPinyin('hao', 'hǎo').tonesTyped).toBe(false);
    expect(checkPinyin('hao3', 'hǎo').tonesTyped).toBe(true);
  });
});

describe('wrong spelling', () => {
  it.each([
    ['xueshang', 'xuésheng'],
    ['ban', 'běn'],
    ['he', 'tā'],
    ['nu', 'nǚ'],
    ['', 'tā'],
    ['xué', 'xuésheng'],
  ])('%s for %s', (typed, answer) => expect(verdict(typed, answer)).toBe('spelling'));
  it('points at the syllable that differs', () => {
    expect(checkPinyin('xueshang', 'xuésheng').syllables).toEqual([
      { want: 'xué', got: 'xue', status: 'ok' },
      { want: 'sheng', got: 'shang', status: 'spelling' },
    ]);
  });
  it('is reported before a tone mistake', () => expect(verdict('bàn', 'běn')).toBe('spelling'));
});

describe('wrong tone', () => {
  it.each([
    ['xuěsheng', 'xuésheng'],
    ['bèn', 'běn'],
    ['ben4', 'běn'],
    ['xue2sheng1', 'xuésheng'],
    ['hao5', 'hǎo'],
    ['nar4', 'nǎr'],
  ])('%s for %s', (typed, answer) => expect(verdict(typed, answer)).toBe('tone'));
});

describe('tones as spoken', () => {
  it.each([
    ['yī ge', 'yí ge', '一个'],
    ['yí gè', 'yī gè', '一个'],
    ['yì běn', 'yī běn', '一本'],
    ['ní hǎo', 'nǐ hǎo', '你好'],
    ['bú kàn', 'bù kàn', '不看'],
    ['xǐhuan', 'xǐhuān', '喜欢'],
    ['xǐhuān', 'xǐhuan', '喜欢'],
  ])('accepts %s for %s', (typed, answer, hanzi) => expect(verdict(typed, answer, hanzi)).toBe('correct'));
  it.each([
    ['yīxiē', 'yìxiē', '一些', 'dictionary'],
    ['yī kè', 'yí kè', '一刻', 'dictionary'],
    ['bù kèqi', 'bú kèqi', '不客气', 'dictionary'],
    ['wǎnshàng', 'wǎnshang', '晚上', 'dictionary'],
    ['yí gè', 'yī gè', '一个', 'spoken'],
    ['ní hǎo', 'nǐ hǎo', '你好', 'spoken'],
    ['xi3huan5', 'xǐhuān', '喜欢', 'spoken'],
    ['yìxiē', 'yìxiē', '一些', undefined],
    ['yixie', 'yìxiē', '一些', undefined],
  ])('knows what kind of form %s is for %s', (typed, answer, hanzi, form) => {
    const result = checkPinyin(typed, answer, { hanzi });
    expect([result.verdict, result.form]).toEqual(['correct', form]);
  });
  it('still rejects a wrong change', () => {
    expect(verdict('yí běn', 'yī běn', '一本')).toBe('tone');
    expect(verdict('bú hǎo', 'bù hǎo', '不好')).toBe('tone');
  });
  it('sandhi quiz wants the exact spoken tones', () => {
    const check = (t: string) => checkPinyin(t, 'ní hǎo', { hanzi: '你好', exactTones: true });
    expect(check('ni2 hao3').verdict).toBe('correct');
    expect(check('nǐ hǎo').verdict).toBe('tone');
    expect(check('ni hao').syllables[0]?.status).toBe('missing-tone');
  });
});

it('keeps the closest of several answers', () => {
  const answers = [{ pinyin: 'liǎngbǎi' }, { pinyin: 'èrbǎi' }];
  expect(checkAnyPinyin('er4bai3', answers)).toMatchObject({ verdict: 'correct', index: 1 });
  expect(checkAnyPinyin('erbei', answers)).toMatchObject({ verdict: 'spelling', index: 1 });
});

describe('typing help', () => {
  it.each([
    ['hao', 3, 'hǎo'], ['liu', 4, 'liù'], ['gui', 4, 'guì'], ['dou', 1, 'dōu'], ['xue', 2, 'xué'], ['nv', 3, 'nǚ'], ['hao', 0, 'hao'],
  ] as const)('marks %s with tone %i', (s, t, want) => expect(markSyllable(s, t)).toBe(want));
  it.each([
    ['hao3', 'hǎo'],
    ['nihao3', 'nihǎo'],
    ['xue2sheng5', 'xuésheng'],
    ['nv3er2', 'nǚér'],
    ['nar3', 'nǎr'],
    ['Zhong1wen2', 'Zhōngwén'],
    ['22', '22'],
  ])('turns %s into %s', (typed, want) => expect(numbersToMarks(typed)).toBe(want));
  it('replaces a tone that is already there', () => {
    expect(toneBefore('nǐhào', 3)).toBe('nǐhǎo');
    expect(toneBefore('nǐ hǎo', 0)).toBe('nǐ hao');
  });
});

it('keeps words apart when only the tone differs', () => {
  expect(pinyinKey('dōngxī')).not.toBe(pinyinKey('dōngxi'));
  expect(pinyinKey('Xué sheng')).toBe(pinyinKey('xue2sheng'));
});

describe('finding a word in a sentence', () => {
  const uses = (text: string, hanzi: string, pinyin: string) => hasWord(text, { hanzi, pinyin });
  it.each([
    ['jīntiān wǒ kàn diànyǐng', '电影', 'diànyǐng'],
    ['jīntiānwǒkàndiànyǐng', '看', 'kàn'],
    ['wo xihuan he cha', '喜欢', 'xǐhuān'],
    ['Wǒ bù hē chá.', '喝', 'hē'],
  ])('%s has %s', (text, hanzi, pinyin) => expect(uses(text, hanzi, pinyin)).toBe(true));
  it.each([
    // The letters of these are there, but not as a syllable of their own, or in another tone.
    ['jīntiān wǒ kàn diànyǐng', '几', 'jǐ'],
    ['jīntiān wǒ kàn diànyǐng', '点', 'diǎn'],
    ['wǒ mǎi shū', '卖', 'mài'],
    ['', '好', 'hǎo'],
  ])('%s does not have %s', (text, hanzi, pinyin) => expect(uses(text, hanzi, pinyin)).toBe(false));
});

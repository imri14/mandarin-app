import { describe, expect, it } from 'vitest';
import examplesJson from '../src/data/examples.json';
import { grammar, sandhi, translations } from '../src/lib/content';
import { exampleFor, exampleOf } from '../src/lib/examples';
import { canRead, cut, cutPinyin, meaningsOf } from '../src/lib/glossary';
import { DIALOGUES } from '../src/lib/goals';
import { hanOnly, hasHan, splitPinyin } from '../src/lib/pinyin';
import { readLine } from '../src/lib/plan';
import { emptyState } from '../src/lib/store';
import { checkedProgress } from '../src/lib/wordCheck';
import { PAIRS } from '../src/screens/talk';
import { lines } from '../voices/lines';
import { expert, stateWith, TODAY } from './helpers';

const words = (text: string, state = emptyState()) => cut(state, text).map((p) => (p.isWord ? p.text : `(${p.text})`)).join(' ');
const read = (hanzi: string, state = emptyState()) => meaningsOf(state, hanzi).map((m) => `${m.pinyin} ${m.english}`);

describe('the words of a sentence', () => {
  it('are cut as in the lists, with everything between them', () => {
    expect(words('我很好，你呢？')).toBe('我 很 好 (，) 你 呢 (？)');
    expect(words('小美，明天见！')).toBe('小美 (，) 明天 见 (！)');
    expect(words('二百八十块。')).toBe('二百八十 块 (。)');
    expect(words('二零二六年十二月')).toBe('二 零 二 六 年 十二 月');
    expect(words('Say 很 here')).toBe('(Say ) 很 ( here)');
  });
  it('each have their pinyin and meaning', () => {
    expect(read('很')).toEqual(['hěn very']);
    expect(read('二百八十')).toEqual(['èrbǎi bāshí 280']);
    expect(read('只')).toHaveLength(2);
    expect(read('鑫')).toEqual([]);
    // The learner's own words come first.
    expect(read('很', stateWith('很 hěn,really'))).toEqual(['hěn really']);
    expect(words('我爱鑫鑫', stateWith('鑫鑫 xīnxīn,a cat'))).toContain('鑫鑫');
  });
  it('are all known to the app, in everything it says', () => {
    const state = emptyState();
    const unknown = new Set<string>();
    const pairs = PAIRS.map((p) => p.replace(/\/\S+/g, '').replace(' ', '，'));
    // In a sentence a tone can change or get lost, and some speakers say 二 for 两.
    const letters = (pinyin: string, hanzi: string) => splitPinyin(pinyin, hanzi).syllables.map((s) => s.letters).join('');
    for (const { hanzi, say } of lines().filter((l) => !pairs.includes(l.hanzi))) {
      const syllables = say.match(/\p{L}+(?=\d)/gu) ?? [];
      let at = 0;
      for (const { text, isWord } of cut(state, hanzi)) {
        const said = syllables.slice(at, (at += hanOnly(text).length)).join('');
        if (!isWord && hasHan(text)) unknown.add(`${text} in ${hanzi}`);
        // 儿 is no syllable of its own there, and 一 is yāo in a phone number.
        if (isWord && said !== 'yao' && syllables.length === hanOnly(hanzi).length && !meaningsOf(state, text).some((m) => letters(m.pinyin, text) === said)) unknown.add(`${text} is ${said} in ${hanzi}`);
      }
    }
    expect([...unknown]).toEqual([]);
  });
});

describe('the words of a line in pinyin', () => {
  const inPinyin = (hanzi: string, pinyin: string) => cutPinyin(emptyState(), hanzi, pinyin)?.map((p) => (p.word ? `${p.text}=${p.word}` : `(${p.text})`)).join('');
  it('are those of the characters', () => {
    expect(inPinyin('今天是周几？', 'Jīntiān shì zhōu jǐ?')).toBe('Jīntiān=今天( )shì=是( )zhōu=周( )jǐ=几(?)');
    expect(inPinyin('小美，明天见！', 'Xiǎoměi, míngtiān jiàn!')).toBe('Xiǎoměi=小美(, )míngtiān=明天( )jiàn=见(!)');
    expect(inPinyin('女儿喝一点儿水。', 'Nǚ’ér hē yìdiǎnr shuǐ.')).toMatch(/^Nǚ’ér=女儿\( \)hē=喝\( \)yìdiǎnr=.*shuǐ=水/);
    // They do not belong together.
    expect(inPinyin('我很好。', 'Wǒ hǎo.')).toBeUndefined();
    expect(inPinyin('', 'jintian')).toBeUndefined();
  });
  it('are found in every sentence of the app', () => {
    const state = emptyState();
    const examples = (Object.values(examplesJson) as string[]).map(readLine);
    const all = [...translations.flatMap((t) => t.answers), ...examples, ...DIALOGUES.flatMap((d) => d.lines.map((l) => l.split('|')).map(([, hanzi, pinyin]) => ({ hanzi: hanzi!, pinyin: pinyin! })))];
    expect(all.length).toBeGreaterThan(300);
    expect(all.filter(({ hanzi, pinyin }) => {
      const pieces = cutPinyin(state, hanzi, pinyin);
      return pieces?.map((p) => p.text).join('') !== pinyin.normalize('NFC') || pieces.flatMap((p) => p.word ?? []).join() !== cut(state, hanzi).filter((p) => p.isWord).map((p) => p.text).join();
    }).map((l) => `${l.hanzi} ${l.pinyin}`)).toEqual([]);
  });
});

describe('sentences for a learner', () => {
  const learner = (...known: string[]) => {
    const state = expert();
    for (const w of state.words) if (!known.includes(w.hanzi)) delete state.progress[w.id];
    return state;
  };
  it('can only be read with all their words, small ones too', () => {
    expect(canRead(learner('我', '好', '你', '呢'), '我很好，你呢？')).toBe(false);
    expect(canRead(learner('我', '好', '你', '呢', '很'), '我很好，你呢？')).toBe(true);
    // Names and numbers do not count, and who knows 看 and 书 knows 看书.
    expect(canRead(learner('看', '书', '岁'), '小美看书。二十二岁。')).toBe(true);
    expect(canRead(learner(), '鑫')).toBe(false);
    // Right only on the day it was taught is not enough.
    const state = learner('好');
    state.progress[state.words.find((w) => w.hanzi === '好')!.id] = { ...checkedProgress('known', TODAY), box: 1 };
    expect(canRead(state, '好')).toBe(false);
  });
  it('give a word an example only if the other words are known', () => {
    const state = learner('好', '你', '呢');
    const me = state.words.find((w) => w.hanzi === '我')!;
    expect(exampleOf(me)!.hanzi).toBe('我很好，你呢？');
    expect(exampleFor(state, me)).toBeNull();
    expect(exampleFor(learner('好', '你', '呢', '很'), me)).toEqual(exampleOf(me));
    // Another sentence with the word, if its own is too hard.
    const other = exampleFor(learner('现在', '很', '忙'), me)!;
    expect(other.hanzi).toBe('我现在很忙。');
  });
  it('are all open in the end', () => {
    const state = expert();
    const lines = [...grammar.map((g) => g.sentence.replace('＿', g.answers[0]!)), ...translations.map((t) => t.answers[0]!.hanzi), ...sandhi.map((s) => s.hanzi)];
    expect(lines.filter((line) => !canRead(state, line))).toEqual([]);
    for (const w of state.words.filter((x) => !x.later)) expect(exampleFor(state, w)).toEqual(exampleOf(w));
  });
});

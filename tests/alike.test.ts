import { describe, expect, it } from 'vitest';
import { ALIKE, differenceOf, isAboutAlike } from '../src/lib/alike';
import { grammar, starterLessons } from '../src/lib/content';
import { parseLine } from '../src/lib/parseVocab';
import { newPlan, UNITS } from '../src/lib/plan';
import { alsoFits, grade, makeQuestion } from '../src/lib/questions';
import { buildModeSession, updateProgress } from '../src/lib/scheduler';
import { emptyState } from '../src/lib/store';
import type { State, Word } from '../src/lib/types';
import { addWords, CORRECTED, lessonNamed, seedStarterWords, shareMeaning, showMeanings } from '../src/lib/words';
import { NOW, TODAY } from './helpers';

const lines = UNITS.flatMap((u) => [u.words, u.small, u.phrases, u.more].flatMap((list = []) => list)).map((l) => parseLine(l) as { hanzi: string; pinyin: string; english: string });
const listed = [...starterLessons.flatMap((l) => l.words).filter((w) => !w.later), ...lines];
/** Every word that the app teaches, and all of them met. */
function all(): State {
  const state = emptyState();
  state.plan = newPlan(TODAY);
  addWords(state, lessonNamed(state, 'All', NOW).id, listed, NOW);
  for (const w of state.words) state.progress[w.id] = { ...updateProgress(undefined, 'correct', { meaning: true }, null, TODAY), box: 3 };
  return state;
}
const wordOf = (state: State, hanzi: string): Word => state.words.find((w) => w.hanzi === hanzi)!;

/** Pairs in which either word is right. */
const SAME = ['几岁 多大', '学习 学', '睡觉 睡', '里 里面', '这里 这儿', '多 很多', '喜欢 爱', '打开 开', '哪 哪个', '身体 健康', '那边 那儿', '开车 开'];

describe('words with the same English', () => {
  it('say in their English what tells them apart, unless either is right', () => {
    const { words } = all();
    const alike = words.flatMap((a, i) => words.slice(i + 1).filter((b) => shareMeaning(a, b)).map((b) => `${a.hanzi} ${b.hanzi}`));
    expect(alike.filter((pair) => !SAME.includes(pair) && !SAME.includes(pair.split(' ').reverse().join(' ')))).toEqual([]);
  });
  it('are all taught by the app, and each has its own use', () => {
    for (const { words } of ALIKE) {
      expect(Object.keys(words).length).toBeGreaterThan(1);
      expect(new Set(Object.values(words)).size).toBe(Object.keys(words).length);
      for (const [hanzi, use] of Object.entries(words)) {
        expect(listed.map((w) => w.hanzi)).toContain(hanzi);
        expect(use!.length).toBeLessThan(62);
      }
    }
  });
  it('are compared only with words that were met', () => {
    const state = all();
    const rows = (hanzi: string) => differenceOf(state, wordOf(state, hanzi))?.rows.map((r) => r.word.hanzi);
    expect(rows('能')).toEqual(['能', '会', '可以']);
    delete state.progress[wordOf(state, '可以').id];
    expect(rows('能')).toEqual(['能', '会']);
    // The new word itself counts, and one alone has nothing to compare.
    expect(rows('可以')).toEqual(['能', '会', '可以']);
    delete state.progress[wordOf(state, '会').id];
    expect(rows('能')).toBeUndefined();
    expect(rows('猫')).toBeUndefined();
  });
  it('are not taken for each other', () => {
    const state = all();
    const ask = (hanzi: string) => makeQuestion(state, { mode: 'fromEnglish', itemId: wordOf(state, hanzi).id })!;
    expect(ask('能').text).toBe('can (it is possible)');
    expect(ask('会').text).toBe('can (you learned it) / to know how to');
    for (const typed of ['huì', 'hui4', '会']) {
      const graded = grade(state, ask('能'), typed);
      expect(graded).toMatchObject({ outcome: 'wrong', other: { hanzi: '会' } });
      expect(alsoFits(state, ask('能'), typed)).toBeUndefined();
      expect(differenceOf(state, wordOf(state, '能'), graded.other)?.english).toBe('can');
    }
    // 想 is in two groups. The one with the word that was written counts.
    expect(differenceOf(state, wordOf(state, '想'), wordOf(state, '觉得'))?.english).toBe('to think');
    expect(differenceOf(state, wordOf(state, '想'), wordOf(state, '要'))?.english).toBe('to want');
    expect(differenceOf(state, wordOf(state, '能'), wordOf(state, '猫'))).toBeNull();
    expect(alsoFits(state, ask('这里'), 'zhèr')?.hanzi).toBe('这儿');
  });
  it('are told apart in gaps, once both were met', () => {
    const state = all();
    const gaps = grammar.filter(isAboutAlike);
    expect(gaps.length).toBeGreaterThan(35);
    const asked = () => buildModeSession(state, 'blank', TODAY, Math.random, 1000).map((p) => p.itemId);
    // With all words of the app, every gap can be read.
    expect(gaps.map((g) => g.id).filter((id) => !asked().includes(id))).toEqual([]);
    delete state.progress[wordOf(state, '或者').id];
    expect(gaps.filter((g) => !asked().includes(g.id)).map((g) => g.sentence)).toEqual(['你喝茶＿喝咖啡？', '我想星期六＿星期天去。']);
  });
});

describe('a phone that has the words already', () => {
  it('gets the new English, but keeps its progress and what the learner wrote', () => {
    const state = emptyState();
    addWords(state, lessonNamed(state, 'Old', NOW).id, [
      { hanzi: '能', pinyin: 'néng', english: 'can / to be able to' },
      { hanzi: '会', pinyin: 'huì', english: 'can / to be able to / to know how to' },
      { hanzi: '再', pinyin: 'zài', english: 'again, my own note' },
    ], NOW);
    const [neng, hui, zai] = state.words as [Word, Word, Word];
    state.progress[neng.id] = updateProgress(undefined, 'correct', { meaning: true }, null, TODAY);
    const before = structuredClone(state.progress);
    seedStarterWords(state, NOW);
    expect(showMeanings(neng)).toBe('can (it is possible)');
    expect(showMeanings(hui)).toBe('can (you learned it) / to know how to');
    expect(showMeanings(zai)).toBe('again, my own note');
    expect(state.progress).toEqual(before);
    expect(state.words.filter((w) => w.hanzi === '会')).toHaveLength(1);
  });
  it('gets the same English as a new phone', () => {
    const state = emptyState();
    addWords(state, lessonNamed(state, 'Old', NOW).id, CORRECTED.map(([hanzi, english]) => ({ hanzi, pinyin: listed.find((w) => w.hanzi === hanzi)!.pinyin, english })), NOW);
    seedStarterWords(state, NOW);
    for (const [hanzi] of CORRECTED) expect({ hanzi, english: showMeanings(wordOf(state, hanzi)) }).toEqual({ hanzi, english: listed.find((w) => w.hanzi === hanzi)!.english });
  });
});

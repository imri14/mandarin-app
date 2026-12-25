import { describe, expect, it } from 'vitest';
import { overlaps } from '../src/lib/english';
import { wordsToCheck } from '../src/lib/goals';
import { buildKnownSession, newWords, weakWords } from '../src/lib/scheduler';
import { emptyState } from '../src/lib/store';
import { checkedProgress, choicesFor, inLessonOrder, knowsWell, levelOf, wordsAt } from '../src/lib/wordCheck';
import { seedStarterWords } from '../src/lib/words';
import { NOW, seeded, stateWith, TODAY } from './helpers';

const starter = () => {
  const state = emptyState();
  seedStarterWords(state, NOW);
  return state;
};

describe('which words are asked', () => {
  it('goes lesson by lesson and leaves out words with progress', () => {
    const state = stateWith('书 shū,book\n茶 chá,tea\n水 shuǐ,water');
    stateWith('猫 māo,cat', 'Lesson 2', state, new Date(NOW.getTime() + 1));
    state.progress[state.words[1]!.id] = checkedProgress('known', TODAY);
    const asked = inLessonOrder(state, wordsToCheck(state, TODAY), seeded()).map((w) => w.hanzi);
    expect([...asked.slice(0, 2)].sort()).toEqual(['书', '水']);
    expect(asked.slice(2)).toEqual(['猫']);
  });
});

describe('choices', () => {
  it('has the word and three others, and no two could both be right', () => {
    const { words } = starter();
    const random = seeded();
    for (const word of words) {
      for (let i = 0; i < 5; i++) {
        const choices = choicesFor(word, words, random);
        expect(choices).toHaveLength(4);
        expect(choices).toContain(word);
        const pairs = choices.flatMap((a, at) => choices.slice(at + 1).map((b) => [a, b] as const));
        expect(pairs.filter(([a, b]) => overlaps(a.meanings, b.meanings))).toEqual([]);
      }
    }
  });
  it('leaves out a word that is written the same', () => {
    const { words } = stateWith('东西 dōngxī,east and west\n东西 dōngxi,thing\n书 shū,book');
    expect(choicesFor(words[0]!, words, seeded()).map((w) => w.hanzi).sort()).toEqual(['东西', '书']);
  });
  it('sees when one meaning is part of the other', () => {
    expect(overlaps(['water'], ['to drink water'])).toBe(true);
    expect(overlaps(['to drink water'], ['water'])).toBe(true);
    expect(overlaps(['two (before a measure word)'], ['two (in numbers)'])).toBe(true);
    expect(overlaps(['older sister'], ['younger sister'])).toBe(false);
  });
});

describe('what an answer does', () => {
  it('puts a known word away for one to three weeks', () => {
    const random = seeded();
    const days = Array.from({ length: 200 }, () => checkedProgress('known', TODAY, random).dueDate);
    expect([...days].sort()[0]).toBe('2026-12-30');
    expect([...days].sort().at(-1)).toBe('2027-01-12');
    expect(levelOf(checkedProgress('known', TODAY))).toBe('known');
  });
  it('calls a word known well only once it was also typed from English', () => {
    const known = checkedProgress('known', TODAY);
    expect(knowsWell(undefined)).toBe(false);
    expect(knowsWell(known)).toBe(false);
    expect(knowsWell({ ...known, recalled: true })).toBe(true);
    expect(knowsWell({ ...known, recalled: true, box: 2 })).toBe(false);
  });
  it('brings a word known by its pinyin back tomorrow, and an unknown one at once', () => {
    expect(checkedProgress('reading', TODAY)).toMatchObject({ box: 2, dueDate: '2026-12-24' });
    expect(checkedProgress('study', TODAY)).toMatchObject({ box: 1, dueDate: TODAY });
    expect([undefined, checkedProgress('reading', TODAY), checkedProgress('study', TODAY)].map(levelOf)).toEqual(['new', 'study', 'study']);
  });
  it('teaches the words to study as new ones, and asks the known ones in writing', () => {
    const state = starter();
    const study = state.words.filter((_, i) => i % 13 === 0).slice(0, 10).map((w) => w.id);
    for (const w of state.words) state.progress[w.id] = checkedProgress(study.includes(w.id) ? 'study' : 'known', TODAY, seeded());
    expect(wordsAt(state, 'study').map((w) => w.id)).toEqual(study);
    expect(weakWords(state).map(({ word }) => word.id).sort()).toEqual([...study].sort());
    expect(study).toEqual(expect.arrayContaining(newWords(state, TODAY).map((w) => w.id)));
    expect(newWords(state, TODAY)).toHaveLength(8);
    expect(buildKnownSession(state, TODAY, true, seeded()).filter((p) => study.includes(p.itemId))).toEqual([]);
  });
});

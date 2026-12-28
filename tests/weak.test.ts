import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates';
import { drillProgressId, DRILLS } from '../src/lib/drills';
import { stepsFor } from '../src/lib/goals';
import { newPlan } from '../src/lib/plan';
import { newWords, updateProgress } from '../src/lib/scheduler';
import { emptyState } from '../src/lib/store';
import type { Mode, Skill, State } from '../src/lib/types';
import { buildWeak, weakestKind, weakToday } from '../src/lib/weak';
import { seeded, stateWith, TODAY } from './helpers';

/** Words that are known well, so that none of them is weak. */
const known = (n: number): State => {
  const state = stateWith(Array.from({ length: n }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
  for (const w of state.words) {
    state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: TODAY, recalled: true, skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
  }
  return state;
};
const miss = (state: State, at: number, skill: Skill, mode: Mode, typed = 'x', day = TODAY) => {
  const { id } = state.words[at]!;
  state.progress[id] = updateProgress(state.progress[id], 'wrong', { [skill]: false }, { date: day, mode, skill, typed }, day);
};
const right = (state: State, at: number, day = TODAY) => {
  const { id } = state.words[at]!;
  state.progress[id] = updateProgress(state.progress[id], 'correct', { spelling: true }, null, day);
};
const list = (state: State, count?: number) => weakToday(state, TODAY, count).map(({ word, reason, missed }) => [state.words.indexOf(word), reason, missed]);

describe('the weak words of a day', () => {
  it('names what goes wrong with each', () => {
    const state = known(20);
    miss(state, 0, 'tone', 'toPinyin');
    miss(state, 1, 'meaning', 'meaning');
    miss(state, 2, 'listening', 'listening');
    miss(state, 3, 'spelling', 'fromEnglish');
    // They skipped it, so it did not come to mind.
    miss(state, 4, 'spelling', 'fromEnglish', '');
    expect(new Map(list(state).map(([at, reason]) => [at, reason]))).toEqual(new Map([[0, 'tone'], [1, 'meaning'], [2, 'listening'], [3, 'spelling'], [4, 'memory']]));
  });
  it('puts a new mistake before an old one, and before one that was put right since', () => {
    const state = known(20);
    for (let i = 0; i < 3; i++) miss(state, 0, 'tone', 'toPinyin', 'x', addDays(TODAY, -21));
    miss(state, 1, 'tone', 'toPinyin');
    miss(state, 2, 'tone', 'toPinyin', 'x', addDays(TODAY, -2));
    right(state, 2, addDays(TODAY, -2));
    right(state, 2, addDays(TODAY, -1));
    expect(list(state).map(([at]) => at)).toEqual([1, 0, 2]);
    right(state, 2);
    expect(list(state).map(([at]) => at)).toEqual([1, 0]);
  });
  it('leaves out a word that was right today already, until tomorrow', () => {
    const state = known(20);
    miss(state, 0, 'tone', 'toPinyin', 'x', addDays(TODAY, -1));
    expect(list(state).map(([at]) => at)).toEqual([0]);
    right(state, 0);
    expect(list(state)).toEqual([]);
    expect(weakToday(state, addDays(TODAY, 1)).map(({ word }) => state.words.indexOf(word))).toEqual([0]);
  });
  it('fills up with words that were never written from memory, and says so', () => {
    const state = known(20);
    miss(state, 0, 'tone', 'toPinyin');
    for (const w of state.words.slice(5, 8)) delete state.progress[w.id]!.recalled;
    expect(list(state)).toEqual([[0, 'tone', true], [5, 'memory', false], [6, 'memory', false], [7, 'memory', false]]);
    expect(list(state, 2)).toHaveLength(2);
  });
  it('is empty when every word is known well', () => expect(list(known(5))).toEqual([]));
  it('leaves words that were never right to the new words', () => {
    const state = known(20);
    for (let i = 0; i < 8; i++) {
      delete state.progress[state.words[i]!.id];
      miss(state, i, 'meaning', 'meaning', '');
    }
    state.plan = newPlan(TODAY);
    expect(weakToday(state, TODAY)).toEqual([]);
    expect(newWords(state, TODAY)).toHaveLength(8);
  });
});

it('asks each weak word twice: in the way it went wrong, and later from English', () => {
  const state = known(20);
  miss(state, 0, 'tone', 'toPinyin');
  miss(state, 1, 'meaning', 'meaning');
  miss(state, 2, 'listening', 'listening');
  const modes = (canListen: boolean) => {
    const picks = buildWeak(weakToday(state, TODAY), canListen, seeded());
    expect(picks.slice(3).map((p) => p.mode)).toEqual(['fromEnglish', 'fromEnglish', 'fromEnglish']);
    expect(picks.slice(3).map((p) => p.itemId)).toEqual(picks.slice(0, 3).map((p) => p.itemId));
    return picks.slice(0, 3).map((p) => p.mode).sort();
  };
  expect(modes(true)).toEqual(['listening', 'meaning', 'toPinyin']);
  expect(modes(false)).toEqual(['meaning', 'toPinyin', 'toPinyin']);
});

it('asks a word that does not come to mind from English first, before its characters are seen', () => {
  const state = known(20);
  state.plan = newPlan(TODAY);
  miss(state, 0, 'tone', 'toPinyin');
  for (const w of state.words.slice(5, 9)) delete state.progress[w.id]!.recalled;
  const picks = buildWeak(weakToday(state, TODAY), true, seeded());
  expect(picks).toHaveLength(10);
  for (const { id: word } of state.words.slice(5, 9)) expect(picks.filter((p) => p.itemId === word).map((p) => p.mode)).toEqual(['fromEnglish', 'toPinyin']);
  expect(picks.filter((p) => p.itemId === state.words[0]!.id).map((p) => p.mode)).toEqual(['toPinyin', 'fromEnglish']);
});

it('says on Today why these words come', () => {
  const state = known(20);
  state.plan = newPlan(TODAY);
  const what = () => stepsFor(state, TODAY, true).find((s) => s.part === 'weak')!.what;
  miss(state, 0, 'tone', 'toPinyin');
  expect(what()).toBe('A word you got wrong lately');
  delete state.progress[state.words[5]!.id]!.recalled;
  delete state.progress[state.words[6]!.id]!.recalled;
  expect(what()).toBe('1 word you got wrong lately, and 2 you don’t know from memory yet');
});

it('finds the kind of numbers that goes wrong most, but only with enough answers', () => {
  const state = emptyState();
  const set = (id: string, recent: boolean[]) => (state.progress[drillProgressId({ id })] = { box: 1, dueDate: TODAY, lastSeen: TODAY, skills: {}, recentMistakes: [], recent });
  set('hour', [false, false]);
  expect(weakestKind(state, DRILLS)).toBeUndefined();
  set('phone', [false, false, true, true, false]);
  set('monthDay', [true, true, true, true, false]);
  expect(weakestKind(state, DRILLS)?.id).toBe('phone');
});

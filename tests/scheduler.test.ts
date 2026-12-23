import { describe, expect, it } from 'vitest';
import { grammar, sandhi, translations } from '../src/lib/content';
import { buildSession, mistakePattern, streak, updateProgress, week, weakWords } from '../src/lib/scheduler';
import { emptyState, parseState } from '../src/lib/store';
import type { Progress } from '../src/lib/types';
import { addWords, deleteWord, seedStarterWords } from '../src/lib/words';
import { NOW, seeded, stateWith, TODAY } from './helpers';

const miss = (detail: string) => ({ date: TODAY, mode: 'toPinyin' as const, skill: 'spelling' as const, typed: 'x', detail });
const right = (p: Progress | undefined, day = TODAY) => updateProgress(p, 'correct', { spelling: true }, null, day);

describe('boxes', () => {
  it('moves up when right and comes back later each time', () => {
    const one = right(undefined);
    expect(one).toMatchObject({ box: 2, dueDate: '2026-12-24' });
    expect(right(one, '2026-12-24')).toMatchObject({ box: 3, dueDate: '2026-12-27' });
  });
  it('does not move up from extra practice before the due date', () => {
    const one = right(undefined);
    expect(right(one)).toMatchObject({ box: 2, dueDate: '2026-12-24' });
  });
  it('drops to box 1 when wrong, and stays put on a tone slip', () => {
    const p: Progress = { box: 4, dueDate: TODAY, lastSeen: TODAY, skills: {}, recentMistakes: [] };
    expect(updateProgress(p, 'wrong', { spelling: false }, miss('a'), TODAY)).toMatchObject({ box: 1, dueDate: TODAY });
    expect(updateProgress(p, 'almost', { tone: false }, null, TODAY)).toMatchObject({ box: 4, dueDate: '2026-12-24' });
  });
});

describe('today session', () => {
  it('has 20 questions in the planned mix from the starter words', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    const picks = buildSession(state, TODAY, false, seeded());
    expect(picks).toHaveLength(20);
    const count = (m: string) => picks.filter((p) => p.mode === m).length;
    expect([count('blank'), count('drill'), count('translation'), count('sandhi'), count('listening')]).toEqual([3, 4, 1, 1, 0]);
    expect(new Set(picks.map((p) => p.itemId)).size).toBe(20);
  });
  it('asks a short word list twice, in different ways', () => {
    const state = stateWith('书 shū,book\n茶 chá,tea');
    const words = buildSession(state, TODAY, false, seeded()).filter((p) => state.words.some((w) => w.id === p.itemId));
    expect(words).toHaveLength(4);
    expect(new Set(words.map((p) => p.itemId + p.mode)).size).toBe(4);
  });
  /** One lesson that was learned long ago with some reviews due, one never opened, and a new one. */
  const busy = () => {
    const list = (from: number) => Array.from({ length: 30 }, (_, i) => `${String.fromCodePoint(0x4e00 + from + i)} ma1,word ${from + i}`).join('\n');
    const state = stateWith(list(0), 'Lesson 1');
    const reviews = state.words.map((w) => w.id);
    for (const id of reviews) state.progress[id] = { box: 3, dueDate: TODAY, lastSeen: '2026-12-20', skills: {}, recentMistakes: [] };
    stateWith(list(100), 'Lesson 2', state, new Date(NOW.getTime() + 1));
    const unseen = state.words.slice(30).map((w) => w.id);
    stateWith(list(200), 'Lesson 3', state, new Date(NOW.getTime() + 2));
    return { state, reviews, unseen, newest: state.words.slice(60).map((w) => w.id) };
  };
  it('gives half the words to the newest lesson, one to an unseen older word and the rest to reviews', () => {
    const { state, reviews, unseen, newest } = busy();
    const ids = buildSession(state, TODAY, false, seeded()).map((p) => p.itemId);
    const count = (list: string[]) => ids.filter((id) => list.includes(id)).length;
    expect([count(newest), count(unseen), count(reviews)]).toEqual([6, 1, 4]);
  });
  it('gives the place of an exercise that is not due yet to a word that is', () => {
    const { state } = busy();
    for (const x of [...grammar, ...sandhi, ...translations]) state.progress[x.id] = right(undefined);
    const words = new Set(state.words.map((w) => w.id));
    // Only the random numbers, times and dates keep their four places.
    expect(buildSession(state, TODAY, false, seeded()).filter((p) => words.has(p.itemId))).toHaveLength(16);
    // With nothing left to review, the usual mix comes back.
    for (const id of words) state.progress[id] = right(undefined);
    expect(buildSession(state, TODAY, false, seeded()).filter((p) => words.has(p.itemId))).toHaveLength(11);
  });
  it('asks a word from a low box before one from a high box', () => {
    const { state, reviews } = busy();
    reviews.slice(0, 15).forEach((id) => (state.progress[id]!.box = 6));
    const random = seeded();
    const asked = Array.from({ length: 40 }, () => buildSession(state, TODAY, false, random)).flat().map((p) => p.itemId);
    const high = asked.filter((id) => reviews.slice(0, 15).includes(id)).length;
    const low = asked.filter((id) => reviews.slice(15).includes(id)).length;
    expect(low).toBeGreaterThan(high * 4);
  });
  it('works with no words at all', () => expect(buildSession(emptyState(), TODAY, true, seeded())).toHaveLength(9));
});

it('finds the most common mistake', () => {
  const state = stateWith('学生 xuésheng,student\n书 shū,book');
  const id = state.words[0]!.id;
  for (const d of ['sheng typed as shang', 'xue typed as xie', 'sheng typed as shang']) {
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { spelling: false }, miss(d), TODAY);
  }
  expect(weakWords(state).map((w) => w.word.hanzi)).toEqual(['学生']);
  expect(mistakePattern(state.progress[id]!)).toEqual({ skill: 'spelling', detail: 'sheng typed as shang' });
  // Four right answers in a row take it off the list, and a tone slip puts it back.
  for (let i = 0; i < 3; i++) state.progress[id] = right(state.progress[id]);
  expect(weakWords(state)).toHaveLength(1);
  state.progress[id] = right(state.progress[id]);
  expect(weakWords(state)).toEqual([]);
  state.progress[id] = updateProgress(state.progress[id], 'almost', { spelling: true, tone: false }, null, TODAY);
  expect(weakWords(state)).toHaveLength(1);
});

it('counts the streak across a week and does not break it before today is over', () => {
  const state = emptyState();
  for (const d of ['2026-12-20', '2026-12-21', '2026-12-22']) state.days[d] = { answered: 10, correct: 5 };
  state.days['2026-12-18'] = { answered: 9, correct: 9 };
  expect(streak(state, TODAY)).toBe(3);
  expect(streak(state, '2026-12-24')).toBe(0);
  expect(week(state, TODAY).map((d) => d.done)).toEqual([true, true, false, false, false, false, false]);
});

describe('words and lessons', () => {
  it('merges a duplicate and keeps its progress', () => {
    const state = stateWith('书 shū,book');
    const id = state.words[0]!.id;
    state.progress[id] = right(undefined);
    stateWith('书 shu1,book / volume', 'Lesson 2', state);
    expect(state.words).toHaveLength(1);
    expect(state.words[0]).toMatchObject({ id, meanings: ['book', 'volume'] });
    expect(state.words[0]!.lessonIds).toHaveLength(2);
    expect(state.progress[id]!.box).toBe(2);
  });
  it('keeps 东西 dōngxī and dōngxi apart', () => {
    expect(stateWith('东西 dōngxī,east and west\n东西 dōngxi,thing').words).toHaveLength(2);
  });
  it('puts right a starter word with an old mistake, unless it was edited', () => {
    const state = stateWith('吗 ma,yes/no question particle');
    seedStarterWords(state, NOW);
    expect(state.words.filter((w) => w.hanzi === '吗').map((w) => w.meanings)).toEqual([['question particle (for yes-no questions)']]);
    const edited = stateWith('吗 ma,makes a question');
    edited.seeded = [...state.seeded];
    seedStarterWords(edited, NOW);
    expect(edited.words.map((w) => w.meanings)).toEqual([['makes a question']]);
  });
  it('does not bring back a deleted starter word', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    const n = state.words.length;
    deleteWord(state, state.words[0]!.id);
    seedStarterWords(state, NOW);
    expect(state.words).toHaveLength(n - 1);
  });
});

describe('backup', () => {
  it('survives export and import', () => {
    const state = stateWith('书 shū,book');
    addWords(state, state.lessons[0]!.id, [], NOW);
    state.progress[state.words[0]!.id] = right(undefined);
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });
  it.each(['nope', '{}', '{"version":1,"words":[{}],"lessons":[],"progress":{},"days":{}}', '{"version":2,"words":[],"lessons":[]}'])(
    'rejects %s',
    (json) => expect(() => parseState(json)).toThrow(),
  );
});

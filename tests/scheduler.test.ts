import { describe, expect, it } from 'vitest';
import {
  buildKnownSession, buildModeSession, buildSession, daysToSave, emergencyLeft, newWords, streak, updateProgress, week, weakWords,
  type Pick,
} from '../src/lib/scheduler';
import { lookedUp } from '../src/lib/glossary';
import { emptyState, parseState } from '../src/lib/store';
import type { Progress } from '../src/lib/types';
import { addWords, deleteWord, seedStarterWords } from '../src/lib/words';
import { expert, NOW, seeded, stateWith, TODAY } from './helpers';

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
  it('drops two boxes when wrong, and stays put on a tone slip', () => {
    const p: Progress = { box: 4, dueDate: TODAY, lastSeen: TODAY, skills: {}, recentMistakes: [] };
    expect(updateProgress(p, 'wrong', { spelling: false }, miss('a'), TODAY)).toMatchObject({ box: 2, dueDate: TODAY });
    expect(updateProgress({ ...p, box: 2 }, 'wrong', { spelling: false }, miss('a'), TODAY)).toMatchObject({ box: 1, dueDate: TODAY });
    expect(updateProgress(p, 'almost', { tone: false }, null, TODAY)).toMatchObject({ box: 4, dueDate: '2026-12-24' });
  });
  it('brings a missed word back tomorrow, however often it is put right today', () => {
    const p: Progress = { box: 5, dueDate: TODAY, lastSeen: '2026-12-09', run: 3, skills: {}, recentMistakes: [] };
    const missed = updateProgress(p, 'wrong', { spelling: false }, miss('a'), TODAY);
    const again = updateProgress(missed, 'correct', { spelling: true }, null, TODAY, false, true);
    expect(again).toMatchObject({ box: 3, dueDate: '2026-12-24', run: 0 });
    expect(right(right(again))).toMatchObject({ box: 3, dueDate: '2026-12-24', run: 1 });
    expect(right(again, '2026-12-24')).toMatchObject({ box: 4, dueDate: '2026-12-31', run: 1 });
  });
  it('waits three days at most after a mistake in a word with a long gap', () => {
    const p: Progress = { box: 9, dueDate: TODAY, lastSeen: '2026-04-27', skills: {}, recentMistakes: [] };
    expect(updateProgress(p, 'wrong', { spelling: false }, miss('a'), TODAY)).toMatchObject({ box: 3 });
  });
  it('still teaches a word on the day that it was missed in the word check', () => {
    const missed = updateProgress(undefined, 'wrong', { meaning: false }, miss('a'), TODAY);
    expect(right(missed)).toMatchObject({ box: 2, dueDate: '2026-12-24', run: 1 });
  });
  it('does not move up from a question that was too easy', () => {
    expect(updateProgress(undefined, 'correct', { meaning: true }, null, TODAY, true)).toMatchObject({ box: 1, dueDate: TODAY });
  });
});

/** Words that were never asked, words due for review, and words that were seen but never right. */
const list = (from: number, n: number) => Array.from({ length: n }, (_, i) => `${String.fromCodePoint(0x4e00 + from + i)} ma1,word ${from + i}`).join('\n');
const reviewed = (n: number, state = emptyState()) => {
  stateWith(list(0, n), 'Lesson 1', state);
  const words = state.words.slice(-n);
  for (const w of words) state.progress[w.id] = { box: 3, dueDate: TODAY, lastSeen: '2026-12-20', skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
  return state;
};
const modes = (picks: Pick[]) => picks.reduce<Record<string, number>>((n, p) => ({ ...n, [p.mode]: (n[p.mode] ?? 0) + 1 }), {});

describe('the session of the day', () => {
  it('is 16 reviews and 4 exercises when nothing is new', () => {
    const state = expert();
    for (const w of state.words) state.progress[w.id]!.dueDate = TODAY;
    const picks = buildSession(state, TODAY, true, seeded());
    expect(picks).toHaveLength(20);
    expect(modes(picks)).toMatchObject({ blank: 1, build: 1 });
    expect(picks.filter((p) => p.mode === 'drill' || p.mode === 'numberEar')).toHaveLength(1);
    expect(modes(picks).new).toBeUndefined();
  });
  it('asks nothing that was never taught, only shows its card', () => {
    const state = reviewed(20);
    stateWith(list(100, 12), 'Lesson 2', state);
    const fresh = new Set(state.words.slice(20).map((w) => w.id));
    // Failed in the word check, so it still has to be taught.
    state.progress[[...fresh][0]!] = updateProgress(undefined, 'wrong', { meaning: false }, miss('a'), TODAY);
    const random = seeded();
    for (let i = 0; i < 20; i++) {
      const all = [buildSession(state, TODAY, true, random), ...(['listening', 'meaning', 'fromEnglish', 'toPinyin'] as const).map((m) => buildModeSession(state, m, TODAY, random))].flat();
      expect(all.filter((p) => fresh.has(p.itemId) && p.mode !== 'new')).toEqual([]);
    }
  });
  it('brings at most eight new words in a round and fifteen a day, early in the session', () => {
    const state = reviewed(30);
    stateWith(list(100, 20), 'Lesson 2', state);
    const picks = buildSession(state, TODAY, true, seeded());
    expect(modes(picks).new).toBe(8);
    expect(picks.map((p) => p.mode).lastIndexOf('new')).toBeLessThan(16);
    state.days[TODAY] = { answered: 0, correct: 0, taught: 13 };
    expect(newWords(state, TODAY)).toHaveLength(2);
  });
  it('asks a word from a low box before one from a high box', () => {
    const state = reviewed(60);
    state.words.slice(0, 30).forEach((w) => (state.progress[w.id]!.box = 6));
    const low = new Set(state.words.slice(30).map((w) => w.id));
    const random = seeded();
    const asked = Array.from({ length: 40 }, () => buildSession(state, TODAY, false, random)).flat().filter((p) => state.progress[p.itemId]);
    expect(asked.filter((p) => low.has(p.itemId)).length).toBeGreaterThan(asked.length * 0.8);
  });
  it('asks a short word list twice, in different ways', () => {
    const state = reviewed(2);
    const words = buildSession(state, TODAY, false, seeded()).filter((p) => state.progress[p.itemId]);
    expect(words).toHaveLength(4);
    expect(new Set(words.map((p) => p.itemId + p.mode)).size).toBe(4);
  });
  it('fills up with reviews when no word of the exercises is known', () => {
    const picks = buildSession(reviewed(40), TODAY, true, seeded());
    expect(picks).toHaveLength(20);
    expect(modes(picks).build).toBeUndefined();
  });
  it('works with no words at all', () => expect(buildSession(emptyState(), TODAY, true, seeded()).length).toBeGreaterThan(0));
  it('teaches a word first that was looked up in a sentence', () => {
    const state = reviewed(5);
    stateWith(list(100, 20), 'Lesson 2', state);
    const last = state.words.at(-1)!;
    expect(newWords(state, TODAY)).not.toContain(last);
    lookedUp(state, last.hanzi, TODAY);
    expect(newWords(state, TODAY)[0]).toBe(last);
    // One that was taught before is asked again soon.
    const met = state.words[0]!;
    state.progress[met.id]!.dueDate = '2027-01-20';
    lookedUp(state, met.hanzi, TODAY);
    expect(state.progress[met.id]).toMatchObject({ box: 3, dueDate: TODAY });
  });
  it('asks known words in writing, those that were never written first', () => {
    const state = reviewed(40);
    const written = state.words.slice(0, 10).map((w) => w.id);
    for (const id of written) state.progress[id]!.skills = { spelling: { right: 1, wrong: 0 }, listening: { right: 1, wrong: 0 } };
    const picks = buildKnownSession(state, TODAY, true, seeded());
    expect(picks).toHaveLength(20);
    expect(picks.some((p) => p.mode === 'meaning')).toBe(false);
    expect(picks.filter((p) => written.includes(p.itemId)).length).toBeLessThan(5);
  });
  it('asks the known words that a lesson needs from English, before others', () => {
    const state = reviewed(40);
    const [study, ...needed] = state.words.slice(0, 9);
    state.progress[study!.id]!.box = 1;
    const picks = buildKnownSession(state, TODAY, true, seeded(), [study!, ...needed]);
    expect(picks).toHaveLength(20);
    for (const w of needed) expect(picks).toContainEqual({ itemId: w.id, mode: 'fromEnglish' });
    expect(new Set(picks.map((p) => p.itemId)).size).toBe(20);
    expect(picks.some((p) => p.itemId === study!.id)).toBe(false);
  });
});

it('keeps a word weak until it was right on three days', () => {
  const state = stateWith('学生 xuésheng,student\n书 shū,book');
  const id = state.words[0]!.id;
  for (const d of ['sheng typed as shang', 'xue typed as xie', 'sheng typed as shang']) {
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { spelling: false }, miss(d), TODAY);
  }
  expect(weakWords(state).map((w) => w.word.hanzi)).toEqual(['学生']);
  // Many right answers on one day are one day.
  for (let i = 0; i < 6; i++) state.progress[id] = right(state.progress[id]);
  state.progress[id] = right(state.progress[id], '2026-12-24');
  expect(weakWords(state)).toHaveLength(1);
  state.progress[id] = right(state.progress[id], '2026-12-27');
  expect(weakWords(state)).toEqual([]);
  // A tone slip puts it back.
  state.progress[id] = updateProgress(state.progress[id], 'almost', { spelling: true, tone: false }, null, '2026-12-27');
  expect(weakWords(state)).toHaveLength(1);
});

it('counts the streak across a week and does not break it before today is over', () => {
  const state = emptyState();
  for (const d of ['2026-12-20', '2026-12-21', '2026-12-22']) state.days[d] = { answered: 10, correct: 5, minutes: 15 };
  state.days['2026-12-18'] = { answered: 9, correct: 9, minutes: 10 };
  expect(streak(state, TODAY)).toBe(3);
  expect(streak(state, '2026-12-24')).toBe(0);
  expect(week(state, TODAY).map((d) => d.done)).toEqual([true, true, false, false, false, false, false]);
});

describe('emergency days', () => {
  const good = (...days: string[]) => {
    const state = emptyState();
    for (const d of days) state.days[d] = { answered: 0, correct: 0, minutes: 15, done: { session: 1 } };
    return state;
  };
  it('keeps the streak without adding to it', () => {
    const state = good('2026-12-21', '2026-12-22');
    expect(streak(state, '2026-12-24')).toBe(0);
    expect(daysToSave(state, '2026-12-24')).toEqual(['2026-12-23']);
    state.days['2026-12-23'] = { answered: 0, correct: 0, saved: true };
    expect(streak(state, '2026-12-24')).toBe(2);
    expect(emergencyLeft(state, '2026-12-24')).toBe(1);
    expect(week(state, '2026-12-24')[2]).toMatchObject({ done: false, saved: true });
  });
  it('covers two days a week and no more', () => {
    expect(daysToSave(good('2026-12-21'), '2026-12-24')).toEqual(['2026-12-22', '2026-12-23']);
    expect(daysToSave(good('2026-12-21'), '2026-12-25')).toEqual([]);
    // Saturday and Sunday are one week, Monday and Tuesday the next.
    expect(daysToSave(good('2026-12-25'), '2026-12-30')).toEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']);
  });
  it('is not offered when nothing was missed or there is no streak', () => {
    expect(daysToSave(good('2026-12-23'), '2026-12-24')).toEqual([]);
    expect(daysToSave(emptyState(), '2026-12-24')).toEqual([]);
  });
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

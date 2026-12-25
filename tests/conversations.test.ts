import { describe, expect, it } from 'vitest';
import {
  CONVERSATIONS, conversationsSoFar, conversationToday, conversationWords, isHeld, levelsOf, lookAt, noteTurn, reader, roundNow,
} from '../src/lib/conversations';
import { addDays } from '../src/lib/dates';
import { hasHan } from '../src/lib/pinyin';
import { moveOn, newPlan } from '../src/lib/plan';
import { buildKnownSession, buildModeSession, updateProgress } from '../src/lib/scheduler';
import { emptyState, parseState } from '../src/lib/store';
import type { State, Word } from '../src/lib/types';
import { checkedProgress } from '../src/lib/wordCheck';
import { activeWords, seedStarterWords, setLater } from '../src/lib/words';
import { NOW, seeded, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const [HELLO, WEEKEND, TOGETHER] = CONVERSATIONS as [typeof CONVERSATIONS[0], typeof CONVERSATIONS[0], typeof CONVERSATIONS[0]];
const find = (state: State, hanzi: string) => state.words.find((w) => w.hanzi === hanzi)!;
const knowWell = (state: State, words: Word[]) => words.forEach((w) => (state.progress[w.id] = { ...checkedProgress('known', TODAY, seeded()), recalled: true }));
/** The app in a week of the plan. 0 is before the first one. */
function phone(week = 0): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  for (let i = 0; i < week; i++) moveOn(state, i, addDays(MONDAY, 7 * i), new Date(`${addDays(MONDAY, 7 * i)}T09:00:00`));
  return state;
}
const byEar = (state: State, conversation: typeof HELLO, day: string) => conversation.turns.forEach((_, i) => noteTurn(state, conversation, i, 2, day));

describe('the conversations', () => {
  it('have a question or a task for every turn, and one or two answers', () => {
    expect(new Set(CONVERSATIONS.map((c) => c.id)).size).toBe(CONVERSATIONS.length);
    for (const { turns } of CONVERSATIONS) {
      expect(turns.length).toBeGreaterThanOrEqual(10);
      for (const { says, you, answers, then } of turns) {
        expect(you).toMatch(/^[A-Z].*\.$/);
        expect(hasHan(you)).toBe(false);
        expect([1, 2]).toContain(answers.length);
        for (const line of [says, ...answers, then]) if (line) expect(line.split('|')).toHaveLength(3);
      }
    }
  });
  it('are cut into the words of the learner', () => {
    const read = reader(phone(2));
    const words = (text: string) => read(text).map((w) => w.hanzi).join(' ');
    expect(words('我想去买东西。你想一起去吗？')).toBe('我 想 去 买 东西 你 想 一起 去 吗');
    expect(words('你好，小美！我叫安娜。')).toBe('你好 我 叫');
    expect(words('对不起，我听不懂。请再说一遍。')).toBe('对不起 我 听不懂 请再说一遍');
  });
});

describe('a question of a conversation', () => {
  it('opens once its words are known well, and the first two are always open', () => {
    const state = phone();
    expect(lookAt(state, HELLO)).toMatchObject({ open: [0, 1], all: HELLO.turns.map((_, i) => i) });
    const age = ['今年', '多大', '岁', '我', '你'].map((hanzi) => find(state, hanzi));
    knowWell(state, age);
    // Of 我今年二十五岁 and 我三十岁, one is enough, but its numbers have to be known too.
    expect(lookAt(state, HELLO).open).toEqual([0, 1]);
    for (const hanzi of ['三', '十', '呢']) state.progress[find(state, hanzi).id] = checkedProgress('known', TODAY);
    expect(lookAt(state, HELLO).open).toEqual([0, 1, 2]);
    // Knowing what a word means is enough to hear it, but not to say it.
    delete state.progress[find(state, '今年').id]!.recalled;
    expect(lookAt(state, HELLO).open).toEqual([0, 1, 2]);
    delete state.progress[find(state, '岁').id]!.recalled;
    expect(lookAt(state, HELLO).open).toEqual([0, 1]);
    expect(lookAt(state, HELLO).words[0]!.hanzi).toBe('岁');
  });
  it('stays open after one slip, and for good once it was answered', () => {
    const state = phone();
    knowWell(state, activeWords(state));
    const { open } = lookAt(state, HELLO);
    expect(open).toHaveLength(HELLO.turns.length);
    const age = state.progress[find(state, '岁').id]!;
    age.box = 4;
    state.progress[find(state, '岁').id] = updateProgress(age, 'wrong', { spelling: false }, null, TODAY);
    expect(lookAt(state, HELLO).open).toEqual(open);
    state.progress[find(state, '岁').id]!.box = 1;
    // The other question has it in what is said back.
    expect(lookAt(state, HELLO).open).toEqual(open.filter((i) => i !== 2 && i !== 4));
    for (const i of [2, 4]) noteTurn(state, HELLO, i, 1, TODAY);
    expect(lookAt(state, HELLO).open).toEqual(open);
  });
  it('asks first for the words of the question that is nearest to opening', () => {
    const state = phone();
    knowWell(state, activeWords(state));
    for (const hanzi of ['口', '家']) state.progress[find(state, hanzi).id]!.box = 1;
    // It is the only word that a later question waits for.
    delete state.progress[find(state, '因为').id]!.recalled;
    expect(lookAt(state, HELLO).words[0]!.hanzi).toBe('因为');
  });
  it('is left out while one of its words is kept for later', () => {
    const state = phone();
    setLater(state, find(state, '起床'), true);
    expect(lookAt(state, HELLO).all).toHaveLength(HELLO.turns.length - 1);
    // There is another answer without this one.
    setLater(state, find(state, '旅游'), true);
    expect(lookAt(state, HELLO).all).toHaveLength(HELLO.turns.length - 1);
  });
  it('makes a conversation one to hold when every one was answered by ear', () => {
    const state = phone();
    HELLO.turns.forEach((_, i) => i && noteTurn(state, HELLO, i, 2, TODAY));
    expect(isHeld(state, HELLO)).toBe(false);
    noteTurn(state, HELLO, 0, 2, TODAY);
    expect(isHeld(state, HELLO)).toBe(true);
    expect(parseState(JSON.stringify(state)).plan).toEqual(state.plan);
    noteTurn(state, HELLO, 3, 1, TODAY);
    expect(levelsOf(state, HELLO)[3]).toBe(1);
    expect(isHeld(state, HELLO)).toBe(false);
  });
});

describe('the conversation of the day', () => {
  it('is the newest with enough open questions, and stays the same all day', () => {
    const state = phone(1);
    expect(conversationsSoFar(state, MONDAY)).toEqual([HELLO, WEEKEND]);
    expect(conversationToday(state, MONDAY)).toBe(HELLO);
    knowWell(state, activeWords(state));
    expect(conversationToday(state, MONDAY)).toBe(WEEKEND);
    state.days[MONDAY] = { answered: 0, correct: 0, conversation: { id: HELLO.id, done: [] } };
    expect(conversationToday(state, MONDAY)).toBe(HELLO);
  });
  it('goes back to the one that was done longest ago when all are done by ear', () => {
    const state = phone(2);
    knowWell(state, activeWords(state));
    byEar(state, TOGETHER, '2027-01-05');
    expect(conversationToday(state, '2027-01-08')).toBe(WEEKEND);
    byEar(state, WEEKEND, '2027-01-06');
    byEar(state, HELLO, '2027-01-07');
    expect(conversationToday(state, '2027-01-08')).toBe(TOGETHER);
  });
  it('comes with help, then by ear, then alone, and asks missing words first', () => {
    const state = phone(1);
    const day = (state.days[MONDAY] = { answered: 0, correct: 0, conversation: { id: HELLO.id, done: [] as ('words' | 'help' | 'ear' | 'alone')[] } });
    expect(roundNow(state, MONDAY, 3)).toBe('help');
    // Now there are words to ask, because they were taught.
    for (const w of activeWords(state)) state.progress[w.id] = checkedProgress('known', TODAY);
    expect(roundNow(state, MONDAY, 3)).toBe('words');
    day.conversation.done.push('words');
    expect(roundNow(state, MONDAY, 3)).toBe('help');
    knowWell(state, activeWords(state));
    day.conversation.done = [];
    for (const round of ['help', 'ear', 'alone', 'ear'] as const) {
      expect(roundNow(state, MONDAY, 3)).toBe(round);
      day.conversation.done.push(round);
    }
  });
  it('is one round on a short day, by ear once every question was answered', () => {
    const state = phone();
    expect(roundNow(state, TODAY, 1)).toBe('help');
    noteTurn(state, HELLO, 0, 1, TODAY);
    expect(roundNow(state, TODAY, 1)).toBe('help');
    noteTurn(state, HELLO, 1, 1, TODAY);
    expect(roundNow(state, TODAY, 1)).toBe('ear');
  });
});

describe('the words that a conversation waits for', () => {
  it('are those that were taught, and they are asked from English', () => {
    const state = phone();
    expect(conversationWords(state, TODAY)).toEqual([]);
    for (const w of activeWords(state)) state.progress[w.id] = checkedProgress('known', TODAY, seeded());
    const words = conversationWords(state, TODAY);
    // Of 我今年二十五岁, without the number.
    expect(words.slice(0, 3).map((w) => w.hanzi)).toEqual(['我', '今年', '岁']);
    const picks = buildKnownSession(state, TODAY, true, seeded(), words);
    expect(picks).toHaveLength(20);
    for (const w of words.slice(0, 10)) expect(picks).toContainEqual({ mode: 'fromEnglish', itemId: w.id });
    expect(new Set(picks.map((p) => p.itemId)).size).toBe(20);
    const round = buildModeSession(state, 'fromEnglish', TODAY, seeded(), 10, words);
    expect(round).toHaveLength(10);
    expect(new Set(round.map((p) => p.itemId)).size).toBe(10);
    for (const w of words.slice(0, 3)) expect(round).toContainEqual({ mode: 'fromEnglish', itemId: w.id });
  });
  it('open the questions one after the other', () => {
    const state = phone();
    for (const w of activeWords(state)) state.progress[w.id] = checkedProgress('known', TODAY, seeded());
    let open = lookAt(state, HELLO).open.length;
    for (let round = 0; round < 6; round++) {
      for (const w of conversationWords(state, TODAY).slice(0, 10)) state.progress[w.id] = { ...updateProgress(state.progress[w.id], 'correct', { spelling: true }, null, TODAY), recalled: true };
      const now = lookAt(state, HELLO).open.length;
      expect(now).toBeGreaterThanOrEqual(open);
      open = now;
    }
    expect(open).toBe(HELLO.turns.length);
    expect(conversationWords(state, TODAY)).toEqual([]);
  });
});

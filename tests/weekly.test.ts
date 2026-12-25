import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates';
import { beginDay, stepsFor } from '../src/lib/goals';
import { fluency, gainThisWeek, nextMark, sureWords, unprovenWords } from '../src/lib/meter';
import { finishPart, newPlan } from '../src/lib/plan';
import { buildModeSession, buildSession, needsWriting } from '../src/lib/scheduler';
import { parseState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { levelOf } from '../src/lib/wordCheck';
import { buildWeekly, checkDay, closeCheck, settle, unsettle, wordsToProve } from '../src/lib/weekly';
import { seeded, stateWith } from './helpers';

const SUNDAY = '2027-01-03';
const at = (day: string) => new Date(`${day}T09:00:00`);
/** Words that count as known, and were written from memory before, but not lately. */
function known(n: number, more = {}): State {
  const state = stateWith(Array.from({ length: n }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
  state.plan = newPlan('2026-12-23');
  for (const w of state.words) {
    state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: '2026-12-24', recalled: true, skills: { spelling: { right: 2, wrong: 0 } }, recentMistakes: [], ...more };
  }
  return state;
}
const parts = (state: State, day: string) => stepsFor(state, day, true).map((s) => s.part);
const id = (state: State, i: number) => state.words[i]!.id;
const answerAll = (state: State, day: string) => {
  const picks = buildWeekly(state, day, seeded());
  for (const p of picks) settle(state, p.itemId, 'correct', false, day);
  finishPart(state, 'weekly', day);
  closeCheck(state, day);
  return picks.length;
};

describe('the weekly check', () => {
  it('belongs to a Sunday, and goes on after it if it was missed', () => {
    expect([SUNDAY, '2027-01-04', '2027-01-09', '2027-01-10'].map(checkDay)).toEqual([SUNDAY, SUNDAY, SUNDAY, '2027-01-10']);
  });
  it('asks every known word from English, but not those that were written from memory that week, or are not known', () => {
    const state = known(20);
    state.progress[id(state, 0)]!.checked = '2026-12-28';
    state.progress[id(state, 1)]!.checked = '2026-12-27';
    state.progress[id(state, 2)]!.box = 2;
    delete state.progress[id(state, 3)];
    state.words[4]!.later = true;
    const picks = buildWeekly(state, SUNDAY, seeded());
    expect(picks.every((p) => p.mode === 'fromEnglish')).toBe(true);
    expect(new Set(picks.map((p) => p.itemId))).toEqual(new Set([1, ...Array.from({ length: 15 }, (_, i) => i + 5)].map((i) => id(state, i))));
  });
  it('begins with the words that were never written', () => {
    const state = known(5);
    delete state.progress[id(state, 3)]!.recalled;
    expect(wordsToProve(state, SUNDAY)[0]).toBe(state.words[3]);
  });
  it('is split over days when it is long, and comes once a week', () => {
    const state = known(100);
    expect(answerAll(state, SUNDAY)).toBe(60);
    expect(parts(state, SUNDAY)).toEqual(['session', 'weekly', 'record']);
    expect(parts(state, '2027-01-04')).toContain('weekly');
    expect(answerAll(state, '2027-01-04')).toBe(40);
    // A word that becomes known during the week waits for the next Sunday.
    delete state.progress[id(state, 0)]!.checked;
    expect(wordsToProve(state, '2027-01-06')).toEqual([]);
    // Those of Monday were asked in the week that this Sunday closes.
    expect(wordsToProve(state, '2027-01-10')).toHaveLength(60);
    expect(state.plan!.checks).toEqual({ [SUNDAY]: { asked: 100, back: 0, done: true } });
  });
  it('asks a few more in one go instead of leaving a tiny round', () => expect(buildWeekly(known(70), SUNDAY)).toHaveLength(70));
  it('takes the place of the weak words, unless it is short', () => {
    expect(parts(known(40), SUNDAY)).toEqual(['session', 'weekly', 'record']);
    const few = known(8);
    expect(parts(few, SUNDAY)).toEqual(['session', 'weekly', 'weak', 'record']);
    answerAll(few, SUNDAY);
    expect(parts(few, SUNDAY)).toEqual(['session', 'weekly', 'weak', 'record']);
    expect(parts(known(40), '2026-12-26')).toEqual(expect.arrayContaining(['weekly', 'weak']));
    expect(parts(known(40), '2026-12-26')).not.toContain('known');
  });
  it('does not come on top of the step whose place it takes', () => {
    const state = known(40);
    finishPart(state, 'weak', SUNDAY);
    expect(parts(state, SUNDAY)).not.toContain('weekly');
    expect(parts(state, '2027-01-04')).toContain('weekly');
  });
  it('keeps its size while it is under way', () => {
    const state = known(95);
    const size = () => stepsFor(state, SUNDAY, true).find((s) => s.part === 'weekly');
    expect(size()).toMatchObject({ minutes: 12, what: 'Are they really in? 60 of 95 known words, from memory' });
    for (const p of buildWeekly(state, SUNDAY).slice(0, 30)) settle(state, p.itemId, 'correct', false, SUNDAY);
    expect(size()).toMatchObject({ minutes: 12, what: 'Are they really in? 60 of 95 known words, from memory' });
  });
  it('is over at once on a Sunday when every word proved itself during the week', () => {
    const state = known(10, { checked: '2026-12-30' });
    beginDay(state, SUNDAY, at(SUNDAY));
    expect(state.plan!.checks![SUNDAY]!.done).toBe(true);
    expect(parts(state, SUNDAY)).not.toContain('weekly');
  });
});

describe('what the check does to a word', () => {
  it('keeps one that was right, also with a wrong tone', () => {
    const state = known(2);
    settle(state, id(state, 0), 'correct', false, SUNDAY);
    settle(state, id(state, 1), 'almost', false, SUNDAY);
    expect(sureWords(state)).toHaveLength(2);
    expect(state.plan!.checks![SUNDAY]).toEqual({ asked: 2, back: 0 });
  });
  it('sends one that did not come back to practice, however well it was known', () => {
    const state = known(2, { box: 9 });
    settle(state, id(state, 0), 'wrong', false, SUNDAY);
    settle(state, id(state, 1), 'correct', true, SUNDAY);
    const [wrong, helped] = [0, 1].map((i) => state.progress[id(state, i)]!);
    expect(wrong).toMatchObject({ box: 1, dueDate: SUNDAY });
    expect(helped).toMatchObject({ box: 2, dueDate: '2027-01-04' });
    expect([wrong, helped].map(levelOf)).toEqual(['study', 'study']);
    expect(sureWords(state)).toEqual([]);
    expect(state.plan!.checks![SUNDAY]).toEqual({ asked: 2, back: 2 });
  });
  it('can take back a wrong answer', () => {
    const state = known(1);
    const before = structuredClone(state.progress);
    settle(state, id(state, 0), 'wrong', false, SUNDAY);
    unsettle(state, SUNDAY);
    state.progress = before;
    settle(state, id(state, 0), 'correct', false, SUNDAY);
    expect(state.plan!.checks![SUNDAY]).toEqual({ asked: 1, back: 0 });
    expect(state.days[SUNDAY]!.weekly).toBe(1);
  });
  it('is in a backup, and a damaged one starts a new plan instead of breaking the app', () => {
    const state = known(1);
    settle(state, id(state, 0), 'correct', false, SUNDAY);
    expect(parseState(JSON.stringify(state))).toEqual(state);
    expect(parseState(JSON.stringify({ ...state, plan: { ...state.plan, checks: 'x' } })).plan).toBeUndefined();
  });
});

describe('a word that was only read or heard', () => {
  const state = known(30, { box: 2, dueDate: SUNDAY, recalled: undefined });
  it('has to be written before it is known, so it is asked from English', () => {
    expect(state.words.every((w) => needsWriting(state.progress[w.id]))).toBe(true);
    const asked = buildSession(state, SUNDAY, true, seeded()).filter((p) => state.progress[p.itemId]);
    expect(asked.length).toBeGreaterThan(10);
    expect(asked.every((p) => p.mode === 'fromEnglish')).toBe(true);
    // A round of reading stays one.
    expect(buildModeSession(state, 'toPinyin', SUNDAY, seeded()).every((p) => p.mode === 'toPinyin')).toBe(true);
  });
  it('is free again after that', () => expect(needsWriting({ ...state.progress[id(state, 0)]!, recalled: true })).toBe(false));
});

describe('the meters', () => {
  it('count the words that were written from memory, and keep the others apart', () => {
    const state = known(10);
    for (const i of [0, 1, 2]) delete state.progress[id(state, i)]!.recalled;
    state.progress[id(state, 3)]!.box = 2;
    expect(sureWords(state)).toHaveLength(6);
    expect(unprovenWords(state)).toHaveLength(3);
    expect([0, 49, 50, 151, 9999].map(nextMark)).toEqual([50, 50, 100, 200, 9999]);
  });
  it('compare with the end of last week, once there is one', () => {
    const state = known(10);
    expect(gainThisWeek(state, SUNDAY)).toBeNull();
    state.days['2026-12-26'] = { answered: 0, correct: 0, known: 7 };
    state.days['2026-12-29'] = { answered: 0, correct: 0, known: 9 };
    expect(gainThisWeek(state, SUNDAY)).toBe(3);
    expect(gainThisWeek(state, addDays(SUNDAY, 1))).toBe(1);
  });
  it('grow with every part of fluency, and are never full from one alone', () => {
    const state = known(0);
    const start = fluency(state);
    expect(start.stage).toBe(0);
    expect(start.parts.reduce((n, p) => n + p.weight, 0)).toBeCloseTo(1);
    // 30 hours from before the app, of 250.
    expect(start.share).toBeCloseTo(0.4 * 0.12);
    const words = known(600);
    expect(fluency(words)).toMatchObject({ stage: 0 });
    expect(fluency(words).share).toBeCloseTo(0.4 + 0.4 * 0.12);
    words.days[SUNDAY] = { answered: 0, correct: 0, minutes: 220 * 60 };
    const next = fluency(words);
    expect(next).toMatchObject({ stage: 1 });
    expect(next.parts.reduce((n, p) => n + p.weight, 0)).toBe(1);
    expect(next.share).toBeCloseTo(0.5 * (100 / 1500));
  });
});

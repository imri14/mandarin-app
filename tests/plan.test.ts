import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates';
import { DIALOGUES, dialogueToday, dialoguesOf, goalDone, goalMinutes, goalsFor, monthTargets, newMilestones, nextStep, weekTargets, wordsToCheck } from '../src/lib/goals';
import {
  addOldMinutes, addUnitWords, dayCounts, dayNumber, daysDone, finishPart, monthDays, moveOn, newPlan, phase, UNITS, unitOf, unitWords, weekIsOver,
} from '../src/lib/plan';
import { newWords, updateProgress } from '../src/lib/scheduler';
import { emptyState, parseState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { deleteWord, seedStarterWords } from '../src/lib/words';
import { NOW, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const at = (day: string) => new Date(`${day}T09:00:00`);
/** The app as it is on a day, with every word from before the plan checked and known. */
function on(day: string): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  addUnitWords(state, day, at(day));
  for (const w of wordsToCheck(state, day)) state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: TODAY, skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
  return state;
}
const learn = (state: State, day: string) => {
  const words = newWords(state, day);
  for (const w of words) state.progress[w.id] = updateProgress(state.progress[w.id], 'correct', { meaning: true }, null, day);
  return words;
};

describe('the month', () => {
  it('starts on Monday 28 December for whoever opens the app before 4 January, and later at once', () => {
    expect(newPlan(TODAY)).toMatchObject({ start: MONDAY, since: MONDAY, unit: 0, month: 1, minutes: 60 });
    expect(newPlan('2027-01-03').start).toBe(MONDAY);
    expect(newPlan('2027-02-10')).toMatchObject({ start: '2027-02-10', since: '2027-02-08' });
  });
  it('has a warm-up, 31 days and an end on 28 January', () => {
    const plan = newPlan(TODAY);
    expect(['2026-12-27', MONDAY, '2027-01-27', '2027-01-28'].map((d) => phase(plan, d))).toEqual(['warmup', 'month', 'month', 'over']);
    expect([MONDAY, '2027-01-27'].map((d) => dayNumber(plan, d))).toEqual([1, 31]);
  });
  it('counts a day from 15 minutes, and a day from before the plan from ten answers', () => {
    expect(dayCounts({ answered: 40, correct: 40, minutes: 10, done: { session: 1 } })).toBe(false);
    expect(dayCounts({ answered: 0, correct: 0, minutes: 15, done: { dialogue: 1 } })).toBe(true);
    expect(dayCounts(undefined)).toBe(false);
    const state = emptyState();
    state.days = { a: { answered: 10, correct: 0 }, b: { answered: 9, correct: 9 }, c: { answered: 50, correct: 40, minutes: 5 } };
    addOldMinutes(state);
    expect(Object.values(state.days).map(dayCounts)).toEqual([true, false, false]);
  });
  it('shows each day of the month', () => {
    const state = on('2026-12-31');
    finishPart(state, 'lesson', MONDAY);
    finishPart(state, 'session', MONDAY);
    finishPart(state, 'dialogue', '2026-12-29');
    state.days['2026-12-30'] = { answered: 0, correct: 0, saved: true };
    expect(monthDays(state, '2026-12-31').slice(0, 5).map((d) => d.state)).toEqual(['full', 'done', 'saved', 'today', 'later']);
    expect(daysDone(state, '2026-12-31')).toBe(2);
    expect(monthDays(state, '2027-01-02').slice(3, 6).map((d) => d.state)).toEqual(['missed', 'missed', 'today']);
  });
  it('takes a finished part back when it was ticked by mistake', () => {
    const state = on(MONDAY);
    finishPart(state, 'lesson', MONDAY);
    finishPart(state, 'lesson', MONDAY, -1);
    expect(state.days[MONDAY]).toMatchObject({ minutes: 0, done: { lesson: 0 } });
  });
});

describe('the words of the weeks', () => {
  it('waits for the first day, and adds each word once', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    const before = state.words.length;
    addUnitWords(state, '2026-12-27', at('2026-12-27'));
    expect(state.words).toHaveLength(before);
    addUnitWords(state, MONDAY, at(MONDAY));
    const added = state.words.length;
    expect(added).toBeGreaterThan(before);
    addUnitWords(state, MONDAY, at(MONDAY));
    expect(state.words).toHaveLength(added);
    expect(unitWords(state, UNITS[0]!)).toHaveLength(25);
  });
  it('does not bring back a deleted word', () => {
    const state = on(MONDAY);
    const word = state.words.find((w) => w.hanzi === '知道')!;
    deleteWord(state, word.id);
    addUnitWords(state, MONDAY, at(MONDAY));
    expect(state.words.some((w) => w.hanzi === '知道')).toBe(false);
  });
  it('teaches a week in five days, never more than eight words a day', () => {
    const state = on(MONDAY);
    let left = unitWords(state, UNITS[0]!).length;
    for (let i = 0; i < 5; i++) {
      const words = learn(state, addDays(MONDAY, i));
      expect(words.length).toBeLessThanOrEqual(8);
      left -= words.length;
    }
    expect(left).toBe(0);
  });
  it('stops new words above 100 waiting, until fewer than 60 are left', () => {
    const state = on(MONDAY);
    const old = state.words.filter((w) => state.progress[w.id]);
    old.slice(0, 101).forEach((w) => (state.progress[w.id]!.dueDate = MONDAY));
    expect(newWords(state, MONDAY)).toEqual([]);
    old.slice(0, 40).forEach((w) => (state.progress[w.id]!.dueDate = '2027-02-01'));
    expect(newWords(state, MONDAY)).toEqual([]);
    old.slice(40, 42).forEach((w) => (state.progress[w.id]!.dueDate = '2027-02-01'));
    expect(newWords(state, MONDAY).length).toBeGreaterThan(0);
  });
  it('moves on only when the learner says so', () => {
    const state = on(MONDAY);
    expect(weekIsOver(state.plan!, '2027-01-03')).toBe(false);
    expect(weekIsOver(state.plan!, '2027-01-05')).toBe(true);
    moveOn(state, 0, '2027-01-05', at('2027-01-05'));
    expect(weekIsOver(state.plan!, '2027-01-10')).toBe(false);
    expect(unitOf(state.plan!).lesson).toBe(5);
    moveOn(state, 1, '2027-01-11', at('2027-01-11'));
    expect(unitWords(state, unitOf(state.plan!)).length).toBeGreaterThan(20);
  });
  it('fits the whole plan: every unit brings its words, and nothing is lost on the way', () => {
    const state = on(MONDAY);
    UNITS.forEach((unit, i) => {
      moveOn(state, i, addDays(MONDAY, 7 * i), at(addDays(MONDAY, 7 * i)));
      expect(unitWords(state, unit).length).toBe((unit.words?.length ?? (unit.lesson ? 17 : 0)) + (unit.small?.length ?? 0));
    });
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });
});

describe('the goals of a day', () => {
  const titles = (state: State, day: string) => goalsFor(state, day, true).map((g) => g.title);
  const minutes = (state: State, day: string) => goalsFor(state, day, true).reduce((n, g) => n + goalMinutes(g), 0);
  const recorded = (state: State) => {
    finishPart(state, 'record', '2026-12-24');
    return state;
  };
  it('starts the warm-up with the word check', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    expect(titles(state, '2026-12-24')).toEqual(['Word check', 'Words you know', 'Numbers', 'Record yourself']);
    expect(nextStep(goalsFor(state, '2026-12-24', true))!.step.part).toBe('check');
    const checked = on('2026-12-24');
    expect(goalDone(goalsFor(checked, '2026-12-24', true)[0]!)).toBe(true);
    expect(nextStep(goalsFor(checked, '2026-12-24', true))!.step.part).toBe('known');
  });
  it('is an hour on a normal day, 30 or 15 minutes if the learner wants that, and 15 on Sunday', () => {
    const state = recorded(on(MONDAY));
    expect(titles(state, MONDAY)).toEqual(['Words', 'Listen and copy', 'Numbers', 'Talk', 'Write']);
    expect(minutes(state, MONDAY)).toBe(60);
    expect(minutes(state, '2027-01-03')).toBe(15);
    state.days[MONDAY] = { answered: 0, correct: 0, short: true };
    expect(minutes(state, MONDAY)).toBe(15);
    state.plan!.minutes = 30;
    expect(minutes(state, '2026-12-29')).toBe(30);
    state.plan!.minutes = 15;
    expect(minutes(state, '2026-12-29')).toBe(15);
  });
  it('goes through the parts in order until all are done', () => {
    const state = recorded(on(MONDAY));
    const parts: string[] = [];
    for (let next = nextStep(goalsFor(state, MONDAY, true)); next; next = nextStep(goalsFor(state, MONDAY, true))) {
      parts.push(next.step.part);
      finishPart(state, next.step.part, MONDAY);
    }
    expect(parts).toEqual(['session', 'listening', 'recall', 'dialogue', 'numbers', 'talk', 'talk', 'talk', 'write']);
    expect(state.days[MONDAY]!.minutes).toBe(60);
    expect(newMilestones(state, MONDAY)).toContain('An hour of Chinese in one day');
    expect(newMilestones(state, MONDAY)).toEqual([]);
  });
  it('puts the word check first when many words were never asked, but not for the words of this week', () => {
    const state = recorded(on(MONDAY));
    expect(nextStep(goalsFor(state, MONDAY, true))!.step.part).toBe('session');
    for (const w of state.words.slice(0, 30)) delete state.progress[w.id];
    expect(nextStep(goalsFor(state, MONDAY, true))!.step.part).toBe('check');
  });
  it('has targets for the week and the month', () => {
    const state = on(MONDAY);
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([0, 0, 0, 0]);
    learn(state, MONDAY);
    finishPart(state, 'session', MONDAY);
    finishPart(state, 'lesson', MONDAY);
    state.plan!.talks[0] = 3;
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([1, 5, 1, 1]);
    expect(monthTargets(state, MONDAY).map((t) => t.need)).toEqual([24, 220, 9, 1, 4]);
  });
});

describe('dialogues', () => {
  it('has one for every day until the month is over', () => {
    const state = on(MONDAY);
    for (let i = -4; i < 31; i++) {
      const day = addDays(MONDAY, i);
      state.plan!.unit = Math.max(0, Math.floor(i / 7));
      expect(dialogueToday(state, day)).toBeDefined();
    }
  });
  it('has some for every week with a lesson', () => {
    UNITS.filter((u) => u.kind === 'lesson').forEach((u) => expect({ title: u.title, some: dialoguesOf(u).length > 1 }).toEqual({ title: u.title, some: true }));
    expect(DIALOGUES.filter((d) => d.unit === 0).length).toBeGreaterThan(1);
  });
});

import { describe, expect, it } from 'vitest';
import { CONVERSATIONS, noteTurn } from '../src/lib/conversations';
import { addDays } from '../src/lib/dates';
import { beginDay, DIALOGUES, dialogueToday, dialoguesOf, monthTargets, newMilestones, nextStep, stepDone, stepMinutes, stepsFor, weekTargets, wordsToCheck } from '../src/lib/goals';
import {
  addOldMinutes, addUnitWords, dayCounts, dayNumber, daysDone, drillKinds, drillsToday, finishPart, monthDays, moveOn, newPlan, phase, UNITS, unitOf, unitWords, weekIsOver,
} from '../src/lib/plan';
import { daysToSave, newWords, updateProgress } from '../src/lib/scheduler';
import { HOMEWORK, partsOf } from '../src/lib/homework';
import { emptyState, parseState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { deleteWord, seedStarterWords } from '../src/lib/words';
import { NOW, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const at = (day: string) => new Date(`${day}T09:00:00`);
/** The app as it is on a day, with every word from before the plan checked and known, no weekly check, and all homework done. */
function on(day: string): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  state.plan.homework = Object.fromEntries(HOMEWORK.map((x) => [x.id, partsOf(x).map(() => TODAY)]));
  addUnitWords(state, day, at(day));
  for (const w of wordsToCheck(state, day)) state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: TODAY, checked: '2027-12-31', skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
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
    finishPart(state, 'dialogue', '2026-12-29', 2);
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
    expect(unitWords(state, UNITS[0]!)).toHaveLength(32);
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
  it('goes on by itself once most of the words of a week are learned, and else takes one more week', () => {
    const state = on(MONDAY);
    const later = (day: string) => beginDay(state, day, at(day));
    later('2027-01-03');
    expect(state.plan).toMatchObject({ unit: 0, since: MONDAY });
    later('2027-01-04');
    expect(state.plan).toMatchObject({ unit: 0, since: '2027-01-04', again: true });
    expect(stepsFor(state, '2027-01-04', true).find((s) => s.part === 'session')!.what).toContain('One more week of Lesson 5');
    for (let i = 0; i < 5; i++) learn(state, addDays('2027-01-04', i));
    later('2027-01-12');
    expect(state.plan).toMatchObject({ unit: 1, since: '2027-01-11' });
    expect(state.plan!.again).toBeUndefined();
  });
  it('makes missed days rest days, as long as there are some left', () => {
    const state = on(MONDAY);
    beginDay(state, '2026-12-30', at('2026-12-30'));
    expect(state.days[MONDAY]!.saved && state.days['2026-12-29']!.saved).toBe(true);
    expect(state.days['2026-12-30']?.saved).toBeUndefined();
  });
  it('counts a week from its Monday', () => {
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
      // Lesson 5 is a starter lesson, and four of its words wait.
      const own = unit.lesson === 5 ? 14 : (unit.words?.length ?? 0);
      expect(unitWords(state, unit).length).toBe(own + (unit.small?.length ?? 0) + (unit.phrases?.length ?? 0));
    });
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });
});

describe('the steps of a day', () => {
  const steps = (state: State, day: string) => stepsFor(state, day, true);
  const titles = (state: State, day: string) => steps(state, day).map((s) => s.title);
  const minutes = (state: State, day: string) => steps(state, day).reduce((n, s) => n + stepMinutes(s), 0);
  const next = (state: State, day: string) => nextStep(steps(state, day))?.part;
  /** Knows enough words to speak, and has made the first recording. */
  const recorded = (state: State) => {
    state.plan!.speaks = true;
    finishPart(state, 'record', '2026-12-24');
    return state;
  };
  it('starts the warm-up with the word check, a round of it each day until every word is checked', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    expect(titles(state, '2026-12-24')).toEqual(['Word check', 'Words you know', 'Weak words', 'Homework', 'Sentences']);
    expect(next(state, '2026-12-24')).toBe('check');
    finishPart(state, 'check', '2026-12-24');
    expect(next(state, '2026-12-24')).toBe('known');
    expect(next(state, '2026-12-25')).toBe('check');
    expect(titles(on('2026-12-24'), '2026-12-24')).toEqual(['Words you know', 'Weak words', 'Numbers', 'Sentences']);
  });
  it('is an hour on a normal day, half an hour or only words if the learner wants that, and only words on Sunday', () => {
    const state = recorded(on(MONDAY));
    expect(titles(state, MONDAY)).toEqual(['New words', 'Weak words', 'Tones and listening', 'Numbers', 'Today’s words again', 'Sentences', 'Dialogue', 'Conversation']);
    expect(minutes(state, MONDAY)).toBe(60);
    const words = steps(state, MONDAY).filter((s) => ['session', 'weak', 'listening', 'recall'].includes(s.part));
    expect(words.reduce((n, s) => n + stepMinutes(s), 0)).toBe(35);
    expect(titles(state, '2027-01-03')).toEqual(['New words', 'Weak words']);
    expect(minutes(state, '2027-01-03')).toBe(20);
    state.plan!.minutes = 30;
    expect(minutes(state, '2026-12-29')).toBe(30);
    state.plan!.minutes = 15;
    expect(minutes(state, '2026-12-29')).toBe(20);
  });
  it('reads characters on Friday, and talks alone on Saturday', () => {
    const state = recorded(on(MONDAY));
    expect(titles(state, '2027-01-01')).toContain('Read the characters');
    expect(steps(state, '2027-01-02').at(-1)).toMatchObject({ part: 'talk', need: 3 });
    expect(minutes(state, '2027-01-02')).toBe(60);
  });
  it('goes through the steps in order until all are done', () => {
    const state = recorded(on(MONDAY));
    const parts: string[] = [];
    for (let part = next(state, MONDAY); part; part = next(state, MONDAY)) {
      parts.push(part);
      finishPart(state, part, MONDAY);
    }
    expect(parts).toEqual(['session', 'weak', 'listening', 'numbers', 'recall', 'write', 'dialogue', 'talk']);
    expect(steps(state, MONDAY).every(stepDone)).toBe(true);
    expect(state.days[MONDAY]!.minutes).toBe(60);
    expect(newMilestones(state, MONDAY)).toContain('Your first full day');
    expect(newMilestones(state, MONDAY)).toEqual([]);
  });
  it('keeps the steps in place while they are done, also after new words became old ones', () => {
    const state = recorded(on(MONDAY));
    const before = titles(state, MONDAY);
    state.days[MONDAY] = { answered: 0, correct: 0, taught: 7 };
    learn(state, MONDAY);
    finishPart(state, 'session', MONDAY);
    expect(titles(state, MONDAY)).toEqual(before);
  });
  it('lists the lesson last, and does not wait for it', () => {
    const state = recorded(on(MONDAY));
    state.plan!.lessonDays = [1];
    expect(titles(state, MONDAY).at(-1)).toBe('Lesson with your tutor');
    for (const { part, need } of steps(state, MONDAY)) if (part !== 'lesson') finishPart(state, part, MONDAY, need);
    expect(next(state, MONDAY)).toBeUndefined();
  });
  it('puts the word check first when many words were never asked, but not for the words of this week', () => {
    const state = recorded(on(MONDAY));
    expect(next(state, MONDAY)).toBe('session');
    for (const w of state.words.slice(0, 30)) delete state.progress[w.id];
    expect(next(state, MONDAY)).toBe('check');
  });
  it('says how much of the word check is left', () => {
    const state = recorded(on(MONDAY));
    for (const w of state.words.slice(0, 60)) delete state.progress[w.id];
    const check = () => steps(state, MONDAY).find((s) => s.part === 'check')!.what;
    const left = wordsToCheck(state, MONDAY).length;
    expect(check()).toBe(`40 of ${left} words, one tap each`);
    finishPart(state, 'check', MONDAY);
    expect(check()).toBe(`${left} words left for the next days`);
  });
  it('practises short numbers until the first week begins, and then those of the week', () => {
    const { plan } = on(MONDAY);
    expect(drillsToday(plan, '2026-12-27').map((k) => k.id)).toEqual(['n99', 'n999', 'hour', 'weekday', 'monthDay']);
    expect(drillsToday(plan, MONDAY)).toEqual(drillKinds(UNITS[0]!));
  });
  it('misses no day before the first one', () => {
    const state = on('2026-12-26');
    finishPart(state, 'known', '2026-12-26', 2);
    expect(daysToSave(state, MONDAY)).toEqual([]);
    expect(daysToSave(state, '2026-12-29')).toEqual([MONDAY]);
  });
  it('has targets for the week and the month', () => {
    const state = on(MONDAY);
    expect(weekTargets(state, MONDAY).map((t) => t.title)).toEqual(['New words', 'Lessons']);
    expect(monthTargets(state, MONDAY).map((t) => t.need)).toEqual([24, 200, 9, 4]);
    state.plan!.speaks = true;
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([0, 0, 0]);
    learn(state, MONDAY);
    finishPart(state, 'session', MONDAY);
    finishPart(state, 'lesson', MONDAY);
    noteTurn(state, CONVERSATIONS[1]!, 4, 2, MONDAY);
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([7, 1, 1]);
    expect(weekTargets(state, MONDAY).at(-1)!.need).toBe(CONVERSATIONS[1]!.turns.length);
    expect(monthTargets(state, MONDAY).map((t) => t.need)).toEqual([24, 4, 200, 9, 4, 1]);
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

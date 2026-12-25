import { describe, expect, it } from 'vitest';
import { CONVERSATIONS, noteTurn } from '../src/lib/conversations';
import { addDays } from '../src/lib/dates';
import { beginDay, DIALOGUES, dialogueToday, dialoguesOf, monthTargets, newMilestones, nextStep, stepDone, stepMinutes, stepsFor, weekTargets } from '../src/lib/goals';
import {
  addOldMinutes, addUnitWords, dayCounts, dayNumber, daysDone, drillKinds, drillsToday, finishPart, monthDays, moveOn, newPlan, phase, UNITS, unitOf, unitWords, weekIsOver, wordsToCheck,
} from '../src/lib/plan';
import { daysToSave, newWords, updateProgress } from '../src/lib/scheduler';
import { HOMEWORK, partsOf } from '../src/lib/homework';
import { emptyState, parseState } from '../src/lib/store';
import type { State, Word } from '../src/lib/types';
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
  addUnitWords(state, at(day));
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
  it('are there before the first day, and are added once', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    const before = state.words.length;
    addUnitWords(state, at(TODAY));
    const added = state.words.length;
    expect(added).toBeGreaterThan(before);
    addUnitWords(state, at(MONDAY));
    expect(state.words).toHaveLength(added);
    expect(unitWords(state, UNITS[0]!)).toHaveLength(32);
  });
  it('does not bring back a deleted word', () => {
    const state = on(MONDAY);
    const word = state.words.find((w) => w.hanzi === '知道')!;
    deleteWord(state, word.id);
    addUnitWords(state, at(MONDAY));
    expect(state.words.some((w) => w.hanzi === '知道')).toBe(false);
  });
  it('come fifteen a day, those of the week first, and those of the next weeks after them', () => {
    const state = on(MONDAY);
    const week = unitWords(state, UNITS[0]!);
    const met: Word[] = [];
    for (let i = 0; i < 6; i++) {
      const day = addDays(MONDAY, i);
      addUnitWords(state, at(day));
      const words = learn(state, day);
      expect(words).toHaveLength(15);
      met.push(...words);
      // Reviews would leave less room.
      for (const w of words) state.progress[w.id]!.dueDate = '2027-02-01';
    }
    expect(week.filter((w) => !met.slice(0, 45).includes(w))).toEqual([]);
    expect(met.filter((w) => !week.includes(w)).length).toBeGreaterThan(50);
    expect(state.plan!.unit).toBe(0);
  });
  it('begin during the warm-up, but not with those that the word check still asks', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    addUnitWords(state, at(TODAY));
    const unchecked = wordsToCheck(state, TODAY);
    expect(unchecked).toHaveLength(state.words.filter((w) => !w.later && w.lessonIds.every((id) => !['Everyday words', 'Useful phrases'].includes(state.lessons.find((l) => l.id === id)!.name))).length);
    const words = newWords(state, TODAY);
    expect(words).toHaveLength(15);
    expect(words.filter((w) => unchecked.includes(w))).toEqual([]);
    // Missed in the check, so it is taught before the words of the plan.
    const missed = unchecked[7]!;
    state.progress[missed.id] = updateProgress(undefined, 'wrong', { meaning: false }, null, TODAY);
    expect(newWords(state, TODAY)[0]).toBe(missed);
  });
  it('come a day after the other new words of their sentence', () => {
    const state = on(MONDAY);
    // 我很好，你呢？
    for (const w of state.words.filter((w) => ['我', '很', '呢'].includes(w.hanzi))) delete state.progress[w.id]!.skills.meaning;
    const first = learn(state, MONDAY).map((w) => w.hanzi);
    expect(first).toEqual(expect.arrayContaining(['很', '呢']));
    expect(first).not.toContain('我');
    expect(newWords(state, addDays(MONDAY, 1)).map((w) => w.hanzi)).toContain('我');
  });
  it('are all taught in the end, whatever their sentences are made of', () => {
    const state = on(MONDAY);
    state.progress = {};
    for (let i = 0; i < 80; i++) {
      addUnitWords(state, at(MONDAY));
      for (const w of newWords(state, MONDAY, 15)) state.progress[w.id] = { box: 5, dueDate: '2027-12-01', lastSeen: MONDAY, skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
      for (const w of wordsToCheck(state, MONDAY).slice(0, 5)) state.progress[w.id] ??= { box: 5, dueDate: '2027-12-01', lastSeen: MONDAY, skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
    }
    expect(state.words.filter((w) => !w.later && !state.progress[w.id])).toEqual([]);
    expect(state.words.filter((w) => !w.later).length).toBeGreaterThan(550);
    // It plays 80 days, which takes GitHub longer than the usual five seconds.
  }, 30_000);
  it('are fewer the more words wait for review', () => {
    const state = on(MONDAY);
    const old = state.words.filter((w) => state.progress[w.id]);
    const room = (due: number) => {
      old.forEach((w, i) => (state.progress[w.id]!.dueDate = i < due ? MONDAY : '2027-02-01'));
      return newWords(state, MONDAY).length;
    };
    expect([0, 59, 60, 90, 119, 120].map(room)).toEqual([15, 15, 10, 5, 5, 0]);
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
    addUnitWords(state, at(TODAY));
    expect(titles(state, '2026-12-24')).toEqual(['Word check', 'New words', 'Words you know', 'Weak words', 'Homework', 'Sentences']);
    expect(next(state, '2026-12-24')).toBe('check');
    finishPart(state, 'check', '2026-12-24');
    expect(next(state, '2026-12-24')).toBe('session');
    expect(next(state, '2026-12-25')).toBe('check');
    expect(titles(on('2026-12-24'), '2026-12-24')).toEqual(['New words', 'Words you know', 'Weak words', 'Numbers', 'Sentences']);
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
  it('gives the time of speaking to words until speaking begins, and listens to a dialogue once a week', () => {
    const state = on(MONDAY);
    expect(titles(state, MONDAY)).toEqual(['New words', 'Weak words', 'Tones and listening', 'Numbers', 'Today’s words again', 'Sentences']);
    expect(steps(state, MONDAY)[0]).toMatchObject({ part: 'session', need: 2 });
    for (let i = 0; i < 6; i++) {
      expect(minutes(state, addDays(MONDAY, i))).toBe(60);
      expect(titles(state, addDays(MONDAY, i)).includes('Dialogue')).toBe(i === 5);
    }
    expect(minutes(state, '2027-01-03')).toBe(20);
    state.plan!.minutes = 30;
    expect(minutes(state, MONDAY)).toBe(30);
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
    for (const w of state.words.slice(0, 110)) delete state.progress[w.id];
    const check = () => steps(state, MONDAY).find((s) => s.part === 'check')!.what;
    const left = wordsToCheck(state, MONDAY).length;
    expect(check()).toBe(`75 of ${left} words, one tap each`);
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
    expect(monthTargets(state, MONDAY).map((t) => t.need)).toEqual([24, 250, 9, 4]);
    state.plan!.speaks = true;
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([0, 0, 0]);
    state.days[MONDAY] = { answered: 0, correct: 0, taught: 7 };
    finishPart(state, 'session', MONDAY);
    finishPart(state, 'lesson', MONDAY);
    noteTurn(state, CONVERSATIONS[1]!, 4, 2, MONDAY);
    expect(weekTargets(state, MONDAY).map((t) => t.have)).toEqual([7, 1, 1]);
    expect(weekTargets(state, MONDAY).at(-1)!.need).toBe(CONVERSATIONS[1]!.turns.length);
    expect(monthTargets(state, MONDAY).map((t) => t.need)).toEqual([24, 4, 250, 9, 4, 1]);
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

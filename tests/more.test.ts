import { describe, expect, it } from 'vitest';
import { backToSteps, inOrder, nextStep, putOff, stepsFor } from '../src/lib/goals';
import { finishHomeworkPart, HOMEWORK, homeworkToday, nextPart, partsOf } from '../src/lib/homework';
import { moreToday, noteMore } from '../src/lib/more';
import { dayRecord, finishPart, newPlan } from '../src/lib/plan';
import { updateProgress } from '../src/lib/scheduler';
import { parseState } from '../src/lib/store';
import type { Part, State } from '../src/lib/types';
import { stateWith, TODAY } from './helpers';

const MONDAY = '2026-12-28';
/** Every word is known well, except the last `fresh` ones. */
function known(fresh = 0): State {
  const state = stateWith(Array.from({ length: 20 }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
  state.plan = { ...newPlan(TODAY), speaks: true };
  state.plan.homework = Object.fromEntries(HOMEWORK.map((x) => [x.id, partsOf(x).map(() => TODAY)]));
  finishPart(state, 'record', '2026-12-24');
  for (const w of state.words.slice(0, 20 - fresh)) {
    state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: TODAY, recalled: true, checked: '2027-12-31', skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
  }
  return state;
}

describe('the order of a day', () => {
  const steps = (state: State) => inOrder(stepsFor(state, MONDAY, true), state.days[MONDAY]?.later);
  const parts = (state: State) => steps(state).map((s) => s.part);
  const PLANNED: Part[] = ['session', 'weak', 'listening', 'numbers', 'recall', 'write', 'dialogue', 'talk'];
  it('is the planned one until something is put off', () => {
    const state = known();
    expect(parts(state)).toEqual(PLANNED);
    putOff(state, 'session', MONDAY);
    expect(parts(state)).toEqual([...PLANNED.slice(1), 'session']);
    expect(nextStep(steps(state))!.part).toBe('weak');
    putOff(state, 'weak', MONDAY);
    expect(parts(state)).toEqual([...PLANNED.slice(2), 'session', 'weak']);
  });
  it('brings back what waited longest when everything was put off', () => {
    const state = known();
    for (const part of PLANNED) putOff(state, part, MONDAY);
    expect(nextStep(steps(state))!.part).toBe('session');
    putOff(state, 'session', MONDAY);
    expect(nextStep(steps(state))!.part).toBe('weak');
    expect(state.days[MONDAY]!.later).toHaveLength(PLANNED.length);
  });
  it('keeps the lesson last, and gives a step that is done its place again', () => {
    const state = known();
    state.plan!.lessonDays = [1];
    putOff(state, 'session', MONDAY);
    expect(parts(state)).toEqual([...PLANNED.slice(1), 'session', 'lesson']);
    finishPart(state, 'session', MONDAY);
    expect(parts(state)).toEqual([...PLANNED, 'lesson']);
  });
  it('is the planned one again on the next day', () => {
    const state = known();
    putOff(state, 'session', '2026-12-27');
    expect(parts(state)).toEqual(PLANNED);
  });
  it('can be done from the end', () => {
    const state = known();
    for (const part of [...PLANNED].reverse()) {
      expect(nextStep(steps(state))!.part).toBe('session');
      finishPart(state, part, MONDAY);
    }
    expect(nextStep(steps(state))).toBeNull();
  });
});

describe('what to do with more time', () => {
  const more = (state: State) => moreToday(state, TODAY, true);
  it('checks words that were never asked first', () => {
    expect(more(known(3))).toMatchObject({ part: 'check', why: '3 words are not checked yet', minutes: 1 });
  });
  it('names the words that wait, and then the weak ones', () => {
    const state = known();
    for (const w of state.words.slice(0, 6)) state.progress[w.id]!.dueDate = TODAY;
    const { id } = state.words[0]!;
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { tone: false }, { date: TODAY, mode: 'toPinyin', skill: 'tone', typed: 'x' }, TODAY);
    expect(more(state)).toMatchObject({ part: 'session', title: 'Review words' });
    noteMore(state, 'session', TODAY);
    expect(more(state)).toMatchObject({ part: 'weak', why: 'A word you got wrong lately' });
  });
  it('always has something, and not the same thing twice in a row', () => {
    const state = known();
    const names: Part[] = [];
    for (let i = 0; i < 4; i++) {
      names.push(more(state).part);
      noteMore(state, names.at(-1)!, TODAY);
    }
    expect(names).toEqual(['recall', 'dialogue', 'recall', 'dialogue']);
  });
  it('is a dialogue for a learner without any words', () => {
    const state = known();
    state.words = [];
    expect(more(state).part).toBe('dialogue');
  });
  it('suggests writing by hand only where a photo can be taken', () => {
    const state = known();
    const all = (photo: boolean) => {
      const seen = new Set<Part>();
      for (let i = 0; i < 12; i++) {
        const { part } = moreToday(state, MONDAY, true, photo);
        seen.add(part);
        noteMore(state, part, MONDAY);
      }
      return seen;
    };
    expect(all(false)).not.toContain('paper');
    expect(all(true)).toContain('paper');
  });
});

describe('when nothing that is left can be done now', () => {
  const FRIDAY = '2027-01-01';
  /** A day with a page to write, as after some days with the app. */
  function begun(): State {
    const state = known();
    state.plan!.homework = {};
    return state;
  }
  const steps = (state: State, day: string) => inOrder(stepsFor(state, day, true, true), state.days[day]?.later);
  const next = (state: State, day: string) => nextStep(steps(state, day), undefined, state.days[day])?.part;
  const finishOthers = (state: State, day: string, left: Part[]) => {
    for (const s of steps(state, day)) if (!left.includes(s.part)) finishPart(state, s.part, day, s.need);
  };
  it('names other practice once every step that is left was put off, and brings the steps back', () => {
    const state = begun();
    finishOthers(state, MONDAY, ['numbers', 'write', 'paper', 'homework']);
    const left = steps(state, MONDAY).filter((s) => s.have < s.need).map((s) => s.part);
    expect(left.length).toBeGreaterThan(1);
    for (const part of left) {
      expect(next(state, MONDAY)).toBe(part);
      putOff(state, part, MONDAY);
    }
    expect(next(state, MONDAY)).toBeUndefined();
    expect(left).not.toContain(moreToday(state, MONDAY, true, true, left).part);
    backToSteps(state, MONDAY);
    expect(next(state, MONDAY)).toBe(left[0]);
  });
  it('goes on with the homework that needs no paper', () => {
    const state = begun();
    const homework = homeworkToday(state, MONDAY)!;
    dayRecord(state, MONDAY).noPaper = true;
    expect(nextPart(state, homework, MONDAY)).toBe('questions');
    // Only this day is without paper.
    expect(nextPart(state, homework, '2026-12-29')).toBe('copy');
    expect(steps(state, MONDAY).find((s) => s.part === 'homework')!.paper).toBeUndefined();
    for (const part of ['questions', 'read', 'talk']) {
      expect(nextPart(state, homework, MONDAY)).toBe(part);
      finishHomeworkPart(state, homework, MONDAY);
    }
    expect(nextPart(state, homework, MONDAY)).toBe('copy');
    finishOthers(state, MONDAY, ['homework', 'paper']);
    expect(steps(state, MONDAY).find((s) => s.part === 'homework')!.paper).toBe(true);
    expect(next(state, MONDAY)).toBeUndefined();
    expect(moreToday(state, MONDAY, true, true, ['homework', 'paper']).part).not.toBe('paper');
    // The next day it is there again, and it is all that is left.
    expect(nextPart(state, homework, '2026-12-29')).toBe('copy');
    finishHomeworkPart(state, homework, '2026-12-29');
    expect(nextPart(state, homework, '2026-12-29')).toBeUndefined();
    expect(state.plan!.homeworkParts).toEqual({ [homework.id]: ['questions', 'read', 'talk', 'copy'] });
    expect(parseState(JSON.stringify(state)).plan).toEqual(state.plan);
  });
  it('knows the parts of homework that was begun before they could be in any order', () => {
    const state = begun();
    const homework = homeworkToday(state, MONDAY)!;
    state.plan!.homework = { [homework.id]: [TODAY] };
    dayRecord(state, MONDAY).noPaper = true;
    expect(nextPart(state, homework, MONDAY)).toBe('questions');
    finishHomeworkPart(state, homework, MONDAY);
    expect(nextPart(state, homework)).toBe('read');
  });
  it('keeps the page for later without paper', () => {
    const state = known();
    expect(steps(state, FRIDAY).map((s) => s.part)).toContain('paper');
    finishOthers(state, FRIDAY, ['paper']);
    expect(next(state, FRIDAY)).toBe('paper');
    dayRecord(state, FRIDAY).noPaper = true;
    expect(next(state, FRIDAY)).toBeUndefined();
  });
});

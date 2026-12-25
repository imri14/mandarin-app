import { describe, expect, it } from 'vitest';
import { inOrder, nextStep, putOff, stepsFor } from '../src/lib/goals';
import { HOMEWORK, partsOf } from '../src/lib/homework';
import { moreToday, noteMore } from '../src/lib/more';
import { finishPart, newPlan } from '../src/lib/plan';
import { updateProgress } from '../src/lib/scheduler';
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

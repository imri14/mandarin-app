import { afterEach, describe, expect, it, vi } from 'vitest';
import { backToSteps, inOrder, nextStep, putOff, stepsFor } from '../src/lib/goals';
import { finishHomeworkPart, HOMEWORK, homeworkToday, nextPart, partsOf } from '../src/lib/homework';
import { moreToday, noteMore } from '../src/lib/more';
import { chooseScreen } from '../src/lib/paper';
import { SOUND_LESSONS } from '../src/lib/phonics';
import { finishPart, newPlan } from '../src/lib/plan';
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
  state.plan.sounds = Object.fromEntries(SOUND_LESSONS.map((l) => [l.id, { day: '2026-12-01', tries: 1, done: true }]));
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
  /** Does what is named, so many times. */
  const names = (state: State, times: number, day = TODAY, writes = false): Part[] =>
    Array.from({ length: times }, () => {
      const { part } = moreToday(state, day, true, writes);
      noteMore(state, part, day);
      finishPart(state, part, day);
      return part;
    });
  it('checks words that were never asked first', () => {
    const state = known(3);
    expect(more(state)).toMatchObject({ part: 'check', why: '3 words are not checked yet', minutes: 1 });
    noteMore(state, 'check', TODAY);
    expect(more(state).part).toBe('free');
  });
  it('names what went wrong, and after three rounds the words that wait', () => {
    const state = known();
    for (const w of state.words.slice(0, 6)) state.progress[w.id]!.dueDate = TODAY;
    const { id } = state.words[0]!;
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { tone: false }, { date: TODAY, mode: 'toPinyin', skill: 'tone', typed: 'x' }, TODAY);
    expect(more(state)).toMatchObject({ part: 'free', why: '1 word you got wrong lately and 5 to keep fresh, then sentences' });
    names(state, 3);
    expect(more(state)).toMatchObject({ part: 'session', title: 'Review words' });
  });
  it('never ends, and has something else after every three rounds', () => {
    const state = known();
    const free: Part[] = ['free', 'free', 'free'];
    expect(names(state, 16)).toEqual([...free, 'recall', ...free, 'dialogue', ...free, 'recall', ...free, 'dialogue']);
  });
  it('is a dialogue for a learner without any words', () => {
    const state = known();
    state.words = [];
    expect(more(state).part).toBe('dialogue');
  });
  it('suggests writing by hand', () => {
    const state = known();
    expect(names(state, 12, MONDAY, true)).toContain('paper');
  });
});

describe('when nothing that is left can be done now', () => {
  afterEach(() => vi.unstubAllGlobals());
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
  it('knows the parts of homework that were done in another order, on a day without paper', () => {
    const state = begun();
    const homework = homeworkToday(state, MONDAY)!;
    state.plan!.homework = { [homework.id]: [TODAY, TODAY] };
    state.plan!.homeworkParts = { [homework.id]: ['questions', 'read'] };
    expect(nextPart(state, homework)).toBe('copy');
    finishHomeworkPart(state, homework, MONDAY);
    expect(nextPart(state, homework)).toBe('talk');
    expect(parseState(JSON.stringify(state)).plan).toEqual(state.plan);
  });
  it('has something to write also without paper', () => {
    // A phone that can take a photo.
    vi.stubGlobal('document', {});
    vi.stubGlobal('location', { protocol: 'https:' });
    const state = begun();
    finishOthers(state, FRIDAY, ['paper']);
    const what = () => steps(state, FRIDAY).find((s) => s.part === 'paper')!.what;
    expect(what()).toBe('6 words on paper or on the screen');
    chooseScreen(state, FRIDAY, 'paper');
    expect(next(state, FRIDAY)).toBe('paper');
    expect(what()).toBe('6 words with your finger');
  });
});

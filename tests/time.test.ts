import { describe, expect, it } from 'vitest';
import { dayCounts, finishPart } from '../src/lib/plan';
import { emptyState, parseState } from '../src/lib/store';
import { addListening, addPractice, hoursSoFar, isRough, lastDays, LONG_PAUSE, PAUSE, sayTime, secondsOf, watch, weeksOfTime } from '../src/lib/time';

const TODAY = '2026-12-30';

/** A watch with a clock that is moved by hand, in seconds. */
function clocked() {
  let [time, sum] = [0, 0];
  const w = watch((s) => void (sum += s), () => time * 1000);
  return { ...w, wait: (s: number) => void (time += s), sum: () => sum };
}

describe('the watch', () => {
  it('counts the time between taps', () => {
    const w = clocked();
    w.start(PAUSE);
    for (const s of [5, 12, 30]) {
      w.wait(s);
      w.sign();
    }
    expect(w.sum()).toBe(47);
  });
  it('does not count a phone that lies on the table', () => {
    const w = clocked();
    w.start(PAUSE);
    w.wait(600);
    w.sign();
    expect(w.sum()).toBe(PAUSE);
  });
  it('waits longer where the learner writes or talks', () => {
    const w = clocked();
    w.start(LONG_PAUSE);
    w.wait(120);
    w.sign();
    expect(w.sum()).toBe(120);
  });
  it('counts nothing outside practice, and goes on afterwards', () => {
    const w = clocked();
    w.wait(20);
    w.sign();
    w.start(PAUSE);
    w.wait(10);
    w.stop();
    w.wait(20);
    w.sign();
    w.start(PAUSE);
    w.wait(3);
    w.stop();
    w.stop();
    expect(w.sum()).toBe(13);
  });
});

describe('the time of a day', () => {
  it('adds practice and listening', () => {
    const state = emptyState();
    addPractice(state, 600, TODAY);
    addPractice(state, 65, TODAY);
    addListening(state, 300, TODAY);
    expect(secondsOf(state.days[TODAY])).toBe(965);
    expect(isRough(state.days[TODAY])).toBe(false);
  });
  it('estimates days from before, without the lesson', () => {
    const state = emptyState();
    finishPart(state, 'numbers', TODAY);
    finishPart(state, 'lesson', TODAY);
    expect(secondsOf(state.days[TODAY])).toBe(5 * 60);
    expect(isRough(state.days[TODAY])).toBe(true);
    // The update comes in the middle of this day.
    addPractice(state, 0, TODAY);
    addPractice(state, 60, TODAY);
    finishPart(state, 'numbers', TODAY);
    expect(secondsOf(state.days[TODAY])).toBe(6 * 60);
    expect(isRough(state.days[TODAY])).toBe(true);
  });
  it('gives a flower for 15 real minutes, but not for listening alone', () => {
    const state = emptyState();
    addListening(state, 3600, TODAY);
    expect(dayCounts(state.days[TODAY])).toBe(false);
    addPractice(state, 899, TODAY);
    expect(dayCounts(state.days[TODAY])).toBe(false);
    addPractice(state, 1, TODAY);
    expect(dayCounts(state.days[TODAY])).toBe(true);
  });
  it('keeps the flower of a day that was done', () => {
    const state = emptyState();
    addPractice(state, 300, TODAY);
    for (let i = 0; i < 3; i++) finishPart(state, 'numbers', TODAY);
    expect(dayCounts(state.days[TODAY])).toBe(true);
  });
  it('counts lessons with the tutor as hours of Chinese', () => {
    const state = emptyState();
    addPractice(state, 0, TODAY);
    finishPart(state, 'lesson', TODAY);
    addPractice(state, 600, TODAY);
    expect(hoursSoFar(state)).toBe(31);
  });
  it('survives a backup', () => {
    const state = emptyState();
    addPractice(state, 61.5, TODAY);
    addListening(state, 5, TODAY);
    expect(parseState(JSON.stringify(state)).days).toEqual(state.days);
    expect(() => parseState(JSON.stringify({ ...state, days: { [TODAY]: { answered: 0, correct: 0, time: 'x' } } }))).toThrow();
  });
});

it('says a time', () => {
  expect([0, 59, 60, 2700, 3600, 3900].map(sayTime)).toEqual(['0 min', '0 min', '1 min', '45 min', '1 h', '1 h 5 min']);
});

it('puts days into weeks', () => {
  const state = emptyState();
  for (const [day, s] of [['2026-12-20', 600], ['2026-12-21', 1200], ['2026-12-27', 300], ['2026-12-29', 30], [TODAY, 60]] as const) addPractice(state, s, day);
  expect(weeksOfTime(state).map((w) => [w.monday, w.seconds, w.days.length])).toEqual([['2026-12-28', 60, 1], ['2026-12-21', 1500, 2], ['2026-12-14', 600, 1]]);
  expect(lastDays(state, TODAY).map((d) => d.seconds)).toEqual([0, 0, 0, 300, 0, 30, 60]);
});

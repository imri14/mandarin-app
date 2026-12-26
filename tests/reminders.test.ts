import { describe, expect, it } from 'vitest';
import { finishPart } from '../src/lib/plan';
import { DAYS_AHEAD, practised, reminderTime, remindersFrom, setReminder } from '../src/lib/reminders';
import { emptyState, parseState } from '../src/lib/store';
import { addListening, addPractice } from '../src/lib/time';

const TODAY = '2026-12-30';
const at = (hour: number, minute = 0) => new Date(2026, 11, 30, hour, minute);
const days = (list: { at: string }[]) => list.map((r) => r.at.slice(0, 10));

describe('the reminders', () => {
  it('come once a day at 19:00, for two weeks', () => {
    const list = remindersFrom(emptyState(), at(9));
    expect(list).toHaveLength(DAYS_AHEAD);
    expect(list[0]!.at).toBe('2026-12-30T19:00');
    expect(list[2]!.at).toBe('2027-01-01T19:00');
    expect(new Set(days(list)).size).toBe(DAYS_AHEAD);
  });
  it('leave out today after some practice, listening or a lesson', () => {
    for (const practise of [
      (s = emptyState()) => (addPractice(s, 60, TODAY), s),
      (s = emptyState()) => (addListening(s, 60, TODAY), s),
      (s = emptyState()) => (finishPart(s, 'lesson', TODAY), s),
    ]) expect(days(remindersFrom(practise(), at(9)))[0]).toBe('2026-12-31');
  });
  it('still come after a look at the app', () => {
    const state = emptyState();
    addPractice(state, 20, TODAY);
    expect(practised(state.days[TODAY])).toBe(false);
    expect(days(remindersFrom(state, at(9)))[0]).toBe(TODAY);
  });
  it('come when the lesson was ticked by mistake and taken back', () => {
    const state = emptyState();
    finishPart(state, 'lesson', TODAY);
    finishPart(state, 'lesson', TODAY, -1);
    expect(practised(state.days[TODAY])).toBe(false);
  });
  it('start tomorrow when the time has passed', () => {
    expect(days(remindersFrom(emptyState(), at(18, 59)))[0]).toBe(TODAY);
    expect(days(remindersFrom(emptyState(), at(19)))[0]).toBe('2026-12-31');
  });
  it('name the next step of today only', () => {
    const list = remindersFrom(emptyState(), at(9), { title: 'New words', minutes: 10 });
    expect(list[0]!.body).toBe('First today: New words, 10 min.');
    expect(list.slice(1).some((r) => r.body.includes('New words'))).toBe(false);
    expect(list.at(-1)!.body).toContain('last reminder');
  });
  it('have a time that can be changed, turned off and on', () => {
    const state = emptyState();
    setReminder(state, '08:30');
    expect(remindersFrom(state, at(9))[0]!.at).toBe('2026-12-31T08:30');
    // The empty field of the phone's clock changes nothing.
    setReminder(state, '');
    expect(reminderTime(state)).toBe('08:30');
    setReminder(state, null);
    expect(remindersFrom(state, at(9))).toEqual([]);
    expect(reminderTime(parseState(JSON.stringify(state)))).toBeNull();
    setReminder(state, '');
    expect(reminderTime(state)).toBe('19:00');
  });
  it('fall back to 19:00 when a backup has something else', () => {
    expect(reminderTime({ ...emptyState(), reminder: '25:99' })).toBe('19:00');
  });
});

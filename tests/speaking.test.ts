import { expect, it } from 'vitest';
import { beginDay, newMilestones, stepsFor } from '../src/lib/goals';
import { finishPart, newPlan, speaks } from '../src/lib/plan';
import { chooseSpeakFrom, SPEAK_FROM } from '../src/lib/speaking';
import { emptyState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { checkedProgress } from '../src/lib/wordCheck';
import { seedStarterWords } from '../src/lib/words';
import { NOW, seeded, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const SATURDAY = '2027-01-02';
/** This many words were written from memory, and all others were only tapped right. */
function phone(sure: number): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  while (state.words.length < 250) state.words.push({ ...state.words[0]!, id: `more-${state.words.length}` });
  state.words.forEach((w, i) => (state.progress[w.id] = { ...checkedProgress('known', TODAY, seeded()), ...(i < sure ? { recalled: true } : {}) }));
  return state;
}
const parts = (state: State, day: string) => stepsFor(state, day, true).map((s) => s.part);
const begin = (state: State, day: string) => beginDay(state, day, new Date(`${day}T09:00:00`));
const SPEAKING = ['talk', 'record'] as const;

it('waits with everything that is spoken, on every day of the week', () => {
  const state = phone(SPEAK_FROM - 1);
  for (const minutes of [60, 30, 15]) {
    state.plan!.minutes = minutes;
    for (const day of [TODAY, MONDAY, '2027-01-01', SATURDAY, '2027-01-03']) {
      begin(state, day);
      for (const part of SPEAKING) expect(parts(state, day)).not.toContain(part);
    }
  }
  state.plan!.minutes = 60;
  expect(parts(state, SATURDAY)).toContain('dialogue');
});

it('begins by itself on the next day once there are enough words, and stays', () => {
  const state = phone(SPEAK_FROM);
  expect(parts(state, MONDAY)).not.toContain('talk');
  begin(state, MONDAY);
  expect(parts(state, MONDAY)).toEqual(expect.arrayContaining([...SPEAKING]));
  expect(stepsFor(state, SATURDAY, true).find((s) => s.part === 'talk')!.need).toBe(3);
  expect(newMilestones(state, MONDAY)).toContain('You know enough words to start speaking');
  for (const w of state.words.slice(0, 50)) state.progress[w.id]!.box = 1;
  begin(state, SATURDAY);
  expect(speaks(state)).toBe(true);
});

it('begins right away or later if that is chosen', () => {
  const state = phone(20);
  chooseSpeakFrom(state, 0);
  expect(parts(state, MONDAY)).toContain('talk');
  expect(newMilestones(state, MONDAY)).not.toContain('You know enough words to start speaking');
  chooseSpeakFrom(state, 100);
  expect(parts(state, MONDAY)).not.toContain('talk');
});

it('keeps what was done today on the list', () => {
  const state = phone(20);
  finishPart(state, 'talk', MONDAY);
  expect(parts(state, MONDAY)).toContain('talk');
  expect(parts(state, '2026-12-29')).not.toContain('talk');
});

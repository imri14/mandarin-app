import { expect, it } from 'vitest';
import files from '../src/data/syllables.json';
import { addDays } from '../src/lib/dates';
import { buildMixups, difference, mixupProgressId, mixupsToday, soundAlike } from '../src/lib/mixups';
import { grade, makeQuestion, saidIn } from '../src/lib/questions';
import { updateProgress } from '../src/lib/scheduler';
import type { State } from '../src/lib/types';
import { syllables } from '../voices/syllables';
import { seeded, stateWith, TODAY } from './helpers';

const phone = () => stateWith('本 běn,measure word for books\n学生 xuésheng,student\n他 tā,he\n买 mǎi,to buy');
const type = (state: State, at: number, typed: string, day = TODAY) => {
  const { id } = state.words[at]!;
  const f = grade(state, makeQuestion(state, { mode: 'fromEnglish', itemId: id })!, typed);
  state.progress[id] = updateProgress(state.progress[id], f.outcome, f.skills, f.mistake ? { ...f.mistake, date: day, mode: 'fromEnglish', typed } : null, day);
};
const names = (state: State, day = TODAY) => mixupsToday(state, day).map((pair) => pair.join(' '));

it('has a file for every syllable in the list, and no other files', () => {
  const have = Object.keys(import.meta.glob('../public/audio/syllables/*'));
  expect(have.sort()).toEqual(files.map((name) => `../public/audio/syllables/${name}.mp3`).sort());
});

it('knows which sounds are easy to mix up', () => {
  for (const pair of ['ben3 ban3', 'sheng1 shang1', 'zhi1 chi1', 'xin1 xing1', 'nv3 nu3', 'mai3 mai4', 'shi4 si4']) expect([pair, soundAlike(...(pair.split(' ') as [string, string]))]).toEqual([pair, true]);
  for (const pair of ['ta1 he1', 'ben3 ban4', 'ben3 ben3', 'shui3 cha3']) expect([pair, soundAlike(...(pair.split(' ') as [string, string]))]).toEqual([pair, false]);
  // Everything that can come up is on the list of sounds to load.
  expect(syllables()).toEqual(expect.arrayContaining(['ben3', 'ban3', 'sheng1', 'shang1', 'mai3', 'mai4']));
});

it('says what to listen for', () => {
  expect(difference('ben3', 'ban3')).toBe('Listen to how it ends: en or an.');
  expect(difference('zhi1', 'chi1')).toBe('Listen to how it begins: zh or ch.');
  expect(difference('mai3', 'mai4')).toBe('Tone 3 and tone 4.');
});

// The files are there once the job on main has loaded them.
it.runIf(files.length)('finds the sounds behind the last slips', () => {
  const state = phone();
  type(state, 0, 'ban3');
  type(state, 1, 'xueshang');
  type(state, 2, 'he');
  type(state, 3, 'mai4');
  type(state, 3, 'mai4');
  // 他 typed as he is another word, not another sound. A syllable without a tone is said in tone 1.
  expect(names(state)).toEqual(['mai3 mai4', 'ben3 ban3', 'sheng1 shang1']);
  expect(names(state, addDays(TODAY, 15))).toEqual([]);
});

it.runIf(files.length)('takes slips in the tone questions, too', () => {
  const state = phone();
  const q = makeQuestion(state, { mode: 'tones', itemId: '买/mǎi' })!;
  const f = grade(state, q, 'mái');
  state.progress[q.progressId!] = updateProgress(undefined, 'wrong', f.skills, { ...f.mistake!, date: TODAY, mode: 'tones', typed: 'mái' }, TODAY);
  expect(names(state)).toEqual(['mai3 mai2']);
});

it.runIf(files.length)('leaves out a pair that is told apart, until it is mixed up again', () => {
  const state = phone();
  type(state, 0, 'ban3');
  const key = mixupProgressId(['ben3', 'ban3']);
  expect(key).toBe(mixupProgressId(['ban3', 'ben3']));
  // It is asked twice in a round, and a round counts as one day.
  for (const day of [TODAY, TODAY, addDays(TODAY, 1)]) {
    expect(names(state, day)).toEqual(['ben3 ban3']);
    state.progress[key] = updateProgress(state.progress[key], 'correct', { listening: true }, null, day);
  }
  expect(names(state, addDays(TODAY, 1))).toEqual([]);
  const later = addDays(TODAY, 2);
  type(state, 0, 'ban3', later);
  expect(names(state, later)).toEqual(['ben3 ban3']);
});

it('asks each pair twice, and says one of the two', () => {
  const picks = buildMixups([['ben3', 'ban3'], ['mai3', 'mai4']], seeded());
  expect(picks).toHaveLength(4);
  const state = phone();
  const q = makeQuestion(state, { mode: 'mixup', itemId: 'ben3/ban3' })!;
  expect(q).toMatchObject({ options: ['bǎn', 'běn'], sayFirst: 'běn' });
  expect(saidIn(state, { mode: 'mixup', itemId: 'ben3/ban3' })).toEqual(['běn', 'bǎn']);
  expect(grade(state, q, 'běn').outcome).toBe('correct');
  expect(grade(state, q, 'bǎn')).toMatchObject({ outcome: 'wrong', compare: 'běn, bǎn', yours: { say: 'bǎn' } });
});

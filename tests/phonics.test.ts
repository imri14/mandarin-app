import { describe, expect, it } from 'vitest';
import { stepsFor } from '../src/lib/goals';
import { meaningsOf } from '../src/lib/glossary';
import { buildListening } from '../src/lib/listening';
import { mixupsToday } from '../src/lib/mixups';
import { moreToday } from '../src/lib/more';
import { buildSounds, finishSounds, readSound, SOUND_LESSONS, soundLessonToday, wordsOf } from '../src/lib/phonics';
import { hanOnly, hasHan, readPinyin } from '../src/lib/pinyin';
import { newPlan } from '../src/lib/plan';
import { grade, makeQuestion, saidIn } from '../src/lib/questions';
import { soundsOf } from '../src/lib/recordings';
import { updateProgress } from '../src/lib/scheduler';
import { emptyState, state as saved } from '../src/lib/store';
import { SYLLABLES } from '../src/lib/syllables';
import type { State } from '../src/lib/types';
import { seedStarterWords } from '../src/lib/words';
import { expert, fits, NOW, seeded, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const TUESDAY = '2026-12-29';
function phone(): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  return state;
}
const cards = SOUND_LESSONS.flatMap((l) => l.cards);
const asks = SOUND_LESSONS.flatMap((l) => l.asks);
/** A round of today's lesson with this many right answers. */
function finish(state: State, day: string, right: number): string {
  const { id } = soundLessonToday(state, day)!;
  const picks = buildSounds(state, day, seeded()).picks.filter((p) => makeQuestion(state, p)!.input !== 'learn');
  finishSounds(state, picks.map((p, i) => ({ ...p, outcome: i < right ? 'correct' : 'wrong' })), day);
  return id;
}

describe('the sound lessons', () => {
  it('have two cards and six questions each', () => {
    expect(new Set(SOUND_LESSONS.map((l) => l.id)).size).toBe(SOUND_LESSONS.length);
    for (const l of SOUND_LESSONS) expect([l.id, l.cards.length, l.pairs.length + l.asks.length]).toEqual([l.id, 2, 6]);
  });
  it('only have real syllables', () => {
    const all = [...cards.flatMap((c) => c.compare ?? []).flatMap((two) => two.split(' ')), ...asks.flatMap((a) => (a.show ? [a.show] : []))];
    for (const s of all) expect([s, SYLLABLES.has(readPinyin(s).letters), readPinyin(s).tones.length]).toEqual([s, true, 1]);
  });
  it('have a sound for everything they say, also before a word was learned', () => {
    saved.words = phone().words;
    const picks = SOUND_LESSONS.flatMap((l) => [
      ...l.cards.map((_, i) => `${l.id}/${i}`), ...l.asks.map((_, i) => `${l.id}/ask${i}`), ...l.pairs.map((p) => `${l.id}/${p.replace(' ', '/')}`),
    ]);
    for (const itemId of picks) {
      const mode = itemId.split('/').length > 2 ? 'soundPair' : 'sound';
      const said = saidIn(saved, { mode, itemId });
      expect([itemId, said.length > 0, said.filter((text) => !soundsOf(text).length)]).toEqual([itemId, true, []]);
    }
  });
  it('have words of one character, with its pinyin and meaning', () => {
    for (const w of cards.flatMap(wordsOf)) {
      fits(w.hanzi, w.pinyin);
      expect([w.hanzi, w.hanzi.length, meaningsOf(emptyState(), w.hanzi).some((m) => m.pinyin === w.pinyin)]).toEqual([w.hanzi, 1, true]);
    }
    for (const { char, say } of asks) if (char) expect([char, meaningsOf(emptyState(), char).map((m) => m.pinyin)]).toEqual([char, [say]]);
  });
  it('have questions with one right answer', () => {
    for (const { ask, options } of asks) expect([ask, new Set(options).size]).toEqual([ask, options.length]);
    for (const { ask, options, say } of asks) if (ask.startsWith('How do you think')) expect(options[0]).toBe(say);
    // A part that gives the sound is a character, too.
    for (const { ask, options } of asks) if (ask.startsWith('Which part')) expect(options.every((o) => hasHan(o) && hanOnly(o) === o)).toBe(true);
  });
});

describe('the lesson of the day', () => {
  it('is one a day, in their order', () => {
    const state = phone();
    expect(finish(state, MONDAY, 6)).toBe('p1');
    expect(soundLessonToday(state, MONDAY)).toBeNull();
    expect(finish(state, TUESDAY, 4)).toBe('p2');
    expect(soundLessonToday(state, '2026-12-30')!.id).toBe('p3');
  });
  it('comes once more if it went badly, but not for ever', () => {
    const state = phone();
    expect(finish(state, MONDAY, 3)).toBe('p1');
    expect(finish(state, TUESDAY, 0)).toBe('p1');
    expect(soundLessonToday(state, '2026-12-30')!.id).toBe('p2');
  });
  it('is not done if some questions were left out', () => {
    const state = phone();
    finishSounds(state, [{ mode: 'sound', itemId: 'p1/ask0', outcome: 'correct' }], MONDAY);
    expect(soundLessonToday(state, MONDAY)!.id).toBe('p1');
  });
  it('comes first by ear, and the round gets no longer', () => {
    const state = expert();
    const first = buildListening(state, MONDAY, seeded());
    expect(first.slice(0, 2)).toEqual([{ mode: 'sound', itemId: 'p1/0' }, { mode: 'sound', itemId: 'p1/1' }]);
    expect(first).toHaveLength(22);
    for (const [i, l] of SOUND_LESSONS.entries()) state.plan!.sounds = { ...state.plan!.sounds, [l.id]: { day: `2027-01-${10 + i}`, tries: 1, done: true } };
    const later = buildListening(state, '2027-02-01', seeded());
    expect(later.map((p) => p.mode)).toEqual([...Array(4).fill('soundPair'), ...Array(8).fill('tones'), ...Array(5).fill('listening'), ...Array(5).fill('catch')]);
  });
  it('is named in the list of today and when there is more time', () => {
    const state = expert();
    expect(stepsFor(state, MONDAY, true).find((s) => s.part === 'listening')!.what).toBe('Today’s sound: b or p');
    expect(stepsFor(state, MONDAY, false).find((s) => s.title === 'Meanings')!.what).not.toContain('sound');
    state.days[MONDAY] = { answered: 0, correct: 0, more: { weak: 1, session: 1, paper: 1, numbers: 1, weekly: 1, check: 1 }, done: { free: 18 } };
    expect(moreToday(state, MONDAY, true, false)).toMatchObject({ part: 'listening', why: 'A short lesson on a new sound: b or p' });
  });
});

describe('a question', () => {
  it('about a pair says one of the two, and sends a mistake to Weak words', () => {
    const state = phone();
    const q = makeQuestion(state, { mode: 'soundPair', itemId: 'p3/zhao3/jiao3' })!;
    expect(q).toMatchObject({ options: ['jiǎo', 'zhǎo'], sayFirst: 'zhǎo', progressId: 'sound:p3' });
    expect(grade(state, q, 'zhǎo').outcome).toBe('correct');
    const f = grade(state, q, 'jiǎo');
    expect(f).toMatchObject({ outcome: 'wrong', compare: 'zhǎo, jiǎo', why: readSound('p3/0')!.lesson.tip });
    state.progress['sound:p3'] = updateProgress(undefined, f.outcome, f.skills, { ...f.mistake!, date: MONDAY, mode: 'soundPair', typed: 'jiǎo' }, MONDAY);
    expect(mixupsToday(state, MONDAY)).toEqual([['zhao3', 'jiao3']]);
  });
  it('about a rule or a character explains itself', () => {
    const state = phone();
    const rule = makeQuestion(state, { mode: 'sound', itemId: 'p7/ask0' })!;
    expect(rule).toMatchObject({ text: 'qù', sayFirst: 'qù' });
    expect(grade(state, rule, 'ü, as in nǚ')).toMatchObject({ outcome: 'correct', why: 'Right after q, the letter u is a ü.' });
    // The sound of a character is what is asked for, so it is not said before.
    const guess = makeQuestion(state, { mode: 'sound', itemId: 'p6/ask1' })!;
    expect(guess.hanzi).toBe('码');
    expect(guess.sayFirst).toBeUndefined();
    expect(grade(state, guess, 'shí')).toMatchObject({ outcome: 'wrong', say: 'mǎ', answer: { hanzi: '码', pinyin: 'mǎ' } });
    expect(grade(state, guess, 'mǎ').answer.english).toBeUndefined();
  });
});

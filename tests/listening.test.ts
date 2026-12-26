import { describe, expect, it } from 'vitest';
import { buildListening, buildCatch, catchInWriting, readCatch } from '../src/lib/listening';
import { addUnitWords, moveOn, newPlan } from '../src/lib/plan';
import { grade, makeQuestion } from '../src/lib/questions';
import { allSentences, gapValues } from '../src/lib/sentences';
import { emptyState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { checkedProgress } from '../src/lib/wordCheck';
import { activeWords, seedStarterWords } from '../src/lib/words';
import { NOW, seeded, TODAY } from './helpers';

const MONDAY = '2026-12-28';
/** The first week of the plan, with this share of the words known. */
function phone(share = 1): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  moveOn(state, 0, MONDAY, new Date(`${MONDAY}T09:00:00`));
  addUnitWords(state, NOW);
  const words = activeWords(state);
  for (const w of words.slice(0, Math.ceil(words.length * share))) state.progress[w.id] = checkedProgress('known', TODAY, seeded());
  return state;
}

describe('catching one thing in a sentence', () => {
  it('has four different options for every sentence, with the right one among them', () => {
    const state = phone();
    for (const id of allSentences()) {
      if (gapValues(id).some(([kind]) => kind === 'dateTime')) continue;
      const { options, right, ask, line } = readCatch(state, `sentence:${id}`, seeded())!;
      expect({ id, options: new Set(options).size, right: options.includes(right), ask }).toEqual({ id, options: 4, right: true, ask: expect.stringMatching(/\?$/) });
      // The English of the sentence says it as well, so the answer fits the sentence.
      expect(line.english.replace(/\.$/, '')).toContain(right.replace(/\.$/, ''));
    }
  });
  it('offers no other word that is in the sentence', () => {
    const state = phone();
    for (const w of activeWords(state)) {
      const caught = readCatch(state, `word:${w.id}`, seeded());
      if (!caught) continue;
      expect(new Set(caught.options).size).toBeGreaterThanOrEqual(3);
      expect(caught.options).toContain(caught.right);
      const others = activeWords(state).filter((o) => o !== w && caught.line.hanzi.includes(o.hanzi) && o.hanzi !== w.hanzi);
      for (const o of others) expect(caught.options.filter((x) => x === o.meanings.join(' / ') && x !== caught.right)).toEqual([]);
    }
  });
  it('is right or wrong, and shows the whole sentence after it', () => {
    const state = phone();
    const q = makeQuestion(state, { mode: 'catch', itemId: 'sentence:a1:7:30' })!;
    expect(q).toMatchObject({ english: 'What time?', fast: false, input: 'options' });
    expect(q.sayFirst).toContain('七点半');
    expect(grade(state, q, '7:30 a.m.')).toMatchObject({ outcome: 'correct', answer: { english: 'I get up at 7:30 a.m.' } });
    expect(grade(state, q, '7:30 p.m.')).toMatchObject({ outcome: 'wrong', message: 'You chose “7:30 p.m.”. It is “7:30 a.m.”.' });
  });
  it('becomes a question in writing for someone who cannot listen', () => {
    const state = phone();
    for (const pick of buildCatch(state, MONDAY, 6, seeded())) expect(makeQuestion(state, catchInWriting(pick.itemId))).not.toBeNull();
  });
  it('is said at normal speed once it goes well', () => {
    const state = phone();
    state.progress['drill:catch'] = { ...checkedProgress('known', TODAY), recent: new Array(10).fill(true) };
    expect(makeQuestion(state, { mode: 'catch', itemId: 'sentence:a1:7:30' })!.fast).toBe(true);
  });
});

describe('the round by ear', () => {
  it('has a sound lesson, tones, words and whole sentences', () => {
    const modes = buildListening(phone(), MONDAY, seeded()).map((p) => p.mode);
    expect(modes.filter((m) => m.startsWith('sound'))).toHaveLength(8);
    expect(modes.slice(8)).toEqual([...new Array(6).fill('tones'), ...new Array(4).fill('listening'), ...new Array(4).fill('catch')]);
  });
  it('only uses sentences with words that were met', () => {
    expect(buildCatch(phone(0), MONDAY, 6, seeded())).toEqual([]);
    const state = phone(0.4);
    for (const { itemId } of buildCatch(state, MONDAY, 6, seeded())) if (itemId.startsWith('word:')) expect(state.progress[itemId.slice(5)]).toBeDefined();
  });
});

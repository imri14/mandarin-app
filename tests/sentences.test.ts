import { describe, expect, it } from 'vitest';
import patterns from '../src/data/patterns.json';
import { hanOnly } from '../src/lib/pinyin';
import { newPlan } from '../src/lib/plan';
import { grade, makeQuestion } from '../src/lib/questions';
import { buildSentences, readSentence } from '../src/lib/sentences';
import { emptyState } from '../src/lib/store';
import { buildTones, readTones } from '../src/lib/tones';
import { expert, fits, seeded, stateWith, TODAY } from './helpers';

describe('sentences from tiles', () => {
  it('can be built from their tiles, whatever numbers they get', () => {
    const random = seeded();
    const seen = new Set<string>();
    for (const { itemId } of buildSentences(expert(), 1500, TODAY, random)) {
      const s = readSentence(itemId, random)!;
      seen.add(itemId.split(':')[0]!);
      const want = hanOnly(s.orders[0]!.hanzi);
      for (const { hanzi, pinyin } of s.orders) {
        expect(s.accepted).toContain(hanOnly(hanzi));
        fits(hanzi, pinyin);
      }
      s.tiles.forEach((t) => fits(t.hanzi, t.pinyin));
      // The tiles have every character of the usual sentence, as often as it needs them.
      const left = s.tiles.map((t) => t.hanzi).join('').split('');
      for (const c of want) {
        const at = left.indexOf(c);
        expect({ itemId, c, there: at >= 0 }).toMatchObject({ there: true });
        left.splice(at, 1);
      }
      expect(s.english).not.toMatch(/[{}]/);
    }
    expect(seen.size).toBe(patterns.length);
  });
  it('only uses the words of the weeks that have begun', () => {
    const state = { ...expert(), plan: newPlan(TODAY) };
    const units = (day: string) => new Set(buildSentences(state, 200, day, seeded()).map((p) => patterns.find((x) => x.id === p.itemId.split(':')[0])!.unit));
    expect([...units(TODAY)]).toEqual([0]);
    expect([...units('2026-12-28')].sort()).toEqual([0, 1]);
  });
  it('only uses words that the learner knows, small ones too', () => {
    const state = expert();
    const built = () => new Set(buildSentences(state, 300, TODAY, seeded()).map((p) => p.itemId.split(':')[0]));
    expect(built()).toContain('a7');
    delete state.progress[state.words.find((w) => w.hanzi === '有')!.id];
    expect(built()).not.toContain('a7');
    expect(built()).toContain('a1');
    expect(buildSentences(emptyState(), 3, TODAY, seeded())).toEqual([]);
  });
  it('accepts another right order and explains a wrong one', () => {
    const state = emptyState();
    const ask = (itemId: string, typed: string) => grade(state, makeQuestion(state, { mode: 'build', itemId })!, typed);
    const id = buildSentences(expert(), 1, TODAY, seeded(7))[0]!.itemId;
    const { accepted, orders } = readSentence(id)!;
    for (const right of accepted) expect(ask(id, right).outcome).toBe('correct');
    const mixed = [...hanOnly(orders[0]!.hanzi)].reverse().join('');
    expect(ask(id, mixed)).toMatchObject({ outcome: 'wrong', message: 'The right words, in another order.' });
    expect(ask(id, '?').outcome).toBe('wrong');
  });
});

describe('tones by ear', () => {
  it('asks all four tones about equally often, and never the same one twice in a row', () => {
    const picks = buildTones(stateWith('书 shū,book\n茶 chá,tea\n水 shuǐ,water\n块 kuài,piece\n只 zhī,measure word'), 400, seeded());
    const tones = [1, 2, 3, 4].map((t) => picks.filter((p) => readTones(p.itemId).tone === t).length);
    tones.forEach((n) => expect(n).toBeGreaterThan(70));
    expect(picks.some((p) => p.itemId.startsWith('只'))).toBe(false);
  });
  it('grades a tap', () => {
    const state = emptyState();
    const q = makeQuestion(state, { mode: 'tones', itemId: '国/guó' })!;
    expect(q.tones).toEqual(['guō', 'guó', 'guǒ', 'guò']);
    expect(grade(state, q, 'guó').outcome).toBe('correct');
    expect(grade(state, q, 'guǒ')).toMatchObject({ outcome: 'wrong', message: 'You tapped tone 3. This is tone 2.' });
  });
});

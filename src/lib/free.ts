import { buildNumbers } from './byEar';
import { DRILLS, type DrillKind } from './drills';
import { exampleFor } from './examples';
import { canCatch } from './listening';
import { buildMixups, markName, mixupsToday, type Mixup } from './mixups';
import { shuffle, type Random } from './random';
import { buildModeSession, isFresh, newWords, roomForNew, type Pick } from './scheduler';
import { buildTones, TONES_PROGRESS } from './tones';
import type { State, Word } from './types';
import { buildWeak, weakestKind, weakToday, type WeakWord } from './weak';
import { knowsWell } from './wordCheck';
import { activeWords } from './words';

/** Words in one round. A new one is asked more often, so it takes the place of one of them. */
const WORDS = 6;
const NEW = 2;
/** Questions of the other thing in a round. */
const SIDE = 4;
/** Words that went wrong today come back until they are right by themselves, but not in the next two rounds, and never more than this many at once. */
const REST = 2 * WORDS;
const AGAIN = 2;
const GOOD_TONES = 0.8;

/** What goes with the words of a round. */
type Side = { kind: 'sounds'; pairs: Mixup[] } | { kind: 'numbers'; drill: DrillKind } | { kind: 'tones' } | { kind: 'sentences' };

/** One round of practice that belongs to no step, made of what goes wrong. */
export interface Free {
  fresh: Word[];
  words: WeakWord[];
  side: Side;
}

/** Those that went wrong come first, then those that were never written from memory, and then the least known. */
function wordsNow(state: State, today: string, count: number): WeakWord[] {
  const progress = (w: WeakWord) => state.progress[w.word.id]!;
  const lately = state.free ?? [];
  const rested = (w: WeakWord) => !lately.includes(w.word.id);
  const old = (w: WeakWord) => progress(w).lastSeen < today;
  const weak = weakToday(state, today, Infinity);
  const known = activeWords(state)
    .filter((word) => !isFresh(state.progress[word.id]) && !weak.some((w) => w.word === word))
    .map((word): WeakWord => ({ word, reason: 'memory', missed: false }))
    .sort((a, b) => progress(a).box - progress(b).box || progress(a).lastSeen.localeCompare(progress(b).lastSeen));
  const again = weak.filter((w) => w.missed && !old(w) && !progress(w).run && rested(w)).slice(0, AGAIN);
  // Once every word was asked today, they come round again, the ones of the last rounds at the end.
  const all = [...weak, ...known];
  const last = [...all].sort((a, b) => lately.indexOf(a.word.id) - lately.indexOf(b.word.id));
  return [...new Set([...again, ...all.filter(old), ...last])].slice(0, count);
}

/** Another weak point every time, and sentences, which always help. */
function sideNow(state: State, today: string, canListen: boolean): Side {
  const sides: Side[] = [];
  const pairs = canListen ? mixupsToday(state, today).slice(0, SIDE / 2) : [];
  if (pairs.length) sides.push({ kind: 'sounds', pairs });
  const drill = weakestKind(state, DRILLS);
  if (drill) sides.push({ kind: 'numbers', drill });
  const tones = state.progress[TONES_PROGRESS]?.recent ?? [];
  if (canListen && tones.length >= 10 && tones.filter(Boolean).length < tones.length * GOOD_TONES) sides.push({ kind: 'tones' });
  sides.push({ kind: 'sentences' });
  return sides[(state.days[today]?.done?.free ?? 0) % sides.length]!;
}

/** The next round. Null for a learner who has not met any words yet. */
export function freeToday(state: State, today: string, canListen: boolean): Free | null {
  // The step with the new words has its turn first.
  const fresh = state.days[today]?.done?.session ? newWords(state, today, Math.min(NEW, roomForNew(state, today))) : [];
  const words = wordsNow(state, today, WORDS - fresh.length);
  return words.length ? { fresh, words, side: sideNow(state, today, canListen) } : null;
}

const sideText = (side: Side): string => {
  switch (side.kind) {
    case 'sounds': return `sounds you mix up: ${side.pairs.map((pair) => pair.map(markName).join(' and ')).join(', ')}`;
    case 'numbers': return `numbers you miss: ${side.drill.name.toLowerCase()}`;
    case 'tones': return 'tones, because you miss some';
    case 'sentences': return 'sentences';
  }
};

/** The words of the round, and why these. */
export function freeWords(state: State, { fresh, words }: Free): string {
  const missed = words.filter((w) => w.missed).length;
  const kept = words.filter((w) => !w.missed && knowsWell(state.progress[w.word.id])).length;
  const groups: [n: number, what: string][] = [
    [missed, 'you got wrong lately'],
    [words.length - missed - kept, 'you don’t know from memory yet'],
    [kept, 'to keep fresh'],
    [fresh.length, 'new'],
  ];
  const parts = groups.filter(([n]) => n).map(([n, what], i) => {
    const word = n === 1 ? 'word' : 'words';
    if (what === 'new') return `${n} new ${word}`;
    return i ? `${n} ${what}` : `${n} ${word} ${what}`;
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!;
}
/** Everything in the round, and why. */
export const freeText = (state: State, free: Free): string => `${freeWords(state, free)}, then ${sideText(free.side)}`;

function buildSide(state: State, side: Side, today: string, canListen: boolean, random: Random): Pick[] {
  switch (side.kind) {
    case 'sounds': return buildMixups(side.pairs, random);
    case 'numbers': return buildNumbers(state, [side.drill], canListen, SIDE, random);
    case 'tones': return buildTones(state, SIDE, random);
    case 'sentences': return (['blank', 'translation'] as const).flatMap((mode) => buildModeSession(state, mode, today, random, SIDE / 2));
  }
}

/** Each word three times: in the way it goes wrong, in a sentence, and from its English, or that first if it was never written from memory. The other thing is in the middle, so that the words get a rest. */
export function buildFree(state: State, free: Free, today: string, canListen: boolean, random: Random = Math.random): Pick[] {
  const asked = buildWeak(free.words, canListen, random);
  const [first, last] = [asked.slice(0, free.words.length), asked.slice(free.words.length)];
  const inSentence = shuffle(free.words, random).flatMap(({ word }, i): Pick[] => {
    if (i % 2 && canListen && canCatch(state, word)) return [{ mode: 'catch', itemId: `word:${word.id}` }];
    return exampleFor(state, word) ? [{ mode: 'gap', itemId: word.id }] : [];
  });
  // A new word is asked again a little later, so it comes early.
  free.fresh.forEach((word, i) => first.splice(1 + 2 * i, 0, { mode: 'new', itemId: word.id }));
  return [...first, ...buildSide(state, free.side, today, canListen, random), ...inSentence, ...last];
}

/** The next rounds bring other words. */
export function finishFree(state: State, asked: string[]): void {
  const words = [...new Set(asked)].filter((id) => state.words.some((w) => w.id === id));
  state.free = [...(state.free ?? []).filter((id) => !words.includes(id)), ...words].slice(-REST);
}

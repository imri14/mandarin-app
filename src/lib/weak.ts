import { conversationWords } from './conversations';
import { toDate } from './dates';
import { drillProgressId, earProgressId, type DrillKind } from './drills';
import { shuffle, type Random } from './random';
import { ALL_SKILLS, isDue, isFresh, weakWords, type Pick } from './scheduler';
import type { Mode, Mistake, Progress, State, Word } from './types';
import { knowsWell } from './wordCheck';
import { activeWords } from './words';

/** What goes wrong with a word. `memory` is for one that does not come to mind from its English. */
export type Reason = 'meaning' | 'tone' | 'spelling' | 'listening' | 'memory';
export interface WeakWord {
  word: Word;
  reason: Reason;
  /** They got it wrong. The others were only never written from memory. */
  missed: boolean;
}

export const WEAK_ROUND = 10;
/** A mistake counts half as much after a week, and each day on which the word was right makes it count less, too. */
const HALF_LIFE = 7;
const PER_RIGHT = 0.6;

const reasonOf = ({ skill, mode, typed }: Mistake): Reason =>
  mode === 'fromEnglish' && !typed ? 'memory' : skill === 'grammar' ? 'meaning' : skill;

/** How much of its trouble each reason has, by the last mistakes. */
function troubles(p: Progress, today: string): Map<Reason, number> {
  const days = (m: Mistake) => Math.max(0, (toDate(today).getTime() - toDate(m.date).getTime()) / 86_400_000);
  const all = new Map<Reason, number>();
  for (const m of p.recentMistakes) all.set(reasonOf(m), (all.get(reasonOf(m)) ?? 0) + 0.5 ** (days(m) / HALF_LIFE) * PER_RIGHT ** (p.run ?? 0));
  return all;
}
const sum = (all: Map<Reason, number>): number => [...all.values()].reduce((a, b) => a + b, 0);

/** The main reason. Data from before the app kept its mistakes only says how often each skill failed. */
function mainReason(p: Progress, all: Map<Reason, number>): Reason {
  const [first] = [...all].sort((a, b) => b[1] - a[1]);
  if (first) return first[0];
  const skill = [...ALL_SKILLS].sort((a, b) => (p.skills[b]?.wrong ?? 0) - (p.skills[a]?.wrong ?? 0))[0]!;
  return skill === 'grammar' ? 'meaning' : skill;
}

/** Words that were met and are not known for sure: not known yet, or never written from memory. */
export const unsureWords = (state: State): Word[] =>
  activeWords(state).filter((w) => !isFresh(state.progress[w.id]) && !knowsWell(state.progress[w.id]));

/**
 * The words that need work most: those that went wrong lately, and then taught words that were never written from
 * memory, the ones for the next conversation first. A word that was never right is a new word, and has its place there.
 */
export function weakToday(state: State, today: string, count = WEAK_ROUND): WeakWord[] {
  const missed = weakWords(state)
    // One that was right today already has to wait for another day to show more, so it leaves its place to others.
    .filter(({ progress }) => !isFresh(progress) && !(progress.run && progress.lastSeen === today))
    .map(({ word, progress }) => ({ word, progress, all: troubles(progress, today) }))
    .sort((a, b) => sum(b.all) - sum(a.all))
    .slice(0, count)
    .map(({ word, progress, all }): WeakWord => ({ word, reason: mainReason(progress, all), missed: true }));
  if (missed.length >= count) return missed;
  /** Those that are due come first, so that they do not pile up, and then the ones that were not seen for longest. */
  const seen = (w: Word) => `${isDue(state.progress[w.id], today) ? 0 : 1} ${state.progress[w.id]?.lastSeen}`;
  const unsure = unsureWords(state).sort((a, b) => seen(a).localeCompare(seen(b)));
  const rest = [...new Set([...(state.plan ? conversationWords(state, today) : []), ...unsure])]
    .filter((w) => !knowsWell(state.progress[w.id]) && !missed.some((m) => m.word === w));
  return [...missed, ...rest.slice(0, count - missed.length).map((word): WeakWord => ({ word, reason: 'memory', missed: false }))];
}

const ASK: Record<Reason, Mode> = { meaning: 'meaning', tone: 'toPinyin', spelling: 'toPinyin', listening: 'listening', memory: 'fromEnglish' };

/**
 * Each word twice: first in the way it goes wrong, and ten questions later from English, because that is how it is needed.
 * A word that does not come to mind is asked from English first, before its characters are seen, or the answer says nothing.
 */
export function buildWeak(weak: WeakWord[], canListen: boolean, random: Random = Math.random): Pick[] {
  const met = shuffle(weak, random);
  const first = met.map(({ word, reason }): Pick => ({ mode: reason === 'listening' && !canListen ? 'toPinyin' : ASK[reason], itemId: word.id }));
  return [...first, ...met.map(({ word, reason }): Pick => ({ mode: reason === 'memory' ? 'toPinyin' : 'fromEnglish', itemId: word.id }))];
}

/** Fewer than this many answers say nothing yet. */
const ENOUGH = 5;
const WEAK_SHARE = 0.7;
/** The kind of numbers that goes wrong most, if one does. */
export function weakestKind(state: State, kinds: DrillKind[]): DrillKind | undefined {
  const share = (kind: DrillKind) => {
    const recent = [drillProgressId(kind), earProgressId(kind)].flatMap((id) => state.progress[id]?.recent ?? []);
    return recent.length < ENOUGH ? 1 : recent.filter(Boolean).length / recent.length;
  };
  const [worst] = kinds.map((kind) => ({ kind, share: share(kind) })).sort((a, b) => a.share - b.share);
  return worst && worst.share < WEAK_SHARE ? worst.kind : undefined;
}

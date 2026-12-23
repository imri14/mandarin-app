import { grammar, numbers, sandhi, translations } from './content';
import { addDays, weekStart } from './dates';
import type { Mistake, Mode, Progress, Skill, State, Word } from './types';
import { newestLesson } from './words';

/** Days until a word comes back, for boxes 1 to 6. */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30] as const;
export const SESSION_SIZE = 20;
export const DAY_GOAL = 10;

export type Outcome = 'correct' | 'almost' | 'wrong';

/** What one answer showed about each skill. */
export type SkillResults = Partial<Record<Skill, boolean>>;

export function updateProgress(
  before: Progress | undefined,
  outcome: Outcome,
  skills: SkillResults,
  mistake: Mistake | null,
  today: string,
): Progress {
  const p: Progress = before
    ? structuredClone(before)
    : { box: 1, dueDate: today, lastSeen: today, skills: {}, recentMistakes: [] };
  const wasDue = p.dueDate <= today;

  if (outcome === 'wrong') {
    p.box = 1;
    p.dueDate = today;
  } else if (outcome === 'almost') {
    p.dueDate = addDays(today, 1);
  } else if (wasDue) {
    // Extra practice before the due date does not push a word further away.
    p.box = Math.min(BOX_DAYS.length, p.box + 1);
    p.dueDate = addDays(today, BOX_DAYS[p.box - 1]!);
  }

  p.run = outcome === 'correct' ? (p.run ?? 0) + 1 : 0;

  for (const [skill, right] of Object.entries(skills) as [Skill, boolean][]) {
    const count = (p.skills[skill] ??= { right: 0, wrong: 0 });
    if (right) count.right++;
    else count.wrong++;
  }
  if (mistake) p.recentMistakes = [...p.recentMistakes, mistake].slice(-10);
  p.lastSeen = today;
  return p;
}

const failRate = (p: Progress | undefined, skills: Skill[]): number => {
  const counts = skills.map((s) => p?.skills[s]).filter((c) => c !== undefined);
  const wrong = counts.reduce((n, c) => n + c.wrong, 0);
  const all = counts.reduce((n, c) => n + c.wrong + c.right, 0);
  return all ? wrong / all : 0;
};

export const ALL_SKILLS: Skill[] = ['meaning', 'spelling', 'tone', 'listening', 'grammar'];
export const wrongCount = (p: Progress): number => ALL_SKILLS.reduce((n, s) => n + (p.skills[s]?.wrong ?? 0), 0);
export const isWeak = (p: Progress | undefined): boolean => !!p && wrongCount(p) >= 2 && failRate(p, ALL_SKILLS) >= 0.3;
export const isDue = (p: Progress | undefined, today: string): boolean => !p || p.dueDate <= today;

/** This many right answers in a row take a word off the Weak words list. */
const LEARNED_RUN = 4;

/** Words with mistakes that have not been put right yet, most mistakes first. */
export function weakWords(state: State): { word: Word; progress: Progress }[] {
  return state.words
    .flatMap((word) => {
      const progress = state.progress[word.id];
      return progress && wrongCount(progress) > 0 && (progress.run ?? 0) < LEARNED_RUN ? [{ word, progress }] : [];
    })
    .sort(
      (a, b) =>
        wrongCount(b.progress) - wrongCount(a.progress) ||
        failRate(b.progress, ALL_SKILLS) - failRate(a.progress, ALL_SKILLS),
    );
}

/** The skill that fails most often, and the syllable slip that repeats most. */
export function mistakePattern(p: Progress): { skill: Skill; detail?: string } {
  const skill = [...ALL_SKILLS].sort((a, b) => (p.skills[b]?.wrong ?? 0) - (p.skills[a]?.wrong ?? 0))[0]!;
  const seen = new Map<string, number>();
  for (const m of p.recentMistakes) {
    if (m.skill === skill && m.detail) seen.set(m.detail, (seen.get(m.detail) ?? 0) + 1);
  }
  const detail = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { skill, ...(detail ? { detail } : {}) };
}

export interface Pick {
  mode: Mode;
  itemId: string;
}

export type Random = () => number;

function pickWeighted<T>(items: T[], weight: (item: T) => number, count: number, random: Random): T[] {
  const left = [...items];
  const out: T[] = [];
  while (left.length && out.length < count) {
    let at = random() * left.reduce((n, x) => n + weight(x), 0);
    let i = 0;
    while (i < left.length - 1 && (at -= weight(left[i]!)) >= 0) i++;
    out.push(...left.splice(i, 1));
  }
  return out;
}

/** Each box down doubles the chance to be asked, and weak items double it again. */
function urgency(p: Progress | undefined): number {
  return 2 ** (BOX_DAYS.length - (p?.box ?? 1)) * (isWeak(p) ? 2 : 1);
}

/** Due items first, then whatever is due soonest. */
function pickItems<T extends { id: string }>(state: State, items: T[], count: number, today: string, random: Random): T[] {
  const due = items.filter((x) => isDue(state.progress[x.id], today));
  const picked = pickWeighted(due, (x) => urgency(state.progress[x.id]), count, random);
  const later = items
    .filter((x) => !isDue(state.progress[x.id], today))
    .sort((a, b) => state.progress[a.id]!.dueDate.localeCompare(state.progress[b.id]!.dueDate));
  return [...picked, ...later.slice(0, count - picked.length)];
}

/** At most this share of a session's words comes from the newest lesson. */
const NEWEST_SHARE = 0.5;

/**
 * Up to half from the newest lesson, then one unseen word from an older lesson, then reviews.
 * So a new lesson starts at once, and reviews and older unseen words never push each other out.
 */
function pickWords(state: State, words: Word[], count: number, today: string, random: Random): Word[] {
  const newest = newestLesson(state)?.id;
  const inNewest = (w: Word) => newest !== undefined && w.lessonIds.includes(newest);
  const seen = (w: Word) => state.progress[w.id] !== undefined;
  const picked: Word[] = [];
  const add = (most: number, wanted: (w: Word) => boolean) => {
    const left = words.filter((w) => wanted(w) && isDue(state.progress[w.id], today) && !picked.includes(w));
    picked.push(...pickWeighted(left, (w) => urgency(state.progress[w.id]), Math.min(most, count - picked.length), random));
  };
  add(Math.round(count * NEWEST_SHARE), inNewest);
  add(1, (w) => !seen(w) && !inNewest(w));
  add(count, seen);
  const rest = words.filter((w) => !picked.includes(w));
  return [...picked, ...pickItems(state, rest, count - picked.length, today, random)];
}

/** A quiz mode for a word, leaning towards the skill it fails most. */
function modeFor(p: Progress | undefined, canListen: boolean, random: Random, not?: Mode): Mode {
  const pinyin = 1 + 3 * failRate(p, ['spelling', 'tone']);
  const options: [Mode, number][] = [
    ['meaning', 1 + 3 * failRate(p, ['meaning'])],
    ['toPinyin', pinyin],
    ['fromEnglish', pinyin],
  ];
  if (canListen) options.push(['listening', 0.5 + 2 * failRate(p, ['listening'])]);
  const usable = options.filter(([m]) => m !== not);
  return pickWeighted(usable, ([, w]) => w, 1, random)[0]![0];
}

export const shuffle = <T>(items: T[], random: Random = Math.random): T[] => pickWeighted(items, () => 1, items.length, random);

const EXERCISES = { blank: grammar, number: numbers, translation: translations, sandhi } as const;
/** The most exercises of each kind in one session. */
const MIX: [keyof typeof EXERCISES, number][] = [
  ['blank', 4],
  ['number', 2],
  ['translation', 1],
  ['sandhi', 1],
];

/** The mixed session on the Today screen. */
export function buildSession(state: State, today: string, canListen: boolean, random: Random = Math.random): Pick[] {
  const exercises = MIX.flatMap(([mode, count]) =>
    pickItems<{ id: string }>(state, [...EXERCISES[mode]], count, today, random).map((x) => ({ mode, itemId: x.id })),
  );
  const ready = exercises.filter((x) => isDue(state.progress[x.itemId], today));
  const early = exercises.filter((x) => !isDue(state.progress[x.itemId], today));
  // An exercise that is not due yet gives its place to a word that is.
  const dueWords = state.words.filter((w) => isDue(state.progress[w.id], today)).length;
  early.length = Math.min(early.length, Math.max(0, SESSION_SIZE - ready.length - dueWords));
  const room = SESSION_SIZE - ready.length - early.length;
  const words = pickWords(state, state.words, room, today, random);
  const picks: Pick[] = words.map((w) => ({ itemId: w.id, mode: modeFor(state.progress[w.id], canListen, random) }));
  // With few words, ask some of them a second time in another way.
  for (const w of words.slice(0, room - words.length)) {
    const first = picks.find((p) => p.itemId === w.id)!.mode;
    picks.push({ itemId: w.id, mode: modeFor(state.progress[w.id], canListen, random, first) });
  }
  return shuffle([...picks, ...ready, ...early], random);
}

/** Practice of a single quiz mode, for the shortcuts on the Today screen. */
export function buildModeSession(state: State, mode: Mode, today: string, random: Random = Math.random): Pick[] {
  const items: { id: string }[] =
    mode in EXERCISES
      ? pickItems<{ id: string }>(state, [...EXERCISES[mode as keyof typeof EXERCISES]], 10, today, random)
      : pickWords(state, state.words, 10, today, random);
  return shuffle(items, random).map((x) => ({ mode, itemId: x.id }));
}

/** Practice of given words only: one lesson, or the weak words. */
export function buildWordSession(state: State, words: Word[], today: string, canListen: boolean, random: Random = Math.random): Pick[] {
  return shuffle(pickItems(state, words, SESSION_SIZE, today, random), random).map((w) => ({
    itemId: w.id,
    mode: modeFor(state.progress[w.id], canListen, random),
  }));
}

export const dueCount = (state: State, today: string): number =>
  state.words.filter((w) => state.progress[w.id] && isDue(state.progress[w.id], today)).length;
export const newCount = (state: State): number => state.words.filter((w) => !state.progress[w.id]).length;

const practised = (state: State, day: string): boolean => (state.days[day]?.answered ?? 0) >= DAY_GOAL;

/** Days in a row with enough answers. Today only breaks the streak once it is over. */
export function streak(state: State, today: string): number {
  let day = practised(state, today) ? today : addDays(today, -1);
  let n = 0;
  while (practised(state, day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/** Monday to Sunday, for this week or `weeksAgo` weeks back. */
export function week(state: State, today: string, weeksAgo = 0): { day: string; done: boolean }[] {
  const monday = addDays(weekStart(today), -7 * weeksAgo);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, done: practised(state, day) }));
}

import { buildNumbers } from './byEar';
import { grammar, sandhi, translations } from './content';
import { addDays, weekStart } from './dates';
import { DRILLS } from './drills';
import { isAboutAlike } from './alike';
import { exampleOf } from './examples';
import { canRead, cut } from './glossary';
import { byNeed, dayCounts, phase, planWords, unitOf, wordsToCheck } from './plan';
import { ALL_SKILLS, isFresh } from './progress';
import { pickWeighted, shuffle, type Random } from './random';
import { buildSentences } from './sentences';
import { buildTones } from './tones';
import type { Mistake, Mode, Progress, Skill, State, Word } from './types';
import { activeWords } from './words';

export { ALL_SKILLS, isFresh };

/** Days until a word comes back, for boxes 1 to 9. Long gaps keep the pile small when there are many words. */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30, 60, 120, 240] as const;
/** A mistake moves a word back this many boxes, not to the start, but from the long gaps to three days at most. */
const STEP_BACK = 2;
const MISSED_BOX = 3;
export const SESSION_SIZE = 20;

export type Outcome = 'correct' | 'almost' | 'wrong';

/** What one answer showed about each skill. */
export type SkillResults = Partial<Record<Skill, boolean>>;

export function updateProgress(
  before: Progress | undefined,
  outcome: Outcome,
  skills: SkillResults,
  mistake: Mistake | null,
  today: string,
  /** The question was too easy to say that the word is known, so a right answer does not move it up. */
  easy = false,
  /** The second try comes a few questions after the answer was shown, so it does not count as a day on which the word was right. */
  secondTry = false,
): Progress {
  const p: Progress = before
    ? structuredClone(before)
    : { box: 1, dueDate: today, lastSeen: today, skills: {}, recentMistakes: [] };
  const wasDue = p.dueDate <= today;
  const missedToday = p.recentMistakes.at(-1)?.date === today;

  if (outcome === 'wrong') {
    p.box = Math.min(MISSED_BOX, Math.max(1, p.box - STEP_BACK));
    p.dueDate = today;
  } else if (outcome === 'almost') {
    p.dueDate = addDays(today, 1);
  } else if (wasDue && !easy && missedToday) {
    // Put right, but tomorrow has to show that it stays.
    p.box = Math.max(2, p.box);
    p.dueDate = addDays(today, 1);
  } else if (wasDue && !easy) {
    // Extra practice before the due date does not push a word further away.
    p.box = Math.min(BOX_DAYS.length, p.box + 1);
    p.dueDate = addDays(today, BOX_DAYS[p.box - 1]!);
  }

  const run = p.run ?? 0;
  // With a run, the last answer was right, so a day that it was given on is counted already.
  const counted = secondTry || (run > 0 && p.lastSeen === today);
  p.run = outcome === 'correct' ? run + (counted ? 0 : 1) : 0;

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

export const wrongCount = (p: Progress): number => ALL_SKILLS.reduce((n, s) => n + (p.skills[s]?.wrong ?? 0), 0);
export const isWeak = (p: Progress | undefined): boolean => !!p && wrongCount(p) >= 2 && failRate(p, ALL_SKILLS) >= 0.3;
export const isDue = (p: Progress | undefined, today: string): boolean => !p || p.dueDate <= today;

/** Right on this many days, with no mistake in between, takes a word off the Weak words list. */
const LEARNED_RUN = 3;

/** Words with mistakes that have not been put right yet, most mistakes first. */
export function weakWords(state: State): { word: Word; progress: Progress }[] {
  return activeWords(state)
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

export interface Pick {
  mode: Mode;
  itemId: string;
}

/** Each box down doubles the chance to be asked, and weak items double it again. */
function urgency(p: Progress | undefined): number {
  return 2 ** (BOX_DAYS.length - (p?.box ?? 1)) * (isWeak(p) ? 2 : 1);
}

/** Due items first, then whatever is due soonest. Exercises for the lesson of this week come up more often. */
function pickItems<T extends { id: string; lesson?: number }>(state: State, items: T[], count: number, today: string, random: Random, more = (_: T): number => 1): T[] {
  const lesson = state.plan && unitOf(state.plan).lesson;
  const due = items.filter((x) => isDue(state.progress[x.id], today));
  const picked = pickWeighted(due, (x) => urgency(state.progress[x.id]) * (x.lesson && x.lesson === lesson ? 8 : more(x)), count, random);
  const later = items
    .filter((x) => !isDue(state.progress[x.id], today))
    .sort((a, b) => state.progress[a.id]!.dueDate.localeCompare(state.progress[b.id]!.dueDate));
  return [...picked, ...later.slice(0, count - picked.length)];
}

const waiting = (state: State, w: Word, today: string): boolean => !isFresh(state.progress[w.id]) && isDue(state.progress[w.id], today);

/** Words to review. New ones are not in this number. */
export const dueCount = (state: State, today: string): number => activeWords(state).filter((w) => waiting(state, w, today)).length;

/** How many new words a day can bring while fewer than so many words wait for review. With more than that, none come. */
const ROOM = [[60, 15], [90, 10], [120, 5]] as const;
/** So many of them fit in one round. */
const ROUND_NEW = 8;

/** How many new words still fit into the day, or how many with some on top of them. */
export function roomForNew(state: State, today: string, onTop = 0): number {
  const due = dueCount(state, today);
  const most = ROOM.find(([below]) => due < below)?.[1] ?? 0;
  return Math.max(0, most + onTop - (state.days[today]?.taught ?? 0));
}

/** From here on a day has its own round of the word check. */
export const CHECK_FROM = 20;

/**
 * The next new words, as many as fit into the day: those that were looked up in a sentence, those that were missed in the
 * word check or added, and then those of the plan. If the sentence of a word has other new words, they come first and the
 * word a day later, so that its card has a sentence that can be read.
 */
export function newWords(state: State, today: string, count = roomForNew(state, today)): Word[] {
  const { plan } = state;
  if (!count) return [];
  const unchecked = wordsToCheck(state, today);
  const checkFirst = plan && (phase(plan, today) === 'warmup' || unchecked.length >= CHECK_FROM) ? unchecked.filter((w) => !w.wanted) : [];
  const all = activeWords(state).filter((w) => isFresh(state.progress[w.id]) && !checkFirst.includes(w));
  const ofPlan = planWords(state).filter((w) => all.includes(w));
  const own = all.filter((w) => !ofPlan.includes(w));
  const weeks = Array.from({ length: plan ? plan.unit + 2 : 1 }, (_, i) => i);
  const inOrder = [...byNeed(own, weeks), ...ofPlan];

  const chosen: Word[] = [];
  const tomorrow: Word[] = [];
  const seen = new Set<Word>();
  const choose = (w: Word): void => {
    if (seen.has(w)) return;
    seen.add(w);
    const sentence = new Set(cut(state, exampleOf(w)?.hanzi ?? '').map((p) => p.text));
    const before = all.filter((x) => !seen.has(x) && sentence.has(x.hanzi));
    before.forEach(choose);
    (before.length ? tomorrow : chosen).push(w);
  };
  for (const w of [...inOrder.filter((x) => x.wanted), ...inOrder]) if (chosen.length < count) choose(w);
  return [...chosen, ...tomorrow].slice(0, count);
}

/** The ways to ask for a word that has already been met. */
const ASKED: [Mode, Skill][] = [['meaning', 'meaning'], ['toPinyin', 'spelling'], ['fromEnglish', 'spelling'], ['listening', 'listening']];

/** A word is only known once it was written from its English. Until then, reading or hearing it does not move it up. */
export const needsWriting = (p: Progress | undefined): boolean => p?.box === 2 && !p.recalled;

/** A quiz mode for a word: rather one it has never been right in, then the skill it fails most. */
function modeFor(p: Progress | undefined, canListen: boolean, random: Random, not?: Mode): Mode {
  if (needsWriting(p) && not !== 'fromEnglish') return 'fromEnglish';
  const options = ASKED.filter(([m]) => m !== not && (canListen || m !== 'listening'));
  const weight = ([mode, skill]: [Mode, Skill]) => {
    const never = !p?.skills[skill]?.right;
    return (never ? 3 : 1) + 3 * failRate(p, skill === 'spelling' ? ['spelling', 'tone'] : [skill]) - (mode === 'listening' ? 0.5 : 0);
  };
  return pickWeighted(options, weight, 1, random)[0]![0];
}

/** Exercises with fixed sentences, and the words that each of them needs. */
const EXERCISES: Partial<Record<Mode, { items: { id: string; lesson?: number }[]; text: (id: string) => string }>> = {
  blank: { items: grammar, text: (id) => {
    const item = grammar.find((x) => x.id === id)!;
    const whole = item.sentence.replace('＿', item.answers[0]!);
    // Between two words, only someone who has met both can choose.
    return isAboutAlike(item) ? [whole, ...item.choices.map((c) => c.hanzi)].join('。') : whole;
  } },
  translation: { items: translations, text: (id) => translations.find((x) => x.id === id)!.answers[0]!.hanzi },
  sandhi: { items: sandhi, text: (id) => sandhi.find((x) => x.id === id)!.hanzi },
};
/** Those with words that the learner knows. */
const exercises = (state: State, mode: Mode, count: number, today: string, random: Random): Pick[] => {
  const { items, text } = EXERCISES[mode]!;
  /** Small differences between words are asked more often. */
  const more = (x: { id: string }) => (mode === 'blank' && isAboutAlike(grammar.find((g) => g.id === x.id)!) ? 3 : 1);
  return pickItems(state, items.filter((x) => canRead(state, text(x.id))), count, today, random, more).map((x) => ({ mode, itemId: x.id }));
};

/** Reviews first. With too few of them, words that come back soonest. */
const pickReviews = (state: State, words: Word[], count: number, today: string, random: Random): Word[] =>
  pickItems(state, words.filter((w) => !isFresh(state.progress[w.id])), count, today, random);

const others = (state: State, today: string, canListen: boolean, random: Random): Pick[] => {
  const one = (mode: Mode) => exercises(state, mode, 1, today, random);
  return [...one('blank'), ...one(random() < 0.6 ? 'translation' : 'sandhi'), ...buildSentences(state, 1, today, random), ...buildNumbers(state, DRILLS, canListen && random() < 0.5, 1, random)];
};

/** At least this many words to review in the main session, however many new ones there are. */
const LEAST_REVIEWS = 10;
/**
 * The main session of the day. A new word is checked and taught, then asked three times a little later,
 * so it counts for four questions. The rest are reviews and four mixed exercises.
 */
export function buildSession(state: State, today: string, canListen: boolean, random: Random = Math.random): Pick[] {
  const fresh = newWords(state, today).slice(0, ROUND_NEW).map((w): Pick => ({ mode: 'new', itemId: w.id }));
  const extra = others(state, today, canListen, random);
  const room = Math.max(LEAST_REVIEWS, SESSION_SIZE - extra.length - 3 * fresh.length);
  const reviews = pickReviews(state, activeWords(state), room, today, random);
  const picks: Pick[] = reviews.map((w) => ({ itemId: w.id, mode: modeFor(state.progress[w.id], canListen, random) }));
  // With few words, ask some of them a second time in another way.
  if (!fresh.length) {
    for (const w of reviews.slice(0, room - reviews.length)) {
      const first = picks.find((p) => p.itemId === w.id)!.mode;
      picks.push({ itemId: w.id, mode: modeFor(state.progress[w.id], canListen, random, first) });
    }
  }
  const mixed = shuffle([...picks, ...extra], random);
  // New words come early, two reviews apart, so that there is time to ask them again.
  fresh.forEach((pick, i) => mixed.splice(Math.min(mixed.length, 1 + i * 2), 0, pick));
  return mixed;
}

/** One round of a single quiz mode. Only words that were taught before, with some of those that are wanted most. */
export function buildModeSession(state: State, mode: Mode, today: string, random: Random = Math.random, count = 10, wanted: Word[] = []): Pick[] {
  if (mode in EXERCISES) return shuffle(exercises(state, mode, count, today, random), random);
  if (mode === 'build') return buildSentences(state, count, today, random);
  if (mode === 'tones') return buildTones(state, count, random);
  // Today's new words get another turn, then those that are wanted, then whatever is due.
  const words = activeWords(state);
  const todays = words.filter((w) => {
    const p = state.progress[w.id];
    return p && !isFresh(p) && p.box <= 2 && p.lastSeen === today && !isDue(p, today);
  });
  const first = shuffle(todays, random).slice(0, Math.floor(count / 2));
  first.push(...wanted.filter((w) => !first.includes(w)).slice(0, Math.floor(count / 3)));
  const rest = pickReviews(state, words.filter((w) => !first.includes(w)), count - first.length, today, random);
  return shuffle([...first, ...rest], random).map((w) => ({ mode, itemId: w.id }));
}

/**
 * Words that passed the word check, asked in writing: from English, by ear, or from the characters.
 * Half of them are those that are wanted, from English, because that is how they are needed.
 */
export function buildKnownSession(state: State, today: string, canListen: boolean, random: Random = Math.random, wanted: Word[] = []): Pick[] {
  const first = wanted.filter((w) => state.progress[w.id]?.box! >= 3).slice(0, SESSION_SIZE / 2);
  const known = activeWords(state).filter((w) => !isFresh(state.progress[w.id]) && state.progress[w.id]!.box >= 3 && !first.includes(w));
  /** Words that were never typed come first, and one that was typed today can wait. */
  const weight = (w: Word) => {
    const p = state.progress[w.id]!;
    const typed = (['spelling', 'listening'] as Skill[]).filter((s) => p.skills[s]?.right).length;
    return 6 ** (2 - typed) * (typed && p.lastSeen === today ? 0.05 : 1);
  };
  const words = pickWeighted(known, weight, SESSION_SIZE - first.length, random);
  return shuffle([
    ...first.map((w): Pick => ({ itemId: w.id, mode: 'fromEnglish' })),
    ...words.map((w) => ({ itemId: w.id, mode: modeFor(state.progress[w.id], canListen, random, 'meaning') })),
  ], random);
}

const practised = (state: State, day: string): boolean => dayCounts(state.days[day]);
const saved = (state: State, day: string): boolean => !!state.days[day]?.saved;

/** Days in a row. An emergency day keeps the streak alive but adds nothing. Today only breaks it once it is over. */
export function streak(state: State, today: string): number {
  let day = practised(state, today) ? today : addDays(today, -1);
  let n = 0;
  for (; practised(state, day) || saved(state, day); day = addDays(day, -1)) if (practised(state, day)) n++;
  return n;
}

/** Monday to Sunday of the week that `today` is in. */
export function week(state: State, today: string): { day: string; done: boolean; saved: boolean }[] {
  const monday = weekStart(today);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, done: practised(state, day), saved: saved(state, day) }));
}

/** Two a week. People keep a strict goal for longer when it has a small reserve. */
const EMERGENCY_DAYS = 2;
export const emergencyLeft = (state: State, today: string): number => EMERGENCY_DAYS - week(state, today).filter((d) => d.saved).length;

/** The missed days since the last good one, if emergency days can still cover them. Before the first day of the plan nothing is missed. */
export function daysToSave(state: State, today: string): string[] {
  const missed: string[] = [];
  const first = state.plan?.start ?? '';
  for (let day = addDays(today, -1); day >= first && !practised(state, day) && !saved(state, day); day = addDays(day, -1)) {
    if (missed.unshift(day) > 2 * EMERGENCY_DAYS) return [];
  }
  const fits = missed.every((day) => missed.filter((d) => weekStart(d) === weekStart(day)).length <= emergencyLeft(state, day));
  return fits ? missed : [];
}

import lessonsJson from '../data/phonics.json';
import { strength } from './drills';
import { difference, markName, SOUND } from './mixups';
import { readLine, type Line } from './plan';
import { shuffle, type Random } from './random';
import type { Pick } from './scheduler';
import type { State } from './types';

export interface SoundCard {
  title: string;
  text: string;
  /** Two syllables next to each other, with a space between them. */
  compare?: string[];
  /** Words of one character with the sound: characters, pinyin and English with | between them. */
  words?: string[];
}
/** A question about the lesson. The first option is the right one. */
export interface SoundAsk {
  ask: string;
  /** A syllable to read. It is said, too. */
  show?: string;
  /** Or a character to look at. */
  char?: string;
  /** Said after the answer, if it is not the syllable that is shown. */
  say?: string;
  options: string[];
  why: string;
}
/** How pinyin is read, or how the sound of a character can be guessed. Two cards and six questions, about two minutes. */
export interface SoundLesson {
  id: string;
  title: string;
  /** For the list of today. */
  short: string;
  /** What to do to hear or say the difference, shown after a mistake. Without it the difference is named. */
  tip?: string;
  cards: SoundCard[];
  /** Two syllables to tell apart by ear, by name. */
  pairs: string[];
  asks: SoundAsk[];
}
export const SOUND_LESSONS = lessonsJson as SoundLesson[];

export const soundLessonOf = (id: string): SoundLesson | undefined => SOUND_LESSONS.find((l) => l.id === id);
export const soundProgressId = (id: string): string => `${SOUND}${id}`;

/** Right answers in a lesson that are enough to go on, of six. */
const ENOUGH = 4;
/** After this many days with the same lesson the next one comes anyway. What is still mixed up comes back in Weak words. */
const TRIES = 2;
/** Pairs of earlier lessons on a day without a new one. */
const REVIEW = 4;

/** The sound lesson of the day: one a day, in their order. Null once today's or all of them are done. */
export function soundLessonToday(state: State, today: string): SoundLesson | null {
  const had = state.plan?.sounds ?? {};
  if (!state.plan || Object.values(had).some((x) => x.day === today)) return null;
  return SOUND_LESSONS.find((l) => !had[l.id]?.done) ?? null;
}

/** p3/zhi1/ji1: the first one is said. Which one that is, is left to chance, so that nobody can work it out. */
const pairPick = (lesson: SoundLesson, pair: string, random: Random): Pick => {
  const names = pair.split(' ');
  return { mode: 'soundPair', itemId: [lesson.id, ...(random() < 0.5 ? names : names.reverse())].join('/') };
};

/** The two cards of a lesson and its questions, or some pairs of the lessons that went worst. */
export function buildSounds(state: State, today: string, random: Random = Math.random): { picks: Pick[]; lesson: boolean } {
  const lesson = soundLessonToday(state, today);
  if (lesson) {
    const cards = lesson.cards.map((_, i): Pick => ({ mode: 'sound', itemId: `${lesson.id}/${i}` }));
    const asks = lesson.asks.map((_, i): Pick => ({ mode: 'sound', itemId: `${lesson.id}/ask${i}` }));
    return { picks: [...cards, ...shuffle([...asks, ...lesson.pairs.map((pair) => pairPick(lesson, pair, random))], random)], lesson: true };
  }
  const had = SOUND_LESSONS.filter((l) => state.plan?.sounds?.[l.id]);
  const picks = shuffle(had, random)
    .sort((a, b) => strength(state.progress[soundProgressId(a.id)]) - strength(state.progress[soundProgressId(b.id)]))
    .slice(0, REVIEW)
    .map((l) => pairPick(l, shuffle(l.pairs, random)[0]!, random));
  return { picks, lesson: false };
}

/** Writes down the lesson of a round, if all of its questions were answered. Without the sound some of them are left out, and then it comes again. */
export function finishSounds(state: State, results: { mode: string; itemId: string; outcome: string }[], today: string): void {
  const lesson = soundLessonToday(state, today);
  if (!lesson) return;
  const own = results.filter((r) => ['sound', 'soundPair'].includes(r.mode) && r.itemId.startsWith(`${lesson.id}/`));
  if (own.length < lesson.pairs.length + lesson.asks.length) return;
  const tries = (state.plan!.sounds?.[lesson.id]?.tries ?? 0) + 1;
  const done = tries >= TRIES || own.filter((r) => r.outcome === 'correct').length >= ENOUGH;
  state.plan!.sounds = { ...state.plan!.sounds, [lesson.id]: { day: today, tries, ...(done ? { done } : {}) } };
}

/** A card, a question, or a pair of a lesson. Null if there is no such thing any more. */
export function readSound(itemId: string): { lesson: SoundLesson; card?: SoundCard; ask?: SoundAsk; pair?: [said: string, other: string] } | null {
  const [id = '', part = '', other] = itemId.split('/');
  const lesson = soundLessonOf(id);
  if (!lesson) return null;
  if (other) return { lesson, pair: [part, other] };
  const ask = part.startsWith('ask') ? lesson.asks[Number(part.slice(3))] : undefined;
  const card = lesson.cards[Number(part)];
  return ask ? { lesson, ask } : card ? { lesson, card } : null;
}

export const tipFor = (lesson: SoundLesson, pair: [string, string]): string => lesson.tip ?? difference(...pair);

export const wordsOf = (card: SoundCard): Line[] => (card.words ?? []).map(readLine);
/** Single syllables are said by a real person. There is no recording of one without a tone, so its character is said. */
export const sayWord = ({ hanzi, pinyin }: Line): string => (pinyin.normalize('NFD') === pinyin ? hanzi : pinyin);
/** What a card says by itself: its first two sounds, or its first word. */
export const firstSaid = (card: SoundCard): string => (card.compare ? card.compare[0]!.replace(' ', ', ') : sayWord(wordsOf(card)[0]!));

/** Everything that a pick of a sound lesson can say, to load it early. */
export function saidInSound(itemId: string): string[] {
  const { card, ask, pair } = readSound(itemId) ?? {};
  if (pair) return pair.map(markName);
  if (ask) return [ask.say ?? ask.show!];
  return card ? [...(card.compare ?? []).flatMap((two) => two.split(' ')), ...wordsOf(card).map(sayWord)] : [];
}

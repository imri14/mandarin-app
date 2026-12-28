import { starterLessons } from './content';
import type { ParsedWord } from './parseVocab';
import { pinyinKey } from './pinyin';
import type { Lesson, State, Word } from './types';

export const wordKey = (w: { hanzi: string; pinyin: string }): string => `${w.hanzi}|${pinyinKey(w.pinyin, w.hanzi)}`;

/** Splits on slashes and semicolons but keeps notes in brackets, which the Library shows. */
export const toMeanings = (english: string): string[] =>
  english
    .split(/[/;；](?![^(]*\))/)
    .map((s) => s.trim())
    .filter(Boolean);

export const showMeanings = (w: Word): string => w.meanings.join(' / ');

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The words to learn now. The others wait. */
export const activeWords = (state: State): Word[] => state.words.filter((w) => !w.later);

/** Adds words to a lesson. A word that is already there keeps its progress and gains the lesson. */
export function addWords(
  state: State,
  lessonId: string,
  parsed: (Pick<ParsedWord, 'hanzi' | 'pinyin' | 'english'> & Pick<Word, 'later'>)[],
  now: Date,
): { added: number; merged: number } {
  const byKey = new Map(state.words.map((w) => [wordKey(w), w]));
  let added = 0;
  let merged = 0;
  for (const p of parsed) {
    const key = wordKey(p);
    const known = byKey.get(key);
    if (known) {
      if (!known.lessonIds.includes(lessonId)) known.lessonIds.push(lessonId);
      const have = new Set(known.meanings.map((m) => m.toLowerCase()));
      known.meanings.push(...toMeanings(p.english).filter((m) => !have.has(m.toLowerCase())));
      if (!p.later) delete known.later;
      merged++;
      continue;
    }
    const word: Word = {
      id: newId(),
      hanzi: p.hanzi,
      pinyin: p.pinyin,
      altPinyin: [],
      meanings: toMeanings(p.english),
      lessonIds: [lessonId],
      createdAt: now.toISOString(),
      ...(p.later ? { later: true } : {}),
    };
    state.words.push(word);
    byKey.set(key, word);
    added++;
  }
  return { added, merged };
}

/** A lesson name without capitals, spaces and the kind of apostrophe, which phones change by themselves. */
const plainName = (name: string): string => name.toLowerCase().replace(/\s/g, '').replace(/[‘’]/g, "'");
const withoutTopic = (name: string): string => plainName(name).replace(/[:：].*/, '');

/** "Lesson 5" and "Lesson 5: I'm off today" are one lesson. With two different topics they are not. */
const sameNumber = (a: string, b: string): boolean =>
  /\d/.test(withoutTopic(a)) && (plainName(a) === withoutTopic(b) || plainName(b) === withoutTopic(a));

/** Finds a lesson by name, or makes it. */
export function lessonNamed(state: State, name: string, now: Date): Lesson {
  const clean = name.trim();
  const found =
    state.lessons.find((l) => plainName(l.name) === plainName(clean)) ?? state.lessons.find((l) => sameNumber(l.name, clean));
  if (found) return found;
  const lesson = { id: newId(), name: clean, createdAt: now.toISOString() };
  state.lessons.push(lesson);
  return lesson;
}

const LATER = 'later ';
const NOW = 'now ';
/** Remembers something that is done once on every phone. False if it was done before. */
function first(state: State, mark: string): boolean {
  if (state.seeded.includes(mark)) return false;
  state.seeded.push(mark);
  return true;
}

/** A word that is rare in everyday talk is put off once, and comes back once when its week begins. */
export function putOff(state: State, keys: string[]): void {
  const fresh = keys.filter((key) => first(state, LATER + key));
  if (!fresh.length) return;
  for (const word of state.words) if (fresh.includes(wordKey(word))) word.later = true;
}
export function bringBack(state: State, keys: string[]): void {
  for (const word of state.words) {
    if (word.later && keys.includes(wordKey(word)) && first(state, NOW + wordKey(word))) delete word.later;
  }
}
/** The learner's own choice. The plan does not change it again. */
export function setLater(state: State, word: Word, later: boolean): void {
  for (const mark of [LATER, NOW]) first(state, mark + wordKey(word));
  if (later) word.later = true;
  else delete word.later;
}

/** Starter words whose English was put right later: the characters, the old text and the new one. */
const CORRECTED = [
  ['吗', 'yes / no question particle', 'question particle (for yes-no questions)'],
  ['休息', 'to rest', 'to rest / to have a day off'],
  ['做', 'to do', 'to do / to make'],
  ['菜', 'dish / course', 'dish / course / vegetables'],
] as const;

/** Adds starter words that this phone has not had yet, so new ones in vocab.json also arrive later. */
export function seedStarterWords(state: State, now: Date): void {
  for (const [hanzi, before, after] of CORRECTED) {
    const word = state.words.find((w) => w.hanzi === hanzi && showMeanings(w) === before);
    if (word) word.meanings = toMeanings(after);
  }
  starterLessons.forEach(({ lesson, words }, i) => {
    const fresh = words.filter((w) => !state.seeded.includes(wordKey(w)));
    state.seeded.push(...fresh.map(wordKey));
    // Words that were pasted in before stay in the lesson they were pasted into, so that none is listed twice.
    const have = new Set(state.words.map(wordKey));
    const missing = fresh.filter((w) => !have.has(wordKey(w)));
    if (!missing.length) return;
    // A millisecond apart, so the lessons keep their order.
    const at = new Date(now.getTime() + i);
    addWords(state, lessonNamed(state, lesson, at).id, missing, at);
  });
  putOff(state, starterLessons.flatMap((l) => l.words).filter((w) => w.later).map(wordKey));
}

export function deleteWord(state: State, id: string): void {
  const lessonIds = state.words.find((w) => w.id === id)?.lessonIds ?? [];
  state.words = state.words.filter((w) => w.id !== id);
  delete state.progress[id];
  state.lessons = state.lessons.filter(
    (l) => !lessonIds.includes(l.id) || state.words.some((w) => w.lessonIds.includes(l.id)),
  );
}

/** The lesson added last that still has words. */
export const newestLesson = (state: State): Lesson | undefined =>
  [...state.lessons].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

/** Two words mean the same if they share a meaning. Notes in brackets count: they tell 两 from 二. */
export function shareMeaning(a: Word, b: Word): boolean {
  const other = b.meanings.map((m) => m.toLowerCase());
  return a.meanings.some((m) => other.includes(m.toLowerCase()));
}

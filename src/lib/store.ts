import { dayOf } from './dates';
import { beginDay } from './goals';
import { addOldMinutes, addUnitWords, newPlan, UNITS } from './plan';
import type { PlanRecord, State } from './types';
import { seedStarterWords } from './words';

const KEY = 'mandarin-app';
const BROKEN_KEY = 'mandarin-app-unreadable';

export const emptyState = (): State => ({
  version: 1,
  words: [],
  lessons: [],
  progress: {},
  days: {},
  seeded: [],
  lastExport: null,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string';
const isTextList = (x: unknown): x is string[] => Array.isArray(x) && x.every(isText);
const isNumber = (x: unknown): x is number => typeof x === 'number';

const isPlan = (x: unknown): x is PlanRecord =>
  isObject(x) &&
  [x.start, x.since].every(isText) &&
  [x.month, x.unit, x.minutes].every(isNumber) &&
  Number.isInteger(x.unit) && (x.unit as number) in UNITS &&
  [x.talks, x.notes].every(isObject) &&
  isTextList(x.reached) &&
  Array.isArray(x.lessonDays) && x.lessonDays.every(isNumber) &&
  Array.isArray(x.sentences) && x.sentences.every((s) => isObject(s) && isText(s.day) && isText(s.text)) &&
  [x.homework, x.homeworkParts].every((list) => list === undefined || (isObject(list) && Object.values(list).every(isTextList))) &&
  (x.lessons === undefined || (isObject(x.lessons) && Object.values(x.lessons).every(isText))) &&
  (x.written === undefined || (isObject(x.written) && Object.values(x.written).every((w) => isObject(w) && isText(w.day) && isNumber(w.run)))) &&
  (x.checks === undefined || (isObject(x.checks) && Object.values(x.checks).every((c) => isObject(c) && isNumber(c.asked) && isNumber(c.back)))) &&
  (x.conversations === undefined || (isObject(x.conversations) && Object.values(x.conversations).every((c) => isObject(c) && isText(c.day) && Array.isArray(c.turns) && c.turns.every(isNumber))));

/** Reads a backup or saved data. Throws a readable message if it is not from this app. */
export function parseState(json: string): State {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObject(data) || !Array.isArray(data.words) || !Array.isArray(data.lessons)) {
    throw new Error('This file is not a backup from this app.');
  }
  if (data.version !== 1) throw new Error('This backup is from a newer version of the app.');
  const wordsFine = data.words.every(
    (w) =>
      isObject(w) &&
      isText(w.id) &&
      isText(w.hanzi) &&
      isText(w.pinyin) &&
      isText(w.createdAt) &&
      isTextList(w.meanings) &&
      isTextList(w.altPinyin) &&
      isTextList(w.lessonIds),
  );
  const lessonsFine = data.lessons.every((l) => isObject(l) && isText(l.id) && isText(l.name) && isText(l.createdAt));
  const progressFine =
    isObject(data.progress) &&
    Object.values(data.progress).every(
      (p) =>
        isObject(p) &&
        isNumber(p.box) &&
        isText(p.dueDate) &&
        isObject(p.skills) &&
        Array.isArray(p.recentMistakes) &&
        (p.recent === undefined || Array.isArray(p.recent)),
    );
  const daysFine =
    isObject(data.days) &&
    Object.values(data.days).every(
      (d) => isObject(d) && isNumber(d.answered) && isNumber(d.correct) && [d.minutes, d.time, d.heard].every((n) => n === undefined || isNumber(n)) && (d.done === undefined || isObject(d.done)),
    );
  if (!wordsFine || !lessonsFine || !progressFine || !daysFine) throw new Error('This backup is damaged.');
  const { plan, ...rest } = data as unknown as State;
  return {
    ...emptyState(),
    ...rest,
    seeded: isTextList(data.seeded) ? data.seeded : [],
    lastExport: isText(data.lastExport) ? data.lastExport : null,
    ...(isPlan(plan) ? { plan } : {}),
  };
}

/** Set when progress cannot be saved, for example in a private tab. The screens show it. */
export let saveProblem: string | null = null;

function load(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return parseState(raw);
  } catch (error) {
    if (raw === null) saveProblem = 'This browser is not letting the app save your progress.';
    else {
      // Keep the unreadable data instead of overwriting it.
      localStorage.setItem(BROKEN_KEY, raw);
      saveProblem = `Your saved data could not be read, so the app started fresh. ${(error as Error).message}`;
    }
  }
  return emptyState();
}

export const state: State = load();

/** Adds what is new since the last visit: starter words, the plan, the words of the weeks that have begun, and a new week. */
export function prepare(now = new Date()): void {
  seedStarterWords(state, now);
  addOldMinutes(state);
  state.plan ??= newPlan(dayOf(now));
  addUnitWords(state, now);
  beginDay(state, dayOf(now), now);
}
prepare();

let saved = (): void => {};
/** Calls this after every change. */
export const onSave = (then: () => void): void => void (saved = then);

export function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    saveProblem = 'Your progress could not be saved. Export a backup from Settings.';
  }
  saved();
}
save();
// Asks the browser not to clear the data when space runs low. It may say no.
void globalThis.navigator?.storage?.persist?.().catch(() => {});

export function replaceState(next: State): void {
  Object.assign(state, next);
  // An older backup does not have the newest starter words, or no plan.
  prepare();
  save();
}

/** Takes over what another open tab of the app has saved, so that this one cannot overwrite it later. */
export function onOtherTab(changed: () => void): void {
  addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    Object.assign(state, parseState(e.newValue));
    changed();
  });
}

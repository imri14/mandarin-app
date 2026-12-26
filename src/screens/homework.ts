import { app, go, leave, startSession } from '../app';
import { big, readyToDraw } from '../characters';
import { credit, finish, todayText } from '../flow';
import { dayOf, shortDate } from '../lib/dates';
import { answersToTalk, HOMEWORK, homeworkPicks, homeworkToday, lastDay, linesToRead, nextPart, partsLeft, partsOf, talkAnswers, talkQuestions, wordsToCopy, type Homework } from '../lib/homework';
import { canTakePhoto, onScreen } from '../lib/paper';
import type { Line } from '../lib/plan';
import { canRecord, loadRecording, saveRecording } from '../lib/recorder';
import { speak } from '../lib/speech';
import { state } from '../lib/store';
import type { Word } from '../lib/types';
import { lookOf, paint } from '../look';
import { dropRest, keepRest, restOf } from '../rounds';
import { stage } from '../stage';
import { button, h, py, speakerButton, zh, type Child } from '../ui';
import { card } from './answers';
import { fingerWords, screenButton } from './finger';
import { canBeRead, photoPage, savePage } from './photo';
import { heardAnswers, sayIt } from './hear';
import { player, take } from './take';
import { lineList, shareButton } from './talk';

/** The tutor asks for 30 to 45 seconds. */
const TALK_SECONDS = 45;

/** The tutor asks for each word three times. */
const COPIES = 3;

/**
 * One card after the other. Words to write end with a photo of the page, or they are written on the screen.
 * Then this part of the homework is done.
 */
function cards(list: ((next: HTMLButtonElement) => Child[])[], line: string, written?: Word[]): HTMLElement {
  const today = todayText();
  const photo = canTakePhoto() ? written : undefined;
  const total = list.length + (photo ? 1 : 0);
  const { view, progress, show } = stage(leave);
  const end = (line: string): void => {
    dropRest('homework', today);
    finish('homework', line);
  };
  const makePhotoPage = () => photo && photoPage({
    words: photo,
    times: COPIES,
    optional: true,
    show(last, ...content) {
      progress(last ? total : list.length, total);
      show(h('div', { class: 'tap' }, ...content));
    },
    done(results) {
      if (results) savePage(photo, results, today, () => true);
      end(results ? `${canBeRead(results)} ${line}` : line);
    },
  });
  let askForPhoto: ReturnType<typeof makePhotoPage>;
  /** Left in the middle, it goes on from here. */
  const keep = (at: number) => at && keepRest('homework', today, { queue: [], total, finished: at, results: [], taught: [] });
  const onTheScreen = written && fingerWords({
    words: written,
    today,
    times: () => COPIES,
    memory: () => false,
    looked: () => true,
    show(at, view) {
      keep(at);
      progress(at, list.length);
      show(view);
    },
    onPaper: () => open(0),
    done: (result) => end(`${result} ${line}`),
  });
  const open = (at: number): void => {
    const make = list[at];
    if (make && onTheScreen && onScreen(state, today, 'homework')) return onTheScreen(at);
    askForPhoto ??= makePhotoPage();
    if (!make && !askForPhoto) return end(line);
    keep(at);
    if (!make) return askForPhoto!();
    progress(at, total);
    const next = button(at + 1 < total ? 'Next' : 'Done', () => open(at + 1), 'primary next');
    show(h('div', { class: 'tap' }, ...make(next), h('div', { class: 'onward' }, next, written && screenButton('homework', () => open(at)))));
  };
  open(restOf('homework', today)?.finished ?? 0);
  return view;
}

const copyCard = (word: Word): Child[] => [
  card(word, 'Write it three times, on a new line'),
  h('p', { class: 'muted center' }, 'Tap it to see it written again.'),
];

/** A sentence to read. It can be recorded, and then the app says what was right. */
function readCard(line: Line, next: HTMLButtonElement): Child[] {
  const { hanzi, pinyin, english } = line;
  void speak(hanzi);
  const card = h('section', { class: 'prompt card' },
    h('p', { class: 'ask' }, 'Read it out loud three times'),
    big(hanzi),
    py(pinyin, 'under', hanzi),
    h('p', { class: 'muted' }, english),
    speakerButton(hanzi, 'large'));
  if (!canRecord()) return [card];
  next.className = 'quiet next';
  return [card, sayIt({ line, card, enough: () => (next.className = 'primary next') })];
}

/**
 * All answers in one recording, and then right ones to compare with. When the homework is done, it opens with
 * the recording, to send it, to play it in the lesson, or to make a better one.
 */
function talk(homework: Homework, line: string): HTMLElement {
  const over = !nextPart(state, homework);
  const id = `homework-${homework.id}`;
  const questions = talkQuestions(homework);
  const { view, progress, show } = stage(leave);
  const page = (at: number, ...content: Child[]): void => {
    progress(at, 3);
    show(h('div', { class: 'tap' }, ...content));
  };
  const again = () => startSession(homeworkPicks(homework), 'extra', lookOf('homework', todayText()).colour);
  const onward = (label: string, open: () => void) => h('div', { class: 'onward' }, button(label, open, 'primary next'));

  const listen = () => page(0,
    h('h1', {}, 'Answer out loud'),
    h('p', { class: 'muted' }, 'Listen first. Then you record your answers.'),
    lineList(questions),
    onward('I’m ready', record));
  const record = () => page(1,
    h('p', { class: 'muted' }, 'All answers in one go, in 30 to 45 seconds.'),
    h('ol', { class: 'cover' }, ...questions.map((l) => h('li', {}, h('div', {}, zh(l.hanzi), ' ', py(l.pinyin, 'muted', l.hanzi))))),
    take(TALK_SECONDS, 'Start recording', heard, 'Short pauses are fine.'));
  const compare = (sound: Blob | null, day: string) => page(over ? 3 : 2,
    h('h1', {}, sound ? 'Listen and compare' : 'Compare your answers'),
    sound && player(sound, 'Your answers'),
    sound && shareButton(sound, `homework-${day}`, 'Send it to your tutor'),
    h('h2', {}, `Right answers for ${shortDate(day)}`),
    sound ? heardAnswers(sound, answersToTalk(homework, day)) : lineList(talkAnswers(homework, day)),
    button('Record it again', record, 'quiet'),
    over && homework.questions ? onward('Ask me the questions again', again) : onward('Done', () => finish('homework', line, 0)));

  let counted = over;
  function heard(sound: Blob | null): void {
    // It counts as soon as it is made, and only once.
    if (!counted) credit('homework');
    counted = true;
    if (sound) void saveRecording(id, sound);
    compare(sound, todayText());
  }

  // The right answers depend on the day of the recording.
  if (over) void loadRecording(id).then((sound) => compare(sound, sound instanceof File ? dayOf(new Date(sound.lastModified)) : lastDay(state, homework)!));
  else listen();
  return view;
}

/** The parts of the homework that are not questions. */
export function homeworkScreen(): HTMLElement {
  const today = todayText();
  const homework = HOMEWORK.find((x) => x.id === app.homework) ?? homeworkToday(state, today);
  app.homework = null;
  const part = homework ? nextPart(state, homework) ?? 'talk' : 'questions';
  if (!homework || part === 'questions') {
    queueMicrotask(() => go('today'));
    return h('div');
  }
  paint(lookOf('homework', today).colour);
  const parts = partsOf(homework);
  const at = parts.length - partsLeft(state, homework) + 1;
  const line = at < parts.length ? `Part ${at} of ${parts.length} is done.` : 'All of your homework is done.';
  if (part === 'talk') return talk(homework, line);
  if (part === 'copy') {
    const words = wordsToCopy(state, homework);
    void readyToDraw(words.map((w) => w.hanzi));
    return cards(words.map((w) => () => copyCard(w)), line, words);
  }
  const { readAlso } = homework;
  return cards([
    ...linesToRead(homework).map((l) => (next: HTMLButtonElement) => readCard(l, next)),
    ...(readAlso ? [() => [h('section', { class: 'prompt card' }, h('p', { class: 'ask' }, 'Read this out loud three times too'), h('p', { class: 'text' }, readAlso))]] : []),
  ], line);
}

import { checkAnswers, checkReading, prepareEar } from '../ear';
import type { LineCheck, Said } from '../lib/ear/check';
import { cut } from '../lib/glossary';
import { hanOnly } from '../lib/pinyin';
import type { Line } from '../lib/plan';
import { record, type Recording } from '../lib/recorder';
import { playRecording } from '../lib/recordings';
import { hush, speak } from '../lib/speech';
import { state } from '../lib/store';
import { wait } from '../stage';
import { button, h, icon, ICONS, py, SPEAKER, speakerButton, zh, type Child } from '../ui';
import { lineList } from './talk';

/** The longest recording of one line, in seconds. */
const LONGEST = 20;
/** After a recording, a phone needs a moment before it plays sound as loud as before. */
export const SWITCH = 250;
/** More than this at once is too much to work on. */
const MOST_SLIPS = 3;
/** After so many recordings of a line it is good enough to go on. */
const TRIES = 2;

const isRight = ({ verdict }: Said): boolean => verdict === 'right';
export const allRight = ({ clear, said }: LineCheck): boolean => clear && said.every(isRight);

/** The line with its pinyin under it. What was said in another way is marked. */
export function heardLine(hanzi: string, said: Said[]): HTMLElement {
  let at = 0;
  const words = cut(state, hanOnly(hanzi)).map(({ text, isWord }) => {
    const chars = [...text].map(() => said[at++]).filter((s) => s !== undefined);
    return h('span', { class: 'whole', 'data-word': isWord && text }, ...chars.map((s) => h('ruby', { class: !isRight(s) && 'off' }, s.char, h('rt', {}, s.pinyin))));
  });
  return h('p', { lang: 'zh-CN', class: 'zh heard' }, ...words);
}

/** What was different, one line for each. */
export const slips = (said: Said[]): HTMLElement =>
  h('ul', { class: 'slips' }, ...said.filter((s) => !isRight(s)).slice(0, MOST_SLIPS).map(({ char, verdict, like }) => {
    const what: Child[] = verdict === 'missing' ? ['I didn’t hear it'] : ['sounded like ', py(like!)];
    return h('li', {}, zh(char), h('span', {}, ...what));
  }));

export const listening = (): HTMLElement => h('p', { class: 'muted live', role: 'status' }, 'Listening to your recording');

interface Reading {
  line: Line;
  /** The question with the line in it, which makes room for the result. */
  card: HTMLElement;
  /** The line was right, or was said often enough. */
  enough: () => void;
}
/** A button to record one line. The app then says which syllables were right, and what the others sounded like. */
export function sayIt({ line, card, enough }: Reading): HTMLElement {
  const view = h('div', { class: 'say-it' });
  const before = [...card.childNodes];
  let tries = 0;
  // It takes a few seconds, and there is time for it now.
  prepareEar().catch(() => {});

  function ready(label: string, cls = 'primary'): void {
    view.replaceChildren(h('button', { type: 'button', class: `${cls} with-icon`, onclick: () => void run() }, icon(ICONS.mic), label));
  }

  async function run(): Promise<void> {
    hush();
    view.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const recording = await record();
    if (!recording) {
      enough();
      return view.replaceChildren(h('p', { class: 'muted center' }, 'The app can’t use the microphone, so nothing is checked.'));
    }
    if (!view.isConnected) return void recording.stop();
    card.replaceChildren(...before);
    listenTo(recording);
  }

  function listenTo(recording: Recording): void {
    const from = Date.now();
    let over = false;
    const stop = async () => {
      if (over) return;
      over = true;
      clearInterval(timer);
      const sound = await recording.stop();
      if (!view.isConnected) return;
      if (!sound) return ready('Record it again');
      view.replaceChildren(listening());
      try {
        const check = await checkReading(sound, line);
        if (view.isConnected) result(sound, check);
      } catch {
        if (view.isConnected) unchecked(sound);
      }
    };
    // The microphone goes off when the screen is left, too.
    const timer = setInterval(() => (!view.isConnected || Date.now() - from > LONGEST * 1000) && void stop(), 250);
    view.replaceChildren(h('div', { class: 'row halves' }, h('p', { class: 'muted live' }, icon(ICONS.mic), 'Recording'), button('Done', () => void stop(), 'primary')));
  }

  /** Theirs, and then the right one after it. */
  const both = async (sound: Blob): Promise<void> => {
    await wait(SWITCH);
    if (view.isConnected && (await playRecording(sound)) && view.isConnected) await speak(line.hanzi);
  };
  const compare = (sound: Blob): HTMLElement =>
    h('button', { type: 'button', class: 'quiet with-icon', onclick: () => void both(sound) }, icon(SPEAKER), 'Hear yours, then the right one');

  function result(sound: Blob, check: LineCheck): void {
    const right = allRight(check);
    const isEnough = ++tries >= TRIES || right;
    if (!check.clear) {
      card.replaceChildren(...before);
      ready('Record it again', isEnough ? 'quiet' : 'primary');
      view.prepend(h('p', { class: 'notice', role: 'status' }, 'I can’t hear this sentence in your recording. Say all of it, close to the phone.'));
    } else {
      const count = check.said.filter((s) => !isRight(s)).length;
      card.replaceChildren(
        h('p', { class: `ask ${right ? 'right' : ''}`, role: 'status' }, right && icon(ICONS.check), right ? 'I heard every word right' : count === 1 ? 'One sound to say again' : `${count} sounds to say again`),
        heardLine(line.hanzi, check.said),
        ...(right ? [] : [slips(check.said)]),
        compare(sound));
      ready('Record it again', isEnough ? 'quiet' : 'primary');
    }
    if (isEnough) enough();
  }

  /** Without the part that hears, the learner compares. */
  function unchecked(sound: Blob): void {
    card.replaceChildren(...before, compare(sound));
    ready('Record it again', 'quiet');
    view.prepend(h('p', { class: 'muted center' }, 'The part that checks is not on this phone yet. It loads by itself over Wi-Fi. Until then, compare by ear.'));
    enough();
  }

  ready('Record and check');
  return view;
}

/** Right answers to each question. Once the recording is checked, they show how it was said there. */
export function heardAnswers(sound: Blob, questions: Line[][]): HTMLElement {
  const lines = questions.map((answers) => lineList(answers));
  const note = listening();
  const view = h('div', { class: 'heard-answers' }, note, ...lines);
  checkAnswers(sound, questions).then((found) => {
    const count = found.filter((x) => x !== null).length;
    note.className = 'muted';
    const other = 'If you said it in another way, that can be right too.';
    note.textContent = count === questions.length ? (count > 1 ? 'I found all of your answers.' : '') : count ? `I found ${count} of ${questions.length} answers. ${other}` : `I didn’t hear one of these answers. ${other}`;
    found.forEach((x, i) => {
      if (!x) return;
      const right = allRight(x.check);
      lines[i]!.replaceWith(h('div', { class: `written ${right ? 'right' : 'wrong'}` },
        h('p', {}, right && icon(ICONS.check), h('span', {}, right ? 'I heard every word right' : 'Say this again'), speakerButton(x.line.hanzi)),
        heardLine(x.line.hanzi, x.check.said),
        !right && slips(x.check.said)));
    });
  }).catch(() => note.remove());
  return view;
}

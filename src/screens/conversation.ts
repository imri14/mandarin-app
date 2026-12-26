import { leave } from '../app';
import { finish, todayText } from '../flow';
import { conversationToday, isHeld, levelsOf, lookAt, noteTurn, reader } from '../lib/conversations';
import { readLine, type Line } from '../lib/plan';
import { record } from '../lib/recorder';
import { playRecording } from '../lib/recordings';
import { hush, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { paint } from '../look';
import { lineToRead } from '../reading';
import { paced, speedButton } from '../speed';
import { stage, wait } from '../stage';
import { askToStop, button, h, icon, ICONS, plural, py, SPEAKER, zh } from '../ui';
import { heardAnswers, SWITCH } from './hear';
import { lineList } from './talk';

/** The two people to talk to: their pictures and names. */
const PEOPLE = [
  { face: '👩', name: 'Xiaomei' },
  { face: '👨', name: 'Xiaoming' },
];
/** Words that open the next questions, on the first screen. */
const NEXT_WORDS = 6;
/** The longest answer, in seconds. */
const LONGEST = 30;
/** Without a microphone, or if it may not be used, the answers are not recorded. */
let noMic = false;

const chips = (words: Word[]): HTMLElement =>
  h('div', { class: 'chips' }, ...words.map((w) => h('span', {}, zh(w.hanzi), py(w.pinyin, '', w.hanzi), h('small', {}, w.meanings[0]!))));

/**
 * Someone says something, and the learner answers out loud, then hears the own answer and a good one. The first round shows the words
 * and what to say. The second one is only by ear, as in real life. Only questions with known words are asked.
 */
export function conversationScreen(): HTMLElement {
  const today = todayText();
  const conversation = conversationToday(state, today);
  const { title, scene, turns, who } = conversation;
  const { all, open, words } = lookAt(state, conversation);
  const levels = levelsOf(state, conversation);
  const byEar = state.days[today]?.conversation?.now === 'ear';
  const { face, name } = PEOPLE[who]!;
  const queue = open.map((at) => ({ at, again: false }));
  let done = 0;
  /** What the other person says to the last answer. It comes together with the next question. */
  let reply: Line | null = null;
  const { view, progress, show } = stage(() => (done ? askToStop('Every question you answered counts.', leave) : leave()));
  paint('green');

  /** Only the newest one goes on, so a second tap starts again. */
  let turn = 0;
  const say = async (lines: Line[]): Promise<void> => {
    const mine = ++turn;
    for (const { hanzi } of lines) if (mine === turn && view.isConnected) await speak(hanzi, { rate: paced(0.75), who });
  };
  const picture = () => h('span', { class: 'picture', 'aria-hidden': 'true' }, face);
  /** A tap says it again, and shows the English and all of the pinyin. */
  const bubble = (line: Line): HTMLElement => {
    const english = h('span', { class: 'muted', hidden: true }, line.english);
    const text = lineToRead(line);
    return h('button', { type: 'button', class: 'said', onclick: () => {
      english.hidden = false;
      text.whole();
      void say([line]);
    } }, h('div', { class: 'bubble' }, picture(), text.view, english));
  };

  function start(): void {
    const task = byEar ? `Listen to ${name}, without reading. Answer out loud.` : `Listen to ${name}, and answer out loud. Then compare your answer with a good one.`;
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('span', { class: 'face' }, picture()),
        h('h1', {}, title),
        h('p', {}, scene),
        h('p', { class: 'muted' }, task)),
      words.length > 0 && h('div', {},
        h('h2', {}, `${open.length} of ${plural(all.length, 'question')} ${open.length === 1 ? 'is' : 'are'} open`),
        h('p', { class: 'muted' }, 'These words open the next ones:'),
        chips(words.slice(0, NEXT_WORDS))),
      button('Start', next, 'primary next')));
  }

  function next(): void {
    hush();
    progress(done, done + queue.length);
    const item = queue.shift();
    if (item) ask(item.at, item.again);
    else if (reply) goodbye(reply);
    else end();
  }

  function ask(at: number, again: boolean): void {
    const { says, you } = turns[at]!;
    const heard = [again ? null : reply, says ? readLine(says) : null].filter((line) => line !== null);
    reply = null;
    /** Someone who has read it has not understood it by ear. */
    let helped = !byEar;
    const task = h('p', { class: 'text long' }, byEar && says ? `Answer ${name}` : you);
    const said = h('div', { class: 'talked' });
    const read = () => said.replaceChildren(...heard.map(bubble));
    const help = button('Help me', () => {
      if (helped) hints.replaceChildren(chips(reader(state)(readLine(turns[at]!.answers[0]!).hanzi)));
      else read();
      if (helped) help.disabled = true;
      helped = true;
      task.textContent = you;
    }, 'quiet');
    const hints = h('div');
    if (helped) read();
    else if (heard.length) said.append(h('button', { type: 'button', class: 'speaker large main', 'aria-label': 'Hear it again', onclick: () => void say(heard) }, icon(SPEAKER)));
    const buttons = h('div', { class: 'row halves' });
    const ready = () => buttons.replaceChildren(help, noMic
      ? button('I’ve said it', () => compare(at, again, helped, null), 'primary')
      : h('button', { type: 'button', class: 'primary with-icon', onclick: () => void answer() }, icon(ICONS.mic), 'Answer'));
    /** Records until they are done. */
    async function answer(): Promise<void> {
      hush();
      turn++;
      buttons.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const recording = await record();
      if (!recording) {
        noMic = true;
        return ready();
      }
      if (!buttons.isConnected) return void recording.stop();
      const from = Date.now();
      let over = false;
      const stop = async () => {
        if (over) return;
        over = true;
        clearInterval(timer);
        const sound = await recording.stop();
        if (buttons.isConnected) compare(at, again, helped, sound);
      };
      // The microphone goes off when the screen is left, too.
      const timer = setInterval(() => (!buttons.isConnected || Date.now() - from > LONGEST * 1000) && void stop(), 250);
      buttons.replaceChildren(h('p', { class: 'muted live' }, icon(ICONS.mic), 'Recording'), button('Done', () => void stop(), 'primary'));
    }
    ready();
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' }, h('p', { class: 'ask' }, again ? 'Once more' : heard.length ? `${name} says` : 'Now you ask'), said, heard.length > 0 && speedButton(() => void say(heard)), task),
      hints,
      buttons));
    void say(heard);
  }

  function compare(at: number, again: boolean, helped: boolean, sound: Blob | null): void {
    const { says, answers, then } = turns[at]!;
    const lines = answers.map(readLine);
    /** Theirs, and then a good one right after it. */
    const both = async () => {
      const mine = ++turn;
      if (sound) {
        await wait(SWITCH);
        if (mine !== turn || !view.isConnected || !(await playRecording(sound))) return;
      }
      if (mine === turn && view.isConnected) await speak(lines[0]!.hanzi);
    };
    const answer = (right: boolean) => {
      turn++;
      const best = levels[at]!;
      levels[at] = right ? Math.max(best, helped || again ? 1 : 2) : Math.min(best, byEar ? 1 : 0);
      noteTurn(state, conversation, at, levels[at]!, today);
      save();
      if (!again) {
        done++;
        if (!right) queue.push({ at, again: true });
      }
      reply = then ? readLine(then) : null;
      next();
    };
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('p', { class: 'ask' }, sound ? 'Your answer, then a good one' : 'You could say'),
        (sound || (byEar && says)) && h('div', { class: 'talked' },
          byEar && says && bubble(readLine(says)),
          sound && h('button', { type: 'button', class: 'said', onclick: () => void both() }, h('div', { class: 'bubble other mine' }, icon(SPEAKER), 'Hear both again'))),
        sound ? heardAnswers(sound, [lines]) : lineList(lines)),
      h('p', { class: 'muted center' }, 'Did you say something like this?'),
      h('div', { class: 'row halves' }, button('Not yet', () => answer(false)), button('Yes', () => answer(true), 'primary'))));
    void both();
  }

  function goodbye(line: Line): void {
    reply = null;
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' }, h('p', { class: 'ask' }, `${name} says`), h('div', { class: 'talked' }, bubble(line))),
      button('Done', end, 'primary next')));
    void say([line]);
  }

  function end(): void {
    const answered = open.filter((at) => levels[at]! >= (byEar ? 2 : 1)).length;
    const result = isHeld(state, conversation) ? `You can hold this conversation: “${title}”.` : `${answered} of ${plural(open.length, 'question')} answered${byEar ? ' by ear' : ''}.`;
    finish('talk', result);
  }

  // Once the view is on the page.
  queueMicrotask(start);
  return view;
}

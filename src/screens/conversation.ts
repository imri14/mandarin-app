import { app, go, leave, startSession } from '../app';
import { finish, todayText } from '../flow';
import { CONVERSATIONS, conversationsSoFar, conversationToday, isHeld, levelsOf, lookAt, noteTurn, reader } from '../lib/conversations';
import { phase, readLine, UNITS, unitOf, type Line } from '../lib/plan';
import { buildWordSession } from '../lib/scheduler';
import { canSpeak, hush, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { paint } from '../look';
import { stage } from '../stage';
import { askToStop, button, h, icon, linkRow, pageHead, plural, py, SPEAKER, zh } from '../ui';
import { lineList } from './talk';

/** The two people to talk to: their pictures, names and voices. */
const PEOPLE = [
  { face: '👩', name: 'Xiaomei', pitch: 1.15 },
  { face: '👨', name: 'Xiaoming', pitch: 0.8 },
];
/** Words that open the next questions, on the first screen. */
const NEXT_WORDS = 6;

const chips = (words: Word[]): HTMLElement =>
  h('div', { class: 'chips' }, ...words.map((w) => h('span', {}, zh(w.hanzi), py(w.pinyin), h('small', {}, w.meanings[0]!))));

/**
 * Someone says something, and the learner answers out loud, then compares. The first round shows the words
 * and what to say. The second one is only by ear, as in real life. Only questions with known words are asked.
 */
export function conversationScreen(): HTMLElement {
  const today = todayText();
  const chosen = CONVERSATIONS.find((c) => c.id === app.conversation);
  app.conversation = null;
  const conversation = chosen ?? conversationToday(state, today);
  const { title, scene, turns, who } = conversation;
  const { all, open, words } = lookAt(state, conversation);
  const levels = levelsOf(state, conversation);
  const byEar = chosen ? open.length > 0 && open.every((i) => levels[i]) : state.days[today]?.conversation?.now === 'ear';
  const { face, name, pitch } = PEOPLE[who]!;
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
    for (const { hanzi } of lines) if (mine === turn && view.isConnected) await speak(hanzi, { rate: 0.75, pitch });
  };
  const picture = () => h('span', { class: 'picture', 'aria-hidden': 'true' }, face);
  /** A tap says it again and shows the English. */
  const bubble = (line: Line): HTMLElement => {
    const english = h('span', { class: 'muted', hidden: true }, line.english);
    return h('button', { type: 'button', class: 'said', onclick: () => {
      english.hidden = false;
      void say([line]);
    } }, h('div', { class: 'bubble' }, picture(), zh(line.hanzi), py(line.pinyin), english));
  };

  function start(): void {
    const task = byEar ? `Listen to ${name}, without reading. Answer out loud.` : `Listen to ${name}, and answer out loud. Then you see what you could say.`;
    const practise = () => startSession(buildWordSession(state, words.slice(0, 2 * NEXT_WORDS), today, canSpeak()), 'extra', 'green');
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('span', { class: 'face' }, picture()),
        h('h1', {}, title),
        h('p', {}, scene),
        h('p', { class: 'muted' }, open.length ? task : 'First learn some of its words. Then the first question opens.')),
      words.length > 0 && h('div', {},
        h('h2', {}, `${open.length} of ${plural(all.length, 'question')} ${open.length === 1 ? 'is' : 'are'} open`),
        h('p', { class: 'muted' }, 'These words open the next ones:'),
        chips(words.slice(0, NEXT_WORDS))),
      open.length ? button('Start', next, 'primary next') : button('Practise these words', practise, 'primary next'),
      chosen && open.length > 0 && words.length > 0 && button('Practise these words', practise, 'quiet')));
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
    show(h('div', { class: 'tap' },
      h('section', { class: 'prompt' }, h('p', { class: 'ask' }, again ? 'Once more' : heard.length ? `${name} says` : 'Now you ask'), said, task),
      hints,
      h('div', { class: 'row halves' }, help, button('I’ve said it', () => compare(at, again, helped), 'primary'))));
    void say(heard);
  }

  function compare(at: number, again: boolean, helped: boolean): void {
    const { says, answers, then } = turns[at]!;
    const lines = answers.map(readLine);
    const answer = (right: boolean) => {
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
        h('p', { class: 'ask' }, 'You could say'),
        byEar && says && h('div', { class: 'talked' }, bubble(readLine(says))),
        lineList(lines)),
      h('p', { class: 'muted center' }, 'Did you say something like this?'),
      h('div', { class: 'row halves' }, button('Not yet', () => answer(false)), button('Yes', () => answer(true), 'primary'))));
    void speak(lines[0]!.hanzi);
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
    finish(chosen ? 'extra' : 'talk', result);
  }

  // Once the view is on the page.
  queueMicrotask(start);
  return view;
}

/** All conversations of the weeks so far, the newest first, and the talk of the week. */
export function conversationsScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const unit = phase(plan, today) === 'warmup' ? UNITS[0]! : unitOf(plan);
  paint('green');
  return h('div', { class: 'page' }, pageHead('Conversations', 'practise'),
    h('ul', { class: 'list' }, ...conversationsSoFar(state, today).reverse().map((conversation) => {
      const { open, all } = lookAt(state, conversation);
      const note = isHeld(state, conversation) ? 'You can hold it' : `${open.length} of ${all.length} open`;
      return linkRow(conversation.title, () => {
        app.conversation = conversation.id;
        go('conversation');
      }, note);
    })),
    h('h2', {}, 'On your own'),
    h('ul', { class: 'list' }, linkRow('A talk, three times', () => go('talk'), unit.talk.topic)));
}

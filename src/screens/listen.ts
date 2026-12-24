import { app, go } from '../app';
import { finish, todayText } from '../flow';
import { shuffle } from '../lib/random';
import { DIALOGUES, dialogueToday, isVideoDay, type Dialogue } from '../lib/goals';
import { readLine, weekday } from '../lib/plan';
import { stayAwake } from '../lib/recorder';
import { canSpeak, hush, speak } from '../lib/speech';
import { state } from '../lib/store';
import { button, h, icon, ICONS, py, zh } from '../ui';

const PITCH: Record<string, number> = { A: 1.15, B: 0.8 };
const lines = (d: Dialogue) => d.lines.map((l) => ({ who: l[0]!, ...readLine(l.slice(2)) }));
type Said = ReturnType<typeof lines>[number];
const say = (l: Said, rate: number) => speak(l.hanzi, { rate, pitch: PITCH[l.who]! });

const steps = ['Listen', 'Read along', 'Copy'];
const head = (d: Dialogue, step: number) =>
  h('header', { class: 'steps' },
    h('div', { class: 'quiz-top' },
      h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => go('today') }, icon(ICONS.close)),
      h('strong', {}, d.title)),
    h('ol', {}, ...steps.map((name, i) => h('li', { class: i < step ? 'done' : i === step ? 'now' : '', 'aria-current': i === step ? 'step' : undefined }, name))));

const text = (l: Said, open = false) =>
  h('div', { class: `bubble ${l.who === 'B' ? 'other' : ''}` }, zh(l.hanzi), py(l.pinyin), h('span', { class: 'muted', hidden: !open }, l.english));

function play(view: HTMLElement, d: Dialogue): void {
  const all = lines(d);
  let rate = 0.75;
  /** Only the newest run goes on, so a second tap starts again. */
  let turn = 0;
  const playAll = async (each: (i: number) => void = () => {}): Promise<void> => {
    const mine = ++turn;
    const sleep = await stayAwake();
    for (const [i, l] of all.entries()) {
      if (mine !== turn || !view.isConnected) break;
      each(i);
      await say(l, rate);
      await new Promise((go) => setTimeout(go, 350));
    }
    sleep();
    if (mine === turn) each(-1);
  };
  const show = (step: number, ...content: HTMLElement[]) => {
    turn++;
    hush();
    view.replaceChildren(head(d, step), ...content);
    scrollTo(0, 0);
  };
  const speed = () => {
    const b = button('', () => {
      rate = rate > 0.7 ? 0.55 : 0.75;
      label();
    }, 'small');
    const label = () => (b.textContent = rate > 0.7 ? 'Slower' : 'Normal speed');
    label();
    return b;
  };

  function listen(): void {
    const questions = d.ask.map(([question, right, ...wrong]) => {
      const answers = shuffle([right!, ...wrong]).map((a) => button(a, () => {
        answers.forEach((b) => (b.className = b.textContent === right ? 'right' : b.textContent === a ? 'wrong' : ''));
      }));
      return h('section', {}, h('h2', {}, question!), h('div', { class: 'options' }, ...answers));
    });
    show(0,
      h('section', { class: 'prompt' },
        h('p', { class: 'ask' }, 'Listen twice without the text. What do you catch?'),
        h('button', { type: 'button', class: 'speaker large', 'aria-label': 'Play the dialogue', onclick: () => void playAll() }, icon(ICONS.play)),
        speed()),
      ...questions,
      button('Next: read along', read, 'primary next'));
  }

  function read(): void {
    const rows = all.map((l) => h('button', { type: 'button', class: 'said', onclick: () => {
      turn++;
      row(l).querySelector<HTMLElement>('.muted')!.hidden = false;
      void say(l, rate);
    } }, text(l)));
    const row = (l: Said) => rows[all.indexOf(l)]!;
    const list = h('div', { class: 'talked' }, ...rows);
    const mark = (now: number) => rows.forEach((r, i) => r.classList.toggle('now', i === now));
    show(1,
      h('p', { class: 'muted' }, canSpeak() ? 'Listen again and read. Tap a line to hear it alone and see the English.' : 'Read it out loud. Tap a line to see the English.'),
      ...(canSpeak() ? [h('div', { class: 'row' }, button('Play it all', () => void playAll(mark), 'small'), speed())] : []),
      list,
      button('Next: copy each line', () => copy(0), 'primary next'));
  }

  function copy(i: number): void {
    const l = all[i]!;
    show(2,
      h('section', { class: 'prompt card' }, h('p', { class: 'ask' }, `Line ${i + 1} of ${all.length}. Say it right after the voice, twice.`), text(l, true)),
      ...(canSpeak() ? [button('Hear it again', () => void say(l, rate))] : []),
      i + 1 < all.length ? button('Next line', () => copy(i + 1), 'primary next') : button('Done', () => finish('dialogue', `You can now follow “${d.title}”.`), 'primary next'));
    void say(l, rate);
  }

  if (canSpeak()) listen();
  else read();
}

/** Two videos a week instead of a dialogue, for other voices. */
function video(view: HTMLElement, today: string): void {
  const saturday = weekday(today) === 6;
  // From the second month on there are longer ones.
  const [name, link] = saturday && state.plan!.month > 1
    ? ['Lazy Chinese', 'https://www.youtube.com/c/BumpyChinese%E5%87%B9%E5%87%B8%E4%B8%AD%E6%96%87']
    : ['Slow & Clear Chinese', 'https://www.youtube.com/channel/UCdwdSGQsSbcapDmODtOr58g'];
  view.replaceChildren(
    h('h1', {}, 'Watch and listen'),
    h('p', {}, saturday
      ? 'Pick one short video. Write down three words you hear often and add them to your words.'
      : 'Pick one beginner video. Watch it twice: once just to follow the story, once to catch words you know.'),
    h('a', { class: 'button primary', href: link, target: '_blank', rel: 'noopener' }, `Open ${name}`),
    button('I watched one', () => finish('dialogue', 'Other voices train your ear for real people.')),
    ...(saturday ? [h('a', { class: 'more', href: '#add' }, 'Add the three words')] : []),
    button('Do a dialogue instead', () => play(view, dialogueToday(state, today)), 'quiet'),
    button('Back', () => go('today'), 'quiet'));
}

export function listenScreen(): HTMLElement {
  const today = todayText();
  const view = h('div', { class: 'listen' });
  const chosen = app.dialogue === null ? null : DIALOGUES[app.dialogue];
  app.dialogue = null;
  if (!chosen && isVideoDay(state, today)) video(view, today);
  else play(view, chosen ?? dialogueToday(state, today));
  return view;
}

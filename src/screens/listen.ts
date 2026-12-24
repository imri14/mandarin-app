import { app, go, leave } from '../app';
import { finish, todayText } from '../flow';
import { shuffle } from '../lib/random';
import { DIALOGUES, dialogueToday, isVideoDay, type Dialogue } from '../lib/goals';
import { readLine, weekday } from '../lib/plan';
import { stayAwake } from '../lib/recorder';
import { canSpeak, hush, speak } from '../lib/speech';
import { state } from '../lib/store';
import { paint } from '../look';
import { askToStop, big, button, closeButton, h, icon, ICONS, py, speakerButton, topBar, zh } from '../ui';

const PITCH: Record<string, number> = { A: 1.15, B: 0.8 };
const NORMAL = 0.75;
const SLOW = 0.55;
const lines = (d: Dialogue) => d.lines.map((l) => ({ who: l[0]!, ...readLine(l.slice(2)) }));
type Said = ReturnType<typeof lines>[number];
const say = (l: Said, rate: number) => speak(l.hanzi, { rate, pitch: PITCH[l.who]! });
/** How long a right answer stays on the screen. */
const PAUSE = 900;

const bubble = (l: Said) =>
  h('div', { class: `bubble ${l.who === 'B' ? 'other' : ''}` }, h('b', {}, l.who), zh(l.hanzi), py(l.pinyin), h('span', { class: 'muted', hidden: true }, l.english));

/** First only by ear, then with the text, then out loud, line by line. */
function play(view: HTMLElement, d: Dialogue): void {
  const all = lines(d);
  let rate = NORMAL;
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
  const stop = (done: number) => (done ? askToStop('Next time this dialogue starts from the beginning.', leave) : leave());
  /** `done` counts the questions, the reading and the lines. */
  const show = (done: number, ...content: (HTMLElement | null)[]) => {
    turn++;
    hush();
    view.replaceChildren(
      h('header', { class: 'bar' }, closeButton(() => stop(done)), h('progress', { max: d.ask.length + 1 + all.length, value: done, 'aria-label': 'Progress' })),
      ...content.filter((c) => c !== null));
    scrollTo(0, 0);
  };
  /** Plays it all again at the other speed. */
  const slow = (each?: (i: number) => void) => {
    const b = button('Slow', () => {
      rate = rate === NORMAL ? SLOW : NORMAL;
      b.setAttribute('aria-pressed', String(rate === SLOW));
      void playAll(each);
    }, 'small toggle', { 'aria-pressed': String(rate === SLOW) });
    return b;
  };

  function listen(): void {
    const place = h('div');
    const question = (i: number) => {
      const [text, right, ...wrong] = d.ask[i]! as [string, string, ...string[]];
      const next = () => (i + 1 < d.ask.length ? question(i + 1) : read());
      const answers = shuffle([right, ...wrong]).map((a) => button(a, () => {
        for (const b of answers) {
          b.disabled = true;
          b.className = b.textContent === right ? 'right' : b.textContent === a ? 'wrong' : '';
        }
        // The dialogue may have been left in the meantime.
        if (a === right) setTimeout(() => answers[0]!.isConnected && next(), PAUSE);
        else place.append(button('Next', next, 'primary next'));
      }));
      place.replaceChildren(h('h2', { class: 'question' }, text), h('div', { class: 'options' }, ...answers));
      view.querySelector('progress')!.value = i;
    };
    show(0, h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('h1', {}, d.title),
        h('p', { class: 'ask' }, 'Two people talk, A and then B. Listen twice.'),
        h('button', { type: 'button', class: 'speaker large main', 'aria-label': 'Play the dialogue', onclick: () => void playAll() }, icon(ICONS.play)),
        slow()),
      place));
    question(0);
  }

  function read(): void {
    const rows = all.map((l) => h('button', { type: 'button', class: 'said', onclick: () => {
      turn++;
      row(l).querySelector<HTMLElement>('.muted')!.hidden = false;
      void say(l, rate);
    } }, bubble(l)));
    const row = (l: Said) => rows[all.indexOf(l)]!;
    const mark = (now: number) => rows.forEach((r, i) => r.classList.toggle('now', i === now));
    show(d.ask.length,
      h('h1', {}, canSpeak() ? 'Now read and listen' : 'Read it out loud'),
      h('p', { class: 'muted' }, canSpeak() ? 'Tap a line to hear it and see the English.' : 'Tap a line to see the English.'),
      canSpeak() ? h('div', { class: 'row' }, button('Play it all', () => void playAll(mark), 'small'), slow(mark)) : null,
      h('div', { class: 'talked' }, ...rows),
      h('div', { class: 'onward' }, button('Next: say each line', () => copy(0), 'primary next')));
  }

  function copy(i: number): void {
    const l = all[i]!;
    const last = i + 1 === all.length;
    show(d.ask.length + 1 + i, h('div', { class: 'tap' },
      h('section', { class: 'prompt card' },
        h('p', { class: 'ask' }, canSpeak() ? 'Repeat it twice, out loud' : 'Say it out loud, twice'),
        big(l.hanzi),
        py(l.pinyin, 'under'),
        h('p', { class: 'muted' }, l.english),
        speakerButton(l.hanzi, 'large', rate, PITCH[l.who])),
      last ? button('Done', () => finish('dialogue', `You understand “${d.title}”.`), 'primary next') : button('Next line', () => copy(i + 1), 'primary next')));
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
    topBar('Watch a video', '15 min', leave),
    h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('h1', {}, saturday ? 'Pick one short video' : 'Pick one beginner video'),
        h('p', {}, saturday ? 'Write down three words you hear often, and add them to your words.' : 'Watch it twice: once for the story, once to catch words you know.')),
      h('a', { class: 'button primary', href: link, target: '_blank', rel: 'noopener' }, `Open ${name}`),
      button('I watched one', () => finish('dialogue', 'Other voices train your ear for real people.'), 'wide'),
      saturday && button('Add the three words', () => go('add'), 'wide'),
      button('Do a dialogue instead', () => play(view, dialogueToday(state, today)), 'quiet')));
}

export function listenScreen(): HTMLElement {
  const today = todayText();
  const view = h('div', { class: 'work' });
  const chosen = app.dialogue === null ? null : DIALOGUES[app.dialogue];
  app.dialogue = null;
  paint('coral');
  if (!chosen && isVideoDay(state, today)) video(view, today);
  // Once the view is on the page.
  else queueMicrotask(() => play(view, chosen ?? dialogueToday(state, today)));
  return view;
}

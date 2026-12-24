import { app, go, leave } from '../app';
import { big } from '../characters';
import { finish, todayText } from '../flow';
import { shuffle } from '../lib/random';
import { DIALOGUES, dialogueToday, isVideoDay, type Dialogue } from '../lib/goals';
import { readLine, weekday } from '../lib/plan';
import { stayAwake } from '../lib/recorder';
import { canSpeak, hush, speak } from '../lib/speech';
import { state } from '../lib/store';
import { paint } from '../look';
import { slideIn, stage } from '../stage';
import { askToStop, button, h, icon, ICONS, py, speakerButton, topBar, zh } from '../ui';

/** A woman and a man, by the pitch of their voices. The questions call them A and B. */
const PITCH: Record<string, number> = { A: 1.15, B: 0.8 };
const FACES: Record<string, string> = { A: '👩', B: '👨' };
const face = (who: string) => h('span', { class: 'picture', 'aria-hidden': 'true' }, FACES[who]!);
const NORMAL = 0.75;
const SLOW = 0.55;
const lines = (d: Dialogue) => d.lines.map((l) => ({ who: l[0]!, ...readLine(l.slice(2)) }));
type Said = ReturnType<typeof lines>[number];
const say = (l: Said, rate: number) => speak(l.hanzi, { rate, pitch: PITCH[l.who]! });
/** How long a right answer stays on the screen. */
const PAUSE = 900;
/** Time to look at the screen before the talking starts. */
const BREATH = 700;

const bubble = (l: Said) =>
  h('div', { class: `bubble ${l.who === 'B' ? 'other' : ''}` }, face(l.who), zh(l.hanzi), py(l.pinyin), h('span', { class: 'muted', hidden: true }, l.english));

/** First only by ear, then with the text, then out loud, line by line. */
function play(d: Dialogue): HTMLElement {
  const all = lines(d);
  let rate = NORMAL;
  /** Questions, the reading and lines that are done. */
  let done = 0;
  const total = d.ask.length + 1 + all.length;
  const { view, progress, show } = stage(() =>
    done ? askToStop('Next time this dialogue starts from the beginning.', leave) : leave());
  /** Only the newest run goes on, so a second tap starts again. */
  let turn = 0;
  const playAll = async (each: (i: number) => void): Promise<void> => {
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
  const open = (at: number, body: HTMLElement) => {
    turn++;
    hush();
    done = at;
    progress(at, total);
    show(body);
  };
  /** Plays it all, or all of it at the other speed. */
  const controls = (label: string, each: (i: number) => void) => {
    const slow = button('Slow', () => {
      rate = rate === NORMAL ? SLOW : NORMAL;
      slow.setAttribute('aria-pressed', String(rate === SLOW));
      void playAll(each);
    }, 'small toggle', { 'aria-pressed': String(rate === SLOW) });
    return h('div', { class: 'row' }, h('button', { type: 'button', class: 'small with-icon', onclick: () => void playAll(each) }, icon(ICONS.play), label), slow);
  };

  function listen(): void {
    const faces = Object.keys(FACES).map((who) => h('span', { class: 'face' }, face(who), h('b', {}, who)));
    // Whoever speaks grows.
    const mark = (now: number) => faces.forEach((f, i) => f.classList.toggle('now', all[now]?.who === Object.keys(FACES)[i]));
    const place = h('div');
    const question = (i: number) => {
      const [text, right, ...wrong] = d.ask[i]! as [string, string, ...string[]];
      const last = i + 1 === d.ask.length;
      const next = () => (last ? read() : question(i + 1));
      // Its place is kept free, so that nothing moves when it comes.
      const onward = button('Next', next, 'primary next', { disabled: true, style: 'visibility:hidden' });
      const answers = shuffle([right, ...wrong]).map((a) => button(a, () => {
        for (const b of answers) {
          b.disabled = true;
          b.className = b.textContent === right ? 'right' : b.textContent === a ? 'wrong' : '';
        }
        progress(i + 1, total);
        // After the last question they may still be talking, so it does not go on by itself. The dialogue may have been left in the meantime.
        if (a === right && !last) return void setTimeout(() => answers[0]!.isConnected && next(), PAUSE);
        onward.disabled = false;
        onward.style.visibility = '';
        onward.focus({ preventScroll: true });
      }));
      done = i;
      place.replaceChildren(slideIn(h('div', {}, h('h2', { class: 'question' }, text), h('div', { class: 'options' }, ...answers), onward)));
    };
    question(0);
    open(0, h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('h1', {}, d.title),
        h('p', { class: 'ask' }, 'Two people talk. Listen twice.'),
        h('div', { class: 'faces' }, ...faces),
        controls('Again', mark)),
      place));
    const mine = turn;
    setTimeout(() => mine === turn && view.isConnected && void playAll(mark), BREATH);
  }

  function read(): void {
    const rows = all.map((l, i) => h('button', { type: 'button', class: 'said', onclick: () => {
      turn++;
      mark(i);
      rows[i]!.querySelector<HTMLElement>('.muted')!.hidden = false;
      void say(l, rate);
    } }, bubble(l)));
    const mark = (now: number) => rows.forEach((r, i) => r.classList.toggle('now', i === now));
    open(d.ask.length, h('div', { class: 'tap' },
      h('h1', {}, canSpeak() ? 'Now read and listen' : 'Read it out loud'),
      h('p', { class: 'muted' }, canSpeak() ? 'Tap a line to hear it and see the English.' : 'Tap a line to see the English.'),
      canSpeak() && controls('Play it all', mark),
      h('div', { class: 'talked' }, ...rows),
      h('div', { class: 'onward' }, button('Next: say each line', () => copy(0), 'primary next'))));
  }

  function copy(i: number): void {
    const l = all[i]!;
    open(d.ask.length + 1 + i, h('div', { class: 'tap' },
      h('section', { class: 'prompt card' },
        h('p', { class: 'ask' }, canSpeak() ? 'Repeat it twice, out loud' : 'Say it out loud, twice'),
        face(l.who),
        big(l.hanzi),
        py(l.pinyin, 'under'),
        h('p', { class: 'muted' }, l.english),
        speakerButton(l.hanzi, 'large', rate, PITCH[l.who])),
      i + 1 === all.length ? button('Done', () => finish('dialogue', `You understand “${d.title}”.`), 'primary next') : button('Next line', () => copy(i + 1), 'primary next')));
    void say(l, rate);
  }

  // Once the view is on the page.
  queueMicrotask(canSpeak() ? listen : read);
  return view;
}

/** Two videos a week instead of a dialogue, for other voices. */
function video(today: string): HTMLElement {
  const saturday = weekday(today) === 6;
  // From the second month on there are longer ones.
  const [name, link] = saturday && state.plan!.month > 1
    ? ['Lazy Chinese', 'https://www.youtube.com/c/BumpyChinese%E5%87%B9%E5%87%B8%E4%B8%AD%E6%96%87']
    : ['Slow & Clear Chinese', 'https://www.youtube.com/channel/UCdwdSGQsSbcapDmODtOr58g'];
  const view = h('div', { class: 'work' },
    topBar('Watch a video', '15 min', leave),
    h('div', { class: 'tap' },
      h('section', { class: 'prompt' },
        h('h1', {}, saturday ? 'Pick one short video' : 'Pick one beginner video'),
        h('p', {}, saturday ? 'Write down three words you hear often, and add them to your words.' : 'Watch it twice: once for the story, once to catch words you know.')),
      h('a', { class: 'button primary', href: link, target: '_blank', rel: 'noopener' }, `Open ${name}`),
      button('I watched one', () => finish('dialogue', 'Other voices train your ear for real people.'), 'wide'),
      saturday && button('Add the three words', () => go('add'), 'wide'),
      button('Do a dialogue instead', () => view.replaceWith(play(dialogueToday(state, today))), 'quiet')));
  return view;
}

export function listenScreen(): HTMLElement {
  const today = todayText();
  const chosen = app.dialogue === null ? null : DIALOGUES[app.dialogue];
  app.dialogue = null;
  paint('coral');
  return !chosen && isVideoDay(state, today) ? video(today) : play(chosen ?? dialogueToday(state, today));
}

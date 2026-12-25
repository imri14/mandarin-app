import { closeButton, h } from './ui';

export const wait = (time: number): Promise<void> => new Promise((done) => setTimeout(done, time));

/** A tap goes on only after this, because the one that gave the answer may be a double one. */
const TWICE = 400;
interface Look {
  /** To look at the answer. */
  time?: number;
  voice?: Promise<void> | undefined;
  /** What the voice says, because phones sometimes forget to say that it has stopped. */
  said?: string;
}
/** Shows a right answer until the voice has said it, then goes on by itself. A tap does not wait, and neither does calling what this returns. */
export function linger(body: HTMLElement, next: () => void, { time = 900, voice, said = '' }: Look): () => void {
  const from = performance.now();
  let gone = false;
  const go = () => {
    // The question may have been left in the meantime.
    if (gone || !body.isConnected) return;
    // Nothing moves on while they are asked if they want to stop, or while they look up a word.
    const asked = document.querySelector('dialog[open], .meaning');
    if (asked) return asked.addEventListener('close', go);
    gone = true;
    next();
  };
  const hurry = () => performance.now() - from > TWICE && go();
  body.classList.add('solved');
  body.addEventListener('click', hurry);
  void Promise.all([wait(time), voice && Promise.race([voice, wait(1500 + 450 * [...said].length)])]).then(go);
  return hurry;
}

/** The next question needs this long to come in from the side. */
const ENTER = 250;
/** During that time it takes no taps, so that a second one for the last question does not answer this one. */
export function slideIn(next: HTMLElement): HTMLElement {
  next.classList.add('enter');
  setTimeout(() => next.classList.remove('enter'), ENTER);
  return next;
}

/** The screen of a round: a line at the top that stays, and one question after the other under it. */
export interface Stage {
  view: HTMLElement;
  /** The end of the line moves away when missed questions come again, so it is full only at the end. */
  progress: (done: number, all: number) => void;
  show: (next: HTMLElement) => void;
}

export function stage(close: () => void): Stage {
  const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Progress' });
  const view = h('div', { class: 'work' }, h('header', { class: 'bar' }, closeButton(close), bar));
  let body: HTMLElement | null = null;
  return {
    view,
    progress: (done, all) => {
      bar.value = done / all || 0;
    },
    show(next) {
      view.append(slideIn(next));
      // The last question goes only after this, because a phone keeps its keyboard open as long as some field has the focus.
      next.querySelector<HTMLElement>('.typing .field')?.focus({ preventScroll: true });
      body?.remove();
      body = next;
      scrollTo(0, 0);
    },
  };
}

import { cell, drawingsOf, readyToDraw } from '../characters';
import { todayText } from '../flow';
import { canTakePhoto, choosePaper, chooseScreen, saveWritten } from '../lib/paper';
import { canSay, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { ownWriting, pad } from '../pad';
import { linger, wait } from '../stage';
import { button, h, plural, py, rightLine, speakerButton } from '../ui';
import { card } from './answers';

/** Long enough to see the last stroke before the next character comes. */
const LOOK = 350;
/** A word that needed help is written once more, but not more often than this. */
const MOST = 3;

interface Finger {
  words: Word[];
  today: string;
  /** How often each word is written. Unless it comes from memory, its form is there the first time. */
  times: (word: Word) => number;
  memory: (word: Word) => boolean;
  /** Whether it was shown today, so that it does not move up. */
  looked: (word: Word) => boolean;
  /** Shows what is at this place, once for each time that the word is written. */
  show: (at: number, view: HTMLElement) => void;
  /** Opens the same words for paper. */
  onPaper: () => void;
  done: (line: string) => void;
}

/** For when there is no paper. */
export const screenButton = (part: 'paper' | 'homework', then: () => void): HTMLButtonElement =>
  button('Write on the screen', () => {
    chooseScreen(state, todayText(), part);
    save();
    then();
  }, 'quiet');

/** Words to write with the finger on the screen, one after the other. The app checks every stroke, and its order. */
export function fingerWords({ words, today, times, memory, looked, show, onPaper, done }: Finger): (at: number) => void {
  void readyToDraw(words.map((w) => w.hanzi));
  /** Some may have been written on paper before, or yesterday. */
  const result = (): string => {
    const now = words.flatMap((w) => state.plan!.written?.[w.id] ?? []).filter(({ day }) => day === today);
    return `${now.filter(({ run }) => run).length} of ${plural(now.length, 'word')} written without help.`;
  };

  async function open(at: number): Promise<void> {
    const word = words[at];
    if (!word) return done(result());
    await readyToDraw([word.hanzi]);
    const drawings = drawingsOf(word.hanzi);
    // Without its strokes it can only be looked at.
    if (!drawings) return show(at, h('div', { class: 'tap' }, card(word, 'Write it with your finger on the table'), button('Next', () => void open(at + 1), 'primary next')));

    const chars = [...word.hanzi];
    const known = memory(word);
    const needed = times(word);
    let all = needed;
    void speak(word.hanzi);

    const write = (time: number): void => {
      const shown = !known && time === 0;
      const last = time === needed - 1;
      let helped = false;
      let help = () => {};
      const ask = h('p', { class: 'ask' }, shown ? 'Write it with your finger' : time === 0 ? 'Write it from memory' : time === 1 && !known ? 'Now without the lines' : 'Once more');
      const own = h('span', { class: 'huge cells own-cells', 'aria-hidden': 'true', style: `--count:${chars.length}` }, ...chars.map(() => cell('')));
      const place = h('div');
      const remark = h('p', { class: 'remark', role: 'status' });
      const again = h('div', { class: 'row halves' },
        // The photo is of one page with all words, so this is only at the start.
        at === 0 && time === 0 && canTakePhoto() && button('Write on paper', () => {
          choosePaper(state, today);
          save();
          onPaper();
        }, 'quiet'),
        // In the form there is nothing more to show.
        !shown && button('Show the stroke', () => help(), 'quiet'));
      const view = h('div', { class: 'tap finger' },
        h('section', { class: 'prompt' }, ask, h('p', { class: 'text' }, showMeanings(word)), h('div', { class: 'spoken' }, py(word.pinyin, 'under'), speakerButton(word.hanzi), own), place, remark),
        again);

      const finished = (): void => {
        if (last) {
          saveWritten(state, word, today, !helped, looked(word));
          save();
        }
        if (helped && time === all - 1 && all < MOST) all++;
        const more = time + 1 < all;
        ask.replaceWith(rightLine(helped ? 'Done, with help' : 'Right'));
        again.replaceChildren();
        // Its sound comes once, at the end of the word.
        linger(view, () => (more ? write(time + 1) : void open(at + 1)), more || !canSay(word.hanzi) ? {} : { voice: speak(word.hanzi), said: word.hanzi });
      };
      const character = (n: number): void => {
        const { view: square, help: showStroke } = pad({
          drawing: drawings[n]!,
          shown,
          say: (text) => (remark.textContent = text),
          drew: (lines) => own.children[n]!.replaceChildren(ownWriting(lines)),
          done: (withHelp) => {
            helped ||= withHelp;
            if (n + 1 === chars.length) return finished();
            void wait(LOOK).then(() => character(n + 1));
          },
        });
        help = showStroke;
        place.replaceChildren(square);
      };
      character(0);
      show(at, view);
    };
    write(0);
  }
  return (at) => void open(at);
}

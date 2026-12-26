import { firstSaid, SOUND_LESSONS, sayWord, wordsOf } from '../lib/phonics';
import type { Question } from '../lib/questions';
import { button, h, mixed, py, speakerButton, zh } from '../ui';

/** One card of a sound lesson: two sounds next to each other, how to make them, and words that have them. */
export function soundCard(q: Question, next: () => void, say: (text: string) => void): HTMLElement {
  const { lesson, card } = q.sound!;
  const { text, compare = [] } = card;
  const begins = q.itemId.endsWith('/0');
  const go = button(begins ? 'Next' : 'Start', next, 'primary next');
  const words = wordsOf(card);
  const view = h('div', { class: 'tap teach' },
    h('section', {},
      begins && h('p', { class: 'muted' }, `Sounds ${SOUND_LESSONS.indexOf(lesson) + 1} of ${SOUND_LESSONS.length}`),
      h(begins ? 'h1' : 'h2', {}, card.title)),
    compare.length > 0 && h('div', { class: 'compare' }, ...compare.flatMap((two) => two.split(' ')).map((syllable) =>
      h('button', { type: 'button', 'aria-label': `Play ${syllable}`, onclick: () => say(syllable) }, py(syllable)))),
    compare.length > 0 && begins && h('p', { class: 'muted center' }, 'Tap a sound to hear it, and say it too.'),
    h('p', {}, ...mixed(text)),
    words.length > 0 && h('ul', { class: 'words' }, ...words.map((w) =>
      h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin, '', w.hanzi), h('span', { class: 'muted' }, ...mixed(w.english))), speakerButton(sayWord(w))))),
    go);
  requestAnimationFrame(() => {
    go.focus({ preventScroll: true });
    if (view.isConnected) say(firstSaid(card));
  });
  return view;
}

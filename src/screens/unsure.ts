import { go } from '../app';
import { todayText } from '../flow';
import { MINUTES, studyNow, unsureNow, type Unsure } from '../lib/cards';
import { state } from '../lib/store';
import { glyph, lookOf, paint } from '../look';
import { button, closeButton, h, plural, zh } from '../ui';

const MISSING: Record<keyof Unsure, string> = {
  missed: 'They went wrong lately',
  learning: 'You are still learning them',
  almost: 'Almost: you never wrote them from memory',
};

/** Every word that was met and is not known for sure, by what is missing. A tap on one shows what it means. */
export function unsureScreen(): HTMLElement {
  const today = todayText();
  const unsure = unsureNow(state, today);
  const groups = (Object.keys(MISSING) as (keyof Unsure)[]).filter((kind) => unsure[kind].length);
  if (!groups.length) {
    queueMicrotask(() => go('today'));
    return h('div');
  }
  const { char, colour } = lookOf('study', today);
  const cards = studyNow(state, today).length;
  paint(colour, true);
  return h('div', { class: 'reasons' },
    h('section', { class: 'banner' },
      glyph(char),
      h('header', {}, closeButton(() => go('today'))),
      h('h1', {}, 'Words you don’t know 100%'),
      h('p', {}, `${plural(groups.reduce((n, kind) => n + unsure[kind].length, 0), 'word')}. One leaves this list when you know it on different days and write it from memory.`)),
    h('div', { class: 'sheet' },
      ...groups.map((kind) => h('section', {},
        h('h2', {}, MISSING[kind], h('span', { class: 'muted' }, ` ${unsure[kind].length}`)),
        h('div', { class: 'chips' }, ...unsure[kind].map((word) => h('span', { 'data-word': word.hanzi }, zh(word.hanzi)))))),
      h('div', { class: 'onward' }, button(`Study ${plural(cards, 'card')} · ${MINUTES} min`, () => go('study'), 'primary next'))));
}

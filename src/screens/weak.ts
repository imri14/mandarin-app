import { go, leave } from '../app';
import { startWeakRound, todayText } from '../flow';
import { markName, mixupsToday } from '../lib/mixups';
import { state } from '../lib/store';
import { weakToday, type Reason } from '../lib/weak';
import { glyph, paint } from '../look';
import { button, closeButton, h, py, zh } from '../ui';

const TROUBLE: Record<Reason, string> = {
  tone: 'You get the tones wrong',
  spelling: 'You get the pinyin wrong',
  meaning: 'You forget what they mean',
  listening: 'You don’t understand them by ear',
  memory: 'You can’t say them from memory yet',
};

/** Before the round: which words are weak, and what goes wrong with them. No answers, because they are asked next. */
export function weakScreen(): HTMLElement {
  const weak = weakToday(state, todayText());
  if (!weak.length) {
    queueMicrotask(() => go('today'));
    return h('div');
  }
  const groups = (Object.keys(TROUBLE) as Reason[])
    .map((reason) => ({ reason, words: weak.filter((w) => w.reason === reason) }))
    .filter(({ words }) => words.length)
    .sort((a, b) => b.words.length - a.words.length);
  const mixups = mixupsToday(state, todayText());
  const missed = weak.some((w) => w.missed);
  paint('pink', true);
  return h('div', { class: 'reasons' },
    h('section', { class: 'banner' },
      glyph('弱'),
      h('header', {}, closeButton(leave)),
      h('h1', {}, 'Your weak words'),
      h('p', {}, missed ? 'These went wrong lately, so you practise them now.' : 'You have never written these from memory, so you practise them now.')),
    h('div', { class: 'sheet' },
      mixups.length > 0 && h('section', {},
        h('h2', {}, 'You mix up these sounds'),
        h('div', { class: 'chips' }, ...mixups.map((pair) => h('span', { class: 'sounds' }, py(pair.map(markName).join(' / ')))))),
      ...groups.map(({ reason, words }) => h('section', {},
        h('h2', {}, TROUBLE[reason]),
        h('div', { class: 'chips' }, ...words.map(({ word }) => h('span', {}, zh(word.hanzi)))))),
      h('div', { class: 'onward' }, button('Start', () => startWeakRound(weak, mixups), 'primary next'))));
}

import { startSession } from '../app';
import { dayOf } from '../lib/dates';
import { buildWordSession, mistakePattern, weakWords, wrongCount } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Progress, Skill } from '../lib/types';
import { showMeanings } from '../lib/words';
import { paint } from '../look';
import { button, h, pageHead, plural, py, speakerButton, zh } from '../ui';

const SKILL_NAMES: Record<Skill, string> = {
  meaning: 'the meaning',
  spelling: 'pinyin spelling',
  tone: 'the tone',
  listening: 'listening',
  grammar: 'grammar',
};

function pattern(p: Progress): string {
  const { skill, detail } = mistakePattern(p);
  return `${SKILL_NAMES[skill]}${detail ? `: ${detail}` : ''}`;
}

export function weakScreen(): HTMLElement {
  const weak = weakWords(state).slice(0, 30);
  const top = weak.slice(0, 10).map((w) => w.word);
  paint('pink');
  return h('div', { class: 'page' },
    pageHead('Weak words', 'library'),
    ...(weak.length
      ? [
          h('p', { class: 'muted' }, 'The words you miss most often.'),
          button(weak.length > top.length ? `Practise the first ${top.length}` : `Practise ${plural(top.length, 'word')}`, () => startSession(buildWordSession(state, top, dayOf(new Date()), canSpeak()), 'extra', 'pink'), 'primary'),
          h('ul', { class: 'words' },
            ...weak.map(({ word, progress }) =>
              h('li', { class: 'word' },
                h('div', {}, zh(word.hanzi), py(word.pinyin), h('span', { class: 'muted' }, showMeanings(word)),
                  // One mistake is not a pattern yet.
                  wrongCount(progress) > 1 && h('span', { class: 'note' }, `${wrongCount(progress)} mistakes, mostly ${pattern(progress)}`)),
                speakerButton(word.hanzi)))),
        ]
      : [h('p', { class: 'empty' }, 'Nothing here yet. Words you get wrong will show up here.')]));
}

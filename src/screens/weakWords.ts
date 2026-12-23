import { startSession } from '../app';
import { dayOf } from '../lib/dates';
import { buildWordSession, mistakePattern, weakWords, wrongCount } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Progress, Skill } from '../lib/types';
import { showMeanings } from '../lib/words';
import { button, h, plural, py, speakerButton, zh } from '../ui';

const SKILL_NAMES: Record<Skill, string> = {
  meaning: 'the meaning',
  spelling: 'pinyin spelling',
  tone: 'the tone',
  listening: 'listening',
  grammar: 'grammar',
};

function pattern(p: Progress): string {
  const { skill, detail } = mistakePattern(p);
  return `Mostly ${SKILL_NAMES[skill]}${detail ? `: ${detail}` : ''}`;
}

export function weakScreen(): HTMLElement {
  const weak = weakWords(state).slice(0, 30);
  const top = weak.slice(0, 10).map((w) => w.word);
  return h(
    'div',
    {},
    h('h1', {}, 'Weak words'),
    weak.length
      ? h('div', {},
          button(weak.length > top.length ? `Practise the top ${top.length}` : `Practise ${plural(top.length, 'word')}`, () => startSession('Weak words', buildWordSession(state, top, dayOf(new Date()), canSpeak())), 'primary'),
          h('ul', { class: 'words' },
            ...weak.map(({ word, progress }) =>
              h('li', { class: 'word' },
                h('div', {}, zh(word.hanzi), py(word.pinyin), h('span', { class: 'muted' }, showMeanings(word)),
                  h('span', { class: 'note' }, `${plural(wrongCount(progress), 'mistake')}. ${pattern(progress)}`)),
                speakerButton(word.hanzi)))))
      : h('p', { class: 'empty' }, 'Nothing here yet. Words you get wrong will show up with the mistake you make most.'),
  );
}

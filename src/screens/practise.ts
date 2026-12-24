import { startSession } from '../app';
import { startPart, todayText } from '../flow';
import { buildByEar, buildNumbers } from '../lib/byEar';
import { DRILLS, GROUP_NAMES, type DrillGroup } from '../lib/drills';
import { DIALOGUES } from '../lib/goals';
import { phase } from '../lib/plan';
import { MODE_NAMES } from '../lib/questions';
import { buildModeSession, buildWordSession, isFresh, weakWords } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Mode } from '../lib/types';
import { button, foldOut, h, plural } from '../ui';
import { dialogueList } from './plan';

const WORDS: Mode[] = ['fromEnglish', 'listening', 'toPinyin', 'meaning'];
const SENTENCES: Mode[] = ['build', 'blank', 'translation', 'sandhi'];

/** Anything, as often as you like. It counts for the day, five minutes a round. */
export function practiseScreen(): HTMLElement {
  const today = todayText();
  const listen = canSpeak();
  const met = state.words.some((w) => !isFresh(state.progress[w.id]));
  const weak = weakWords(state).slice(0, 10).map((w) => w.word);
  const round = (mode: Mode, count = 10) => button(MODE_NAMES[mode], () => startSession(MODE_NAMES[mode], buildModeSession(state, mode, today, Math.random, count)));
  const open = DIALOGUES.filter((d) => d.unit <= (phase(state.plan!, today) === 'warmup' ? 0 : state.plan!.unit + 1));
  return h('div', {},
    h('h1', {}, 'Practise'),
    h('p', { class: 'muted' }, 'Extra rounds, whenever you like. Each one adds five minutes to your day.'),
    h('section', {}, h('h2', {}, 'Sounds'),
      h('div', { class: 'modes' },
        listen && round('tones', 30),
        listen && button(MODE_NAMES.numberEar, () => startSession(MODE_NAMES.numberEar, buildByEar(state, DRILLS))),
        button('Talk for a minute', () => startPart('talk')),
        button('Dialogue of the day', () => startPart('dialogue')))),
    met && h('section', {}, h('h2', {}, 'Words'),
      h('div', { class: 'modes' },
        ...WORDS.filter((m) => listen || m !== 'listening').map((m) => round(m)),
        weak.length > 0 && button(plural(weak.length, 'weak word'), () => startSession('Weak words', buildWordSession(state, weak, today, listen))))),
    h('section', {}, h('h2', {}, 'Numbers, times and dates'),
      h('div', { class: 'modes' },
        ...(Object.keys(GROUP_NAMES) as DrillGroup[]).map((group) => button(GROUP_NAMES[group], () => startSession(GROUP_NAMES[group], buildNumbers(state, DRILLS.filter((k) => k.group === group), listen))))),
      h('a', { href: '#numbers', class: 'more' }, 'The rules, and how you are doing')),
    h('section', {}, h('h2', {}, 'Sentences'), h('div', { class: 'modes' }, ...SENTENCES.map((m) => round(m)))),
    open.length > 0 && h('section', {}, h('h2', {}, 'Dialogues'), foldOut(`All ${open.length} so far`, dialogueList(open))));
}

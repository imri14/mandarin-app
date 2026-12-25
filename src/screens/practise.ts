import { app, go, startSession } from '../app';
import { startPart, todayText } from '../flow';
import { buildByEar } from '../lib/byEar';
import { DRILLS } from '../lib/drills';
import { homeworkOfWeek, homeworkToday, nextPart, type Homework } from '../lib/homework';
import { MODE_NAMES } from '../lib/questions';
import { shuffle } from '../lib/random';
import { buildModeSession, buildWordSession, isFresh, weakWords, type Pick } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Mode } from '../lib/types';
import { activeWords } from '../lib/words';
import { tile, type Colour, type Look } from '../look';
import { foldOut, h, linkRow } from '../ui';

const MODES: Mode[] = ['fromEnglish', 'listening', 'toPinyin', 'meaning', 'numberEar', 'build', 'blank', 'translation', 'sandhi'];
const BY_EAR: Mode[] = ['listening', 'numberEar'];

/** Anything, as often as you like. It counts for the day, five minutes a round. */
export function practiseScreen(): HTMLElement {
  const today = todayText();
  const listen = canSpeak();
  const met = activeWords(state).filter((w) => !isFresh(state.progress[w.id]));
  const weak = weakWords(state).slice(0, 10).map((w) => w.word);
  const round = (mode: Mode, count = 10): Pick[] => (mode === 'numberEar' ? buildByEar(state, DRILLS) : buildModeSession(state, mode, today, Math.random, count));
  const extra = (picks: Pick[], colour: Colour) => startSession(picks, 'extra', colour);
  const words = () => extra(met.length ? buildWordSession(state, met, today, listen) : round('meaning'), 'blue');
  /** One at a time, and those that are done. */
  const homework = homeworkOfWeek(state).filter((x) => !nextPart(state, x) || x === homeworkToday(state, today));
  const openHomework = (x: Homework) => {
    if (x === homeworkToday(state, today)) return startPart('homework');
    app.homework = x.id;
    go('homework');
  };
  const sentences = () => extra(shuffle([...round('build', 5), ...round('blank', 3), ...round('sandhi', 2)]), 'teal');

  const card = (char: Look['char'], colour: Colour, title: string, note: string, open: () => void) =>
    h('button', { type: 'button', class: `hue ${colour}`, onclick: open }, tile({ char, colour }), h('span', {}, title, h('span', { class: 'muted' }, note)));

  return h('div', { class: 'page' },
    h('h1', {}, 'Practice'),
    h('p', { class: 'muted' }, 'Extra rounds, whenever you want more.'),
    h('div', { class: 'grid' },
      card('数', 'amber', 'Numbers', 'Numbers, times, dates and prices', () => go('numbers')),
      card('词', 'blue', 'Words', 'A mix of yours', words),
      weak.length > 0 && card('弱', 'pink', 'Weak words', 'The ones you miss', () => extra(buildWordSession(state, weak, today, listen), 'pink')),
      listen && card('音', 'violet', 'Tones', 'By ear', () => extra(round('tones', 30), 'violet')),
      card('句', 'teal', 'Sentences', 'Build and fill in', sentences),
      card('听', 'coral', 'Dialogues', listen ? 'Listen and repeat' : 'Read out loud', () => go('dialogues')),
      card('说', 'green', 'Conversations', 'Listen and answer', () => go('conversations'))),
    foldOut('Choose one exercise', h('ul', { class: 'list' },
      ...homework.map((x) => linkRow('Homework', () => openHomework(x), x.title)),
      ...MODES.filter((m) => listen || !BY_EAR.includes(m)).map((mode) =>
      linkRow(MODE_NAMES[mode], () => extra(round(mode), 'blue'))))));
}

import { go } from '../app';
import { todayText } from '../flow';
import { fluency, gainThisWeek, nextMark, STAGES, sureWords, unprovenWords } from '../lib/meter';
import { state } from '../lib/store';
import { sayTime, secondsOf } from '../lib/time';
import { foldOut, h, plural, type Child } from '../ui';
import { targetList } from './month';

/** A bar in pieces. Each has its share of the whole, and a class for its colour. */
const bar = (label: string, ...pieces: [share: number, cls: string][]): HTMLElement =>
  h('span', { class: 'meter', role: 'img', 'aria-label': label }, ...pieces.map(([share, cls]) => h('i', { class: cls, style: `width:${Math.min(100, share * 100)}%` })));

const percent = (share: number): string => `${Math.floor(share * 100)}%`;

/** The words that are really in, and in a light colour those that the weekly check still has to ask. */
function wordBar(): HTMLElement {
  const [sure, unproven] = [sureWords(state).length, unprovenWords(state).length];
  const mark = nextMark(sure + unproven);
  return bar(`${sure} of ${mark}`, [sure / mark, 'sure'], [unproven / mark, 'unproven']);
}
/** The road in three equal parts, filled up to where the learner is. */
function roadBar(): HTMLElement {
  const { stage, share } = fluency(state);
  return h('span', { class: 'road', role: 'img', 'aria-label': `${percent(share)} of the way to ${STAGES[stage]!.title}` },
    ...STAGES.map((_, i) => h('span', { class: 'meter' }, h('i', { class: 'sure', style: `width:${i < stage ? 100 : i === stage ? share * 100 : 0}%` }))));
}

const head = (title: string, value: Child): HTMLElement => h('div', { class: 'row between' }, h('h2', {}, title), h('strong', {}, value));

export function wordMeter(): HTMLElement {
  const [sure, unproven] = [sureWords(state).length, unprovenWords(state).length];
  const gain = gainThisWeek(state, todayText());
  const notes = [
    'You wrote each one from memory.',
    gain && `${Math.abs(gain)} ${gain > 0 ? 'more' : 'fewer'} than last week.`,
    unproven && `The light part is ${plural(unproven, 'word')} that the weekly check still has to test.`,
  ];
  return h('div', {}, head('Words you know', `${sure} of ${nextMark(sure + unproven)}`), wordBar(), h('p', { class: 'muted' }, notes.filter(Boolean).join(' ')));
}

export function fluencyMeter(): HTMLElement {
  const { stage, share } = fluency(state);
  return h('div', {},
    head('Fluency', `${percent(share)} to ${STAGES[stage]!.title.toLowerCase()}`),
    roadBar(),
    h('div', { class: 'stops', 'aria-hidden': 'true' }, ...STAGES.map((s, i) => h('span', { class: i === stage ? 'now' : '' }, s.title))));
}

/** What the number is made of, because it is only an estimate. */
export function howFluency(): HTMLElement {
  const { stage, parts } = fluency(state);
  const { title } = STAGES[stage]!;
  return foldOut('How fluency is measured',
    h('p', {}, `This is an estimate. For ${title.toLowerCase()} the app counts these. Words and hours count most.`),
    targetList(parts),
    h('p', { class: 'muted' }, 'It can’t hear how you talk with people. Your tutor can judge that better.'));
}

/** Today’s practice, and both meters in one line, for Today. A tap shows more. */
export function meterLine(): HTMLElement {
  const { share } = fluency(state);
  const one = (title: string, value: string, line: HTMLElement) => h('span', {}, h('span', { class: 'row between' }, title, h('strong', {}, value)), line);
  return h('button', { type: 'button', class: 'progressline', onclick: () => go('plan') },
    h('span', { class: 'row between' }, 'Practised today', h('strong', {}, sayTime(secondsOf(state.days[todayText()])))),
    one('Words', String(sureWords(state).length), wordBar()), one('Fluency', percent(share), roadBar()));
}

import { app, go } from '../app';
import { todayText } from '../flow';
import { addDays } from '../lib/dates';
import { DIALOGUES, dialoguesOf, monthTargets, weekTargets, type Dialogue } from '../lib/goals';
import { courseLink, dayNumber, hoursSoFar, MONTH_DAYS, moveOn, phase, UNITS, unitName, unitOf, unitWords } from '../lib/plan';
import { save, state } from '../lib/store';
import { showMeanings } from '../lib/words';
import { button, foldOut, h, py, speakerButton, zh } from '../ui';
import { monthGrid, monthLine, shortDate, targetRow } from './month';

/** What to ask a tutor for. It names nobody, because the app is public. */
const LESSON: [string, string][] = [
  ['0 to 5', 'You give this week’s talk. Your tutor only listens.'],
  ['5 to 10', 'Your tutor says ten random numbers, times and dates. You write the digits.'],
  ['10 to 25', 'The new part of the book lesson.'],
  ['25 to 45', 'Conversation with the new words. You talk at least half the time.'],
  ['45 to 50', 'Your three main mistakes.'],
];
const MESSAGE = `Hi! I want to speak more in our lessons. Could we try this for one month?
1. I start each lesson with a one-minute talk. Please just listen, and correct me at the end.
2. Then you say ten random numbers, times or dates, and I write them down.
3. When I make a mistake, please say 再说一遍 first, and give me the answer only if I still can’t fix it.
4. One lesson from the HSK 1 book every week.
Thank you!`;

/** Hours of practice, from the estimates in the plan. */
const ROAD: [string, number, number][] = [
  ['Simple chats', 250, 480],
  ['Everyday conversation', 500, 950],
  ['Fluent', 1300, 1900],
];

export function dialogueList(dialogues: Dialogue[]): HTMLElement {
  return h('ul', { class: 'words' }, ...dialogues.map((d) => h('li', { class: 'word' }, h('div', {}, d.title), button('Open', () => {
    app.dialogue = DIALOGUES.indexOf(d);
    go('listen');
  }, 'small', { 'aria-label': `Open ${d.title}` }))));
}

function tutorSection(): HTMLElement {
  const status = h('p', { class: 'muted', role: 'status' });
  const copy = async () => {
    status.textContent = await navigator.clipboard.writeText(MESSAGE).then(() => 'Copied.', () => 'This browser does not allow copying. Select the text by hand.');
  };
  return foldOut('How to use a lesson with your tutor',
    h('p', {}, 'Read the book lesson before class, so that the 50 minutes go to talking.'),
    h('ol', { class: 'minutes' }, ...LESSON.map(([when, what]) => h('li', {}, h('strong', {}, when), h('span', {}, what)))),
    h('p', { class: 'message' }, MESSAGE),
    button('Copy this message', () => void copy()),
    status);
}

export function planScreen(): HTMLElement {
  const view = h('div', {});
  const draw = () => {
    const today = todayText();
    const plan = state.plan!;
    const now = phase(plan, today);
    const unit = unitOf(plan);
    const next = UNITS[plan.unit + 1];
    const words = unitWords(state, unit);
    const hours = Math.round(hoursSoFar(state));
    const change = (n: number) => () => {
      moveOn(state, n, today, new Date());
      save();
      draw();
    };
    const lastDay = addDays(plan.start, MONTH_DAYS);
    view.replaceChildren(
      h('h1', {}, now === 'month' ? `Day ${dayNumber(plan, today)} of ${MONTH_DAYS}` : 'Your month'),
      h('p', { class: 'muted' }, now === 'warmup' ? `It starts on ${shortDate(plan.start)} and ends with a look back on ${shortDate(lastDay)}.` : now === 'month' ? `On ${shortDate(lastDay)} you look back and decide how to go on.` : 'It is time to look back and decide how to go on.'),
      monthLine(today),
      monthGrid(today),
      ...(now === 'over' ? [button('Look back', () => go('lookback'), 'primary')] : []),

      h('section', {},
        h('h2', {}, now === 'warmup' ? `First week: ${unitName(unit)}` : `This week: ${unitName(unit)}`),
        now !== 'warmup' && h('ul', { class: 'targets' }, ...weekTargets(state, today).map(targetRow)),
        h('dl', { class: 'facts' },
          h('dt', {}, 'Talk'), h('dd', {}, unit.talk.topic),
          h('dt', {}, 'Numbers'), h('dd', {}, unit.numbers.focus),
          h('dt', {}, 'Lesson'), h('dd', {}, h('a', { href: courseLink(unit), target: '_blank', rel: 'noopener' }, 'Free course with real speakers'))),
        words.length > 0 && foldOut(`New words: ${words.length}`, h('ul', { class: 'words' }, ...words.map((w) => h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, showMeanings(w))), speakerButton(w.hanzi))))),
        dialoguesOf(unit).length > 0 && foldOut(`Dialogues: ${dialoguesOf(unit).length}`, dialogueList(dialoguesOf(unit))),
        now !== 'warmup' && h('div', { class: 'row halves' },
          plan.unit > 0 && button('Back a week', change(plan.unit - 1), 'small'),
          next && button(next.lesson ? `Start Lesson ${next.lesson}` : 'Start the review', change(plan.unit + 1), 'small'))),

      h('section', {}, h('h2', {}, 'By the end of the month'), h('ul', { class: 'targets' }, ...monthTargets(state, today).map(targetRow))),

      h('section', {}, h('h2', {}, 'Your tutor'), tutorSection()),

      h('section', {},
        h('h2', {}, 'The road to fluent'),
        h('p', {}, `About ${hours} hours of Chinese so far, with the time before this app. These are estimates for a normal learner.`),
        h('ul', { class: 'targets' }, ...ROAD.map(([title, from, to]) => targetRow({ title, have: Math.min(hours, from), need: from, note: `${from} to ${to} hours` }))),
        h('p', { class: 'muted' }, 'A free extra: play dialogues you already understand while you walk, drive or train.')),

      h('section', {},
        h('h2', {}, 'All weeks'),
        foldOut('What comes after this', h('ol', { class: 'weeks' }, ...UNITS.map((u, i) => h('li', { class: i < plan.unit ? 'done' : i === plan.unit ? 'now' : '' }, h('strong', {}, unitName(u)), h('span', { class: 'muted' }, `${u.talk.topic}. ${u.numbers.focus}.`)))))),
    );
  };
  draw();
  return view;
}

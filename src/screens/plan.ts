import { go } from '../app';
import { todayText } from '../flow';
import { conversationOf } from '../lib/conversations';
import { addDays, shortDate } from '../lib/dates';
import { dialoguesOf, monthTargets, weekTargets } from '../lib/goals';
import { courseLink, dayNumber, flowersSoFar, hoursSoFar, MONTH_DAYS, moveOn, phase, UNITS, unitName, unitOf, unitWords, waitingWords } from '../lib/plan';
import { streak } from '../lib/scheduler';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { setLater, showMeanings } from '../lib/words';
import { flower, paint } from '../look';
import { button, foldOut, h, icon, ICONS, pageHead, plural, wordRow } from '../ui';
import { dialogueList } from './dialogues';
import { monthGrid, targetList } from './month';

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

function tutorSection(): HTMLElement {
  const status = h('p', { class: 'muted', role: 'status' });
  const copy = async () => {
    status.textContent = await navigator.clipboard.writeText(MESSAGE).then(() => 'Copied.', () => 'This browser does not allow copying. Select the text by hand.');
  };
  return foldOut('A good lesson with your tutor',
    h('p', {}, 'Read the book lesson before class, so that the 50 minutes go to talking.'),
    h('ol', { class: 'minutes' }, ...LESSON.map(([when, what]) => h('li', {}, h('strong', {}, when), h('span', {}, what)))),
    h('p', { class: 'message' }, MESSAGE),
    button('Copy this message', () => void copy(), 'wide'),
    status);
}

const wordList = (words: Word[]): HTMLElement => h('ul', { class: 'words' }, ...words.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w))));

export function planScreen(): HTMLElement {
  const view = h('div', {});
  const draw = () => {
    const today = todayText();
    const plan = state.plan!;
    const now = phase(plan, today);
    const unit = unitOf(plan);
    const next = UNITS[plan.unit + 1];
    const words = unitWords(state, unit);
    const waiting = waitingWords(state, unit);
    const learnToo = () => {
      for (const w of waiting) setLater(state, w, false);
      save();
      draw();
    };
    const dialogues = dialoguesOf(unit);
    const hours = Math.round(hoursSoFar(state));
    const run = streak(state, today);
    const change = (n: number) => () => {
      moveOn(state, n, today, new Date());
      save();
      draw();
    };
    const lastDay = shortDate(addDays(plan.start, MONTH_DAYS));
    paint('red', true);
    view.replaceChildren(
      h('section', { class: 'banner' },
        flower(),
        pageHead('', 'today', h('a', { href: '#settings', class: 'to-settings' }, icon(ICONS.settings), 'Settings')),
        h('h1', {}, now === 'month' ? `Day ${dayNumber(plan, today)} of ${MONTH_DAYS}` : 'Your month'),
        h('p', {}, now === 'warmup'
          ? `It starts on ${shortDate(plan.start)}. Every day you practise gives you a red flower.`
          : [plural(flowersSoFar(state), 'red flower'), run > 1 && `${run} days in a row`].filter(Boolean).join(', '))),
      h('div', { class: 'sheet' },
        monthGrid(today),
        now === 'over' && button('Look back', () => go('lookback'), 'primary'),
        h('section', { class: 'box' },
          h('p', { class: 'muted' }, now === 'warmup' ? 'First week' : 'This week'),
          h('h2', {}, unitName(unit)),
          h('p', {}, h('span', { class: 'muted' }, 'Conversation: '), conversationOf(unit)?.title ?? 'the ones you know'),
          h('p', {}, h('span', { class: 'muted' }, 'Numbers: '), unit.numbers.focus),
          words.length > 0 && foldOut(['Words', String(words.length)], wordList(words)),
          waiting.length > 0 && foldOut(['Words that can wait', String(waiting.length)],
            h('p', { class: 'muted' }, 'They are in the book, but people rarely say them.'),
            wordList(waiting),
            button('Learn them now too', learnToo, 'small')),
          dialogues.length > 0 && foldOut(['Dialogues', String(dialogues.length)], dialogueList(dialogues)),
          h('a', { class: 'button', href: courseLink(unit), target: '_blank', rel: 'noopener' }, 'Free course with real speakers')),
        h('section', {},
          foldOut('Goals',
            now !== 'warmup' && h('h2', {}, 'This week'),
            now !== 'warmup' && targetList(weekTargets(state, today)),
            h('h2', {}, `By ${lastDay}`),
            targetList(monthTargets(state, today))),
          foldOut('The whole plan',
            foldOut('All weeks',
              now !== 'warmup' && h('div', { class: 'row halves' },
                plan.unit > 0 && button('Back a week', change(plan.unit - 1), 'small'),
                next && button(next.lesson ? `Start Lesson ${next.lesson}` : 'Start the review', change(plan.unit + 1), 'small')),
              h('ol', { class: 'weeks' }, ...UNITS.map((u, i) => h('li', { class: i < plan.unit ? 'done' : i === plan.unit ? 'now' : '' }, h('strong', {}, unitName(u)), h('span', { class: 'muted' }, `${u.talk.topic}. ${u.numbers.focus}.`))))),
            tutorSection(),
            foldOut('The road to fluent',
              h('p', {}, `About ${hours} hours of Chinese so far, with the time before this app. These are estimates for a normal learner.`),
              targetList(ROAD.map(([title, from, to]) => ({ title, have: Math.min(hours, from), need: from, note: `${from} to ${to} hours` }))),
              h('p', { class: 'muted' }, 'A free extra: play dialogues you already understand while you walk, drive or train.'))))));
  };
  draw();
  return view;
}

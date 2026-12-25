import { app, go } from '../app';
import { todayText } from '../flow';
import { conversationOf } from '../lib/conversations';
import { addDays, shortDate } from '../lib/dates';
import { monthTargets, weekTargets } from '../lib/goals';
import { homeworkOfWeek, nextPart } from '../lib/homework';
import { courseLink, dayNumber, flowersSoFar, hoursSoFar, MONTH_DAYS, moveOn, phase, UNITS, unitName, unitOf, unitWords } from '../lib/plan';
import { streak } from '../lib/scheduler';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { flower, paint } from '../look';
import { button, foldOut, h, linkRow, pageHead, plural, wordRow } from '../ui';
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

const VIDEOS = 'https://www.youtube.com/channel/UCdwdSGQsSbcapDmODtOr58g';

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

/** Everything that is not today: the month, the words, and the plan. */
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
    const run = streak(state, today);
    const change = (n: number) => () => {
      moveOn(state, n, today, new Date());
      delete plan.again;
      save();
      draw();
    };
    const lastDay = shortDate(addDays(plan.start, MONTH_DAYS));
    /** Homework that is done opens with its recording, to send it or to play it in the lesson. */
    const homework = homeworkOfWeek(state).filter((x) => !nextPart(state, x));
    paint('red', true);
    view.replaceChildren(
      h('section', { class: 'banner' },
        flower(),
        pageHead('', 'today'),
        h('h1', {}, now === 'month' ? `Day ${dayNumber(plan, today)} of ${MONTH_DAYS}` : 'Your month'),
        h('p', {}, now === 'warmup'
          ? `It starts on ${shortDate(plan.start)}. Every day you practise gives you a red flower.`
          : [plural(flowersSoFar(state), 'red flower'), run > 1 && `${run} days in a row`].filter(Boolean).join(', '))),
      h('div', { class: 'sheet' },
        monthGrid(today),
        now === 'over' && button('Look back', () => go('lookback'), 'primary'),
        h('ul', { class: 'list places' },
          linkRow('Add a lesson', () => go('add')),
          linkRow('Your words', () => go('library'), String(state.words.length)),
          linkRow('Settings and backup', () => go('settings'))),
        h('section', {},
          foldOut([now === 'warmup' ? 'First week' : 'This week', unit.lesson ? `Lesson ${unit.lesson}` : unit.title],
            h('h2', {}, unit.title),
            h('p', {}, h('span', { class: 'muted' }, 'Conversation: '), conversationOf(unit)?.title ?? 'the ones you know'),
            h('p', {}, h('span', { class: 'muted' }, 'Numbers: '), unit.numbers.focus),
            homework.length > 0 && h('ul', { class: 'list' }, ...homework.map((x) => linkRow('Homework', () => {
              app.homework = x.id;
              go('homework');
            }, x.title))),
            words.length > 0 && wordList(words),
            h('a', { class: 'button', href: courseLink(unit), target: '_blank', rel: 'noopener' }, 'Free course with real speakers')),
          foldOut('Goals',
            now !== 'warmup' && h('h2', {}, 'This week'),
            now !== 'warmup' && targetList(weekTargets(state, today)),
            h('h2', {}, `By ${lastDay}`),
            targetList(monthTargets(state, today))),
          foldOut('The whole plan',
            foldOut('All weeks',
              h('p', { class: 'muted' }, 'A new week starts by itself once you know most of the words. If your lessons are faster or slower, you can move it.'),
              now !== 'warmup' && h('div', { class: 'row halves' },
                plan.unit > 0 && button('Back a week', change(plan.unit - 1), 'small'),
                next && button(next.lesson ? `Start Lesson ${next.lesson}` : 'Start the review', change(plan.unit + 1), 'small')),
              h('ol', { class: 'weeks' }, ...UNITS.map((u, i) => h('li', { class: i < plan.unit ? 'done' : i === plan.unit ? 'now' : '' }, h('strong', {}, unitName(u)), h('span', { class: 'muted' }, `${u.talk.topic}. ${u.numbers.focus}.`))))),
            tutorSection(),
            foldOut('The road to fluent',
              h('p', {}, `About ${hours} hours of Chinese so far, with the time before this app. These are estimates for a normal learner.`),
              targetList(ROAD.map(([title, from, to]) => ({ title, have: Math.min(hours, from), need: from, note: `${from} to ${to} hours` }))),
              h('p', { class: 'muted' }, 'A free extra: ', h('a', { href: VIDEOS, target: '_blank', rel: 'noopener' }, 'videos in slow and clear Chinese'), '. Other voices train your ear for real people.')),
            h('ul', { class: 'list' }, linkRow('How numbers, times and dates work', () => go('numbers')))))));
  };
  draw();
  return view;
}

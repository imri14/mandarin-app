import { app, go } from '../app';
import { begun, credit, dayName, dayView, flowerAfter, minutesLeft, setShort, shortToday, startPart, todayText } from '../flow';
import { addDays, toDate } from '../lib/dates';
import { CHECK_ROUND, startsIn, stepDone, stepMinutes, uncheckedCount, type Step } from '../lib/goals';
import { DAY_MINUTES, dayCounts, dayRecord, flowersSoFar, MONTH_DAYS, moveOn, phase, UNITS, unitName, unitOf, weekday, weekIsOver } from '../lib/plan';
import { daysToSave } from '../lib/scheduler';
import { canSpeak, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import { monthDayWays, weekdayWays } from '../lib/timesAndDates';
import type { Part } from '../lib/types';
import { flower, glyph, lookOf, paint, tile } from '../look';
import { button, h, icon, plural, SPEAKER, type Child } from '../ui';
import { longDate } from './month';
import { welcome } from './welcome';

/** Today's date in Chinese. A tap says it, and shows how to read it. */
function dateLine(today: string): HTMLElement {
  const date = toDate(today);
  const [day, name] = [monthDayWays(date.getMonth() + 1, date.getDate()).answers[0]!, weekdayWays(weekday(today)).answers[0]!];
  const chinese = h('span', { lang: 'zh-CN' }, `${day.hanzi}，${name.hanzi}`, canSpeak() && icon(SPEAKER));
  const reading = h('span', { hidden: true }, `${day.pinyin}, ${name.pinyin}`);
  const english = h('span', { hidden: true }, longDate(today));
  const place = phase(state.plan!, today) === 'month' ? `${dayName(today)} of ${MONTH_DAYS}` : phase(state.plan!, today) === 'warmup' ? `Your month starts ${startsIn(state, today)}` : 'Your month is over';
  return h('button', { type: 'button', class: 'date', 'aria-label': `${place}. ${longDate(today)}. Hear it in Chinese`, onclick: () => {
    void speak(`${day.hanzi}，${name.hanzi}`);
    reading.hidden = english.hidden = !reading.hidden;
  } }, h('strong', {}, place), chinese, reading, english);
}

/** What the colour field at the top is about, with its buttons. */
interface Now {
  title: string;
  line: string;
  picture: SVGElement;
  buttons: HTMLButtonElement[];
}

/** The week follows the lessons, so nobody is late. */
function newWeek(today: string, draw: () => void): Now {
  const plan = state.plan!;
  const unit = unitOf(plan);
  const next = UNITS[plan.unit + 1];
  const choose = (n: number) => () => {
    moveOn(state, n, today, new Date());
    save();
    draw();
  };
  const name = unit.lesson ? `Lesson ${unit.lesson}` : 'this review';
  return {
    title: 'A new week',
    line: next ? `Did you finish ${name}? The plan waits for you.` : 'You have reached the last week of the plan.',
    picture: glyph('月'),
    buttons: [
      ...(next ? [button(`Yes, on to ${next.lesson ? `Lesson ${next.lesson}` : unitName(next)}`, choose(plan.unit + 1))] : []),
      button(`One more week on ${name}`, choose(plan.unit)),
    ],
  };
}

/** At most one, and only when there is something to do about it. */
function notice(today: string): HTMLElement | null {
  const missed = daysToSave(state, today);
  if (missed.length) {
    const names = missed.map((d) => toDate(d).toLocaleDateString('en', { weekday: 'long' })).join(' and ');
    const when = missed.length === 1 && missed[0] === addDays(today, -1) ? 'yesterday' : `on ${names}`;
    const [them, days] = missed.length > 1 ? ['them', 'rest days'] : ['it', 'a rest day'];
    const box = h('p', { class: 'aside' }, h('span', {}, `No practice ${when}. Make ${them} ${days}? You have two a week.`), button('Yes', () => {
      for (const day of missed) dayRecord(state, day).saved = true;
      save();
      box.replaceChildren(missed.length > 1 ? 'Done. They are rest days now.' : 'Done. It is a rest day now.');
    }, 'small'));
    return box;
  }
  const since = state.lastExport ?? Object.keys(state.days).sort()[0];
  if (since && toDate(today).getTime() - toDate(since).getTime() >= 14 * 86_400_000) {
    return h('p', { class: 'aside' }, h('span', {}, 'No backup for two weeks.'), button('Save one', () => go('settings'), 'small'));
  }
  return null;
}

export function todayScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  if (!plan.reached.includes('welcome')) return welcome();
  const view = h('div', { class: 'home' });
  /** A step that was tapped in the list, to do it out of turn or once more. */
  let picked: Part | null = null;

  function stepButton(step: Step): HTMLButtonElement {
    const done = stepDone(step);
    // The lesson happens outside the app, so it is ticked by hand.
    if (step.part === 'lesson') {
      return button(done ? 'Not yet, undo' : 'I had my lesson', () => {
        credit('lesson', done ? -1 : 1);
        picked = null;
        draw();
      });
    }
    if (step.part === 'homework' && done) return button('Open it again', () => startPart('homework'));
    const words = Math.min(CHECK_ROUND, uncheckedCount(state, today));
    if (step.part === 'check' && !words) return button('See your words', () => go('library'));
    const label = !done ? (begun(step) ? 'Go on' : 'Start') : step.part === 'check' ? `Check ${words} more` : begun(step) && minutesLeft(step) < stepMinutes(step) ? 'Go on' : 'Do it again';
    return button(`${label} · ${minutesLeft(step)} min`, () => startPart(step.part));
  }

  const draw = () => {
    const now = phase(plan, today);
    const { steps, next } = dayView(today);
    const step = steps.find((s) => s.part === picked) ?? next;
    const day = dayRecord(state, today);
    const counts = dayCounts(day);
    const short = shortToday();
    app.counted = counts;

    const content: Now = (() => {
      if (!picked && now === 'over') return { title: 'Your month is over', line: 'See how it went, and choose how to go on.', picture: glyph('月'), buttons: [button('Look back', () => go('lookback'))] };
      if (!picked && weekIsOver(plan, today)) return newWeek(today, draw);
      if (!step) return { title: `${dayName(today)} done`, line: 'See you tomorrow!', picture: flower(), buttons: [button('Extra practice', () => go('practise'))] };
      return {
        title: step.title,
        line: step.what,
        picture: glyph(lookOf(step.part, today).char),
        buttons: [stepButton(step)],
      };
    })();
    const isStep = step && content.title === step.title;
    paint(isStep ? lookOf(step.part, today).colour : 'red', true);

    const own = steps.filter((s) => s.part !== 'lesson');
    const left = own.filter((s) => !stepDone(s));
    const minutes = left.reduce((n, s) => n + minutesLeft(s), 0);
    const lesson = steps.some((s) => s.part === 'lesson' && !stepDone(s));

    /** Opens a step in the colour field, also one that is done. */
    const stepTo = (s: Step, cls: string, ...inside: Child[]) => {
      const done = stepDone(s);
      const current = isStep && s === step;
      const pick = () => {
        picked = s.part;
        draw();
        scrollTo({ top: 0, behavior: 'smooth' });
      };
      return h('button', { type: 'button', class: cls, 'aria-current': current ? 'step' : undefined, 'aria-label': [s.title, done ? 'done' : `${minutesLeft(s)} min`].join(', '), onclick: pick },
        tile(lookOf(s.part, today), done), ...inside);
    };
    const row = (s: Step): HTMLElement =>
      h('li', { class: `hue ${lookOf(s.part, today).colour} ${isStep && s === step ? 'now' : stepDone(s) ? 'done' : 'later'}` },
        stepTo(s, 'step', s.title, !stepDone(s) && h('span', { class: 'end' }, `${minutesLeft(s)} min`)));
    const line = h('li', { class: `counts ${counts ? 'yes' : ''}` }, flower(counts ? '' : 'grey'), counts ? 'You have today’s flower' : 'Here you get today’s flower');
    // What is done moves into one row, so that the list gets shorter all day. In the end it is there once more, all ticked.
    const open = left.length > 0;
    const finished = open ? steps.filter(stepDone) : [];
    // One tick alone would look lost, so the first one keeps its name.
    const folded = finished.length > 1 ? finished : [];
    const rows = steps.filter((s) => !folded.includes(s));
    const list = rows.map(row);
    if (!open) list.splice(flowerAfter(rows.map(stepMinutes)) + 1, 0, line);
    else if (!counts) list.splice(flowerAfter(rows.map((s) => (stepDone(s) ? 0 : minutesLeft(s))), day.minutes) + 1, 0, line);
    else if (!folded.length) list.splice(rows.findIndex(stepDone) + 1, 0, line);
    if (folded.length) list.unshift(h('li', { class: 'finished' }, ...folded.map((s) => stepTo(s, 'again')), counts && flower()));
    const change = () => {
      picked = null;
      setShort(!short);
      draw();
    };
    const length = left.length > 0 && h('div', { class: 'length' },
      h('h2', {}, `${plural(left.length, 'step')}${left.length < own.length ? ' left' : ''}${lesson ? ' and your lesson' : `, ${minutes} min`}`),
      now !== 'warmup' && plan.minutes > DAY_MINUTES && (short || !counts) && button(short ? 'More time?' : 'Short on time?', change, 'link'));

    view.replaceChildren(
      h('section', { class: 'banner' },
        content.picture,
        h('header', { class: 'top' },
          dateLine(today),
          h('a', { href: '#plan', class: 'flowers', 'aria-label': `Your month: ${plural(flowersSoFar(state), 'red flower')} so far` }, flower(), String(flowersSoFar(state)))),
        h('h1', {}, content.title),
        h('p', {}, content.line),
        ...content.buttons),
      h('div', { class: 'sheet' },
        notice(today),
        length,
        h('ol', { class: 'path', 'aria-label': 'Today, in order' }, ...list)));
  };
  draw();
  return view;
}

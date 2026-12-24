import { go } from '../app';
import { credit, dayView, setShort, shortToday, startPart, todayText } from '../flow';
import { addDays, toDate } from '../lib/dates';
import { goalDone, goalMinutes, nextStep, startsIn, type Goal } from '../lib/goals';
import { DAY_MINUTES, dayCounts, dayNumber, dayRecord, MONTH_DAYS, moveOn, phase, UNITS, unitName, unitOf, weekday, weekIsOver } from '../lib/plan';
import { daysToSave, emergencyLeft, streak, week } from '../lib/scheduler';
import { save, state } from '../lib/store';
import { monthDayWays, weekdayWays } from '../lib/timesAndDates';
import { button, h, icon, ICONS, plural, py, ring, speakerButton } from '../ui';
import { longDate } from './month';
import { welcome } from './welcome';

/** Today's date in Chinese, to read and hear every day. */
function dateLine(today: string): HTMLElement {
  const date = toDate(today);
  const plan = state.plan!;
  const [day, name] = [monthDayWays(date.getMonth() + 1, date.getDate()).answers[0]!, weekdayWays(weekday(today)).answers[0]!];
  const where = { warmup: `Warm-up. Your month starts ${startsIn(state, today)}`, month: `Day ${dayNumber(plan, today)} of ${MONTH_DAYS}`, over: 'Your month is over' }[phase(plan, today)];
  return h('header', { class: 'date' },
    h('div', { class: 'row between' },
      // Each half stays in one piece when the line is too narrow for both.
      h('h1', { class: 'zh', lang: 'zh-CN' }, h('span', {}, `${day.hanzi}，`), h('span', {}, name.hanzi)),
      h('div', { class: 'row' },
        speakerButton(`${day.hanzi}，${name.hanzi}`),
        h('a', { href: '#settings', class: 'gear', 'aria-label': 'Settings' }, icon(ICONS.settings)))),
    py(`${day.pinyin}, ${name.pinyin}`),
    h('p', { class: 'muted' }, `${longDate(today)}. ${where}.`));
}

function backupReminder(today: string): HTMLElement | null {
  const since = state.lastExport ?? Object.keys(state.days).sort()[0];
  if (!since || toDate(today).getTime() - toDate(since).getTime() < 14 * 86_400_000) return null;
  return h('p', { class: 'notice' }, 'It has been two weeks without a backup. ', h('a', { href: '#settings' }, 'Export one'));
}

/** The week follows the lessons, so nobody is late. */
function newWeek(today: string, draw: () => void): HTMLElement {
  const plan = state.plan!;
  const unit = unitOf(plan);
  const next = UNITS[plan.unit + 1];
  const choose = (n: number) => () => {
    moveOn(state, n, today, new Date());
    save();
    draw();
  };
  const name = unit.lesson ? `Lesson ${unit.lesson}` : 'this review';
  return h('section', { class: 'hero' },
    h('p', { class: 'big' }, 'A new week'),
    h('p', {}, next ? `Did you finish ${name}? If you need more time, stay. The plan waits for you.` : 'You have reached the last week of the plan.'),
    next && button(`On to ${unitName(next)}`, choose(plan.unit + 1), 'primary'),
    button(`One more week on ${name}`, choose(plan.unit), next ? '' : 'primary'));
}

/** Only after a missed day, and only while a streak can still be kept. */
function emergency(today: string, draw: () => void): HTMLElement | null {
  const missed = daysToSave(state, today);
  if (!missed.length) return null;
  const names = missed.map((d) => (d === addDays(today, -1) ? 'yesterday' : toDate(d).toLocaleDateString('en', { weekday: 'long' }))).join(' and ');
  const use = () => {
    for (const day of missed) dayRecord(state, day).saved = true;
    save();
    draw();
  };
  const run = streak(state, addDays(missed[0]!, -1));
  return h('section', { class: 'notice' },
    h('p', {}, `You missed ${names}. Use ${missed.length > 1 ? `${missed.length} emergency days` : 'an emergency day'}, and your ${run > 1 ? `streak of ${run} days` : 'streak'} goes on. You get two a week.`),
    button('Keep my streak', use, 'small'));
}

function goalRow(goal: Goal, now: boolean): HTMLElement {
  const done = goalDone(goal);
  const { steps } = goal;
  const step = steps.find((s) => s.have < s.need) ?? steps[0]!;
  const parts = steps.length > 1 ? steps.map((s) => ({ name: s.label, done: s.have >= s.need })) : step.need > 1 ? Array.from({ length: step.need }, (_, i) => ({ name: `Take ${i + 1}`, done: i < step.have })) : [];
  return h('li', {},
    h('button', { type: 'button', class: `goal ${done ? 'done' : now ? 'now' : ''}`, onclick: () => startPart(step.part), 'aria-label': `${goal.title}, ${goalMinutes(goal)} minutes, ${done ? 'done' : goal.what}` },
      h('span', { class: 'tick' }, done && icon(ICONS.check)),
      h('span', { class: 'goal-text' },
        h('strong', {}, goal.title),
        h('span', { class: 'muted' }, goal.what),
        parts.length > 0 && !done && h('span', { class: 'parts' }, ...parts.map((p) => h('span', { class: p.done ? 'done' : '' }, p.name)))),
      !done && h('span', { class: 'muted min' }, `${goalMinutes(goal)} min`)));
}

/** Ticked by hand, because it happens outside the app. */
function lessonRow(today: string, draw: () => void): HTMLElement | null {
  if (!state.plan!.lessonDays.includes(weekday(today)) || phase(state.plan!, today) === 'over') return null;
  const done = !!state.days[today]?.done?.lesson;
  const tick = () => {
    credit('lesson', done ? -1 : 1);
    draw();
  };
  return h('li', {}, h('button', { type: 'button', class: `goal ${done ? 'done' : ''}`, 'aria-pressed': String(done), onclick: tick },
    h('span', { class: 'tick' }, done && icon(ICONS.check)),
    h('span', { class: 'goal-text' }, h('strong', {}, 'Lesson with your tutor'), h('span', { class: 'muted' }, done ? 'Well done' : 'Start with your talk. Tick it afterwards')),
    h('span', { class: 'muted min' }, '50 min')));
}

export function todayScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  if (!plan.reached.includes('welcome')) return welcome();
  const view = h('div', {});
  const draw = () => {
    const now = phase(plan, today);
    const { goals, done, complete } = dayView(today);
    const next = nextStep(goals);
    const day = dayRecord(state, today);
    const minutes = day.minutes ?? 0;
    const left = goals.filter((g) => !goalDone(g));
    const minutesLeft = left.flatMap((g) => g.steps).reduce((n, s) => n + s.minutes * (s.need - s.have), 0);
    const run = streak(state, today);
    const short = shortToday();
    const thisWeek = week(state, today);
    const kept = emergency(today, draw);

    view.replaceChildren(
      dateLine(today),
      ...[backupReminder(today)].filter((x) => x !== null),
      ...(now === 'over'
        ? [h('section', { class: 'hero' }, h('p', { class: 'big' }, 'Your first look back'), h('p', { class: 'muted' }, 'See how it went, and choose how to go on.'), button('Look back', () => go('lookback'), 'primary'))]
        : weekIsOver(plan, today) ? [newWeek(today, draw)] : []),
      ...(kept ? [kept] : []),
      h('section', { class: `hero day ${complete ? 'complete' : ''}` },
        h('div', { class: 'row' },
          ring(done, goals.length, complete ? icon(ICONS.check) : `${done}/${goals.length}`, 'large'),
          h('div', {},
            h('p', { class: 'big' }, complete ? 'All done for today' : done ? 'Keep going' : 'Today’s goals'),
            h('p', { class: 'muted' }, complete ? 'See you tomorrow.' : `${plural(left.length, 'goal')}${done ? ' left' : ''}, about ${plural(minutesLeft, 'minute')}`),
            h('p', { class: dayCounts(day) ? 'good' : 'muted' }, dayCounts(day) ? 'Today counts' : `${plural(Math.max(1, DAY_MINUTES - minutes), 'minute')} to make today count`))),
        next
          ? button(`${minutes ? 'Next' : 'Start'}: ${next.goal.steps.length > 1 ? next.step.label : next.goal.title}`, () => startPart(next.step.part), 'primary start')
          : button('More practice', () => go('practise'))),
      h('ul', { class: 'goals', 'aria-label': 'Today’s goals' }, ...goals.map((g) => goalRow(g, next?.goal.id === g.id)), ...[lessonRow(today, draw)].filter((x) => x !== null)),
      ...(now !== 'warmup' && plan.minutes > DAY_MINUTES && !complete
        ? [button(short ? 'I have more time: show the full day' : 'Short on time? Make it a 15-minute day', () => {
            setShort(!short);
            draw();
          }, 'quiet')]
        : []),
      ...(weekday(today) === 7 && now === 'month' ? [h('p', { class: 'notice good' }, 'It’s Sunday: send your tutor a recording of your talk and two questions for the next lesson.')] : []),
      h('section', {},
        h('div', { class: 'row between' }, h('h2', {}, run ? `${plural(run, 'day')} in a row` : 'This week'), h('a', { href: '#plan' }, 'See your month')),
        h('ol', { class: 'week' }, ...thisWeek.map(({ day: d, done: good, saved }) => {
          const name = toDate(d).toLocaleDateString('en', { weekday: 'long' });
          return h('li', { class: `${good ? 'done' : saved ? 'saved' : ''} ${d === today ? 'now' : ''}`, 'aria-label': `${name}: ${good ? 'done' : saved ? 'emergency day' : 'not done'}` }, h('span', { 'aria-hidden': 'true' }, name[0]!));
        })),
        h('p', { class: 'muted' }, `15 minutes make a day. ${plural(emergencyLeft(state, today), 'emergency day')} left this week.`)),
    );
  };
  draw();
  return view;
}

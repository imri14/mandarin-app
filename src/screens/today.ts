import { startSession } from '../app';
import { dayOf, toDate } from '../lib/dates';
import { MODE_NAMES } from '../lib/questions';
import { buildModeSession, buildSession, DAY_GOAL, dueCount, newCount, streak, week } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Mode } from '../lib/types';
import { newestLesson } from '../lib/words';
import { button, h, plural } from '../ui';

const MODES: Mode[] = ['meaning', 'toPinyin', 'fromEnglish', 'blank', 'number', 'translation', 'sandhi', 'listening'];
const WORD_MODES: Mode[] = ['meaning', 'toPinyin', 'fromEnglish', 'listening'];

function backupReminder(today: string): HTMLElement | null {
  const since = state.lastExport ?? Object.keys(state.days).sort()[0];
  if (!since) return null;
  const days = (toDate(today).getTime() - toDate(since).getTime()) / 86_400_000;
  if (days < 14) return null;
  return h('p', { class: 'notice' }, 'It has been two weeks without a backup. ', h('a', { href: '#backup' }, 'Export one'));
}

export function todayScreen(): HTMLElement {
  const today = dayOf(new Date());
  const due = dueCount(state, today);
  const fresh = newCount(state);
  const run = streak(state, today);
  const answered = state.days[today]?.answered ?? 0;
  const thisWeek = week(state, today);
  const lastWeek = week(state, today, 1).filter((d) => d.done).length;
  const newest = newestLesson(state);

  return h(
    'div',
    {},
    h('h1', {}, 'Today'),
    backupReminder(today),
    h(
      'section',
      { class: 'hero' },
      h('p', { class: 'big' }, due ? `${plural(due, 'word')} to review` : fresh ? `${plural(fresh, 'new word')}` : 'All caught up'),
      h(
        'p',
        { class: 'muted' },
        due || fresh ? `${due && fresh ? `${plural(fresh, 'new word')}. ` : ''}${newest ? `Newest lesson: ${newest.name}` : ''}` : 'You can still practise. The words due soonest come first.',
      ),
      button('Start 10-minute session', () => startSession('Today', buildSession(state, today, canSpeak())), 'primary'),
    ),
    h(
      'section',
      {},
      h(
        'div',
        { class: 'row between' },
        h('h2', {}, run ? `${run}-day streak` : 'This week'),
        h('span', { class: 'muted' }, answered >= DAY_GOAL ? 'Done for today' : `${answered} of ${DAY_GOAL} answers today`),
      ),
      h(
        'ol',
        { class: 'week' },
        ...thisWeek.map(({ day, done }) => {
          const name = toDate(day).toLocaleDateString('en', { weekday: 'long' });
          return h(
            'li',
            { class: `${done ? 'done' : ''} ${day === today ? 'now' : ''}`, 'aria-label': `${name}: ${done ? 'practised' : 'not practised'}` },
            h('span', { 'aria-hidden': 'true' }, name[0]!),
          );
        }),
      ),
      h('p', { class: 'muted' }, `${plural(thisWeek.filter((d) => d.done).length, 'day')} this week, ${lastWeek} last week`),
    ),
    h(
      'section',
      {},
      h('h2', {}, 'Practise one thing'),
      h(
        'div',
        { class: 'modes' },
        ...MODES.filter((m) => (m !== 'listening' || canSpeak()) && (state.words.length > 0 || !WORD_MODES.includes(m))).map((m) =>
          button(MODE_NAMES[m], () => startSession(MODE_NAMES[m], buildModeSession(state, m, today))),
        ),
      ),
    ),
  );
}

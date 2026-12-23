import './styles.css';
import { go } from './app';
import { dayOf } from './lib/dates';
import { onVoiceChange } from './lib/speech';
import { onOtherTab, saveProblem } from './lib/store';
import { addLessonScreen } from './screens/addLesson';
import { libraryScreen } from './screens/library';
import { numbersScreen } from './screens/numbers';
import { quizScreen } from './screens/quiz';
import { settingsScreen } from './screens/settings';
import { todayScreen } from './screens/today';
import { weakScreen } from './screens/weakWords';
import { wordCheckScreen } from './screens/wordCheck';
import { h, icon } from './ui';

const SCREENS: Record<string, () => HTMLElement> = {
  today: todayScreen,
  library: libraryScreen,
  add: addLessonScreen,
  weak: weakScreen,
  backup: settingsScreen,
  numbers: numbersScreen,
  check: wordCheckScreen,
  quiz: quizScreen,
};
/** Screens where a question is open: no tabs, and no drawing again in the middle. */
const ASKING = ['quiz', 'check'];

const TABS: [string, string, string][] = [
  ['today', 'Today', 'M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4z'],
  ['library', 'Library', 'M5 4.5h4V20H5zM11 4.5h4V20h-4zM16.8 6l3-.8L22 19l-3 .8z'],
  ['add', 'Add', 'M12 5v14M5 12h14'],
  ['weak', 'Weak', 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7'],
  ['backup', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'],
];

const root = document.querySelector<HTMLElement>('#app')!;
const current = (): string => {
  const name = location.hash.slice(1);
  return name in SCREENS ? name : 'today';
};

function render(): void {
  const name = current();
  const nav =
    !ASKING.includes(name) &&
    h(
      'nav',
      { class: 'tabs', 'aria-label': 'Screens' },
      ...TABS.map(([id, label, path]) =>
        h('a', { href: `#${id}`, 'aria-current': id === (name === 'numbers' ? 'today' : name) ? 'page' : undefined }, icon(path), label),
      ),
    );
  const problem = saveProblem ? h('p', { class: 'notice bad', role: 'alert' }, saveProblem) : null;
  root.replaceChildren(h('main', { class: name }, problem, SCREENS[name]!()), ...(nav ? [nav] : []));
  scrollTo(0, 0);
  // After the screen is on the page, or the focus would not take.
  root.querySelector<HTMLElement>('[data-focus]')?.focus();
}

addEventListener('hashchange', render);
/** Draws the screen again, but never in the middle of a question or some typing. */
const refresh = (): void => {
  if (!ASKING.includes(current()) && current() !== 'add') render();
};
// The speaker buttons appear once a voice loads.
onVoiceChange(refresh);
onOtherTab(refresh);
// When the app is reopened on another day, other words are due.
let lastDay = dayOf(new Date());
document.addEventListener('visibilitychange', () => {
  const today = dayOf(new Date());
  if (document.hidden || today === lastDay) return;
  lastDay = today;
  if (current() === 'today') render();
});
if (current() === 'quiz') go('today');
render();

import './styles.css';
import { go } from './app';
import { todayText } from './flow';
import { onVoiceChange } from './lib/speech';
import { onOtherTab, prepare, save, saveProblem } from './lib/store';
import { addLessonScreen } from './screens/addLesson';
import { doneScreen } from './screens/done';
import { libraryScreen } from './screens/library';
import { listenScreen } from './screens/listen';
import { lookBackScreen } from './screens/lookBack';
import { numbersScreen } from './screens/numbers';
import { planScreen } from './screens/plan';
import { practiseScreen } from './screens/practise';
import { quizScreen } from './screens/quiz';
import { settingsScreen } from './screens/settings';
import { recordScreen, talkScreen } from './screens/talk';
import { todayScreen } from './screens/today';
import { weakScreen } from './screens/weakWords';
import { wordCheckScreen } from './screens/wordCheck';
import { writeScreen } from './screens/write';
import { h, icon } from './ui';

const SCREENS: Record<string, () => HTMLElement> = {
  today: todayScreen,
  plan: planScreen,
  practise: practiseScreen,
  library: libraryScreen,
  add: addLessonScreen,
  weak: weakScreen,
  numbers: numbersScreen,
  settings: settingsScreen,
  // The old address of the settings, which may be in someone's bookmarks.
  backup: settingsScreen,
  check: wordCheckScreen,
  quiz: quizScreen,
  listen: listenScreen,
  talk: talkScreen,
  record: recordScreen,
  write: writeScreen,
  done: doneScreen,
  lookback: lookBackScreen,
};
/** Screens in the middle of something: no tabs, and no drawing again. */
const ASKING = ['quiz', 'check', 'listen', 'talk', 'record', 'write', 'done'];

/** The last list has the screens that belong to a tab. */
const TABS: [string, string, string, string[]][] = [
  ['today', 'Today', 'M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4z', ['settings', 'backup']],
  ['plan', 'Plan', 'M5 6h14v14H5zM5 10.5h14M9 4v4M15 4v4', ['lookback']],
  ['practise', 'Practise', 'M4 9.5v5M7 7v10M17 7v10M20 9.5v5M7 12h10', ['numbers']],
  ['library', 'Words', 'M5 4.5h4V20H5zM11 4.5h4V20h-4zM16.8 6l3-.8L22 19l-3 .8z', ['add', 'weak']],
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
      ...TABS.map(([id, label, path, more]) =>
        h('a', { href: `#${id}`, 'aria-current': id === name || more.includes(name) ? 'page' : undefined }, icon(path), label),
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
let lastDay = todayText();
document.addEventListener('visibilitychange', () => {
  const today = todayText();
  if (document.hidden || today === lastDay) return;
  lastDay = today;
  prepare();
  save();
  refresh();
});
if (current() === 'quiz') go('today');
render();

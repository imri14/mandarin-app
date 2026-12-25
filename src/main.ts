import './styles.css';
import { app, go } from './app';
import { todayText } from './flow';
import { dayCounts } from './lib/plan';
import { onVoiceChange } from './lib/speech';
import { onOtherTab, prepare, save, saveProblem, state } from './lib/store';
import { matchBar, paint } from './look';
import { addLessonScreen } from './screens/addLesson';
import { conversationScreen, conversationsScreen } from './screens/conversation';
import { dialoguesScreen } from './screens/dialogues';
import { doneScreen } from './screens/done';
import { homeworkScreen } from './screens/homework';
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
  dialogues: dialoguesScreen,
  conversations: conversationsScreen,
  library: libraryScreen,
  add: addLessonScreen,
  weak: weakScreen,
  numbers: numbersScreen,
  settings: settingsScreen,
  // The old address of the settings, which may be in someone's bookmarks.
  backup: settingsScreen,
  check: wordCheckScreen,
  quiz: quizScreen,
  homework: homeworkScreen,
  listen: listenScreen,
  conversation: conversationScreen,
  talk: talkScreen,
  record: recordScreen,
  write: writeScreen,
  done: doneScreen,
  lookback: lookBackScreen,
};
/** Screens in the middle of something: no tabs, and no drawing again. */
const ASKING = ['quiz', 'homework', 'check', 'listen', 'conversation', 'talk', 'record', 'write', 'done'];

/** The last list has the screens that belong to a tab. */
const TABS: [string, string, string, string[]][] = [
  ['today', 'Today', 'M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4z', ['plan', 'settings', 'backup', 'lookback']],
  ['practise', 'Practice', 'M4 9.5v5M7 7v10M17 7v10M20 9.5v5M7 12h10', ['numbers', 'dialogues', 'conversations']],
  ['library', 'Words', 'M5 4.5h4V20H5zM11 4.5h4V20h-4zM16.8 6l3-.8L22 19l-3 .8z', ['add', 'weak']],
];

const root = document.querySelector<HTMLElement>('#app')!;
const current = (): string => {
  const name = location.hash.slice(1);
  return name in SCREENS ? name : 'today';
};

/** `arrives` is for a new screen, and not for the same one with new data. */
function render(arrives = false): void {
  const name = current();
  const asking = ASKING.includes(name);
  if (!asking) {
    app.last = name;
    app.counted = dayCounts(state.days[todayText()]);
    paint('blue');
  }
  const nav =
    !asking &&
    h(
      'nav',
      { class: 'tabs', 'aria-label': 'Screens' },
      ...TABS.map(([id, label, path, more]) =>
        h('a', { href: `#${id}`, 'aria-current': id === name || more.includes(name) ? 'page' : undefined }, icon(path), label),
      ),
    );
  const problem = saveProblem ? h('p', { class: 'notice bad', role: 'alert' }, saveProblem) : null;
  root.replaceChildren(h('main', { class: `${name} ${arrives ? 'arrives' : ''}` }, problem, SCREENS[name]!()), ...(nav ? [nav] : []));
  scrollTo(0, 0);
}

addEventListener('hashchange', () => render(true));
/** Draws the screen again, but never in the middle of a question or some typing. */
const refresh = (): void => {
  if (!ASKING.includes(current()) && current() !== 'add') render();
};
// The speaker buttons appear once a voice loads.
onVoiceChange(refresh);
onOtherTab(refresh);
/** Someone who taps twice means the button that was there first, and not the one that has come in its place. */
const TWICE = 400;
let tapped = { button: document.body as Element, time: -TWICE, x: 0, y: 0 };
addEventListener('click', (e) => {
  const time = performance.now();
  const same = Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 40;
  // A key on a keyboard has no `detail`.
  if (e.detail && same && time - tapped.time < TWICE && !tapped.button.isConnected) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const target = e.target as Element;
  tapped = { button: target.closest('a, button, summary, label') ?? target, time, x: e.clientX, y: e.clientY };
}, true);
// The ring around the chosen button is for someone who moves with the Tab key, not for someone who taps.
const { classList } = document.documentElement;
addEventListener('pointerdown', () => classList.add('taps'), true);
addEventListener('keydown', (e) => e.key === 'Tab' && classList.remove('taps'), true);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', matchBar);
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
render(true);

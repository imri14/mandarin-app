import './styles.css';
import { app, go } from './app';
import { dayView, minutesLeft, todayText } from './flow';
import { dayCounts, phase } from './lib/plan';
import { canRemind, practised, remindersFrom, sendReminders } from './lib/reminders';
import { onVoiceChange, setSilent } from './lib/speech';
import { onOtherTab, onSave, prepare, save, saveProblem, state } from './lib/store';
import { addPractice, LONG_PAUSE, PAUSE, watch } from './lib/time';
import { matchBar, paint } from './look';
import { closeMeaning, watchWords } from './meaning';
import { addLessonScreen } from './screens/addLesson';
import { cardsScreen, studyScreen } from './screens/cards';
import { conversationScreen } from './screens/conversation';
import { doneScreen } from './screens/done';
import { homeworkScreen } from './screens/homework';
import { libraryScreen } from './screens/library';
import { listenScreen } from './screens/listen';
import { lookBackScreen } from './screens/lookBack';
import { numbersScreen } from './screens/numbers';
import { paperScreen } from './screens/paper';
import { planScreen } from './screens/plan';
import { quizScreen } from './screens/quiz';
import { settingsScreen } from './screens/settings';
import { recordScreen, talkScreen } from './screens/talk';
import { todayScreen } from './screens/today';
import { unsureScreen } from './screens/unsure';
import { walkScreen } from './screens/walk';
import { weakScreen } from './screens/weak';
import { wordCheckScreen } from './screens/wordCheck';
import { h } from './ui';

const SCREENS: Record<string, () => HTMLElement> = {
  today: todayScreen,
  plan: planScreen,
  library: libraryScreen,
  add: addLessonScreen,
  numbers: numbersScreen,
  settings: settingsScreen,
  // The old address of the settings, which may be in someone's bookmarks.
  backup: settingsScreen,
  check: wordCheckScreen,
  weak: weakScreen,
  cards: cardsScreen,
  unsure: unsureScreen,
  study: studyScreen,
  walk: walkScreen,
  quiz: quizScreen,
  homework: homeworkScreen,
  paper: paperScreen,
  listen: listenScreen,
  conversation: conversationScreen,
  talk: talkScreen,
  record: recordScreen,
  done: doneScreen,
  lookback: lookBackScreen,
};
/** Screens in the middle of something, so they are not drawn again. */
const ASKING = ['quiz', 'cards', 'study', 'walk', 'weak', 'homework', 'paper', 'check', 'listen', 'conversation', 'talk', 'record', 'done'];
/** Only time on these screens is practice. The one after a step is not, and the listening mode counts its own. */
const PRACTICE = ASKING.filter((name) => !['done', 'walk'].includes(name));
/** Here the learner talks or writes on paper for a while. */
const SLOW = ['homework', 'paper', 'talk', 'record'];

const root = document.querySelector<HTMLElement>('#app')!;
const current = (): string => {
  const name = location.hash.slice(1);
  return name in SCREENS ? name : 'today';
};

/** `arrives` is for a new screen, and not for the same one with new data. */
function render(arrives = false): void {
  closeMeaning();
  const name = current();
  if (!ASKING.includes(name)) {
    app.last = name;
    app.counted = dayCounts(state.days[todayText()]);
    paint('blue');
  }
  const problem = saveProblem ? h('p', { class: 'notice bad', role: 'alert' }, saveProblem) : null;
  root.replaceChildren(h('main', { class: `${name} ${arrives ? 'arrives' : ''}` }, problem, SCREENS[name]!()));
  scrollTo(0, 0);
}

const practice = watch((seconds) => addPractice(state, seconds, todayText()));
/** For which day and state of it the reminders were written last. */
let reminded = '';
/** Writes the reminders of the next days, if this is the iPhone app. */
function remind(): void {
  if (!canRemind()) return;
  const today = todayText();
  reminded = today + practised(state.days[today]);
  const next = phase(state.plan!, today) === 'over' ? null : dayView(today).next;
  void sendReminders(remindersFrom(state, new Date(), next && { title: next.title, minutes: minutesLeft(next) }));
}
// As soon as there is some practice, today needs no reminder, also when the phone is locked and only listening goes on.
onSave(() => {
  const today = todayText();
  if (reminded && reminded !== today + practised(state.days[today])) remind();
});
/** Goes on or stops with the screen, and when the phone is put away. */
function clock(): void {
  const name = current();
  if (!document.hidden && PRACTICE.includes(name)) return practice.start(SLOW.includes(name) ? LONG_PAUSE : PAUSE);
  practice.stop();
  save();
}
const sign = (): void => {
  // The result of a round is on the same screen as the round, but the practice is over.
  if (!root.querySelector('.closing')) practice.sign();
};
for (const event of ['pointerdown', 'keydown', 'input']) addEventListener(event, sign, true);
document.addEventListener('visibilitychange', clock);

addEventListener('hashchange', () => {
  clock();
  // “I can’t listen now” is for one round.
  setSilent(false);
  render(true);
});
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
watchWords();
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
clock();
render(true);
remind();
// Also when someone comes back, because the phone's own settings may have changed.
document.addEventListener('visibilitychange', remind);

import { app, go, leave, startSession } from './app';
import { buildNumbers } from './lib/byEar';
import { conversationToday, conversationWords, lookAt, roundNow } from './lib/conversations';
import { dayOf } from './lib/dates';
import { buildFree, freeToday } from './lib/free';
import { backToSteps, inOrder, newMilestones, nextStep, openSteps, putOff, recallMode, stepDone, stepMinutes, stepsFor, type Step } from './lib/goals';
import { finishHomeworkPart, homeworkPicks, homeworkToday, nextPart } from './lib/homework';
import { buildLesson, lessonWords } from './lib/lessons';
import { buildListening } from './lib/listening';
import { buildMixups, type Mixup } from './lib/mixups';
import { moreFree, moreToday, noteMore, type More } from './lib/more';
import { DAY_MINUTES, dayCounts, dayNumber, dayRecord, drillsToday, finishPart, flowersSoFar, partMinutes, phase } from './lib/plan';
import { shuffle } from './lib/random';
import { buildKnownSession, buildModeSession, buildSession, isFresh, streak, type Pick } from './lib/scheduler';
import { canSpeak } from './lib/speech';
import { save, state } from './lib/store';
import type { Part, Word } from './lib/types';
import { sureWords } from './lib/meter';
import { dayTime, sayTime, secondsOf } from './lib/time';
import { buildWeak, weakToday, type WeakWord } from './lib/weak';
import { buildWeekly, closeCheck } from './lib/weekly';
import { flower, lookOf, paint, tile } from './look';
import { restOf } from './rounds';
import { button, confetti, h, icon, ICONS, inWords, plural, py, type Child } from './ui';

export const todayText = (): string => dayOf(new Date());

/** What the next lesson and the next questions of a conversation wait for. */
const wantedWords = (today: string): Word[] => [...new Set([...lessonWords(state, today), ...conversationWords(state, today)])];

/** The questions of each step that is a round of them. */
const ROUNDS: Partial<Record<Part, (today: string, listen: boolean) => Pick[]>> = {
  known: (today, listen) => {
    const known = buildKnownSession(state, today, listen, Math.random, wantedWords(today));
    return known.length ? known : buildSession(state, today, listen);
  },
  weekly: (today) => buildWeekly(state, today),
  session: (today, listen) => buildSession(state, today, listen),
  listening: (today, listen) => (listen ? buildListening(state, today) : buildModeSession(state, 'meaning', today)),
  recall: (today) => buildModeSession(state, recallMode(today), today, Math.random, 2 * partMinutes(state, 'recall'), recallMode(today) === 'fromEnglish' ? wantedWords(today) : []),
  write: (today) => buildLesson(state, today),
  free: (today, listen) => {
    const free = freeToday(state, today, listen);
    return free ? buildFree(state, free, today, listen) : [];
  },
  // Eight of this week's numbers, half of them by ear, then three sentences that use them.
  numbers: (today, listen) => [...buildNumbers(state, drillsToday(state.plan, today), listen, 8), ...buildModeSession(state, 'build', today, Math.random, 3)],
};

/** What belongs to no step and can be done at any time. */
const FREELY: Part[] = ['extra', 'cards', 'study', 'free'];

/** This many words are asked before a conversation that needs them. */
const WORDS_FIRST = 10;

/** The step with the conversation has several rounds, and each has its own screen. */
function startTalk(today: string): void {
  const conversation = conversationToday(state, today);
  const rest = restOf('talk', today);
  const need = stepsFor(state, today, canSpeak()).find((s) => s.part === 'talk')?.need ?? 1;
  const now = rest ? 'words' : roundNow(state, today, need);
  const day = dayRecord(state, today);
  day.conversation = { id: conversation.id, done: day.conversation?.done ?? [], now };
  save();
  if (now !== 'words') return go(now === 'alone' ? 'talk' : 'conversation');
  const words = lookAt(state, conversation).words.filter((w) => !isFresh(state.progress[w.id])).slice(0, WORDS_FIRST);
  startSession(shuffle(words.map((w) => ({ mode: 'fromEnglish', itemId: w.id }))), 'talk', lookOf('talk', today).colour, rest);
}

/** The screen that names the weak words comes before the round. */
function startWeak(today: string): void {
  const rest = restOf('weak', today);
  const { colour } = lookOf('weak', today);
  if (rest) startSession([], 'weak', colour, rest);
  // On the very first day there may be none.
  else if (weakToday(state, today).length) go('weak');
  else startSession(buildSession(state, today, canSpeak()), 'weak', colour);
}
/** The sounds that are mixed up come first, because they are quick. */
export function startWeakRound(words: WeakWord[], mixups: Mixup[]): void {
  startSession([...buildMixups(mixups), ...buildWeak(words, canSpeak())], 'weak', lookOf('weak', todayText()).colour);
}

/** Opens whatever finishes a step of the day, or with `more` the same on top of it. A round that was stopped goes on where it was. */
export function startPart(part: Part, more = false): void {
  const today = todayText();
  app.more = more ? part : null;
  if (part === 'talk') return startTalk(today);
  const homework = part === 'homework' && homeworkToday(state, today);
  // The questions of the homework are a round like any other. The rest of it has a screen of its own.
  if (part === 'weak') return startWeak(today);
  const round = homework && nextPart(state, homework) === 'questions' ? () => homeworkPicks(homework) : ROUNDS[part];
  if (!round) return go(part === 'dialogue' ? 'listen' : ['homework', 'check', 'record', 'weak', 'paper'].includes(part) ? part : 'today');
  const rest = restOf(part, today);
  startSession(rest ? [] : round(today, canSpeak()), part, lookOf(part, today).colour, rest);
}

/** Writes down a finished step. */
export function credit(part: Part, times = 1): void {
  const today = todayText();
  const homework = part === 'homework' && times > 0 && homeworkToday(state, today);
  const day = dayRecord(state, today);
  const { conversation } = day;
  if (homework) finishHomeworkPart(state, homework, today);
  // Time goes on, so what did not fit before may fit now. Other practice in between changes nothing.
  if (part !== app.more && !FREELY.includes(part)) delete day.waiting;
  if (part === 'talk' && times > 0 && conversation?.now) {
    conversation.done.push(conversation.now);
    delete conversation.now;
  }
  finishPart(state, part, today, times);
  if (part === 'weekly') closeCheck(state, today);
  if (part === app.more) noteMore(state, part, today);
  day.known = sureWords(state).length;
  save();
}

/** Writes down a finished step and shows what comes next. */
export function finish(part: Part, line?: string, times = 1): void {
  credit(part, times);
  app.finished = { part, ...(line ? { line } : {}) };
  go('done');
}

interface DayView {
  steps: Step[];
  /** Nothing comes next when the day is done, and also when everything that is left has to wait. */
  next: Step | null;
  waiting: Step[];
}
export function dayView(today: string, after?: Part): DayView {
  const day = state.days[today];
  const steps = inOrder(stepsFor(state, today, canSpeak()), day?.later);
  const next = nextStep(steps, after, day);
  return { steps, next, waiting: next ? [] : openSteps(steps) };
}

/** The second button of a step, for when it cannot be done now, such as talking on the bus. It moves to the end of the list. */
export const notNow = (step: Step, then: () => void, cls: string): HTMLButtonElement =>
  button('Do another first', () => {
    putOff(state, step.part, todayText());
    save();
    then();
  }, cls);
/** For when the steps that waited can be done after all. */
export const goBack = (then: () => void, cls: string): HTMLButtonElement =>
  button('Back to my steps', () => {
    backToSteps(state, todayText());
    save();
    then();
  }, cls);

/** The next round of free practice, which is there all day. */
export const freeNow = (today: string): More | null => moreFree(state, today, canSpeak());
/** What to do with more time. */
export const moreNow = (today: string): More => moreToday(state, today, canSpeak(), undefined, dayView(today).waiting.map((s) => s.part));

/** Which of these steps makes the day count, by the minutes of each and those that are done already. */
export function flowerAfter(minutes: number[], done = 0): number {
  const place = minutes.findIndex((m) => (done += m) >= DAY_MINUTES);
  return place < 0 ? minutes.length - 1 : place;
}

/** Whether a step was begun today and still has a part to do. */
export const begun = (step: Step): boolean => step.have > 0 || !!restOf(step.part, todayText());
export function minutesLeft(step: Step): number {
  const rest = restOf(step.part, todayText());
  const left = step.need - step.have;
  if (rest) return Math.max(1, Math.round(step.minutes * ((left || 1) - rest.finished / rest.total)));
  return step.minutes * left || stepMinutes(step);
}
export const dayName = (today: string): string => (phase(state.plan!, today) === 'warmup' ? 'Warm-up' : `Day ${dayNumber(state.plan!, today)}`);

/** What teachers say. A different one after each step. */
const PRAISE = [
  ['太棒了！', 'Tài bàng le!', 'Great!'],
  ['很好！', 'Hěn hǎo!', 'Very good!'],
  ['真不错！', 'Zhēn búcuò!', 'Really good!'],
  ['做得好！', 'Zuò de hǎo!', 'Well done!'],
  ['真厉害！', 'Zhēn lìhai!', 'Amazing!'],
] as const;

/** The steps of today in small, to see how far the day is. */
function strip(today: string, steps: Step[], next: Step | null, counts: boolean): HTMLElement {
  const place = flowerAfter(steps.map(stepMinutes));
  return h('div', { class: 'strip', role: 'img', 'aria-label': `${steps.filter(stepDone).length} of ${plural(steps.length, 'step')} done today` },
    ...steps.flatMap((s, i) => [
      h('span', { class: s === next ? 'now' : stepDone(s) ? 'done' : 'later' }, tile(lookOf(s.part, today), stepDone(s))),
      ...(i === place ? [flower(counts ? '' : 'grey')] : []),
    ]));
}

const COURAGE = ['加油！', 'Jiāyóu!', 'Keep going!'] as const;

/** The end of a step: what is done, and one button for the next thing. What belongs to no step can have its own buttons there. */
export function closing(part: Part, result: string, more: Child[] = [], hard = false, own: HTMLElement[] = []): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const now = dayView(today, part);
  const day = dayRecord(state, today);
  // On top of the day, there is nothing more to celebrate.
  const extra = FREELY.includes(part) || part === app.more;
  const complete = !now.next && !now.waiting.length && !extra;
  const counts = dayCounts(day);
  // Celebrated at the moment it happens, not after every step.
  const starts = counts && !app.counted;
  app.counted = counts;
  const cheers = newMilestones(state, today);
  const first = starts && !plan.reached.includes('flower');
  if (first) plan.reached.push('flower');
  save();

  paint(complete || starts ? 'red' : undefined, true);
  const finished = Object.values(day.done ?? {}).reduce((a, b) => a + b, 0);
  const [hanzi, pinyin, english] = hard ? COURAGE : PRAISE[finished % PRAISE.length]!;
  const bloom = first ? 'Children in China get a 小红花 for good work. This is your first one.' : `You have ${flowersSoFar(state)} now.`;
  const banner = h('section', { class: 'banner' },
    h('span', { class: 'badge' }, complete || starts ? flower('opens') : icon(ICONS.check)),
    ...(complete
      ? [h('h1', {}, `${dayName(today)} done`), h('p', {}, secondsOf(day) >= 60 ? dayTime(state, today).full ? `You practised ${sayTime(secondsOf(day))} today. See you tomorrow!` : `All your steps are done. ${dayTime(state, today).text}.` : 'That was everything for today. See you tomorrow!')]
      : starts
        ? [h('h1', {}, 'Today’s flower!'), h('p', {}, bloom)]
        : [h('h1', { lang: 'zh-CN' }, ...inWords(hanzi)), h('p', {}, py(pinyin, '', hanzi), ` ${english}`)]),
    !complete && h('p', { class: 'result' }, result));

  /** Practice goes on for as long as they like, so that is the main button until the time of the day is full. */
  const onward = ({ title, why, minutes, part: next }: More, over: string, first: boolean) => {
    const again = next === 'free';
    return [
      upNext({ title, minutes, part: next }, over, h('p', { class: 'muted' }, `${why}.`), button(again ? 'Keep practising' : first ? 'Go on' : 'Do this too', () => startPart(next, true), first ? 'primary next' : 'wide')),
      now.next ? button('Back to my steps', () => go('today'), 'quiet') : button('Done', leave, first ? 'quiet' : 'primary next'),
    ];
  };
  const upNext = (what: Omit<More, 'why'>, over: string, ...inside: Child[]) => h('section', { class: `upnext hue ${lookOf(what.part, today).colour}` },
    h('div', { class: 'step' }, tile(lookOf(what.part, today)), h('h2', {}, h('span', { class: 'muted' }, over), what.title), h('span', { class: 'end' }, `${what.minutes} min`)),
    ...inside);
  const small = h('div');
  const place = h('div');
  /** What comes next. It is drawn again when that is put off. */
  const ahead = ({ steps, next }: DayView): void => {
    const free = part === 'free' && next && freeNow(today);
    if (free) return place.replaceChildren(...onward(free, 'Next', true));
    small.replaceChildren(...(next || !extra ? [strip(today, steps, next, counts)] : []));
    if (next) {
      const again = next.part === 'talk' && part === 'talk';
      place.replaceChildren(
        upNext({ ...next, minutes: minutesLeft(next) }, again ? next.what : 'Next', button('Continue', () => startPart(next.part), 'primary next')),
        h('div', { class: 'row halves' },
          notNow(next, () => ahead(dayView(today)), 'quiet'),
          button('Stop for now', () => go('today'), 'quiet')));
      return;
    }
    const useful = moreNow(today);
    place.replaceChildren(...onward(useful, extra ? 'Still more time?' : 'More time?', part === 'free' || !dayTime(state, today).full));
  };
  if (own.length) place.append(...own);
  else if (part === 'extra') place.append(button('Done', leave, 'primary next'));
  else ahead(now);
  const run = streak(state, today);
  const stars = complete && run > 1 && !cheers.length ? [`${run} days in a row`] : cheers;

  return h('div', { class: 'closing' },
    banner,
    h('div', { class: 'sheet' },
      complete && confetti(),
      small,
      complete && starts && h('p', { class: 'gained' }, flower(), h('span', {}, `Today’s flower! ${bloom}`)),
      ...stars.map((s) => h('p', { class: 'gained' }, icon(ICONS.star), h('strong', {}, s))),
      place,
      ...more));
}

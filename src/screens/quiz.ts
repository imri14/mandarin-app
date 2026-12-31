import { app, go, leave } from '../app';
import { big, readyToDraw } from '../characters';
import { credit, todayText } from '../flow';
import { characterKeys, isDigits } from '../keys';
import { sandhi } from '../lib/content';
import type { KeySet } from '../lib/drills';
import { exampleFor } from '../lib/examples';
import { dayTyped, earKind, earStep } from '../lib/byEar';
import { catchInWriting } from '../lib/listening';
import { afterWords, finishLesson, LESSON_SIZE } from '../lib/lessons';
import { hasHan, readPinyin, type SyllableCheck } from '../lib/pinyin';
import { dayRecord } from '../lib/plan';
import { alsoFits, grade, makeQuestion, saidIn, unfinished, type Feedback, type Question } from '../lib/questions';
import { finishFree } from '../lib/free';
import { finishSounds } from '../lib/phonics';
import { loadSounds, soundsOf } from '../lib/recordings';
import { isFresh, needsWriting, updateProgress, type Outcome, type Pick } from '../lib/scheduler';
import { canSay, canSpeak, hush, isSilent, setSilent, speak, tell } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Mode, Progress, Word } from '../lib/types';
import { checkedProgress } from '../lib/wordCheck';
import { settle, unsettle, weeklyMinutes } from '../lib/weekly';
import { activeWords, showMeanings } from '../lib/words';
import { paint } from '../look';
import { LOOKED_UP } from '../meaning';
import { dropRest, keepRest, type Rest } from '../rounds';
import { paced, speedButton } from '../speed';
import { linger, stage, wait } from '../stage';
import { askToStop, button, fitted, h, icon, ICONS, inWords, mixed, only, pinyinField, pinyinInWords, py, rightLine, speakerButton, zh, type Child } from '../ui';
import { differenceBox, exampleRow, newWord, sayIt, tileBoard, toneButtons } from './answers';
import { blockRow, gapBoard, talk, teach } from './lesson';
import { soundCard } from './sounds';
import { ANSWERED, summaryView, type Result } from './summary';

/** A missed question comes back this many questions later. */
const RETRY_AFTER = 4;
const MAX_RETRIES = 2;
/** What is asked about a new word after its card, and this many questions later. */
const AFTER_CARD: [Mode, number][] = [['hear', 2], ['gap', 5], ['say', 9]];
/** This much of a round has to be done for the step of the day. */
const ENOUGH = 0.7;
/** How long a right tone stays on the screen. */
const PAUSE = 450;
/** Drawings of the characters are loaded this many questions ahead. */
const AHEAD = 6;
/** The first question waits this long for them. */
const PATIENCE = 400;
const NUMBERS = [...'零一二两三四五六七八九十百千万点半分刻年月号星期天'];
/** What to ask instead of a question by ear, for a learner who cannot listen right now. */
const IN_WRITING: Partial<Record<Mode, Mode>> = { numberEar: 'drill', listening: 'fromEnglish', hear: 'meaning' };
/** Two sounds to tell apart. */
const TWO_SOUNDS: Mode[] = ['mixup', 'soundPair'];
/** These are nothing to write, so they are left out for them. */
const ONLY_HEARD: Mode[] = [...TWO_SOUNDS, 'tones'];
/** Those that are said when they come up. */
const byEar = (mode: Mode): boolean => mode in IN_WRITING || TWO_SOUNDS.includes(mode) || mode === 'catch';
/** The rate at which people talk. */
const FAST = 1;
/** How many questions come of it. */
const sizeOf = ({ mode }: Pick): number => (mode === 'new' ? 1 + AFTER_CARD.length : mode === 'lesson' ? LESSON_SIZE : 1);
const charactersOf = ({ mode, itemId }: Pick): string | string[] =>
  [...state.words, ...sandhi].find((w) => w.id === itemId)?.hanzi ?? (mode === 'drill' || mode === 'numberEar' ? NUMBERS : []);
const inWriting = ({ mode, itemId }: Pick): Pick => (mode === 'catch' ? catchInWriting(itemId) : { mode: IN_WRITING[mode] ?? mode, itemId });
const isListening = ({ mode }: Question): boolean => byEar(mode) || mode === 'tones';
/** Undefined stands for the usual rate. */
const rateOf = (q: Question): number | undefined => (isListening(q) ? paced(q.fast ? FAST : undefined) : undefined);
const answerRate = (q: Question): number | undefined => (isListening(q) ? paced() : undefined);

/** Enough to look at the whole answer once. The voice may take longer. */
const timeToRead = ({ answer, why = '', toneless }: Feedback): number => 900 + 40 * (answer.pinyin ?? '').length + 25 * why.length + (toneless ? 700 : 0);

export function quizScreen(): HTMLElement {
  const session = app.session;
  app.session = null;
  if (!session) {
    queueMicrotask(() => go('today'));
    return h('div');
  }

  const { part, colour, rest } = session;
  paint(colour);
  const queue: Rest['queue'] = rest?.queue ?? session.picks.map((pick) => ({ pick, retry: 0 }));
  const later = (pick: Pick, after: number, retry = 0) => {
    const item = { pick, retry };
    // A lesson begins when its words are done, and nothing comes between the lines of a conversation.
    const end = queue.findIndex((x) => x.pick.mode === 'lesson' || x.pick.mode === 'reply');
    queue.splice(Math.min(after, end < 0 ? queue.length : end), 0, item);
    return item;
  };
  const loadAll = () => loadSounds(queue.flatMap(({ pick }) => saidIn(state, pick).flatMap((text) => soundsOf(text))));
  loadAll();
  /** Questions to come. */
  const left = () => queue.reduce((n, { pick }) => n + sizeOf(pick), 0);
  const total = rest?.total ?? left();
  const results: Result[] = rest?.results ?? [];
  const taught: Word[] = state.words.filter((w) => rest?.taught.includes(w.id));
  let finished = rest?.finished ?? 0;

  const { view, progress, show } = stage(stop);
  progress(finished, finished + left());

  function finish(): void {
    dropRest(part, todayText());
    if (part === 'weekly') {
      const day = dayRecord(state, todayText());
      day.minutes = (day.minutes ?? 0) + weeklyMinutes(results.length);
    }
    finishSounds(state, results, todayText());
    if (part === 'free') finishFree(state, [...results.map((r) => r.itemId), ...taught.map((w) => w.id)]);
    credit(part);
    view.replaceWith(summaryView(results, taught, part));
    scrollTo(0, 0);
  }

  /** The round goes on from here later today, so leaving needs no question until most of it is done. Homework and lessons are done when all of them is. */
  function stop(): void {
    if (part !== 'homework' && part !== 'write' && finished >= total * ENOUGH) askToStop('You have done most of this round, so it counts.', finish);
    else leave();
  }

  const drawAhead = () => readyToDraw(queue.slice(0, AHEAD).flatMap(({ pick }) => charactersOf(pick)));

  const keep = (rest: Rest['queue']) => {
    if (part !== 'extra' && finished && rest.length) keepRest(part, todayText(), { queue: rest, total, finished, results, taught: taught.map((w) => w.id) });
  };

  function next(): void {
    // The voice belongs to the question that is on the screen.
    hush();
    progress(finished, finished + left());
    const item = queue.shift();
    if (!item) return finish();
    if (item.pick.mode === 'lesson') {
      queue.unshift(...afterWords(state, item.pick.itemId, todayText()).map((pick) => ({ pick, retry: 0 })));
      loadAll();
      return next();
    }
    // A new word that was learned with the flashcards in the meantime needs no card any more.
    if (item.pick.mode === 'new' && !isFresh(state.progress[item.pick.itemId])) {
      finished += sizeOf(item.pick);
      return next();
    }
    keep([item, ...queue]);
    void drawAhead();
    const q = makeQuestion(state, item.pick);
    if (!q) {
      finished++;
      return next();
    }
    ask(q, item.retry);
  }

  /** Its card, or a quick check for a learner who knows it. */
  function meet(word: Word, failed: boolean): HTMLElement {
    const today = todayText();
    const skip = () => {
      finished += 1 + AFTER_CARD.length;
      next();
    };
    return newWord(
      word,
      activeWords(state),
      failed,
      (result) => {
        state.progress[word.id] = checkedProgress(result, today);
        count(true);
        skip();
      },
      () => {
        const day = dayRecord(state, today);
        day.taught = (day.taught ?? 0) + 1;
        save();
        taught.push(word);
        finished++;
        for (const [mode, after] of AFTER_CARD) {
          // A word without a sentence that the learner can read is said twice.
          const pick: Pick = { mode: mode === 'gap' && !exampleFor(state, word) ? 'say' : mode, itemId: word.id };
          later(isSilent() || !canSay(word.hanzi) ? inWriting(pick) : pick, after);
        }
        next();
      },
    );
  }

  function say(q: Question, retry: number): HTMLElement {
    // Two words can have the same English, such as 星期天 and 星期日.
    const twin = state.words.find((w) => w !== q.word && !isFresh(state.progress[w.id]) && showMeanings(w) === showMeanings(q.word!));
    return sayIt(q, twin, (gotIt) => {
      const before = state.progress[q.itemId];
      const again = !gotIt && retry < MAX_RETRIES;
      // Their own judgement is enough to have met the word, but not to move it up.
      if (gotIt) state.progress[q.itemId] = updateProgress(before, 'correct', { meaning: true }, null, todayText(), true);
      if (again) later({ mode: 'say', itemId: q.itemId }, RETRY_AFTER, retry + 1);
      if (!retry) finished++;
      count(gotIt);
      next();
    });
  }

  function ask(q: Question, retry: number): void {
    const before: Progress | undefined = state.progress[q.progressId ?? q.itemId];
    if (q.input === 'new') return show(meet(q.word!, q.failed!));
    if (retry) q.ask = `Once more. ${q.ask}`;
    if (q.input === 'say') return show(say(q, retry));
    if (q.chat) q.said = results.filter((r) => r.mode === 'reply' && r.itemId === `${q.lesson!.id}/0`).at(-1)?.answer;
    if (q.input === 'learn') {
      if (q.chat) {
        finishLesson(state, q.lesson!, todayText());
        save();
      }
      const onward = () => {
        finished++;
        next();
      };
      return show(q.sound ? soundCard(q, onward, (text) => void tell(text)) : teach(q, onward));
    }
    const answerArea = h('div', { class: 'answer' });
    /** Set once they have seen how the answer begins, or the pinyin of a word that they know. */
    let helped = false;
    // Things to tap are at the bottom, near the thumb. A field to type in stays above the phone's keyboard.
    const typed = ['chinese', 'digits'].includes(q.input);
    const top = prompt(q, () => (helped = true));
    const body = h('div', { class: typed ? 'typing' : 'tap' }, top, answerArea);
    /** Set once the question is answered. Goes on without waiting. */
    let hurry: (() => void) | null = null;
    // What the word means is a help if the question is about it.
    body.addEventListener(LOOKED_UP, (e) => {
      if ((e as CustomEvent<string>).detail === q.word?.hanzi) helped = true;
    });
    /** What has been shown of the answer. The meaning comes first, because it often brings the word back. */
    const clue = h('div', { class: 'clue muted center', role: 'status' });
    let begun = false;

    const hint = h('p', { class: 'muted center', role: 'status' });
    const submit = (typed: string) => {
      if (hurry) return hurry();
      if (!typed.trim()) return;
      const more = unfinished(q, typed);
      hint.textContent = more;
      if (more) return;
      const feedback = grade(state, q, typed);
      const today = todayText();
      record(q, feedback, typed, before, today, retry === 0, helped);
      if (part === 'weekly') prove(q.itemId, feedback.outcome, retry, helped, today);
      const result: Result = { mode: q.mode, itemId: q.itemId, input: q.input, text: q.text, typed, outcome: feedback.outcome, answer: feedback.answer, say: feedback.say };
      if (retry === 0) {
        results.push(result);
        finished++;
      }
      // A right answer by ear was heard already.
      const heard = q.mode === 'tones' || (byEar(q.mode) && q.mode !== 'catch');
      // It goes on by itself, unless there is something to learn from it.
      const good = feedback.outcome === 'correct' && !feedback.message;
      const queued =
        feedback.outcome === 'wrong' && retry < MAX_RETRIES && !['tones', 'reply'].includes(q.mode)
          ? later({ mode: q.mode, itemId: q.itemId }, RETRY_AFTER, retry + 1)
          : null;
      progress(finished, finished + left());
      keep(queue);
      if (good) return solve(feedback, heard ? undefined : tell(feedback.say, { rate: answerRate(q) }));

      // Heard once more, now that the answer is there to read along.
      void tell(feedback.compare ?? feedback.say, { rate: answerRate(q) });
      const overrule = () => {
        const right: Feedback = { ...feedback, outcome: 'correct', skills: Object.fromEntries(Object.keys(feedback.skills).map((k) => [k, true])) };
        delete right.mistake;
        delete right.message;
        delete right.syllables;
        delete right.canOverrule;
        state.days[today]!.answered--;
        record(q, right, typed, before, today, retry === 0);
        if (part === 'weekly') {
          if (!retry) unsettle(state, today);
          prove(q.itemId, 'correct', retry, false, today);
        }
        result.outcome = 'correct';
        if (queued) queue.splice(queue.indexOf(queued), 1);
        next();
      };
      explain(feedback, typed, overrule);
    };

    /** The answer takes the place of the question, and the next one comes when the voice is done. */
    function solve(f: Feedback, voice?: Promise<void>): void {
      if (q.input !== 'tones') {
        // A long answer may need more space than its question, but never less.
        top.style.cssText = `min-height:${top.offsetHeight}px;flex:none`;
        top.classList.add('pop');
        top.replaceChildren(...only(solution(q, f)));
      }
      hurry = linger(body, next, { time: q.input === 'tones' ? PAUSE : timeToRead(f), voice, said: f.say });
    }

    /** What was right, in a sheet from below. The question stays where it is. */
    function explain(f: Feedback, typed: string, overrule: () => void): void {
      const height = top.offsetHeight;
      const least = top.lastElementChild!.getBoundingClientRect().bottom - top.firstElementChild!.getBoundingClientRect().top;
      top.style.cssText = `height:${height}px;min-height:0;flex:none`;
      body.classList.add('answered');
      answerArea.replaceWith(feedbackView(f, typed, q, overrule, next));
      body.querySelector<HTMLElement>('.next')!.focus({ preventScroll: true });
      // On a small screen the question makes room, and the button to go on is always in sight.
      const over = () => view.parentElement!.offsetHeight - innerHeight;
      if (over() > 0) top.style.height = `${Math.max(least, height - over())}px`;
      if (over() > 0) scrollTo(0, over());
    }

    /** Marks what was tapped, to turn green if it is right. */
    const choice = (value: string, ...inside: Child[]): HTMLButtonElement => {
      const b = h('button', { type: 'button', onclick: () => {
        b.classList.add('chosen');
        submit(value);
      } }, ...inside);
      return b;
    };
    const answerWith = (...content: Child[]) => {
      answerArea.append(...only(content));
      show(body);
    };

    /** The rest of the round is in writing then, and nothing counts as wrong. */
    const quiet = () => {
      setSilent(true);
      queue.splice(0, queue.length, ...queue.filter(({ pick }) => !ONLY_HEARD.includes(pick.mode)).map((item) => ({ ...item, pick: inWriting(item.pick) })));
      if (ONLY_HEARD.includes(q.mode)) return next();
      hush();
      ask(makeQuestion(state, inWriting(q))!, retry);
    };

    if (q.input === 'tones') return answerWith(toneButtons(q, choice), h('div', { class: 'row halves' }, button('I can’t listen now', quiet, 'quiet')));
    if (q.input === 'place') return answerWith(gapBoard(q, choice));
    if (q.input === 'tiles') {
      if (q.chat && !q.said) void tell(q.chat.them.hanzi);
      return answerWith(tileBoard(q, submit));
    }
    if (q.input === 'choice') return answerWith(h('div', { class: 'choices' }, ...q.choices!.map((c) => choice(c.hanzi, zh(c.hanzi), py(c.pinyin)))));

    const spoken = byEar(q.mode);
    // First a little help, because a word that is found in the end is remembered better than one that is only read.
    const dontKnow = button('I don’t know', () => {
      // A word that was looked up has already shown everything.
      if (!q.clues || begun || (helped && !clue.childElementCount)) return submit('?');
      helped = true;
      const { meaning } = q.clues;
      if (meaning && !clue.childElementCount) {
        clue.append(h('p', {}, 'It means: ', ...mixed(meaning)));
        dontKnow.textContent = 'Another clue';
        return;
      }
      begun = true;
      clue.append(h('p', {}, `It begins like this: ${q.clues.begins}`));
      dontKnow.textContent = 'Show it to me';
    }, 'quiet');
    const cantListen = spoken && button('I can’t listen now', quiet, 'quiet');
    if (spoken) void speak(q.sayFirst!, { rate: rateOf(q) });
    // The syllable that a question is about is heard while it is read.
    else if (q.mode === 'sound' && q.sayFirst) void tell(q.sayFirst);
    if (q.input === 'options') return answerWith(h('div', { class: `options ${spoken ? 'pairs' : ''} ${TWO_SOUNDS.includes(q.mode) ? 'sounds' : ''}` }, ...q.options!.map((o) => choice(o, ...mixed(o)))), h('div', { class: 'row halves' }, dontKnow, cantListen));

    const digits = q.input === 'digits';
    const label = digits ? 'Digits' : q.mode === 'toPinyin' || q.mode === 'sandhi' ? 'Pinyin' : 'Pinyin or characters';
    const field = pinyinField({ 'aria-label': label, placeholder: 'For example ni3hao3', enterkeyhint: 'go' });
    const input = digits ? digitField(label, q.example) : field.input;
    /** Says so, and leaves the question open, because the word asked for was not on the screen yet. */
    const tryAgain = (fits: Word) => {
      hint.replaceChildren(zh(fits.hanzi), ' ', py(fits.pinyin, '', fits.hanzi), ' also fits. Which other word is it?');
      input.value = '';
    };
    // Once it is answered, the field only shows what was typed.
    input.addEventListener('beforeinput', (e) => hurry && e.inputType !== 'insertLineBreak' && e.preventDefault());
    const keys = q.keys && addKeys(q.keys, body, input, field.tones);
    /** A day with a time is typed in two steps. This is the first one, once it is done. */
    let day = '';
    const send = h('button', { type: 'submit', class: 'primary' }, 'Check');
    const step = (typed: string) => {
      day = typed;
      const { keys: set, example } = earStep(q.itemId, typed);
      hint.textContent = typed && `${dayTyped(q.itemId, typed)}, and the time?`;
      send.textContent = typed ? 'Check' : 'Next';
      input.value = '';
      input.placeholder = example!;
      const board = characterKeys(set!, input);
      board.hidden = keys!.board.hidden;
      keys!.board.replaceWith(board);
      keys!.board = board;
      // Nothing left to delete: back to the day.
      if (typed) board.addEventListener('click', (e) => !input.value && (e.target as Element).closest('[aria-label^="Delete"]') && step(''), true);
    };
    const form = h(
      'form',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          const fits = !hurry && alsoFits(state, q, input.value);
          if (fits) tryAgain(fits);
          else if (q.mode === 'numberEar' && !day && dayTyped(q.itemId, input.value)) step(input.value);
          else submit(`${day} ${input.value}`.trim());
        },
      },
      input,
      digits && hint,
      !digits && field.tones,
      keys && keys.board,
      h('div', { class: 'row halves send' }, dontKnow, send),
      h('div', { class: 'row halves' }, cantListen, keys && !digits && keys.change),
    );
    if (q.mode === 'numberEar' && earKind(q.itemId)!.first) step('');
    // The help has its place under the question, so that nothing moves while the phone's keyboard is open.
    if (q.clues) top.append(clue, hint);
    answerWith(form);
  }

  void Promise.race([drawAhead(), wait(PATIENCE)]).then(() => view.isConnected && next());
  return view;
}

/** Phones start with the keys on the screen, computers with the keyboard. A button changes that, except for digits. */
function addKeys(set: KeySet, body: HTMLElement, input: HTMLInputElement, tones: HTMLElement): { board: HTMLElement; change: HTMLElement } {
  const board = characterKeys(set, input);
  const digits = isDigits(set);
  const change = button('', () => {
    state.keyboard = input.readOnly;
    save();
    input.value = '';
    show();
  }, 'quiet');
  const show = () => {
    const typing = (digits ? undefined : state.keyboard) ?? !matchMedia('(pointer: coarse)').matches;
    // A field that cannot be edited does not open the phone's keyboard.
    input.readOnly = !typing;
    tones.hidden = !typing;
    board.hidden = typing;
    body.classList.toggle('typing', typing);
    body.classList.toggle('tap', !typing);
    input.placeholder = digits || typing ? example : 'Tap the characters';
    change.textContent = typing ? 'Character keys' : 'Keyboard';
    if (typing) input.focus({ preventScroll: true });
  };
  const example = input.placeholder;
  show();
  return { board, change };
}

const digitField = (label: string, example = label) =>
  h('input', { type: 'text', class: 'field digits', 'aria-label': label, placeholder: example, autocomplete: 'off', enterkeyhint: 'go' });

function record(q: Question, f: Feedback, typed: string, before: Progress | undefined, today: string, first: boolean, helped = false): void {
  const skipped = typed === '?';
  const mistake = f.mistake && {
    skill: f.mistake.skill,
    date: today,
    mode: q.mode,
    typed: skipped ? '' : typed.trim(),
    // Nothing was typed, so there is no slip to remember.
    ...(f.mistake.detail && !skipped ? { detail: f.mistake.detail } : {}),
  };
  const progress = updateProgress(before, f.outcome, f.skills, mistake ?? null, today, helped || q.easy || (!!q.word && q.mode !== 'fromEnglish' && needsWriting(before)), !first);
  // The second try comes right after the answer, so it says nothing about other numbers of that kind.
  if (q.progressId && first) progress.recent = [...(before?.recent ?? []), f.outcome !== 'wrong'].slice(-10);
  // The second try does not show that the word is known.
  if (first && q.mode === 'fromEnglish' && f.outcome === 'correct' && !helped) {
    progress.recalled = true;
    progress.checked = today;
  }
  state.progress[q.progressId ?? q.itemId] = progress;
  count(f.outcome !== 'wrong');
}

/** In the weekly check the first answer says if a word is in. Later ones come right after the answer was shown. */
function prove(id: string, outcome: Outcome, retry: number, helped: boolean, today: string): void {
  if (!retry) settle(state, id, outcome, helped, today);
  else delete state.progress[id]!.recalled;
  save();
}

/** One more answer today. */
function count(right: boolean): void {
  const day = dayRecord(state, todayText());
  day.answered++;
  if (right) day.correct++;
  save();
}

/** Shows ＿ as an underlined gap. */
function withBlank(el: HTMLElement, text: string, draw: (part: string, i: number) => Child[]): HTMLElement {
  const [before, after] = text.split('＿');
  el.replaceChildren(...only([...draw(before!, 0), ...(after === undefined ? [] : [h('span', { class: 'gap', role: 'img', 'aria-label': 'blank' }), ...draw(after, 1)])]));
  return el;
}

/** The pinyin of a known word, once it is asked for. */
function hiddenPinyin(pinyin: string, hanzi: string | undefined, helped: () => void): HTMLElement {
  const view = h('div', { class: 'pinyin-help' }, button('Show pinyin', () => {
    helped();
    view.replaceWith(py(pinyin, 'under', hanzi));
  }, 'small'));
  return view;
}

function prompt(q: Question, helped: () => void): HTMLElement {
  const listening = isListening(q);
  return h(
    'section',
    { class: 'prompt' },
    h('p', { class: 'ask' }, q.ask),
    q.chat && talk(q),
    q.hanzi && (q.hanzi.includes('＿') ? withBlank(zh('', 'huge long'), q.hanzi, (part) => inWords(part)) : big(q.hanzi)),
    q.pinyin && withBlank(py('', 'under'), q.pinyin, (part, i) => pinyinInWords(part, q.hanzi?.split('＿')[i] ?? '')),
    q.hidden && hiddenPinyin(q.hidden, q.hanzi, helped),
    q.text && h('p', { class: q.text.length > 24 ? 'text long' : 'text' }, q.text),
    q.english && h('p', { class: q.caught ? 'text' : 'muted' }, q.english),
    q.sayFirst && speakerButton(q.sayFirst, listening ? 'large main' : '', () => rateOf(q)),
    listening && canSay(q.sayFirst!) && speedButton(() => void speak(q.sayFirst!, { rate: rateOf(q) })),
    listening && !canSpeak() && h('p', { class: 'muted' }, 'No Chinese voice is available.'),
  );
}

/** Where the English or the number is what was asked for, and not a help. */
const ASKS_ENGLISH: Mode[] = ['meaning', 'hear', 'numberEar', 'sound'];

/** The whole answer, in the place of the question. */
function solution(q: Question, { answer: { hanzi = '', pinyin = '', english = q.text }, toneless, why }: Feedback): Child[] {
  if (q.chat) return [rightLine(), talk(q, { hanzi, pinyin })];
  const line = q.line?.lines[q.line.orders.findIndex((o) => o.hanzi === hanzi)];
  if (line) return [rightLine(toneless ? 'Right. Look at the tones:' : undefined), blockRow(line), h('p', { class: 'muted' }, english)];
  const [before = '', after] = q.hanzi?.includes('＿') ? q.hanzi.split('＿') : [];
  const word = after !== undefined && hanzi.slice(before.length, hanzi.length - after.length);
  const asked = ASKS_ENGLISH.includes(q.mode);
  return [
    rightLine(toneless ? 'Right. Look at the tones:' : undefined),
    word ? zh(hanzi, 'huge long', { marked: (at) => at >= before.length && at < before.length + word.length }) : hanzi && big(hanzi),
    pinyin && py(pinyin, 'under', hanzi),
    english && h('p', { class: asked ? 'text long' : 'muted' }, english),
    why && ['blank', 'sound'].includes(q.mode) && h('p', { class: 'muted' }, ...mixed(why)),
  ];
}

const VERDICTS = {
  correct: ['Right', ICONS.check],
  almost: ['Almost: check the tone', 'M4 14c2.7-5 5.3-5 8-2s5.3 3 8-2'],
  wrong: ['Not right', ICONS.close],
  shown: ['Here is the answer', ICONS.light],
} as const;

function feedbackView(f: Feedback, typed: string, q: Question, overrule: () => void, next: () => void): HTMLElement {
  const outcome = typed === '?' ? 'shown' : f.outcome;
  const [title, path] = VERDICTS[outcome];
  const { hanzi, pinyin, english } = f.answer;
  const asked = ASKS_ENGLISH.includes(q.mode);
  const marked = f.syllables?.some((s) => s.status === 'ok');
  // The meaning or tone that was tapped is in the message already.
  const wrote = outcome !== 'shown' && (f.yours || !['options', 'tones'].includes(q.input));
  // It says what the word that was written means, too.
  const difference = f.other && q.word ? differenceBox(q.word, f.other) : null;
  return h(
    'div',
    { class: `verdict-sheet ${outcome}` },
    h(
      'section',
      { class: 'feedback', role: 'status' },
      h('p', { class: 'verdict' }, icon(path), title),
      outcome !== 'shown' && f.message && !difference && h('p', {}, ...mixed(f.message)),
      h(
        'div',
        { class: 'row between' },
        h(
          'div',
          { class: 'solution' },
          // What the question says already is not said again.
          asked && english && h('strong', { class: 'text long' }, ...mixed(english)),
          hanzi && hanzi !== q.hanzi && fitted(f.missing && outcome !== 'shown' ? markedCharacters(hanzi, f.missing) : zh(hanzi)),
          pinyin && pinyin !== q.pinyin && (f.syllables && marked && outcome !== 'shown' ? markedPinyin(pinyin, hanzi, f) : py(pinyin, '', hanzi)),
          !asked && english && english !== q.english && english !== q.text && h('span', { class: 'muted' }, english),
        ),
        speakerButton(f.say, '', () => answerRate(q)),
      ),
      wrote && h('div', { class: 'row between' }, h('div', { class: 'solution yours' }, ...theirs(typed, q, f)), f.yours?.say && soundsOf(f.yours.say).length > 0 && speakerButton(f.yours.say, '', () => answerRate(q))),
      f.why && h('div', { class: 'why' }, ...f.why.split('\n').map((line) => h('p', {}, ...mixed(line)))),
      q.word && q.input !== 'choice' && (difference ?? exampleRow(q.word, () => answerRate(q))),
    ),
    button('Next', next, 'primary next'),
    f.canOverrule && outcome === 'wrong' && button('Count mine as right', overrule, 'quiet'),
  );
}

/** What was written, to compare it with the right answer. */
function theirs(typed: string, q: Question, { yours, amount, extra, syllables }: Feedback): Child[] {
  const label = h('span', { class: 'muted' }, `You ${ANSWERED[q.input] ?? 'wrote'} ${(yours?.say && yours.hanzi ? typed : amount) ?? ''}`);
  if (yours && !yours.hanzi) return [label, py(yours.pinyin!)];
  const hanzi = yours?.hanzi ?? (hasHan(typed) && typed);
  if (!hanzi) return [label, syllables?.some((s) => s.status === 'ok') ? markedTyping(typed, syllables) : py(typed)];
  return [label, extra?.length === hanzi.length ? markedCharacters(hanzi, extra) : zh(hanzi), yours?.pinyin && py(yours.pinyin, '', hanzi)];
}

/** Characters with some of them underlined: the missing ones of the right answer, or the wrong ones of theirs. */
function markedCharacters(hanzi: string, missing: boolean[]): HTMLElement {
  return zh(hanzi, '', { marked: (at) => !!missing[at] });
}

/** The pinyin that was typed, with the wrong syllables underlined. */
function markedTyping(typed: string, syllables: SyllableCheck[]): HTMLElement {
  const wrong = syllables.flatMap((s) => [...s.got].map(() => s.status !== 'ok'));
  const out = py('');
  let at = -1;
  for (const c of typed.normalize('NFC')) {
    // A tone number belongs to the letter before it.
    if (readPinyin(c).letters) at++;
    out.append(wrong[at] && /[\p{L}\p{N}]/u.test(c) ? h('mark', {}, c) : c);
  }
  return out;
}

/** The correct pinyin with the missed syllables underlined. */
function markedPinyin(pinyin: string, hanzi: string | undefined, f: Feedback): HTMLElement {
  const text = pinyin.normalize('NFC');
  const wrong = new Set<number>();
  let at = 0;
  for (const s of f.syllables!) {
    const from = text.toLowerCase().indexOf(s.want, at);
    if (from < 0) return py(pinyin, '', hanzi);
    at = from + s.want.length;
    if (s.status !== 'ok') for (let i = from; i < at; i++) wrong.add(i);
  }
  return py(text, '', hanzi, { marked: (i) => wrong.has(i) });
}


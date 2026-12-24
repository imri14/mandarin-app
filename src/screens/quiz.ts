import { app, go, startSession } from '../app';
import { credit, todayText } from '../flow';
import { characterKeys, isDigits } from '../keys';
import type { KeySet } from '../lib/drills';
import { grade, makeQuestion, unfinished, type Feedback, type Question } from '../lib/questions';
import { dayRecord } from '../lib/plan';
import { updateProgress, type Pick } from '../lib/scheduler';
import { canSpeak, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Mode, Progress, Word } from '../lib/types';
import { checkedProgress } from '../lib/wordCheck';
import { button, h, icon, ICONS, pinyinField, py, speakerButton, zh } from '../ui';
import { newWord, sayIt, tileBoard, toneButtons } from './answers';
import { ANSWERED, summaryView, type Result } from './summary';

/** A missed question comes back this many questions later. */
const RETRY_AFTER = 4;
const MAX_RETRIES = 2;
/** After its card, a new word is said twice, this many questions later. */
const SAY_AFTER = [2, 7];
/** This much of a round has to be done for the goal of the day. */
const ENOUGH = 0.7;
/** How long a right tone stays on the screen. */
const PAUSE = 450;
/** What to ask instead of a question by ear, for a learner who cannot listen right now. */
const IN_WRITING: Partial<Record<Mode, Mode>> = { numberEar: 'drill', listening: 'fromEnglish' };
const inWriting = ({ mode, itemId }: Pick): Pick => ({ mode: IN_WRITING[mode] ?? mode, itemId });
const rateOf = (q: Question): number | undefined => (q.fast ? 1 : undefined);

export function quizScreen(): HTMLElement {
  const session = app.session;
  app.session = null;
  const view = h('div', { class: 'quiz' });
  if (!session) {
    queueMicrotask(() => go('today'));
    return view;
  }

  const { part } = session;
  const queue: { pick: Pick; retry: number }[] = session.picks.map((pick) => ({ pick, retry: 0 }));
  const later = (pick: Pick, after: number, retry = 0) => {
    const item = { pick, retry };
    queue.splice(Math.min(after, queue.length), 0, item);
    return item;
  };
  const total = queue.reduce((n, { pick }) => n + (pick.mode === 'new' ? 1 + SAY_AFTER.length : 1), 0);
  const results: Result[] = [];
  const taught: Word[] = [];
  let finished = 0;

  const header = (number: number, retry: boolean) =>
    h(
      'header',
      { class: 'quiz-top' },
      h('button', { type: 'button', class: 'close', 'aria-label': 'Stop and see the summary', onclick: finish }, icon(ICONS.close)),
      h('progress', { max: total, value: finished, 'aria-label': 'Session progress' }),
      h('span', { class: 'muted count' }, retry ? 'Again' : `${number}/${total}`),
    );

  function finish(): void {
    if (!finished) return go('today');
    const enough = finished >= total * ENOUGH;
    if (enough) credit(part);
    view.replaceChildren(summaryView(results, taught, enough ? part : null, (picks) => startSession('Retry mistakes', picks)));
    scrollTo(0, 0);
  }

  function next(): void {
    const item = queue.shift();
    if (!item) return finish();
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
    return newWord(
      word,
      state.words,
      failed,
      (result) => {
        state.progress[word.id] = checkedProgress(result, today);
        count(true);
        finished += 1 + SAY_AFTER.length;
        next();
      },
      () => {
        const day = dayRecord(state, today);
        day.taught = (day.taught ?? 0) + 1;
        save();
        taught.push(word);
        finished++;
        for (const after of SAY_AFTER) later({ mode: 'say', itemId: word.id }, after);
        next();
      },
    );
  }

  function say(q: Question, retry: number): HTMLElement {
    return sayIt(q.word!, (gotIt) => {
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
    const answerArea = h('div', { class: 'answer' });
    const number = finished + 1;
    scrollTo(0, 0);
    if (q.input === 'new') return view.replaceChildren(header(number, false), meet(q.word!, q.failed!));
    if (q.input === 'say') return view.replaceChildren(header(number, retry > 0), say(q, retry));
    view.replaceChildren(header(number, retry > 0), prompt(q), answerArea);

    const hint = h('p', { class: 'muted center', role: 'status' });
    const submit = (typed: string) => {
      if (!typed.trim()) return;
      const more = unfinished(q, typed);
      hint.textContent = more;
      if (more) return;
      const feedback = grade(state, q, typed);
      const today = todayText();
      record(q, feedback, typed, before, today, retry === 0);
      const result: Result = { question: q, feedback, typed };
      if (retry === 0) {
        results.push(result);
        finished++;
      }
      if (q.input === 'tones') {
        const chosen = [...answerArea.querySelectorAll('button')][q.tones!.indexOf(typed)]!;
        if (feedback.outcome === 'correct') {
          answerArea.querySelectorAll('button').forEach((b) => (b.disabled = true));
          chosen.className = 'right';
          // This question may have been left in the meantime.
          setTimeout(() => chosen.isConnected && next(), PAUSE);
          return;
        }
      }
      // Once more, now that the answer is there to read along.
      if (feedback.outcome === 'wrong' && (q.mode === 'tones' || q.mode === 'numberEar')) void speak(feedback.say);
      const queued =
        feedback.outcome === 'wrong' && retry < MAX_RETRIES && q.input !== 'tones'
          ? later({ mode: q.mode, itemId: q.itemId }, RETRY_AFTER, retry + 1)
          : null;
      const overrule = () => {
        const right: Feedback = { ...feedback, outcome: 'correct', skills: Object.fromEntries(Object.keys(feedback.skills).map((k) => [k, true])) };
        delete right.mistake;
        delete right.message;
        delete right.syllables;
        delete right.canOverrule;
        state.days[today]!.answered--;
        record(q, right, typed, before, today, retry === 0);
        result.feedback = right;
        if (queued) queue.splice(queue.indexOf(queued), 1);
        showFeedback(right);
      };
      const showFeedback = (f: Feedback) => {
        answerArea.replaceChildren(feedbackView(f, typed, q, overrule, next));
        // The number that was only heard is now there to see.
        const shown = q.mode === 'numberEar' ? { ...q, text: f.answer.english! } : q;
        view.replaceChildren(header(number, retry > 0), prompt(shown, true), answerArea);
        const nextButton = answerArea.querySelector<HTMLElement>('.next')!;
        nextButton.focus({ preventScroll: true });
        nextButton.scrollIntoView({ block: 'nearest' });
      };
      showFeedback(feedback);
    };

    if (q.input === 'tones') return answerArea.append(toneButtons(q, submit));
    if (q.input === 'tiles') return answerArea.append(tileBoard(q, submit));
    if (q.input === 'choice') {
      answerArea.append(
        h('div', { class: 'choices' }, ...q.choices!.map((c) => h('button', { type: 'button', onclick: () => submit(c.hanzi) }, zh(c.hanzi), py(c.pinyin)))),
      );
      return;
    }

    /** The rest of the round is in writing then, and nothing counts as wrong. */
    const quiet = () => {
      for (const item of queue) item.pick = inWriting(item.pick);
      ask(makeQuestion(state, inWriting(q))!, retry);
    };
    const byEar = q.mode in IN_WRITING;
    const ways = h('div', { class: 'row' }, button('I don’t know', () => submit('?'), 'quiet'), byEar && button('I can’t listen now', quiet, 'quiet'));
    if (byEar) void speak(q.sayFirst!, { rate: rateOf(q) });
    if (q.input === 'options') return answerArea.append(h('div', { class: 'options pairs' }, ...q.options!.map((o) => button(o, () => submit(o)))), ways);

    const digits = q.input === 'digits';
    const label = digits ? 'Digits' : q.input === 'english' ? 'English' : q.mode === 'toPinyin' || q.mode === 'sandhi' ? 'Pinyin' : 'Pinyin or characters';
    const field = pinyinField({ 'aria-label': label, placeholder: label, enterkeyhint: 'go' });
    const input = q.input === 'chinese' ? field.input : plainField(label, digits ? 'digits' : '');
    const form = h(
      'form',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          submit(input.value);
        },
      },
      input,
      digits && hint,
      q.input === 'chinese' && field.tones,
      h('button', { type: 'submit', class: 'primary' }, 'Check'),
      ways,
    );
    answerArea.append(form);
    if (q.keys) return addKeys(q.keys, form, input, field.tones);
    input.focus({ preventScroll: true });
  }

  // Once the view is on the page, or the answer field could not take the focus.
  queueMicrotask(next);
  return view;
}

/** Phones start with the keys on the screen, computers with the keyboard. Either can switch, except for digits. */
function addKeys(set: KeySet, form: HTMLElement, input: HTMLInputElement, tones: HTMLElement): void {
  const keys = characterKeys(set, input);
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
    keys.hidden = typing;
    input.placeholder = digits ? (typing ? 'Digits' : 'Tap the digits') : typing ? 'Pinyin or characters' : 'Tap the characters';
    change.textContent = typing ? 'Use character keys' : 'Use the keyboard';
    if (typing) input.focus({ preventScroll: true });
  };
  form.querySelector('.primary')!.before(keys);
  if (!digits) form.lastElementChild!.append(change);
  show();
}

const plainField = (label: string, cls = '') =>
  h('input', {
    type: 'text',
    class: `field ${cls}`.trim(),
    'aria-label': label,
    placeholder: label,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
  });

function record(q: Question, f: Feedback, typed: string, before: Progress | undefined, today: string, first: boolean): void {
  const skipped = typed === '?';
  const mistake = f.mistake && {
    skill: f.mistake.skill,
    date: today,
    mode: q.mode,
    typed: skipped ? '' : typed.trim(),
    // Nothing was typed, so there is no slip to remember.
    ...(f.mistake.detail && !skipped ? { detail: f.mistake.detail } : {}),
  };
  const progress = updateProgress(before, f.outcome, f.skills, mistake ?? null, today);
  // The second try comes right after the answer, so it says nothing about other numbers of that kind.
  if (q.progressId && first) progress.recent = [...(before?.recent ?? []), f.outcome !== 'wrong'].slice(-10);
  state.progress[q.progressId ?? q.itemId] = progress;
  count(f.outcome !== 'wrong');
}

/** One more answer today. */
function count(right: boolean): void {
  const day = dayRecord(state, todayText());
  day.answered++;
  if (right) day.correct++;
  save();
}

/** Shows ＿ as an underlined gap. */
function withBlank(el: HTMLElement, text: string): HTMLElement {
  const [before, after] = text.split('＿');
  el.replaceChildren(before!, ...(after === undefined ? [] : [h('span', { class: 'gap', role: 'img', 'aria-label': 'blank' }), after]));
  return el;
}

function prompt(q: Question, answered = false): HTMLElement {
  const listening = q.mode in IN_WRITING || q.mode === 'tones';
  const long = (q.hanzi ?? '').length > 6;
  return h(
    'section',
    { class: `prompt ${answered ? 'answered' : ''}` },
    h('p', { class: 'ask' }, q.ask),
    q.hanzi && withBlank(zh('', long ? 'huge long' : 'huge'), q.hanzi),
    q.pinyin && withBlank(py('', 'under'), q.pinyin),
    q.text && h('p', { class: q.text.length > 24 ? 'text long' : 'text' }, q.text),
    q.english && h('p', { class: 'muted' }, q.english),
    q.sayFirst && !answered && speakerButton(q.sayFirst, listening ? 'large' : '', rateOf(q)),
    q.fast && !answered && h('p', { class: 'muted' }, 'Normal speed'),
    listening && !canSpeak() && h('p', { class: 'muted' }, 'No Chinese voice is available.'),
  );
}

const VERDICTS = {
  correct: ['Right', ICONS.check],
  almost: ['Almost: check the tone', 'M4 14c2.7-5 5.3-5 8-2s5.3 3 8-2'],
  wrong: ['Not quite', ICONS.close],
} as const;

function feedbackView(f: Feedback, typed: string, q: Question, overrule: () => void, next: () => void): HTMLElement {
  const [title, path] = VERDICTS[f.outcome];
  const skipped = typed === '?';
  const { hanzi, pinyin, english } = f.answer;
  return h(
    'div',
    {},
    h(
      'section',
      { class: `feedback ${f.outcome}`, role: 'status' },
      h('p', { class: 'verdict' }, icon(path), skipped ? 'Here is the answer' : title),
      !skipped && f.message && h('p', {}, f.message),
      h(
        'div',
        { class: 'row between' },
        h(
          'div',
          { class: 'solution' },
          hanzi && (f.missing && !skipped ? markedCharacters(hanzi, f.missing) : zh(hanzi)),
          pinyin && (f.syllables && !skipped ? markedPinyin(pinyin, f) : py(pinyin)),
          english && q.mode !== 'blank' && q.mode !== 'numberEar' && h('span', { class: 'muted' }, english),
        ),
        speakerButton(f.say),
      ),
      !skipped && f.outcome !== 'correct' && q.input !== 'choice' && q.input !== 'tones' && h('p', { class: 'muted' }, `You ${ANSWERED[q.input] ?? 'typed'}: ${typed}`),
      // What was typed by mistake, to hear the difference.
      f.yours && h('div', { class: 'row between' }, h('div', { class: 'solution yours' }, zh(f.yours.hanzi), py(f.yours.pinyin)), speakerButton(f.yours.say)),
      f.why && h('div', { class: 'why' }, ...f.why.split('\n').map((line) => h('p', {}, line))),
    ),
    button('Next', next, 'primary next'),
    f.canOverrule && !skipped && button('Count mine as right', overrule, 'quiet'),
  );
}

/** The right characters with the missing ones underlined. */
function markedCharacters(hanzi: string, missing: boolean[]): HTMLElement {
  const out = zh('');
  out.append(...[...hanzi].map((c, i) => (missing[i] ? h('mark', {}, c) : c)));
  return out;
}

/** The correct pinyin with the missed syllables underlined. */
function markedPinyin(pinyin: string, f: Feedback): HTMLElement {
  const out = py('');
  let rest = pinyin;
  for (const s of f.syllables!) {
    const at = rest.toLowerCase().indexOf(s.want);
    if (at < 0) return py(pinyin);
    out.append(rest.slice(0, at), s.status === 'ok' ? rest.slice(at, at + s.want.length) : h('mark', {}, rest.slice(at, at + s.want.length)));
    rest = rest.slice(at + s.want.length);
  }
  out.append(rest);
  return out;
}


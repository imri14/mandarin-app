import { app, go, startSession } from '../app';
import { characterKeys } from '../keys';
import { dayOf } from '../lib/dates';
import type { KeySet } from '../lib/drills';
import { grade, makeQuestion, type Feedback, type Question } from '../lib/questions';
import { updateProgress, type Pick } from '../lib/scheduler';
import { canSpeak, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Progress } from '../lib/types';
import { button, h, icon, pinyinField, py, speakerButton, zh } from '../ui';
import { summaryView, type Result } from './summary';

/** A missed question comes back this many questions later. */
const RETRY_AFTER = 4;
const MAX_RETRIES = 2;

export function quizScreen(): HTMLElement {
  const session = app.session;
  app.session = null;
  const view = h('div', { class: 'quiz' });
  if (!session) {
    queueMicrotask(() => go('today'));
    return view;
  }

  const queue: { pick: Pick; retry: number }[] = session.picks.map((pick) => ({ pick, retry: 0 }));
  const total = queue.length;
  const results: Result[] = [];
  let finished = 0;

  const header = (number: number, retry: boolean) =>
    h(
      'header',
      { class: 'quiz-top' },
      h('button', { type: 'button', class: 'close', 'aria-label': 'Stop and see the summary', onclick: finish }, icon('M6 6l12 12M18 6 6 18')),
      h('progress', { max: total, value: finished, 'aria-label': 'Session progress' }),
      h('span', { class: 'muted count' }, retry ? 'Again' : `${number}/${total}`),
    );

  function finish(): void {
    if (!results.length) return go('today');
    view.replaceChildren(summaryView(results, (picks) => startSession('Retry mistakes', picks)));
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

  function ask(q: Question, retry: number): void {
    const before: Progress | undefined = state.progress[q.progressId ?? q.itemId];
    const answerArea = h('div', { class: 'answer' });
    const number = finished + 1;
    view.replaceChildren(header(number, retry > 0), prompt(q), answerArea);
    scrollTo(0, 0);

    const submit = (typed: string) => {
      if (!typed.trim()) return;
      const feedback = grade(state, q, typed);
      const today = dayOf(new Date());
      record(q, feedback, typed, before, today, retry === 0);
      const result: Result = { question: q, feedback, typed };
      if (retry === 0) {
        results.push(result);
        finished++;
      }
      let queued: { pick: Pick; retry: number } | null = null;
      if (feedback.outcome === 'wrong' && retry < MAX_RETRIES) {
        queued = { pick: { mode: q.mode, itemId: q.itemId }, retry: retry + 1 };
        queue.splice(Math.min(RETRY_AFTER, queue.length), 0, queued);
      }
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
        view.replaceChildren(header(number, retry > 0), prompt(q, true), answerArea);
        const nextButton = answerArea.querySelector<HTMLElement>('.next')!;
        nextButton.focus({ preventScroll: true });
        nextButton.scrollIntoView({ block: 'nearest' });
      };
      showFeedback(feedback);
    };

    if (q.input === 'choice') {
      answerArea.append(
        h('div', { class: 'choices' }, ...q.choices!.map((c) => h('button', { type: 'button', onclick: () => submit(c.hanzi) }, zh(c.hanzi), py(c.pinyin)))),
      );
      return;
    }

    const label = q.input === 'english' ? 'English' : q.mode === 'toPinyin' || q.mode === 'sandhi' ? 'Pinyin' : 'Pinyin or characters';
    const field = pinyinField({ 'aria-label': label, placeholder: label, enterkeyhint: 'go' });
    const input = q.input === 'english' ? plainField(label) : field.input;
    const form = h(
      'form',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          submit(input.value);
        },
      },
      input,
      q.input === 'chinese' && field.tones,
      h('button', { type: 'submit', class: 'primary' }, 'Check'),
      h('div', { class: 'row' }, button('I don’t know', () => submit('?'), 'quiet')),
    );
    answerArea.append(form);
    if (q.keys) return addKeys(q.keys, form, input, field.tones);
    input.focus({ preventScroll: true });
    if (q.mode === 'listening') speak(q.sayFirst!);
  }

  // Once the view is on the page, or the answer field could not take the focus.
  queueMicrotask(next);
  return view;
}

/** Phones start with the character keys, computers with the keyboard. Either can switch. */
function addKeys(set: KeySet, form: HTMLElement, input: HTMLInputElement, tones: HTMLElement): void {
  const keys = characterKeys(set, input);
  const change = button('', () => {
    state.keyboard = input.readOnly;
    save();
    input.value = '';
    show();
  }, 'quiet');
  const show = () => {
    const typing = state.keyboard ?? !matchMedia('(pointer: coarse)').matches;
    // A field that cannot be edited does not open the phone's keyboard.
    input.readOnly = !typing;
    tones.hidden = !typing;
    keys.hidden = typing;
    input.placeholder = typing ? 'Pinyin or characters' : 'Tap the characters';
    change.textContent = typing ? 'Use character keys' : 'Use the keyboard';
    if (typing) input.focus({ preventScroll: true });
  };
  tones.after(keys);
  form.lastElementChild!.append(change);
  show();
}

const plainField = (label: string) =>
  h('input', {
    type: 'text',
    class: 'field',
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
  const day = (state.days[today] ??= { answered: 0, correct: 0 });
  day.answered++;
  if (f.outcome !== 'wrong') day.correct++;
  save();
}

/** Shows ＿ as an underlined gap. */
function withBlank(el: HTMLElement, text: string): HTMLElement {
  const [before, after] = text.split('＿');
  el.replaceChildren(before!, ...(after === undefined ? [] : [h('span', { class: 'gap', role: 'img', 'aria-label': 'blank' }), after]));
  return el;
}

function prompt(q: Question, answered = false): HTMLElement {
  const listening = q.mode === 'listening';
  const long = (q.hanzi ?? '').length > 6;
  return h(
    'section',
    { class: `prompt ${answered ? 'answered' : ''}` },
    h('p', { class: 'ask' }, q.ask),
    q.hanzi && withBlank(zh('', long ? 'huge long' : 'huge'), q.hanzi),
    q.pinyin && withBlank(py('', 'under'), q.pinyin),
    q.text && h('p', { class: q.text.length > 24 ? 'text long' : 'text' }, q.text),
    q.english && h('p', { class: 'muted' }, q.english),
    q.sayFirst && !answered && speakerButton(q.sayFirst, listening ? 'large' : ''),
    listening && !canSpeak() && h('p', { class: 'muted' }, 'No Chinese voice is available.'),
  );
}

const VERDICTS = {
  correct: ['Right', 'M5 12.5l4.5 4.5L19 7.5'],
  almost: ['Almost: check the tone', 'M4 14c2.7-5 5.3-5 8-2s5.3 3 8-2'],
  wrong: ['Not quite', 'M6 6l12 12M18 6 6 18'],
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
          english && q.mode !== 'blank' && h('span', { class: 'muted' }, english),
        ),
        speakerButton(f.say),
      ),
      !skipped && f.outcome !== 'correct' && q.input !== 'choice' && h('p', { class: 'muted' }, `You typed: ${typed}`),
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


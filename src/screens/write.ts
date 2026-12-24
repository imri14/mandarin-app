import { leave } from '../app';
import { finish, todayText } from '../flow';
import { wordsToUse } from '../lib/goals';
import { hanOnly, hasHan, hasWord } from '../lib/pinyin';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { paint } from '../look';
import { button, foldOut, h, pinyinField, py, topBar, zh } from '../ui';

const COUNT = 3;
/** Words offered with each sentence. */
const OFFER = 6;

/** Whether a sentence uses a word, in characters or in pinyin. */
const uses = (text: string, w: Word): boolean => hanOnly(text).includes(w.hanzi) || hasWord(text, w);

export function writeScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const view = h('div', { class: 'work' });
  const texts = Array.from({ length: COUNT }, (_, i) => plan.sentences.filter((s) => s.day === today)[i]?.text ?? '');
  const words = wordsToUse(state, today);
  const keep = () => {
    plan.sentences = [...plan.sentences.filter((s) => s.day !== today), ...texts.filter((t) => t.trim()).map((text) => ({ day: today, text: text.trim() }))].slice(-300);
    save();
  };
  paint('teal');

  function ask(i: number): void {
    const field = pinyinField({ value: texts[i], placeholder: 'For example wo3 hen3 hao3', 'aria-label': `Sentence ${i + 1}`, enterkeyhint: 'next' });
    /** Goes on in the way the sentence was begun: characters after characters, or else pinyin. */
    const add = (w: Word) => {
      const text = field.input.value;
      field.input.value = hasHan(text) ? text + w.hanzi : `${text}${/\S$/.test(text) ? ' ' : ''}${w.pinyin} `;
      field.input.focus();
      update();
    };
    const chips = words.slice(i * OFFER, (i + 1) * OFFER).map((w) => ({
      w,
      // Without the first part, a tap would close the phone's keyboard.
      chip: h('button', { type: 'button', onpointerdown: (e: Event) => e.preventDefault(), onclick: () => add(w) }, zh(w.hanzi), py(w.pinyin), h('small', {}, w.meanings[0]!)),
    }));
    const next = h('button', { type: 'submit', class: 'primary next' }, i + 1 < COUNT ? 'Next sentence' : 'Done');
    const update = () => {
      texts[i] = field.input.value;
      keep();
      next.disabled = !texts[i]!.trim();
      for (const { w, chip } of chips) chip.className = uses(texts[i]!, w) ? 'used' : '';
    };
    field.input.addEventListener('input', update);
    // The tone buttons change the text without an input event.
    field.tones.addEventListener('click', update);
    update();
    view.replaceChildren(
      topBar('Write', `${i + 1} of ${COUNT}`, leave),
      h('h1', {}, i ? 'And one more' : 'Write something true about your day'),
      h('form', { onsubmit: (e: Event) => {
        e.preventDefault();
        if (i + 1 < COUNT) ask(i + 1);
        else review();
      } },
        field.input,
        field.tones,
        chips.length > 0 && h('p', { class: 'muted' }, 'Tap a word to use it.'),
        h('div', { class: 'chips' }, ...chips.map((c) => c.chip)),
        next));
    scrollTo(0, 0);
    field.input.focus({ preventScroll: true });
  }

  function review(): void {
    const copied = h('p', { class: 'muted center', role: 'status' });
    const copy = async () => {
      const text = `Please correct my Chinese sentences and explain each mistake in one line:\n${texts.map((t, i) => `${i + 1}. ${t}`).join('\n')}`;
      copied.textContent = await navigator.clipboard.writeText(text).then(
        () => 'Copied. Paste it to your tutor or to Claude.',
        () => 'This browser does not allow copying. Select the text by hand.',
      );
    };
    const older = plan.sentences.filter((s) => s.day !== today).reverse();
    view.replaceChildren(
      topBar('Write', '', leave),
      h('div', { class: 'tap' },
        h('h1', {}, 'Your three sentences'),
        h('ol', { class: 'cover' }, ...texts.map((t, i) => h('li', {}, h('button', { type: 'button', class: 'word-main', 'aria-label': `Change sentence ${i + 1}`, onclick: () => ask(i) }, t)))),
        older.length > 0 && foldOut('What you wrote before', h('ul', { class: 'words' }, ...older.slice(0, 30).map((s) => h('li', { class: 'word' }, h('div', {}, s.text, h('span', { class: 'note plain' }, s.day)))))),
        h('div', { class: 'onward' },
          button('Copy for your tutor', () => void copy(), 'wide'),
          copied,
          button('Finish', () => finish('write', 'Writing makes the words your own.'), 'primary next'))));
    scrollTo(0, 0);
  }

  // Once the view is on the page, or the field could not take the focus.
  queueMicrotask(() => ask(0));
  return view;
}

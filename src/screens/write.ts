import { go } from '../app';
import { finish, todayText } from '../flow';
import { wordsToUse } from '../lib/goals';
import { hanOnly, readPinyin } from '../lib/pinyin';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { button, foldOut, h, icon, ICONS, pinyinField, py, zh } from '../ui';

const COUNT = 3;

/** Whether a sentence uses a word, in characters or in pinyin. */
const uses = (text: string, w: Word): boolean =>
  hanOnly(text).includes(w.hanzi) || ` ${readPinyin(text).letters} `.includes(readPinyin(w.pinyin).letters);

export function writeScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const mine = plan.sentences.filter((s) => s.day === today).map((s) => s.text);
  const words = wordsToUse(state, today).slice(0, 12);
  const fields = Array.from({ length: COUNT }, (_, i) => pinyinField({ id: `sentence-${i}`, value: mine[i] ?? '', placeholder: 'Characters or pinyin', class: 'field' }));
  const chips = words.map((w) => ({ w, chip: h('span', { title: showMeanings(w) }, zh(w.hanzi), py(w.pinyin), h('small', {}, w.meanings[0]!)) }));
  const texts = () => fields.map((f) => f.input.value.trim()).filter(Boolean);
  const copied = h('p', { class: 'muted', role: 'status' });
  const done = button('Done', () => finish('write', 'Writing makes the words your own.'), 'primary next');

  const update = () => {
    plan.sentences = [...plan.sentences.filter((s) => s.day !== today), ...texts().map((text) => ({ day: today, text }))].slice(-300);
    save();
    for (const { w, chip } of chips) chip.className = texts().some((t) => uses(t, w)) ? 'used' : '';
    done.disabled = texts().length < COUNT;
  };
  fields.forEach((f) => f.input.addEventListener('input', update));
  // The tone buttons change the text without an input event.
  fields.forEach((f) => f.tones.addEventListener('click', update));
  update();

  const copy = async () => {
    const text = `Please correct my Chinese sentences and explain each mistake in one line:\n${texts().map((t, i) => `${i + 1}. ${t}`).join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      copied.textContent = 'Copied. Paste it to your tutor or to Claude.';
    } catch {
      copied.textContent = 'This browser does not allow copying. Select the text by hand.';
    }
  };
  const older = plan.sentences.filter((s) => s.day !== today).reverse();

  return h('div', { class: 'write' },
    h('header', { class: 'quiz-top' }, h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => go('today') }, icon(ICONS.close)), h('strong', {}, 'Write'), h('span', { class: 'muted count' }, '5 min')),
    h('h1', {}, 'Three sentences of your own'),
    h('p', { class: 'muted' }, 'Something true about your day is best. A word lights up when you use it.'),
    h('div', { class: 'chips' }, ...chips.map((c) => c.chip)),
    ...fields.flatMap((f, i) => {
      // One row of tone buttons at a time, for the sentence being written.
      f.tones.hidden = i > 0;
      f.input.addEventListener('focus', () => fields.forEach((o) => (o.tones.hidden = o !== f)));
      return [h('label', { for: `sentence-${i}` }, `Sentence ${i + 1}`), f.input, f.tones];
    }),
    done,
    button('Copy them to get them corrected', () => void copy()),
    copied,
    older.length > 0 && foldOut('What you wrote before', h('ul', { class: 'words' }, ...older.slice(0, 30).map((s) => h('li', { class: 'word' }, h('div', {}, s.text, h('span', { class: 'note plain' }, s.day)))))),
  );
}

import { todayText } from '../flow';
import { shortDate } from '../lib/dates';
import { parseLine, parseVocab } from '../lib/parseVocab';
import { hasHan } from '../lib/pinyin';
import { save, state } from '../lib/store';
import { addWords, lessonNamed, wordKey } from '../lib/words';
import { foldOut, h, pageHead, pinyinField, plural, py, zh } from '../ui';

const EXAMPLE = '孩子 háizi,child\n姐姐 jiějie,older sister';
/** Where single words go. */
const MINE = 'My words';

// Kept while the app is open, so changing tabs does not lose a half-finished paste.
const draft = { name: '', text: '' };

/** One word in three fields. */
function oneWord(): HTMLElement {
  const hanzi = h('input', { type: 'text', class: 'field zh', lang: 'zh-CN', id: 'word-hanzi', placeholder: '苹果', autocomplete: 'off' });
  const pinyin = pinyinField({ id: 'word-pinyin', placeholder: 'For example ping2guo3' });
  const english = h('input', { type: 'text', class: 'field', id: 'word-english', placeholder: 'apple', autocomplete: 'off', autocapitalize: 'off' });
  const status = h('p', { role: 'status', hidden: true });
  const tell = (text: string, cls: string) => {
    status.textContent = text;
    status.className = `notice ${cls}`;
    status.hidden = false;
  };
  /** A word that looks odd is saved when Save is tapped a second time. */
  let odd = '';

  const submit = (e: Event) => {
    e.preventDefault();
    if (!hasHan(hanzi.value)) return tell('The Chinese characters are missing.', '');
    // Commas between meanings are fine here.
    const word = parseLine(`${hanzi.value.trim()} ${pinyin.input.value.trim()},${english.value.replace(/[,，]/g, ' / ')}`);
    if ('reason' in word) return tell(`${word.reason}.`, '');
    if (word.warning && odd !== wordKey(word)) {
      odd = wordKey(word);
      return tell(`${word.warning}. If that is right, tap Save again.`, '');
    }
    const now = new Date();
    const { added } = addWords(state, lessonNamed(state, MINE, now).id, [word], now);
    save();
    tell(added ? `Saved: ${word.hanzi} ${word.pinyin}, ${word.english}` : `You already had ${word.hanzi}. It is in “${MINE}” now too.`, 'good');
    for (const field of [hanzi, pinyin.input, english]) field.value = '';
    hanzi.focus();
  };
  return h('form', { onsubmit: submit },
    h('label', { for: 'word-hanzi' }, 'Chinese'), hanzi,
    h('label', { for: 'word-pinyin' }, 'Pinyin'), pinyin.input, pinyin.tones,
    h('label', { for: 'word-english' }, 'English'), english,
    status,
    h('button', { type: 'submit', class: 'primary' }, 'Save'));
}

/** A pasted list, one word per line. */
function list(): HTMLElement {
  const name = h('input', { type: 'text', class: 'field', id: 'lesson-name', autocomplete: 'off', value: draft.name || `Lesson of ${shortDate(todayText())}` });
  const text = h('textarea', { class: 'field', id: 'lesson-words', rows: 6, placeholder: EXAMPLE, autocapitalize: 'off', spellcheck: 'false', value: draft.text });
  const preview = h('div', { 'aria-live': 'polite' });
  const saveButton = h('button', { type: 'submit', class: 'primary' });
  const status = h('p', { class: 'notice good', role: 'status', hidden: true });

  function update(): void {
    draft.name = name.value;
    draft.text = text.value;
    const { words, problems } = parseVocab(text.value);
    const known = new Map(state.words.map((w) => [wordKey(w), w]));
    const seen = new Set<string>();
    saveButton.textContent = words.length ? `Save ${plural(words.length, 'word')}` : 'Save words';
    saveButton.disabled = !words.length || !name.value.trim();

    preview.replaceChildren();
    if (problems.length) {
      preview.append(
        h('h2', {}, `${plural(problems.length, 'line')} to fix`),
        h('ul', { class: 'problems' }, ...problems.map((p) => h('li', {}, h('span', {}, `Line ${p.line}: ${p.text}`), h('strong', {}, p.reason)))),
      );
    }
    if (words.length) {
      const rows = words.map((w) => {
        const key = wordKey(w);
        const twin = state.words.find((o) => o.hanzi === w.hanzi && wordKey(o) !== key);
        const note = known.has(key)
          ? 'Already in your words, will be merged'
          : seen.has(key)
            ? 'Repeated in this list, will be merged'
            : (w.warning ?? (twin && `You also have ${twin.hanzi} as ${twin.pinyin}`));
        seen.add(key);
        return h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin, '', w.hanzi), h('span', { class: 'muted' }, w.english), note && h('span', { class: 'note' }, note)));
      });
      preview.append(h('h2', {}, `${plural(words.length, 'word')} ready`), h('ul', { class: 'words' }, ...rows));
      if (!name.value.trim()) preview.prepend(h('p', { class: 'notice' }, 'Give the lesson a name to save it.'));
    }
  }

  function submit(e: Event): void {
    e.preventDefault();
    const { words, problems } = parseVocab(text.value);
    if (!words.length || !name.value.trim()) return;
    const now = new Date();
    const lesson = lessonNamed(state, name.value, now);
    const { added, merged } = addWords(state, lesson.id, words, now);
    save();
    status.hidden = false;
    status.replaceChildren(
      `Saved to ${lesson.name}: ${added} new${merged ? `, ${merged} merged` : ''}. `,
      h('a', { href: '#library' }, 'See them in your words'),
    );
    // Lines that could not be read stay in the box to be fixed.
    text.value = problems.map((p) => p.text).join('\n');
    update();
    status.scrollIntoView({ block: 'nearest' });
  }

  name.addEventListener('input', update);
  text.addEventListener('input', () => {
    status.hidden = true;
    update();
  });
  update();
  return h('div', {},
    h('form', { onsubmit: submit },
      h('p', { class: 'muted' }, 'One word per line: characters, a space, pinyin, a comma, English.'),
      text,
      h('label', { for: 'lesson-name' }, 'Name of the list'),
      name,
      status,
      saveButton),
    preview);
}

export function addLessonScreen(): HTMLElement {
  const paste = foldOut('Paste a whole list', list());
  paste.open = !!draft.text;
  return h('div', { class: 'page' }, pageHead('Add a word', 'library'), oneWord(), h('section', {}, paste));
}

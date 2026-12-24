import { parseVocab } from '../lib/parseVocab';
import { save, state } from '../lib/store';
import { addWords, lessonNamed, wordKey } from '../lib/words';
import { h, plural, py, zh } from '../ui';

const EXAMPLE = '孩子 háizi,child\n姐姐 jiějie,older sister';

// Kept while the app is open, so changing tabs does not lose a half-finished paste.
const draft = { name: '', text: '' };

export function addLessonScreen(): HTMLElement {
  const name = h('input', { type: 'text', class: 'field', id: 'lesson-name', placeholder: 'Words from class', autocomplete: 'off', value: draft.name });
  const text = h('textarea', { class: 'field', id: 'lesson-words', rows: 8, placeholder: EXAMPLE, autocapitalize: 'off', spellcheck: 'false', value: draft.text });
  const preview = h('div', { 'aria-live': 'polite' });
  const saveButton = h('button', { type: 'submit', class: 'primary' }, 'Save words');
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
        return h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, w.english), note && h('span', { class: 'note' }, note)));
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
    if (!problems.length) name.value = '';
    update();
    status.scrollIntoView({ block: 'nearest' });
  }

  name.addEventListener('input', update);
  text.addEventListener('input', () => {
    status.hidden = true;
    update();
  });
  update();

  return h(
    'div',
    {},
    h('h1', {}, 'Add words'),
    h('p', { class: 'muted' }, 'The plan brings the words of lessons 5 to 15 by itself. This is for everything else, like words from class or from a video.'),
    status,
    h(
      'form',
      { onsubmit: submit },
      h('label', { for: 'lesson-name' }, 'Lesson name'),
      name,
      h('label', { for: 'lesson-words' }, 'Words, one per line'),
      text,
      h('p', { class: 'muted hint' }, 'Characters, a space, the pinyin, a comma, then the English. Separate several meanings with a slash.'),
      saveButton,
    ),
    preview,
  );
}


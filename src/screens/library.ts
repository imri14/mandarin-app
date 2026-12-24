import { go, startSession } from '../app';
import { dayOf, toDate } from '../lib/dates';
import { readPinyin, splitPinyin } from '../lib/pinyin';
import { buildWordSession, isFresh, weakWords } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { levelOf, wordsAt, type Level } from '../lib/wordCheck';
import { deleteWord, showMeanings, toMeanings, wordKey } from '../lib/words';
import { button, confirmButton, h, pinyinField, plural, py, speakerButton, zh } from '../ui';

let search = '';

type Filter = Level | 'all';
const FILTERS: [Filter, string][] = [['all', 'All'], ['study', 'To study'], ['known', 'Known'], ['new', 'New']];
let filter: Filter = 'all';

/** Chooses what the Library shows when it is opened next. */
export function showLevel(level: Filter): void {
  filter = level;
  search = '';
}

function matches(w: Word, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const letters = readPinyin(q).letters;
  return (
    w.hanzi.includes(q) ||
    w.meanings.some((m) => m.toLowerCase().includes(q)) ||
    (letters.length > 0 && !/\p{Script=Han}/u.test(q) && readPinyin(w.pinyin).letters.includes(letters))
  );
}

function reviewNote(w: Word): string {
  const p = state.progress[w.id];
  if (!p) return 'New';
  if (isFresh(p)) return 'To learn, comes up as a new word';
  if (p.dueDate <= dayOf(new Date())) return 'Comes up today';
  return `Comes back on ${toDate(p.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

function editForm(w: Word, done: () => void): HTMLElement {
  const hanzi = h('input', { type: 'text', class: 'field zh', lang: 'zh-CN', id: 'edit-hanzi', value: w.hanzi });
  const pinyin = pinyinField({ id: 'edit-pinyin', value: w.pinyin });
  const alt = pinyinField({ id: 'edit-alt', value: w.altPinyin.join(' / ') });
  const english = h('input', { type: 'text', class: 'field', id: 'edit-english', value: showMeanings(w) });
  const error = h('p', { class: 'notice bad', role: 'alert', hidden: true });
  const submit = (e: Event) => {
    e.preventDefault();
    const next = {
      hanzi: hanzi.value.trim(),
      pinyin: pinyin.input.value.trim(),
      altPinyin: alt.input.value.split('/').map((s) => s.trim()).filter(Boolean),
      meanings: toMeanings(english.value),
    };
    const twin = state.words.find((o) => o.id !== w.id && next.hanzi && wordKey(o) === wordKey(next));
    const problem =
      !next.hanzi || !next.meanings.length || !splitPinyin(next.pinyin).syllables.length
        ? 'A word needs characters, pinyin and English.'
        : twin
          ? 'Another word already has these characters and this pinyin.'
          : '';
    error.hidden = !problem;
    error.textContent = problem;
    if (problem) return;
    Object.assign(w, next);
    save();
    done();
  };
  return h(
    'form',
    { class: 'edit', onsubmit: submit },
    h('label', { for: 'edit-hanzi' }, 'Characters'),
    hanzi,
    h('label', { for: 'edit-pinyin' }, 'Pinyin'),
    pinyin.input,
    pinyin.tones,
    h('label', { for: 'edit-english' }, 'English, separated by /'),
    english,
    h('label', { for: 'edit-alt' }, 'Other accepted pinyin (optional)'),
    alt.input,
    error,
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), button('Cancel', done)),
    confirmButton('Delete word', 'Tap again to delete', () => {
      deleteWord(state, w.id);
      save();
      done();
    }),
  );
}

export function libraryScreen(): HTMLElement {
  const list = h('div');
  const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' });
  const box = h('input', {
    type: 'search',
    class: 'field',
    placeholder: 'Search characters, pinyin or English',
    'aria-label': 'Search words',
    autocapitalize: 'off',
    value: search,
    oninput: () => {
      search = box.value;
      draw();
    },
  });

  function row(w: Word): HTMLElement {
    const li = h('li', { class: 'word' });
    const show = () =>
      li.replaceChildren(
        h('button', { type: 'button', class: 'word-main', onclick: () => li.replaceChildren(editForm(w, draw)), 'aria-label': `Edit ${w.hanzi}` },
          zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, showMeanings(w)), h('span', { class: 'note plain' }, reviewNote(w))),
        ...[speakerButton(w.hanzi)].filter((b) => b !== null),
      );
    show();
    return li;
  }

  function draw(): void {
    const count = (level: Filter) => (level === 'all' ? state.words : wordsAt(state, level)).length;
    filters.replaceChildren(
      ...FILTERS.filter(([level]) => level === filter || count(level)).map(([level, label]) =>
        button(`${label} ${count(level)}`, () => {
          filter = level;
          draw();
        }, 'small', { 'aria-pressed': String(level === filter) }),
      ),
    );
    const found = state.words.filter((w) => matches(w, search) && (filter === 'all' || levelOf(state.progress[w.id]) === filter));
    const lessons = [...state.lessons].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const sections = lessons.flatMap((lesson) => {
      const words = found.filter((w) => w.lessonIds.includes(lesson.id));
      if (!words.length) return [];
      return [
        h(
          'section',
          {},
          h(
            'div',
            { class: 'row between' },
            h('h2', {}, lesson.name),
            button('Practise', () => startSession(lesson.name, buildWordSession(state, words, dayOf(new Date()), canSpeak())), 'small'),
          ),
          h('p', { class: 'muted' }, plural(words.length, 'word')),
          h('ul', { class: 'words' }, ...words.map(row)),
        ),
      ];
    });
    list.replaceChildren(
      ...(sections.length ? sections : [h('p', { class: 'empty' }, state.words.length ? 'No words match.' : 'No words yet. Add your first lesson.')]),
    );
  }
  draw();
  const weak = weakWords(state).length;
  return h('div', {},
    h('h1', {}, 'Words'),
    h('div', { class: 'modes top' }, button('Add words', () => go('add')), button(weak ? `Weak words: ${weak}` : 'Weak words', () => go('weak'))),
    box, filters, list);
}

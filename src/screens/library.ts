import { go, startSession } from '../app';
import { dayOf, toDate } from '../lib/dates';
import { readPinyin, splitPinyin } from '../lib/pinyin';
import { buildWordSession, isFresh, weakWords } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { levelOf, wordsAt, type Level } from '../lib/wordCheck';
import { deleteWord, showMeanings, toMeanings, wordKey } from '../lib/words';
import { button, confirmButton, foldOut, h, icon, ICONS, linkRow, pinyinField, py, speakerButton, zh } from '../ui';

let search = '';

type Filter = Level | 'all';
const FILTERS: [Filter, string][] = [['all', 'All'], ['known', 'Known'], ['study', 'Learning'], ['new', 'New']];
let filter: Filter = 'all';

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
  if (isFresh(p)) return 'Comes up as a new word';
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

/** How many of these words are known, being learned and new, as one line in three colours. */
function levelBar(words: Word[]): HTMLElement {
  const count = (level: Filter) => words.filter((w) => levelOf(state.progress[w.id]) === level).length;
  return h('span', { class: 'levels', 'aria-hidden': 'true' }, ...FILTERS.filter(([level]) => count(level)).map(([level]) => h('i', { class: level, style: `flex:${count(level)}` })));
}

export function libraryScreen(): HTMLElement {
  const list = h('div');
  const weak = weakWords(state).length;
  const weakRow = h('ul', { class: 'list' }, linkRow('Weak words', () => go('weak'), String(weak)));
  const levels = h('div', {});
  const filters = h('div', { class: 'filters counted', role: 'group', 'aria-label': 'Show' });
  const box = h('input', {
    type: 'search',
    class: 'field',
    placeholder: 'Search',
    'aria-label': 'Search characters, pinyin or English',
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
        h('button', { type: 'button', class: 'word-main', onclick: () => li.replaceChildren(editForm(w, show)), 'aria-label': `Change ${w.hanzi}` },
          zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, showMeanings(w)), h('span', { class: 'note plain' }, reviewNote(w))),
        ...[speakerButton(w.hanzi)].filter((b) => b !== null),
      );
    show();
    return li;
  }

  /** Closed, so that the page is a short list of lessons, until something is looked for. */
  const open = new Set<string>();
  function lessonRow(id: string, name: string, words: Word[]): HTMLElement {
    const fold = foldOut([name, String(words.length)]);
    fold.querySelector('summary')!.append(levelBar(words));
    const inside = fold.lastElementChild!;
    // The words are only drawn once they are looked at.
    fold.addEventListener('toggle', () => {
      if (fold.open) open.add(id);
      else open.delete(id);
      if (fold.open && !inside.childElementCount) {
        inside.append(
          button('Practise these', () => startSession(buildWordSession(state, words, dayOf(new Date()), canSpeak())), 'small'),
          h('ul', { class: 'words' }, ...words.map(row)));
      }
    });
    fold.open = open.has(id) || !!search.trim() || filter !== 'all';
    return fold;
  }

  function draw(): void {
    const count = (level: Filter) => (level === 'all' ? state.words : wordsAt(state, level)).length;
    levels.replaceChildren(levelBar(state.words));
    filters.replaceChildren(
      ...FILTERS.filter(([level]) => level === filter || count(level)).map(([level, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(level === filter), onclick: () => {
          filter = level;
          draw();
        } }, h('strong', {}, String(count(level))), label),
      ),
    );
    weakRow.hidden = !weak || !!search.trim() || filter !== 'all';
    const found = state.words.filter((w) => matches(w, search) && (filter === 'all' || levelOf(state.progress[w.id]) === filter));
    const lessons = [...state.lessons].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const rows = lessons.flatMap((lesson) => {
      const words = found.filter((w) => w.lessonIds.includes(lesson.id));
      return words.length ? [lessonRow(lesson.id, lesson.name, words)] : [];
    });
    list.replaceChildren(
      ...(rows.length ? rows : [h('p', { class: 'empty' }, state.words.length ? 'No words match.' : 'No words yet. Add your first lesson.')]),
    );
  }
  draw();
  return h('div', { class: 'page' },
    h('header', { class: 'head' }, h('h1', {}, 'Words'), h('button', { type: 'button', class: 'small with-icon', onclick: () => go('add') }, icon(ICONS.plus), 'Add')),
    levels, filters, box,
    weakRow,
    list);
}

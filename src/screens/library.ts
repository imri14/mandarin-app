import { go, startSession } from '../app';
import { dayOf, toDate } from '../lib/dates';
import { readPinyin, splitPinyin } from '../lib/pinyin';
import { buildWordSession, isFresh, weakWords } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { shelfOf, wordsAt, type Shelf } from '../lib/wordCheck';
import { deleteWord, setLater, showMeanings, toMeanings, wordKey } from '../lib/words';
import { button, confirmButton, foldOut, h, icon, ICONS, linkRow, only, pinyinField, py, speakerButton, zh } from '../ui';

let search = '';

type Filter = Shelf | 'all';
const FILTERS: [Filter, string][] = [['all', 'All'], ['known', 'Known'], ['study', 'Learning'], ['new', 'New']];
const SHELVES: Shelf[] = ['known', 'study', 'new', 'later'];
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
  if (w.later) return 'Kept for later';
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
    button(w.later ? 'Learn it now' : 'Keep it for later', () => {
      setLater(state, w, !w.later);
      save();
      done();
    }, 'quiet'),
    confirmButton('Delete word', 'Tap again to delete', () => {
      deleteWord(state, w.id);
      save();
      done();
    }),
  );
}

/** How many of these words are known, being learned, new and kept for later, as one line in four colours. */
function levelBar(words: Word[]): HTMLElement {
  const count = (shelf: Shelf) => words.filter((w) => shelfOf(state, w) === shelf).length;
  return h('span', { class: 'levels', 'aria-hidden': 'true' }, ...SHELVES.filter(count).map((shelf) => h('i', { class: shelf, style: `flex:${count(shelf)}` })));
}

export function libraryScreen(): HTMLElement {
  const list = h('div');
  const more = h('ul', { class: 'list' });
  const about = h('p', { class: 'muted' }, 'These words can wait. People don’t say them often.');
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
        const now = words.filter((w) => !w.later);
        inside.append(
          now.length
            ? button('Practise these', () => startSession(buildWordSession(state, now, dayOf(new Date()), canSpeak())), 'small')
            : button('Learn these now', () => {
                for (const w of words) setLater(state, w, false);
                save();
                draw();
              }, 'small'),
          h('ul', { class: 'words' }, ...now.map(row), ...words.filter((w) => w.later).map(row)));
      }
    });
    fold.open = open.has(id) || !!search.trim() || filter !== 'all';
    return fold;
  }

  function draw(): void {
    const count = (level: Filter) => (level === 'all' ? state.words : wordsAt(state, level)).length;
    // Nothing waits any more.
    if (filter === 'later' && !count('later')) filter = 'all';
    levels.replaceChildren(levelBar(state.words));
    filters.replaceChildren(
      ...FILTERS.filter(([level]) => level === filter || count(level)).map(([level, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(level === filter), onclick: () => {
          filter = level;
          draw();
        } }, h('strong', {}, String(count(level))), label),
      ),
    );
    const weak = weakWords(state).length;
    about.hidden = filter !== 'later';
    more.hidden = !!search.trim() || filter !== 'all';
    more.replaceChildren(...only([
      weak > 0 && linkRow('Weak words', () => go('weak'), String(weak)),
      count('later') > 0 && linkRow('Kept for later', () => {
        filter = 'later';
        draw();
      }, String(count('later'))),
    ]));
    const found = state.words.filter((w) => matches(w, search) && (filter === 'all' || shelfOf(state, w) === filter));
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
    more,
    about,
    list);
}

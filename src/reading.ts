import { reader } from './lib/conversations';
import { cut } from './lib/glossary';
import { hanOnly, splitPinyin } from './lib/pinyin';
import { state } from './lib/store';
import type { Answer } from './lib/types';
import { levelOf } from './lib/wordCheck';
import { button, h, inWords, py, zh } from './ui';

/** Which characters of a text belong to words that are known. */
function knownIn(text: string): boolean[] {
  const hanzi = hanOnly(text);
  const known = new Array<boolean>(hanzi.length).fill(false);
  let at = 0;
  // Without the names, the words come in the order of the text.
  for (const w of reader(state)(hanzi)) {
    const from = hanzi.indexOf(w.hanzi, at);
    if (from < 0) continue;
    at = from + w.hanzi.length;
    if (levelOf(state.progress[w.id]) === 'known') known.fill(true, from, at);
  }
  return known;
}

/** One word of a line, with the marks after it. The pinyin is only there if the word is not known yet. */
export interface Part {
  hanzi: string;
  after: string;
  pinyin?: string;
}
/** A line in words, as the pinyin cuts it. Null if the two do not fit together. */
export function partsOf({ hanzi, pinyin }: Answer): Part[] | null {
  const known = knownIn(hanzi);
  const words = pinyin.split(/[^\p{L}\p{M}’]+/u).filter(Boolean);
  const sizes = words.map((word) => splitPinyin(word).syllables.length);
  if (sizes.reduce((a, b) => a + b, 0) !== known.length) return null;
  const parts: Part[] = [];
  let at = 0;
  /** Characters that the last word still needs. */
  let open = 0;
  for (const c of hanzi) {
    if (!hanOnly(c)) {
      // A quote or the like before the first word has no word to follow.
      if (parts.length) parts.at(-1)!.after += c;
      else parts.push({ hanzi: '', after: c });
      continue;
    }
    if (!open) {
      const i = parts.filter((p) => p.hanzi).length;
      open = sizes[i]!;
      parts.push({ hanzi: '', after: '', ...(known.slice(at, at + open).every(Boolean) ? {} : { pinyin: words[i]! }) });
      at += open;
    }
    parts.at(-1)!.hanzi += c;
    open--;
  }
  return parts;
}

const isRead = (word: Answer): boolean => !!partsOf(word)?.every((p) => !p.pinyin);

/**
 * A line to read. Words that are known stand there without pinyin, so that nobody leans on it. The others have it right below them.
 * `whole` shows all of the pinyin.
 */
export function lineToRead(line: Answer): { view: HTMLElement; whole: () => void } {
  const parts = partsOf(line);
  const all = () => [zh(line.hanzi), py(line.pinyin, '', line.hanzi)];
  if (!parts || parts.every((p) => p.pinyin || !p.hanzi)) return { view: h('span', { class: 'to-read' }, ...all()), whole: () => {} };
  let end = 0;
  const words = cut(state, line.hanzi).map(({ text, isWord }) => ({ text, isWord, from: end, to: (end += text.length) }));
  let at = 0;
  const text = h('span', { lang: 'zh-CN', class: 'zh' }, ...parts.flatMap(({ hanzi, after, pinyin }) => {
    // 回 and 家 have their own pinyin, but they are one word.
    const word = words.find((w) => w.isWord && w.from <= at && at + hanzi.length <= w.to);
    at += hanzi.length + after.length;
    const said = word && hanzi ? [h('span', { 'data-word': word.text }, hanzi)] : inWords(hanzi, { alone: true });
    return [h('wbr'), ...(pinyin ? [h('ruby', {}, ...said, h('rt', { lang: 'zh-Latn-pinyin' }, pinyin))] : said), after];
  }));
  const view = h('span', { class: 'to-read' }, text);
  return { view, whole: () => view.replaceChildren(...all()) };
}

/** The pinyin of things to tap. That of known words waits until `button` is tapped. There is no button if nothing is hidden. */
export function tilePinyin(): { of: (word: Answer) => HTMLElement; button: () => HTMLElement | null } {
  const hidden = new Set<HTMLElement>();
  let all = false;
  return {
    of(word) {
      const view = py(word.pinyin);
      if (!all && isRead(word)) {
        hidden.add(view);
        view.hidden = true;
      }
      return view;
    },
    button() {
      if (!hidden.size) return null;
      const show = button('Show pinyin', () => {
        all = true;
        for (const view of hidden) view.hidden = false;
        show.remove();
      }, 'small');
      return h('div', { class: 'pinyin-help' }, show);
    },
  };
}

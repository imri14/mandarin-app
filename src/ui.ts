import { cut, cutPinyin } from './lib/glossary';
import { phrases } from './lib/phrases';
import { hasHan, numbersToMarks, toneBefore, type Tone } from './lib/pinyin';
import { canSay, speak } from './lib/speech';
import { state } from './lib/store';

export type Child = Node | string | false | null | undefined;
type Props = Record<string, unknown>;

/** The children that are really there, because a condition leaves a false or null behind. */
export const only = (children: Child[]): (Node | string)[] => children.filter((c): c is Node | string => c !== false && c !== null && c !== undefined);

/** Makes an element. Text always goes in as text, so pasted words can never run as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value as EventListener);
    else if (name === 'class') el.className = String(value);
    else if (name === 'value') (el as HTMLInputElement).value = String(value);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  el.append(...only(children));
  return el;
}

interface Drawn {
  /** Which characters are underlined, by their place in the text. */
  marked?: (at: number) => boolean;
  /** A single word can be tapped too. In a list it stands next to its meaning, so there it cannot. */
  alone?: boolean;
}
/** A Chinese text in words. A tap on one says what it means, see meaning.ts. */
export function inWords(text: string, { marked = () => false, alone = false }: Drawn = {}): Child[] {
  const pieces = cut(state, text);
  const tappable = alone || pieces.filter((p) => p.isWord).length > 1;
  const breaks = new Set<number>();
  phrases(text).reduce((at, part) => (breaks.add(at), at + part.length), 0);
  let at = 0;
  return pieces.flatMap((piece) => {
    const start = at;
    const inside: Child[] = [];
    // Between words there can be marks and other text, with more places to break the line.
    for (const c of piece.text) {
      if (at && breaks.has(at) && (at === start || !piece.isWord)) inside.push(h('wbr'));
      const last = inside.at(-1);
      if (marked(at)) inside.push(h('mark', {}, c));
      else if (typeof last === 'string') inside[inside.length - 1] = last + c;
      else inside.push(c);
      at += c.length;
    }
    if (!piece.isWord || !tappable) return inside;
    const first = inside[0] instanceof HTMLElement && inside[0].tagName === 'WBR' ? [inside.shift()] : [];
    return [...first, h('span', { 'data-word': piece.text }, ...inside)];
  });
}
export const zh = (text: string, cls = '', drawn: Drawn = {}): HTMLElement => h('span', { lang: 'zh-CN', class: `zh ${cls}`.trim() }, ...inWords(text, drawn));
/** English with Chinese words in it. */
export const mixed = (text: string): Child[] => text.split(/(\p{Script=Han}+)/u).filter(Boolean).map((part) => (hasHan(part) ? zh(part, '', { alone: true }) : part));
/** Tells the styles how long a Chinese line is, so that it gets smaller before it breaks. */
export function fitted(line: HTMLElement): HTMLElement {
  line.style.setProperty('--count', String([...line.textContent!].length));
  return line;
}
/** Pinyin in the words of its characters, so that a tap on it says what they mean too. */
export function pinyinInWords(text: string, hanzi: string, { marked = () => false, alone = false }: Drawn = {}): Child[] {
  const pieces = cutPinyin(state, hanzi, text) ?? [{ text: text.normalize('NFC') }];
  const tappable = alone || pieces.filter((p) => p.word).length > 1;
  let at = 0;
  return pieces.flatMap(({ text: part, word }) => {
    const inside: { text: string; mark: boolean }[] = [];
    for (const c of part) {
      const mark = marked(at++);
      const last = inside.at(-1);
      if (last?.mark === mark) last.text += c;
      else inside.push({ text: c, mark });
    }
    const drawn = inside.map((x) => (x.mark ? h('mark', {}, x.text) : x.text));
    return word && tappable ? [h('span', { 'data-word': word }, ...drawn)] : drawn;
  });
}
/** Next to its characters, pinyin gets them as `hanzi`. Then its words can be tapped as well. */
export const py = (text: string, cls = '', hanzi = '', drawn: Drawn = {}): HTMLElement =>
  h('span', { lang: 'zh-Latn-pinyin', class: `py ${cls}`.trim() }, ...(hanzi || drawn.marked ? pinyinInWords(text, hanzi, drawn) : [text]));

export function button(label: string, onclick: () => void, cls = '', props: Props = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: cls, onclick, ...props }, label);
}

export function svg(tag: string, attributes: Record<string, string | number>, ...children: SVGElement[]): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  el.append(...children);
  return el;
}
export const icon = (path: string, cls = ''): SVGElement => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: `icon ${cls}`.trim() }, svg('path', { d: path }));

export const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  next: 'M9.5 6l6 6-6 6',
  back: 'M14.5 6l-6 6 6 6',
  plus: 'M12 5.5v13M5.5 12h13',
  star: 'M12 4l2.3 4.9 5.2.7-3.8 3.7.9 5.3L12 16.1l-4.6 2.5.9-5.3L4.5 9.6l5.2-.7z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 6.5v11M15 6.5v11',
  headphones: 'M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15M4.5 14.5h3v5.5H6a1.5 1.5 0 0 1-1.5-1.5zM19.5 14.5h-3v5.5H18a1.5 1.5 0 0 0 1.5-1.5z',
  light: 'M9.5 18h5M10.5 21h3M12 3.5a5.8 5.8 0 0 0-3.4 10.5c.6.5.9 1.1.9 1.8h5c0-.7.3-1.3.9-1.8A5.8 5.8 0 0 0 12 3.5',
  pen: 'M4.5 19.5l1-4.2L16 4.8a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5zM14 6.8l3.2 3.2',
  mic: 'M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3M6 11.5a6 6 0 0 0 12 0M12 17.5V21',
} as const;

/** Takes the place of the question once it is answered. */
export const rightLine = (text = 'Right'): HTMLElement => h('p', { class: 'ask right', role: 'status' }, icon(ICONS.check), text);

/** A circle that fills up, with a number or an icon inside. */
export function ring(have: number, need: number, ...inside: Child[]): HTMLElement {
  const circle = (part: string, more = {}) => svg('circle', { class: part, cx: 18, cy: 18, r: 15.9, pathLength: 100, ...more });
  const share = need ? Math.min(1, have / need) : 0;
  const fill = share ? [circle('fill', { 'stroke-dasharray': `${share * 100} 100` })] : [];
  return h('div', { class: 'ring', role: 'img', 'aria-label': `${have} of ${need}` }, svg('svg', { viewBox: '0 0 36 36', 'aria-hidden': 'true' }, circle('track'), ...fill), h('span', {}, ...inside));
}

/** Falls once over the top of the screen. The styles leave it out for people who want less movement. */
export const confetti = (): HTMLElement =>
  h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 36 }, (_, i) =>
    h('i', { style: `left:${(i * 37) % 100}%;animation-delay:${(i * 53) % 900}ms;background:hsl(${(i * 67) % 360} 75% 60%)` })));

/** A row that opens with a tap. The title can have a note on the right. */
export const foldOut = (title: string | [title: string, note: string], ...children: Child[]): HTMLDetailsElement => {
  const [name, note] = typeof title === 'string' ? [title] : title;
  return h('details', {}, h('summary', {}, name, note && h('span', { class: 'muted' }, note), icon('M6 9.5l6 6 6-6')), h('div', { class: 'inside' }, ...children));
};

/** A row that goes somewhere. */
export const linkRow = (title: string, open: () => void, note = '', props: Props = {}): HTMLElement =>
  h('li', {}, h('button', { type: 'button', onclick: open, ...props }, title, note && h('span', { class: 'muted' }, note), icon(ICONS.next)));

export const closeButton = (close: () => void): HTMLButtonElement => h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: close }, icon(ICONS.close));
/** The line above an exercise that is not a quiz. */
export const topBar = (title: string, note: string, close: () => void): HTMLElement => h('header', { class: 'bar' }, closeButton(close), h('strong', {}, title), h('span', { class: 'muted' }, note));

/** The title of a page that is opened from another one, with a way back. */
export const pageHead = (title: string, back: string, ...more: Child[]): HTMLElement =>
  h('header', { class: 'head' }, h('a', { href: `#${back}`, class: 'round', 'aria-label': 'Back' }, icon(ICONS.back)), h('h1', {}, title), ...more);

/** Asks before a round is left in the middle. */
export function askToStop(text: string, stop: () => void): void {
  const box = h('dialog', { class: 'stop' }, h('h2', {}, 'Stop here?'), h('p', { class: 'muted' }, text),
    button('Keep going', () => box.close(), 'primary'),
    button('Stop', () => {
      box.close();
      stop();
    }, 'quiet'));
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}

export const SPEAKER = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11';

/** Null when neither a recording nor the phone can say it, so the button is simply not there. */
export function speakerButton(text: string, cls = '', rate?: number, who?: number): HTMLButtonElement | null {
  if (!canSay(text, who)) return null;
  return h('button', { type: 'button', class: `speaker ${cls}`.trim(), 'aria-label': `Play ${text}`, onclick: () => void speak(text, { rate, who }) }, icon(SPEAKER));
}

/** Characters, pinyin and English, with the sound. */
export const wordRow = (hanzi: string, pinyin: string, english: string, cls = ''): HTMLElement =>
  h('li', { class: `word ${cls}`.trim() }, h('div', {}, zh(hanzi), py(pinyin, '', hanzi), h('span', { class: 'muted' }, english)), speakerButton(hanzi));

/** A second tap confirms, instead of a pop-up. */
export function confirmButton(label: string, sure: string, action: () => void, cls = 'quiet danger'): HTMLButtonElement {
  let armed = false;
  const b = button(label, () => {
    if (armed) return action();
    armed = true;
    b.textContent = sure;
    setTimeout(() => {
      armed = false;
      b.textContent = label;
    }, 4000);
  }, cls);
  return b;
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A text field that turns hao3 into hǎo, with a row of tone buttons under it. */
export function pinyinField(props: Props = {}): { input: HTMLInputElement; tones: HTMLElement } {
  const input = h('input', {
    type: 'text',
    class: 'field',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    ...props,
  });

  const change = (edit: (before: string) => string) => {
    const at = input.selectionStart ?? input.value.length;
    const after = input.value.slice(input.selectionEnd ?? at);
    const before = edit(input.value.slice(0, at));
    input.value = before + after;
    input.setSelectionRange(before.length, before.length);
  };

  input.addEventListener('input', (e) => {
    // Leave Chinese keyboards alone while they are still composing.
    if ((e as InputEvent).isComposing || !/[0-5]/.test(input.value)) return;
    change(numbersToMarks);
  });

  const key = (label: string, name: string, edit: (before: string) => string) =>
    h(
      'button',
      {
        type: 'button',
        class: 'tone',
        'aria-label': name,
        // Keeps the phone keyboard open.
        onpointerdown: (e: Event) => e.preventDefault(),
        onmousedown: (e: Event) => e.preventDefault(),
        onclick: () => {
          change(edit);
          input.focus();
        },
      },
      label,
    );
  const tone = (label: string, t: Tone) => key(label, `Tone ${t}`, (s) => toneBefore(s, t));
  const tones = h(
    'div',
    { class: 'tones', role: 'group', 'aria-label': 'Tone marks for the last syllable' },
    tone('ā', 1),
    tone('á', 2),
    tone('ǎ', 3),
    tone('à', 4),
    key('ü', 'Letter ü', (s) => `${s}ü`),
  );
  return { input, tones };
}

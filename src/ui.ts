import { numbersToMarks, toneBefore, type Tone } from './lib/pinyin';
import { canSpeak, speak } from './lib/speech';

type Child = Node | string | false | null | undefined;
type Props = Record<string, unknown>;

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
  el.append(...children.filter((c): c is Node | string => c !== false && c !== null && c !== undefined));
  return el;
}

export const zh = (text: string, cls = ''): HTMLElement => h('span', { lang: 'zh-CN', class: `zh ${cls}`.trim() }, text);
export const py = (text: string, cls = ''): HTMLElement => h('span', { lang: 'zh-Latn-pinyin', class: `py ${cls}`.trim() }, text);

export function button(label: string, onclick: () => void, cls = '', props: Props = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: cls, onclick, ...props }, label);
}

const SVG = 'http://www.w3.org/2000/svg';
export function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

export const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  next: 'M9.5 6l6 6-6 6',
  star: 'M12 4l2.3 4.9 5.2.7-3.8 3.7.9 5.3L12 16.1l-4.6 2.5.9-5.3L4.5 9.6l5.2-.7z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  play: 'M8 5.5v13l10.5-6.5z',
  stop: 'M7 7h10v10H7z',
  mic: 'M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3M6 11.5a6 6 0 0 0 12 0M12 17.5V21',
} as const;

/** A circle that fills up, with a number or an icon inside. */
export function ring(have: number, need: number, inside: Child, cls = ''): HTMLElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('aria-hidden', 'true');
  const share = need ? Math.min(1, have / need) : 0;
  for (const part of ['track', 'fill']) {
    const circle = document.createElementNS(SVG, 'circle');
    circle.setAttribute('class', part);
    for (const [k, v] of Object.entries({ cx: 18, cy: 18, r: 15.9, pathLength: 100 })) circle.setAttribute(k, String(v));
    if (part === 'fill') circle.setAttribute('stroke-dasharray', `${share * 100} 100`);
    if (part === 'track' || share) svg.append(circle);
  }
  return h('div', { class: `ring ${cls}`.trim(), role: 'img', 'aria-label': `${have} of ${need}` }, svg, h('span', {}, inside));
}

/** Falls once over the top of the screen. The styles leave it out for people who want less movement. */
export const confetti = (): HTMLElement =>
  h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 36 }, (_, i) =>
    h('i', { style: `left:${(i * 37) % 100}%;animation-delay:${(i * 53) % 900}ms;background:hsl(${(i * 67) % 360} 75% 60%)` })));

/** A section that opens with a tap. */
export const foldOut = (title: string, ...children: Child[]): HTMLElement =>
  h('details', {}, h('summary', {}, title, icon('M6 9.5l6 6 6-6')), ...children);

const SPEAKER = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11';

/** Null when the phone has no Chinese voice, so the button is simply not there. */
export function speakerButton(text: string, cls = '', rate?: number): HTMLButtonElement | null {
  if (!canSpeak()) return null;
  return h('button', { type: 'button', class: `speaker ${cls}`.trim(), 'aria-label': `Play ${text}`, onclick: () => void speak(text, { rate }) }, icon(SPEAKER));
}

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

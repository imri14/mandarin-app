import { todayText } from './flow';
import { lookedUp, meaningsOf } from './lib/glossary';
import { save, state } from './lib/store';
import { h, py, speakerButton, zh } from './ui';

/** Says which word was looked up, to the question that the word is in. */
export const LOOKED_UP = 'looked-up';

let note: HTMLElement | null = null;
let asked: HTMLElement | null = null;

/** In large characters each one has its own square, so a word can be in several places. */
const partsOf = (word: HTMLElement): HTMLElement[] =>
  word.classList.contains('cell') ? [...word.parentElement!.children].filter((x): x is HTMLElement => (x as HTMLElement).dataset.word === word.dataset.word) : [word];

/** Its `close` event lets a right answer go on, see linger() in stage.ts. */
export function closeMeaning(): void {
  const before = note;
  if (asked) for (const part of partsOf(asked)) part.classList.remove('asked');
  note = asked = null;
  before?.remove();
  before?.dispatchEvent(new Event('close'));
}

/** Space around the note, and between it and the word. */
const EDGE = 12;
const GAP = 8;
/** What a word means, right above it, or below it at the top of the screen. */
function openMeaning(word: HTMLElement): void {
  const hanzi = word.dataset.word!;
  const meanings = meaningsOf(state, hanzi);
  if (!meanings.length) return;
  if (asked) for (const part of partsOf(asked)) part.classList.remove('asked');
  note?.remove();
  asked = word;
  for (const part of partsOf(word)) part.classList.add('asked');
  note = h('div', { class: 'meaning', role: 'status' },
    h('div', {}, ...meanings.flatMap((m) => [h('p', {}, zh(hanzi), ' ', py(m.pinyin)), h('p', {}, m.english)])),
    speakerButton(hanzi));
  document.body.append(note);
  // A word at the end of a line may go on in the next one.
  const at = word.getClientRects()[0]!;
  const { offsetWidth: width, offsetHeight: height } = note;
  const middle = at.left + at.width / 2;
  const left = Math.max(EDGE, Math.min(document.documentElement.clientWidth - width - EDGE, middle - width / 2));
  const above = at.top - height - GAP;
  note.classList.toggle('below', above < EDGE);
  note.style.cssText = `left:${left + scrollX}px;top:${(above < EDGE ? at.bottom + GAP : above) + scrollY}px;--at:${middle - left}px`;
}

/** A finger is not as exact as a mouse. A tap this close to a word means the word. */
const NEAR = 12;
/** What can be tapped itself. */
const TAPPABLE = 'button, a, input, textarea, select, label, summary, dialog, .flashcard, .meaning';
/** The word that a tap was meant for. */
function wordFor({ target, clientX: x, clientY: y }: MouseEvent): HTMLElement | null {
  const word = wordAt(target as Element);
  // A click from a keyboard has no place.
  if (word || (target as Element).closest(TAPPABLE) || !(x || y)) return word;
  for (const far of [NEAR / 2, NEAR]) {
    for (const [right, down] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const beside = document.elementFromPoint(x + right * far, y + down * far);
      const near = beside && !beside.closest(TAPPABLE) && wordAt(beside);
      if (near) return near;
    }
  }
  return null;
}

/** The word at a place on the screen. In a button only those of a line that was said count, because other buttons are answers. */
function wordAt(target: Element): HTMLElement | null {
  if (target.closest('.meaning')) return null;
  const word = target.closest<HTMLElement>('[data-word]') ?? target.closest('ruby')?.querySelector<HTMLElement>('[data-word]');
  const button = word?.closest('button');
  return word && (!button || button.classList.contains('said')) ? charactersOf(word) : null;
}

/** The characters of a word that was tapped in the pinyin below them, so that they are the ones that light up. */
function charactersOf(word: HTMLElement): HTMLElement {
  const line = word.closest('.py');
  if (!line) return partsOf(word)[0]!;
  const all = [...line.parentElement!.querySelectorAll<HTMLElement>(':is(.zh, .cells, h1) [data-word]')].filter((x) => x.offsetParent && x.dataset.word === word.dataset.word);
  // The same word can be there twice.
  const before = [...line.querySelectorAll<HTMLElement>('[data-word]')].filter((x) => x.dataset.word === word.dataset.word).indexOf(word);
  return all[before] ?? all[0] ?? word;
}

/** A finger that stays on a word for this long does not have to be lifted first. */
const HOLD = 450;
/** The word on an answer button. A tap there is the answer, so only a long press says what it means. */
function answerAt(target: Element): HTMLElement | null {
  const words = target.closest('button')?.querySelectorAll<HTMLElement>('[data-word]') ?? [];
  return target.closest<HTMLElement>('button [data-word]') ?? (words.length === 1 ? words[0]! : null);
}
/** Opens the note for a long press too. The click that may come after it does nothing. */
function watchHold(): void {
  let timer = 0;
  let from = { x: 0, y: 0 };
  let held = false;
  const stop = () => clearTimeout(timer);
  document.addEventListener('pointerdown', (e) => {
    stop();
    held = false;
    const word = wordFor(e) ?? answerAt(e.target as Element);
    if (!word || word === asked) return;
    from = { x: e.clientX, y: e.clientY };
    timer = window.setTimeout(() => {
      if (!word.isConnected) return;
      held = true;
      lookUp(word);
      openMeaning(word);
    }, HOLD);
  }, true);
  document.addEventListener('pointermove', (e) => Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10 && stop(), true);
  for (const event of ['pointerup', 'pointercancel']) document.addEventListener(event, stop, true);
  document.addEventListener('click', (e) => {
    if (!held) return;
    held = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
}

function lookUp(word: HTMLElement): void {
  const hanzi = word.dataset.word!;
  lookedUp(state, hanzi, todayText());
  save();
  word.dispatchEvent(new CustomEvent(LOOKED_UP, { bubbles: true, detail: hanzi }));
}

/** Every Chinese word that ui.ts draws can be tapped, on every screen. */
export function watchWords(): void {
  watchHold();
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (note?.contains(target)) return void (target.closest('button') || closeMeaning());
    const word = wordFor(e);
    if (!word || word === asked) {
      closeMeaning();
      if (word) e.stopPropagation();
      return;
    }
    const hanzi = word.dataset.word!;
    lookUp(word);
    const said = word.closest('.said');
    // The first tap on a line also says it and shows its English. That can draw the line again.
    if (!said?.querySelector('.muted[hidden]')) {
      e.stopPropagation();
      return openMeaning(word);
    }
    setTimeout(() => {
      const far = (x: Element) => Math.hypot(x.getBoundingClientRect().x - e.clientX, x.getBoundingClientRect().y - e.clientY);
      const same = [...said.querySelectorAll<HTMLElement>('[data-word]')].filter((x) => x.dataset.word!.includes(hanzi)).sort((a, b) => far(a) - far(b))[0];
      if (same) openMeaning(charactersOf(same));
    });
  }, true);
  // The phone's keyboard stays open while a word of the question is looked up.
  document.addEventListener('mousedown', (e) => wordFor(e) && e.preventDefault());
  document.addEventListener('keydown', closeMeaning, true);
}

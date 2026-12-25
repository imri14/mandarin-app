import { todayText } from './flow';
import { lookedUp, meaningsOf } from './lib/glossary';
import { save, state } from './lib/store';
import { h, py, speakerButton, zh } from './ui';

/** Says which word was looked up, to the question that the word is in. */
export const LOOKED_UP = 'looked-up';

let note: HTMLElement | null = null;
let asked: Element | null = null;

/** Its `close` event lets a right answer go on, see linger() in stage.ts. */
export function closeMeaning(): void {
  const before = note;
  asked?.classList.remove('asked');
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
  asked?.classList.remove('asked');
  note?.remove();
  asked = word;
  word.classList.add('asked');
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

/** The word at a place on the screen. In a button only those of a line that was said count, because other buttons are answers. */
function wordAt(target: Element): HTMLElement | null {
  const word = target.closest<HTMLElement>('[data-word]') ?? target.closest('ruby')?.querySelector<HTMLElement>('[data-word]');
  const button = word?.closest('button');
  return word && (!button || button.classList.contains('said')) ? word : null;
}

/** Every Chinese word that ui.ts draws can be tapped, on every screen. */
export function watchWords(): void {
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (note?.contains(target)) return void (target.closest('button') || closeMeaning());
    const word = wordAt(target);
    if (!word || word === asked) {
      closeMeaning();
      if (word) e.stopPropagation();
      return;
    }
    const hanzi = word.dataset.word!;
    lookedUp(state, hanzi, todayText());
    save();
    word.dispatchEvent(new CustomEvent(LOOKED_UP, { bubbles: true, detail: hanzi }));
    const said = word.closest('.said');
    // The first tap on a line also says it and shows its English. That can draw the line again.
    if (!said?.querySelector('.muted[hidden]')) {
      e.stopPropagation();
      return openMeaning(word);
    }
    setTimeout(() => {
      const far = (x: Element) => Math.hypot(x.getBoundingClientRect().x - e.clientX, x.getBoundingClientRect().y - e.clientY);
      const same = [...said.querySelectorAll<HTMLElement>('[data-word]')].filter((x) => x.dataset.word!.includes(hanzi)).sort((a, b) => far(a) - far(b))[0];
      if (same) openMeaning(same);
    });
  }, true);
  // The phone's keyboard stays open while a word of the question is looked up.
  document.addEventListener('mousedown', (e) => wordAt(e.target as Element) && e.preventDefault());
  document.addEventListener('keydown', closeMeaning, true);
}

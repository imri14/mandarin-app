import { blocksOf, LESSONS, placesFor, type Block, type Role } from '../lib/lessons';
import { readLine } from '../lib/plan';
import type { Question } from '../lib/questions';
import { written } from '../lib/sentences';
import { speak } from '../lib/speech';
import type { Answer } from '../lib/types';
import type { Colour } from '../look';
import { lineToRead } from '../reading';
import { button, h, icon, ICONS, mixed, py, speakerButton, wordRow, zh, type Child } from '../ui';

/** Small words have none. */
const COLOURS: Partial<Record<Role, Colour>> = { who: 'blue', when: 'amber', where: 'violet', with: 'pink', does: 'coral', what: 'green', how: 'green', many: 'teal' };
const block = ({ hanzi, pinyin, role, gloss }: Block): HTMLElement =>
  h('span', { class: `block ${COLOURS[role] ? `hue ${COLOURS[role]}` : ''}`.trim() }, zh(hanzi, '', { alone: !gloss }), py(pinyin, '', hanzi, { alone: !gloss }), gloss && h('small', {}, gloss));

/** A sentence in blocks. A colour always does the same job, so the order of the colours is the pattern. */
export const blockRow = (blocks: Block[]): HTMLElement => h('div', { class: 'blocks' }, ...blocks.map(block));

/** The blocks begin in the English order, and then each goes to its place in the Chinese one. */
async function moveInPlace(row: HTMLElement, from: number[]): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const blocks = [...row.children] as HTMLElement[];
  const places = () => blocks.map((b) => b.getBoundingClientRect());
  const chinese = places();
  blocks.forEach((b, i) => (b.style.order = String(from[i])));
  const english = places();
  for (const b of blocks) b.style.order = '';
  const moves = blocks.map((b, i) =>
    b.animate([{ transform: `translate(${english[i]!.x - chinese[i]!.x}px, ${english[i]!.y - chinese[i]!.y}px)` }, { transform: 'none' }], {
      delay: 1200, duration: 900, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'backwards',
    }).finished);
  await Promise.all(moves);
}

/** One card of a lesson, with one thing to know. */
export function teach(q: Question, next: () => void): HTMLElement {
  const { lesson, chat, card } = q;
  const { text, en, zh: line, from, lines = [], no, yes } = card!;
  const place = q.itemId.split('/')[1]!;
  const waits = place === 'today' || place === 'later';
  const begins = waits || place === '0';
  const go = button(chat ? 'Done' : waits ? 'Start' : 'Next', next, 'primary next');
  const blocks = line ? blocksOf(line) : [];
  const row = blockRow(blocks);
  const whole = line && written(blocks, en!).hanzi;
  const view = h('div', { class: 'tap teach' },
    h('section', {},
      begins && h('p', { class: 'muted' }, `Lesson ${LESSONS.indexOf(lesson!) + 1} of ${LESSONS.length}`),
      h(begins ? 'h1' : 'h2', {}, no ? 'Watch out' : q.ask)),
    chat && talk(q, 'end'),
    chat && h('p', { class: 'can' }, icon(ICONS.check), `Now you can ${lesson!.can}.`),
    whole && h('section', { class: 'pattern' }, h('p', {}, en), row, speakerButton(whole)),
    no && h('p', { class: 'mistake' }, icon(ICONS.close), zh(no)),
    yes && h('ul', { class: 'words right' }, lineRow(yes)),
    text && h('p', {}, ...mixed(text)),
    lines.length > 0 && h('ul', { class: 'words' }, ...lines.map(lineRow)),
    go);
  const said = whole || readLine(yes ?? lines[0] ?? '').hanzi || chat?.end.hanzi;
  // The places can be measured once the card is on the screen.
  requestAnimationFrame(async () => {
    go.focus({ preventScroll: true });
    // A card that is left early stops its blocks in the middle.
    if (from) await moveInPlace(row, from).catch(() => {});
    if (said && view.isConnected) void speak(said);
  });
  return view;
}
const lineRow = (line: string): HTMLElement => {
  const { hanzi, pinyin, english } = readLine(line);
  return wordRow(hanzi, pinyin, english, 'sentence');
};

/** A sentence with a gap in every place where the word could go. */
export function gapBoard(q: Question, choice: (sentence: string, ...inside: Child[]) => HTMLElement): HTMLElement {
  const { word, rest, made } = placesFor(q.line!);
  const loose = block(word);
  const gaps = made.map((sentence, i) => {
    if (!sentence) return null;
    const gap = choice(sentence, icon(ICONS.plus));
    gap.setAttribute('aria-label', [rest[i - 1] && `after ${rest[i - 1]!.hanzi}`, rest[i] && `before ${rest[i]!.hanzi}`].filter(Boolean).join(', '));
    // The word is in its place before the answer is judged.
    gap.addEventListener('click', () => {
      gap.replaceChildren(block(word));
      loose.classList.add('used');
    }, true);
    return gap;
  });
  return h('div', { class: 'gaps' }, h('div', { class: 'blocks' }, loose), h('div', { class: 'blocks' }, ...rest.flatMap((b, i) => [gaps[i], block(b)]), gaps.at(-1)));
}

/** One line of the conversation. A tap says it again and shows its English. */
function bubble({ hanzi, pinyin, english }: Partial<Answer> & { english?: string }, mine = false): HTMLElement {
  const meaning = english ? h('span', { class: 'muted', hidden: true }, english) : null;
  const text = pinyin ? lineToRead({ hanzi: hanzi!, pinyin }) : null;
  return h('button', { type: 'button', class: 'said', onclick: () => {
    if (meaning) meaning.hidden = false;
    text?.whole();
    void speak(hanzi!);
  } }, h('div', { class: `bubble ${mine ? 'other' : ''}` }, !mine && h('span', { class: 'picture', 'aria-hidden': 'true' }, '🧑'), text?.view ?? zh(hanzi!), meaning));
}

/** The conversation so far, or all of it. `mine` is what the learner has just said. */
export function talk({ chat, itemId, said }: Question, mine: Answer | 'end' | null = null): HTMLElement {
  const { them, turns: [answer, back], end } = chat!;
  const first = itemId.endsWith('/0');
  return h('div', { class: 'talked' },
    bubble(them),
    first && !mine && h('p', { class: 'muted' }, 'Tap it to hear it again. Tap a word to see what it means.'),
    !first && bubble(said ?? answer.orders[0]!, true),
    mine === 'end' ? bubble({ ...back.orders[0]!, english: back.english }, true) : mine && bubble(mine, true),
    mine === 'end' && bubble(end));
}

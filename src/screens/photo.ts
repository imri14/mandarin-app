import { big } from '../characters';
import { saveWritten } from '../lib/paper';
import type { CharacterResult } from '../lib/reader/match';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { checkPhoto, prepareReader, type WordResult } from '../reader';
import { button, h, icon, ICONS, plural, py, zh, type Child } from '../ui';

const list = (items: Child[]): Child[] => items.flatMap((x, i) => [i > 0 && (i === items.length - 1 ? ' and ' : ', '), x]);

/** Every character that looks like another one, with the copies that have it. All of them need no number. */
function wrongOnes({ copies }: WordResult): Child[] {
  const found = new Map<string, { char: string; read: string; places: Set<number> }>();
  copies.forEach((copy, i) => copy?.characters.forEach(({ char, verdict, read }) => {
    if (verdict !== 'wrong') return;
    const one = found.get(char + read) ?? { char, read: read!, places: new Set() };
    one.places.add(i + 1);
    found.set(char + read, one);
  }));
  return [...found.values()].flatMap(({ char, read, places }, i) => {
    const all = places.size === copies.length;
    return [i > 0 && ', ', ...(all ? [] : ['Number ', ...list([...places].map(String)), ': ']), all ? 'Your ' : 'your ', zh(char), ' looks like ', zh(read)];
  });
}
/** What the app says about a word on the photo. */
function remark(result: WordResult): Child[] {
  const { verdict, copies } = result;
  const times = copies.length;
  if (verdict === 'missing') return ['I can’t find it on the photo'];
  if (verdict === 'wrong') return wrongOnes(result);
  const found = copies.filter((c) => c !== null);
  const right = found.filter((c) => c.verdict === 'right').length;
  if (found.length < times) return [`I can find it only ${found.length === 1 ? 'once' : `${found.length} times`}`];
  if (times > 1) return [`I can read ${right === times ? `all ${times}` : `${right} of ${times}`}`];
  if (verdict === 'right') return ['I can read it'];
  const unsure = (c: CharacterResult) => c.verdict === 'unsure';
  return ['I can’t read ', ...list(found[0]!.characters.filter(unsure).map((c) => zh(c.char))), ' well enough to say'];
}

/** What was written, and next to it how it should look. If they differ, that is written once more, and again with a tap. */
function resultRow(result: WordResult): HTMLElement {
  const { word, verdict, copies, picture } = result;
  picture?.setAttribute('role', 'img');
  picture?.setAttribute('aria-label', `Your ${word}`);
  return h('li', { class: `written ${verdict}` },
    h('p', {}, verdict === 'right' && icon(ICONS.check), h('span', {}, ...remark(result))),
    // Three or more characters need the whole width for each of the two.
    h('div', { class: [...word].length * copies.length > 2 && 'stacked' }, picture, big(word, verdict !== 'right')));
}

const rightOnes = (results: WordResult[]): number => results.filter((r) => r.verdict === 'right').length;
/** One line for the end of the step. */
export const canBeRead = (results: WordResult[]): string => `${rightOnes(results)} of ${plural(results.length, 'word')} on paper can be read.`;

/** Writes down how it went, so that a word that could not be read comes back in Write by hand. */
export function savePage(words: Word[], results: WordResult[], today: string, looked: (word: Word) => boolean): void {
  results.forEach(({ verdict }, i) => {
    if (verdict === 'right' || verdict === 'wrong') saveWritten(state, words[i]!, today, verdict === 'right', looked(words[i]!));
  });
  save();
}

interface PhotoPage {
  words: Word[];
  /** How often each of them is on the page. */
  times?: number;
  /** Shows the next page. The last one has the results. */
  show: (last: boolean, ...content: Child[]) => void;
  /** Gets nothing if the page was not read. */
  done: (results: WordResult[] | null) => void;
  /** Whether it goes on without a photo too. */
  optional?: boolean;
}
/**
 * A photo of the page with these words. The app reads it and says which words can be read, and what the others look
 * like. Gives back what opens it.
 */
export function photoPage({ words, times = 1, show, done, optional }: PhotoPage): (problem?: string) => void {
  // It takes a few seconds, and there is time for it now.
  prepareReader().catch(() => {});
  const onward = (...buttons: Child[]) => h('div', { class: 'onward' }, ...buttons);

  /** The phone asks whether to take a new photo or to choose one. */
  function photoButton(label: string, cls: string): HTMLElement {
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => {
      const photo = input.files?.[0];
      input.value = '';
      if (photo) void look(photo);
    } });
    return h('div', {}, button(label, () => input.click(), cls), input);
  }

  function askForPhoto(problem?: string): void {
    show(false,
      h('h1', {}, 'Now a photo of your page'),
      problem ? h('p', { class: 'notice bad', role: 'alert' }, problem) : h('p', { class: 'muted' }, `${times > 1 ? 'All words on one photo.' : 'One word on each line, in this order.'} Hold the phone right above the page, close and with good light.`),
      h('ol', { class: 'cover' }, ...words.map((w) => h('li', {}, h('div', {}, py(w.pinyin), ' ', h('span', { class: 'muted' }, showMeanings(w)))))),
      onward(photoButton('Take a photo', 'primary next'), optional && button('Go on without a photo', () => done(null), 'quiet')));
  }

  async function look(photo: File): Promise<void> {
    const reading = h('section', { class: 'prompt', role: 'status' },
      h('div', { class: 'reading', 'aria-hidden': 'true' }, icon(ICONS.pen)),
      h('p', { class: 'text long' }, 'Reading your page'),
      h('p', { class: 'muted' }, 'This takes a few seconds. The photo stays on your phone.'));
    show(false, reading);
    try {
      await prepareReader();
    } catch {
      return reading.isConnected ? compare() : undefined;
    }
    try {
      const results = await checkPhoto(photo, words.map((w) => w.hanzi), times);
      if (reading.isConnected) showResults(results);
    } catch {
      if (reading.isConnected) askForPhoto('This photo could not be opened. Please take another one.');
    }
  }

  function showResults(results: WordResult[]): void {
    const right = rightOnes(results);
    const unread = results.filter((r) => r.verdict === 'missing' || r.verdict === 'unsure').length;
    /** Then the photo is the problem, and not the writing. */
    const unclear = unread > words.length / 2;
    const all = right === words.length;
    show(true,
      h('h1', {}, unclear ? 'I can’t read this photo well' : all ? `I can read all ${words.length} words` : `I can read ${right} of ${words.length} words`),
      h('p', { class: 'muted' }, unclear ? 'Come closer, hold the phone right above the page, and turn on a light.' : 'Compare yours with the right ones. I may miss a small stroke.'),
      h('ul', { class: 'pages' }, ...results.map(resultRow)),
      unclear
        ? onward(photoButton('Take another photo', 'primary next'), button('Go on without it', () => done(results), 'quiet'))
        : onward(!all && photoButton('Take another photo', 'quiet'), button('Done', () => done(results), 'primary next')));
  }

  /** Without the part that reads, the learner compares. */
  function compare(): void {
    show(true,
      h('h1', {}, 'Compare your page'),
      h('p', { class: 'muted' }, 'The part that reads photos is not on this phone yet. It loads by itself over Wi-Fi.'),
      h('ul', { class: 'pages' }, ...words.map((w) => h('li', { class: 'written' }, h('p', {}, py(w.pinyin)), h('div', {}, big(w.hanzi))))),
      onward(button('Done', () => done(null), 'primary next')));
  }

  return askForPhoto;
}

import { reader } from './conversations';
import { between, hash, oneOf, pickWeighted, shuffle, type Random } from './random';
import { countText, drillProgressId, readDrill, strength, WEEKDAYS } from './drills';
import { exampleOf } from './examples';
import { canRead } from './glossary';
import { pinyinKey } from './pinyin';
import { phase, type Line } from './plan';
import { buildModeSession, isFresh, type Pick } from './scheduler';
import { gapValues, readSentence, sentencesFor } from './sentences';
import { buildTones } from './tones';
import type { State, Word } from './types';
import { buildSounds } from './phonics';
import { choicesFor } from './wordCheck';
import { activeWords, showMeanings } from './words';

/** A whole sentence is said, and the learner catches one thing in it. All sentences share one record. */
export const CATCH_PROGRESS = drillProgressId({ id: 'catch' });

export interface Catch {
  line: Line;
  /** What to listen for. */
  ask: string;
  right: string;
  options: string[];
}

/** Of a sentence with two of them, the one that is asked for. The same one every time. */
const HARD = ['dateTime'];
const ASKS: Record<string, string> = {
  part: 'What time?', weekday: 'Which day?', monthDay: 'Which date?', yuan: 'How much?', price: 'How much?', count: 'What, and how many?', n99: 'How many?', n999: 'How many?', n9999: 'How many?', n99999: 'How many?',
};
const MONTHS = 12;
const two = (n: number): string => String(n).padStart(2, '0');

/** The number with two digits in each other's place, or one of them changed. */
function nearNumber(n: number, random: Random): number {
  const digits = [...String(n)];
  const at = between(0, digits.length - 1, random);
  if (digits.length > 1 && random() < 0.4) {
    const next = at ? at - 1 : 1;
    [digits[at], digits[next]] = [digits[next]!, digits[at]!];
  } else digits[at] = String(between(at ? 0 : 1, 9, random));
  return Number(digits.join(''));
}

/** Another value that is easy to take for this one. */
function near(kind: string, value: string, random: Random): string {
  switch (kind) {
    case 'part': {
      const [hour, minute] = value.split(':').map(Number) as [number, number];
      const way = random();
      if (way < 0.35) return `${(hour + 12) % 24 || 12}:${two(minute)}`;
      if (way < 0.7) return `${Math.min(23, Math.max(1, hour + oneOf([-2, -1, 1, 2], random)))}:${two(minute)}`;
      return `${hour}:${oneOf(['00', '10', '15', '20', '30', '45'], random)}`;
    }
    case 'weekday': {
      const [, part] = value.split(' ');
      return [between(1, 7, random), part].filter(Boolean).join(' ');
    }
    case 'monthDay': {
      const [month, day] = value.split('-').map(Number) as [number, number];
      return random() < 0.4 ? `${between(1, MONTHS, random)}-${Math.min(day, 28)}` : `${month}-${Math.min(28, Math.max(1, nearNumber(day, random)))}`;
    }
    case 'price': {
      const [yuan = '', cents = ''] = value.split('.');
      return random() < 0.5 ? `${nearNumber(Number(yuan), random)}.${cents}` : `${yuan}.${oneOf(['00', '20', '50', '80'], random)}`;
    }
    case 'count': {
      const [n, thing] = value.split(' ') as [string, string];
      return random() < 0.5 ? `${oneOf([2, 3, 5, 12], random)} ${thing}` : `${n} ${oneOf(['tea', 'coffee', 'water', 'book'], random)}`;
    }
    default:
      return String(nearNumber(Number(value), random));
  }
}

/** How a value is shown. */
function show(kind: string, value: string): string {
  if (kind === 'yuan') return `${value} yuan`;
  if (kind === 'count') {
    const [n, thing] = value.split(' ') as [string, string];
    return countText(Number(n), thing);
  }
  if (kind === 'weekday') {
    const [day, part] = value.split(' ');
    return [WEEKDAYS[Number(day) - 1], part].filter(Boolean).join(' ');
  }
  return readDrill(`${kind}:${value}`)!.text;
}

/** Each option once, the right one among them. */
function optionsFor(kind: string, value: string, random: Random): string[] {
  const right = show(kind, value);
  const options = new Set([right]);
  for (let tries = 0; options.size < 4 && tries < 200; tries++) options.add(show(kind, near(kind, value, random)));
  return shuffle([...options], random);
}

/** The words that are said in an example sentence. */
const wordsIn = (state: State, line: Line): Word[] => reader(state)(line.hanzi);

/** `sentence:b4:3|18:30` is a sentence with numbers or times, and `word:` with the id of a word is its example. Null if it is gone. */
export function readCatch(state: State, itemId: string, random: Random = Math.random): Catch | null {
  const at = itemId.indexOf(':');
  const id = itemId.slice(at + 1);
  if (itemId.slice(0, at) === 'word') {
    const word = state.words.find((w) => w.id === id);
    const line = word && exampleOf(word);
    if (!line) return null;
    const said = new Set(wordsIn(state, line).map((w) => pinyinKey(w.pinyin, w.hanzi)));
    // No other option is in the sentence, also not inside a longer word, and none sounds like a word of it, as 他 and 她 do.
    const others = activeWords(state).filter((w) => w.id === id || (!said.has(pinyinKey(w.pinyin, w.hanzi)) && !line.hanzi.includes(w.hanzi)));
    return { line, ask: 'Which of these do you hear?', right: showMeanings(word), options: choicesFor(word, others, random).map(showMeanings) };
  }
  const sentence = readSentence(id);
  const gaps = gapValues(id);
  if (!sentence || !gaps.length) return null;
  const [kind, value] = gaps[hash(id) % gaps.length]!;
  return { line: { ...sentence.orders[0]!, english: sentence.english }, ask: sentence.english.includes('years old') ? 'How old?' : ASKS[kind]!, right: show(kind, value), options: optionsFor(kind, value, random) };
}

/** The same thing in writing, for someone who cannot listen right now. */
export const catchInWriting = (itemId: string): Pick => {
  const at = itemId.indexOf(':');
  return { mode: itemId.startsWith('word:') ? 'gap' : 'build', itemId: itemId.slice(at + 1) };
};

/** Once it goes well, the sentences are said as fast as people talk. */
const STRONG = 0.8;
export const catchIsFast = (state: State): boolean => strength(state.progress[CATCH_PROGRESS]) >= STRONG;

/** Whether its own sentence can be asked by ear: they know every word of it, and the word is said there. */
export function canCatch(state: State, word: Word, read = reader(state)): boolean {
  const line = !isFresh(state.progress[word.id]) && exampleOf(word);
  return !!line && canRead(state, line.hanzi) && read(line.hanzi).includes(word);
}

/** Sentences in which every word is known. Words that are hard by ear come first. */
export function buildCatch(state: State, today: string, count: number, random: Random = Math.random): Pick[] {
  const read = reader(state);
  const words = activeWords(state).filter((w) => canCatch(state, w, read));
  const weight = (w: Word) => {
    const p = state.progress[w.id]!;
    const { right = 0, wrong = 0 } = p.skills.listening ?? {};
    return (right ? 1 : 3) + 3 * (wrong / Math.max(1, right + wrong)) + (p.lastSeen === today ? 1 : 0);
  };
  const plan = state.plan;
  const unit = plan && phase(plan, today) !== 'warmup' ? plan.unit + 1 : 0;
  const numbers = shuffle(sentencesFor(unit, random).filter((id) => gapValues(id).every(([kind]) => !HARD.includes(kind)) && canRead(state, readSentence(id)!.orders[0]!.hanzi)), random)
    .slice(0, Math.floor(count / 2))
    .map((id): Pick => ({ mode: 'catch', itemId: `sentence:${id}` }));
  const own = pickWeighted(words, weight, count - numbers.length, random).map((w): Pick => ({ mode: 'catch', itemId: `word:${w.id}` }));
  return shuffle([...own, ...numbers], random);
}

/** This many tones, words and sentences go with a sound lesson, or with a few sounds of earlier ones. The round is as long as it was without them. */
const WITH_LESSON = [6, 4, 4] as const;
const WITH_REVIEW = [8, 5, 5] as const;

/** By ear: the sound lesson of the day, quick tones, then single words to write down, and at the end whole sentences. */
export function buildListening(state: State, today: string, random: Random = Math.random): Pick[] {
  const { picks, lesson } = buildSounds(state, today, random);
  const [tones, words, count] = lesson ? WITH_LESSON : WITH_REVIEW;
  const sentences = buildCatch(state, today, count, random);
  return [
    ...picks,
    ...buildTones(state, tones, random),
    // Without sentences there is time for more words.
    ...buildModeSession(state, 'listening', today, random, sentences.length < count ? words + 2 : words),
    ...sentences,
  ];
}

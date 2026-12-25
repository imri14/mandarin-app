import conversationsJson from '../data/conversations.json';
import { phase, UNITS } from './plan';
import { isFresh } from './scheduler';
import type { Progress, Round, State, Word } from './types';
import { showMeanings } from './words';

/** One question and its answer. */
export interface Turn {
  /** What the other person says: characters, pinyin and English. Without it, the learner begins. */
  says?: string;
  /** What to say now, in English. */
  you: string;
  /** Good answers. There are always others. */
  answers: string[];
  /** What the other person says to that. */
  then?: string;
}
export interface Conversation {
  id: string;
  /** The week of the plan whose words it needs. 0 is before the first week. */
  unit: number;
  title: string;
  scene: string;
  /** The voice of the other person: 0 is a woman and 1 a man. */
  who: number;
  turns: Turn[];
}
export const CONVERSATIONS: Conversation[] = conversationsJson;

/** Names in the conversations. Nobody has to learn them. */
export const NAMES = ['小美', '小明', '大卫', '安娜'];
/** Questions that are always open, because everybody can say hello. */
const FIRST = 2;
/** With this many open questions a conversation is worth having. */
const ENOUGH = 5;

/** The words on the learner's list that make up a Chinese text, as few of them as possible. Characters that belong to none are left out. */
export function reader(state: State): (text: string) => Word[] {
  // Of two words with the same characters, the one that is learned now.
  const words = new Map([...state.words].sort((a, b) => Number(!!b.later) - Number(!!a.later)).map((w) => [w.hanzi, w]));
  const longest = Math.max(2, ...[...words.keys()].map((hanzi) => hanzi.length));
  return (text) => {
    const best: { cost: number; found: Word[] }[] = [{ cost: 0, found: [] }];
    for (let end = 1; end <= text.length; end++) {
      // A character that belongs to no word costs more than any number of words.
      let cut = { cost: best[end - 1]!.cost + 100, found: best[end - 1]!.found };
      for (let start = Math.max(0, end - longest); start < end; start++) {
        const part = text.slice(start, end);
        const word = words.get(part);
        const cost = best[start]!.cost + 1;
        if (cost < cut.cost && (word || NAMES.includes(part))) cut = { cost, found: word ? [...best[start]!.found, word] : best[start]!.found };
      }
      best.push(cut);
    }
    return best.at(-1)!.found;
  };
}

const chinese = (line: string): string => line.split('|')[0]!;
/** Numbers and small words such as 吗 and 个 are hard to ask for in English, so knowing them is enough. */
const isSmall = (w: Word): boolean => /^[零一二两三四五六七八九十百千万]$/.test(w.hanzi) || /particle|measure word/.test(showMeanings(w));

/** To understand a word it has to have come back right after a day or more. */
const canHear = (p: Progress | undefined): boolean => (p?.box ?? 0) >= 2;
/** To say it, it was also written from English without help. One slip later does not close a question again. */
const canSay = (p: Progress | undefined): boolean => canHear(p) && !!p?.recalled;

/**
 * The words that keep a question closed: those to understand it, and those of the answer that needs the fewest.
 * Null if one of them is kept for later, because then the question is left out.
 */
function missing(state: State, turn: Turn, read: (text: string) => Word[]): Word[] | null {
  const progress = (w: Word) => state.progress[w.id];
  const heard = [turn.says, turn.then].flatMap((line) => (line ? read(chinese(line)) : []));
  const answers = turn.answers.map((line) => read(chinese(line))).filter((words) => !words.some((w) => w.later));
  if (heard.some((w) => w.later) || !answers.length) return null;
  const toSay = answers.map((words) => words.filter((w) => !(isSmall(w) ? canHear : canSay)(progress(w))));
  const easiest = toSay.sort((a, b) => a.length - b.length)[0]!;
  return [...new Set([...heard.filter((w) => !canHear(progress(w))), ...easiest])];
}

export interface Look {
  /** The places of the questions that belong to it. One with a word that is kept for later does not. */
  all: number[];
  /** Those whose words are all known, and those that were answered before. */
  open: number[];
  /** The words that open the next ones. The question that is nearest to it comes first. */
  words: Word[];
}
/** How far the learner's words go in a conversation. */
export function lookAt(state: State, conversation: Conversation, read = reader(state)): Look {
  const levels = levelsOf(state, conversation);
  const gaps = conversation.turns.map((turn, i) => {
    const words = missing(state, turn, read);
    return words && (levels[i] || (conversation.unit === 0 && i < FIRST)) ? [] : words;
  });
  // A word that was not taught yet takes longer.
  const far = (words: Word[]) => words.reduce((n, w) => n + (isFresh(state.progress[w.id]) ? 10 : 1), 0);
  return {
    all: gaps.flatMap((words, i) => (words ? [i] : [])),
    open: gaps.flatMap((words, i) => (words?.length === 0 ? [i] : [])),
    words: [...new Set(gaps.flatMap((words) => (words?.length ? [words] : [])).sort((a, b) => far(a) - far(b)).flat())],
  };
}

/** For each question: 0, then 1 once it was answered with help, and 2 once by ear. */
export const levelsOf = (state: State, { id, turns }: Conversation): number[] => turns.map((_, i) => state.plan?.conversations?.[id]?.turns[i] ?? 0);
/** Every question was understood by ear and answered. */
export function isHeld(state: State, conversation: Conversation): boolean {
  const levels = levelsOf(state, conversation);
  return lookAt(state, conversation).all.every((i) => levels[i] === 2);
}

/** Writes down how one question went. */
export function noteTurn(state: State, { id }: Conversation, turn: number, level: number, today: string): void {
  const plan = state.plan!;
  const record = ((plan.conversations ??= {})[id] ??= { day: today, turns: [] });
  record.day = today;
  record.turns = Array.from({ length: Math.max(record.turns.length, turn + 1) }, (_, i) => (i === turn ? level : record.turns[i] ?? 0));
}

/** The conversations of the weeks that have begun. */
export function conversationsSoFar(state: State, today: string): Conversation[] {
  const plan = state.plan!;
  const now = phase(plan, today) === 'warmup' ? 0 : plan.unit + 1;
  return CONVERSATIONS.filter((c) => c.unit <= now);
}

/** The newest one that is worth having and not yet done by ear, or else the one that was done longest ago. It stays the same all day. */
export function conversationToday(state: State, today: string): Conversation {
  const all = conversationsSoFar(state, today);
  const begun = all.find((c) => c.id === state.days[today]?.conversation?.id);
  if (begun) return begun;
  const read = reader(state);
  const looks = all.map((conversation) => ({ conversation, open: lookAt(state, conversation, read).open })).filter(({ conversation, open }) => conversation.unit === 0 || open.length >= ENOUGH);
  const toDo = looks.filter(({ conversation, open }) => open.some((i) => levelsOf(state, conversation)[i]! < 2)).at(-1);
  const last = ({ id }: Conversation) => state.plan!.conversations?.[id]?.day ?? '';
  return toDo?.conversation ?? looks.map((x) => x.conversation).sort((a, b) => last(a).localeCompare(last(b)))[0]!;
}

/**
 * What the step of the day does next: the conversation with help, then by ear, then a minute alone. If too few
 * questions are open, their words come first. With one round a day, it is by ear once every question was answered.
 */
export function roundNow(state: State, today: string, rounds: number): Round {
  const conversation = conversationToday(state, today);
  const done = state.days[today]?.conversation?.done ?? [];
  const { open, words } = lookAt(state, conversation);
  const levels = levelsOf(state, conversation);
  if (rounds === 1) return open.every((i) => levels[i]) ? 'ear' : 'help';
  if (!done.length && open.length < ENOUGH && words.some((w) => !isFresh(state.progress[w.id]))) return 'words';
  return (['help', 'ear', 'alone'] as const).find((round) => !done.includes(round)) ?? 'ear';
}

/** The words that the next questions wait for, among those that were taught already. Those of the newest conversation come first. */
export function conversationWords(state: State, today: string): Word[] {
  const read = reader(state);
  const words = conversationsSoFar(state, today).reverse().flatMap((c) => lookAt(state, c, read).words);
  return [...new Set(words)].filter((w) => !isFresh(state.progress[w.id]));
}

/** The conversation of the week, if it has one. */
export const conversationOf = (unit: (typeof UNITS)[number]): Conversation | undefined => CONVERSATIONS.find((c) => c.unit === UNITS.indexOf(unit) + 1);

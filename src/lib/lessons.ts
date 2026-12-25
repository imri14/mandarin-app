import lessonsJson from '../data/lessons.json';
import { starterLessons } from './content';
import { hanOnly } from './pinyin';
import { readLine, UNITS, type Line } from './plan';
import { oneOf, shuffle, type Random } from './random';
import { isDue, isFresh, roomForNew, type Pick } from './scheduler';
import { buildSentences, written, type Sentence } from './sentences';
import type { Answer, Progress, State, Word } from './types';
import { knowsWell } from './wordCheck';
import { showMeanings } from './words';

/** What a word does in its sentence. Each has one colour, the same in every lesson. */
export type Role = 'who' | 'when' | 'where' | 'with' | 'does' | 'what' | 'how' | 'many' | 'small';

/** A word of a sentence, or a few that stay together, such as 今天晚上. */
export interface Block extends Answer {
  role: Role;
  /** Its English, on the cards only. */
  gloss?: string;
}

/**
 * A sentence is written as 字/pinyin/role/gloss with spaces between the blocks, and | for a space inside one.
 * The star is on the word that the lesson is about.
 */
interface Raw {
  en: string;
  zh: string;
  /** Other right orders. */
  or?: string[];
  /** Other ways to say it. They are right too, but not shown. */
  also?: string[];
  /** What to know about it, if it is not the rule of the lesson. */
  why?: string;
}

export interface Card {
  text: string;
  /** A sentence in blocks. `from` has their places in the English sentence. */
  en?: string;
  zh?: string;
  from?: number[];
  /** Examples, as characters, pinyin and English with | between them. */
  lines?: string[];
  /** A mistake that is easy to make, and the right sentence. */
  no?: string;
  yes?: string;
}

/** A short lesson on how to build one kind of sentence. It ends in a small conversation. */
export interface SentenceLesson {
  id: string;
  title: string;
  /** What the learner can do after it. */
  can: string;
  rule: string;
  /** Small words that the lesson itself explains, so they need not be known before. */
  teaches?: string[];
  /** Tiles that do not belong, but that are easy to mix up with the right ones. */
  stray: string[];
  cards: Card[];
  sentences: Raw[];
  /** A question to answer, a question to ask back, and the answer to that. {茶 水} stands for any of its words. */
  chat: { them: string; you: string[]; back: Raw; end: string };
}
export const LESSONS: SentenceLesson[] = lessonsJson;
export const lessonOf = (id: string): SentenceLesson | undefined => LESSONS.find((l) => l.id === id);

const spaced = (text: string): string => text.replaceAll('|', ' ');

/** Reads the lines of one sentence. A word has its pinyin and role in the first of them, and the others can leave them out. */
function reader(): (line: string) => Block[] {
  const known = new Map<string, Block>([['，', { hanzi: '，', pinyin: ',', role: 'small' }]]);
  return (line) =>
    line.split(' ').map((token) => {
      const [hanzi, pinyin, role, gloss] = token.replace('*', '').split('/') as [string, string?, Role?, string?];
      const before = known.get(hanzi);
      const block: Block = { hanzi, pinyin: pinyin ? spaced(pinyin) : before?.pinyin ?? '', role: role ?? before?.role ?? 'small', ...(gloss ? { gloss: spaced(gloss) } : {}) };
      if (!before) known.set(hanzi, block);
      return block;
    });
}
export const blocksOf = (line: string): Block[] => reader()(line);

/** Every sentence that a line with gaps stands for. */
const fill = (line: string, read: (line: string) => Block[]): Block[][] =>
  line.match(/\{[^}]*\}|\S+/g)!.reduce<Block[][]>((lines, part) => {
    const options = read(part.replace(/[{}]/g, ''));
    return lines.flatMap((l) => options.map((o) => [...l, o]));
  }, [[]]);

/** Words that can take the place of others. What is typed may have them, but the lessons do not show them. */
const SWAPS: [hanzi: RegExp, other: string, pinyin: RegExp, otherPinyin: string][] = [
  [/今天晚上/g, '今晚', /jīntiān wǎnshang/g, 'jīnwǎn'],
  [/哪儿/g, '哪里', /nǎr/g, 'nǎlǐ'],
  [/哪里/g, '哪儿', /nǎlǐ/g, 'nǎr'],
  [/星期天/g, '星期日', /xīngqītiān/g, 'xīngqīrì'],
  [/星期天/g, '周日', /xīngqītiān/g, 'zhōurì'],
  [/星期(?![天日])/g, '周', /xīngqī(?!tiān|rì)/g, 'zhōu'],
  [/学习/g, '学', /xuéxí/g, 'xué'],
  [/中文/g, '汉语', /Zhōngwén/g, 'Hànyǔ'],
  [/一点儿/g, '一点', /yìdiǎnr/g, 'yìdiǎn'],
  [/中国(?=电影|音乐)/g, '中国的', /Zhōngguó(?= diànyǐng| yīnyuè)/g, 'Zhōngguó de'],
  [/([我你他她])(?=妈妈|爸爸|姐姐|家)/g, '$1的', /(wǒ|nǐ|tā)(?= māma| bàba| jiějie| jiā)/g, '$1 de'],
  [/你(?!们)/g, '您', /nǐ(?!men)/g, 'nín'],
];
const swapped = (line: Answer): Answer[] =>
  SWAPS.reduce((all, [hanzi, other, pinyin, otherPinyin]) =>
    all.flatMap((a) => {
      const text = a.hanzi.replace(hanzi, other);
      return text === a.hanzi ? [a] : [a, { hanzi: text, pinyin: a.pinyin.replace(pinyin, otherPinyin) }];
    }), [line]);
const joined = (blocks: Block[]): Answer => ({ hanzi: blocks.map((b) => b.hanzi).join(''), pinyin: blocks.map((b) => b.pinyin).join(' ') });

/** A sentence of a lesson. Its orders are there in blocks, too. */
export interface LessonSentence extends Sentence {
  lines: Block[][];
  /** The place of the word that the lesson is about, in the usual order. */
  star: number;
  /** Everything that is right when it is typed. */
  typed: Answer[];
}

function sentence({ en, zh, or = [], also = [], why }: Raw, { rule, stray }: SentenceLesson, random: Random): LessonSentence {
  const read = reader();
  const lines = [zh, ...or].map(read);
  const typed = [...lines, ...also.map(read)].flatMap((l) => swapped(joined(l)));
  const accepted = new Set(typed.map((a) => hanOnly(a.hanzi)));
  const words = lines[0]!.filter((b) => b.hanzi !== '，');
  const strays = stray.flatMap(blocksOf).filter(({ hanzi }) => ![...accepted].some((a) => a.includes(hanzi)));
  return {
    english: en,
    lines,
    star: zh.split(' ').findIndex((t) => t.startsWith('*')),
    tiles: shuffle([...words, ...shuffle(strays, random).slice(0, words.length < 4 ? 2 : 1)], random),
    orders: lines.map((l) => written(l, en)),
    typed: [...new Map(typed.map((a) => [a.hanzi, written([a], en)])).values()],
    accepted,
    why: why ?? rule,
  };
}

/** The sentence behind an id such as s4.3, the third one of lesson s4. Null if it is gone. */
export function lessonSentence(itemId: string, random: Random = Math.random): LessonSentence | null {
  const [id, n] = itemId.split('.');
  const lesson = lessonOf(id!);
  const raw = lesson?.sentences[Number(n) - 1];
  return lesson && raw ? sentence(raw, lesson, random) : null;
}

/** Every place where the word could go, with the sentence that it makes there. A comma stays with the word before it. */
export function placesFor({ lines: [usual], star }: LessonSentence): { word: Block; rest: Block[]; made: (string | null)[] } {
  const word = usual![star]!;
  const rest = usual!.filter((b) => b !== word);
  const made = Array.from({ length: rest.length + 1 }, (_, i) => (rest[i]?.hanzi === '，' ? null : hanOnly(joined([...rest.slice(0, i), word, ...rest.slice(i)]).hanzi)));
  return { word, rest, made };
}

export interface Chat {
  them: Line;
  /** An answer to their question, then a question back. */
  turns: [answer: LessonSentence, back: LessonSentence];
  end: Line;
}
/** The small conversation of a lesson, with the answers that the learner has the words for. */
export function chatOf(state: State, lesson: SentenceLesson, random: Random = Math.random): Chat {
  const { them, you, back, end } = lesson.chat;
  const read = reader();
  const all = you.flatMap((line) => fill(line, read));
  const known = knownWords(state, lesson);
  const mine = all.filter((l) => l.every((b) => wordsIn(b.hanzi).every((w) => known.has(w))));
  const lines = mine.length ? mine : all;
  const typed = lines.flatMap((l) => swapped(joined(l)));
  const answer: LessonSentence = {
    english: '',
    lines,
    star: -1,
    tiles: shuffle([...new Map(lines.flat().map((b) => [b.hanzi, b])).values()], random),
    orders: lines.map((l) => written(l, '')),
    typed,
    accepted: new Set(typed.map((a) => hanOnly(a.hanzi))),
    why: lesson.rule,
  };
  return { them: readLine(them), turns: [answer, sentence(back, lesson, random)], end: readLine(end) };
}

/** Every word that the app teaches, now or in a later week. */
const LIST = new Set([
  ...starterLessons.flatMap((l) => l.words.map((w) => hanOnly(w.hanzi))),
  ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? [])]).map((line) => hanOnly(line.split(' ')[0]!)),
]);
/** The lists have these too, but a learner who knows both words knows them. */
for (const pair of ['喝水', '看书', '看电影', '听音乐']) LIST.delete(pair);
const NUMERALS = '零一二两三四五六七八九十百千万';

/** The words in some Chinese, always the longest that are on the lists. Numbers are left out, because they are practised on their own. */
export function wordsIn(text: string): string[] {
  const hanzi = hanOnly(text);
  const words: string[] = [];
  for (let at = 0; at < hanzi.length; ) {
    let size = hanzi.length - at;
    while (size > 1 && !LIST.has(hanzi.slice(at, at + size))) size--;
    const word = hanzi.slice(at, at + size);
    if (!NUMERALS.includes(word)) words.push(word);
    at += size;
  }
  return words;
}

/** The words that each lesson needs: in every sentence, in the conversation, and in each answer that can be given there. */
const NEEDS = new Map(LESSONS.map((lesson) => {
  const { them, you, back, end } = lesson.chat;
  const inLine = (line: string) => blocksOf(line).flatMap((b) => wordsIn(b.hanzi));
  return [lesson.id, {
    sentences: lesson.sentences.map((s) => inLine(s.zh)),
    chat: [...wordsIn(readLine(them).hanzi), ...inLine(back.zh), ...wordsIn(readLine(end).hanzi)],
    answers: fill(you[0]!, reader()).map((l) => l.flatMap((b) => wordsIn(b.hanzi))),
  }];
}));

/** Small words count as known once a lesson has explained them. */
const knownWords = (state: State, lesson: SentenceLesson): Set<string> =>
  new Set([
    ...state.words.filter((w) => knowsWell(state.progress[w.id])).map((w) => hanOnly(w.hanzi)),
    ...LESSONS.filter((l) => l === lesson || isDone(state, l)).flatMap((l) => l.teaches ?? []),
  ]);

/** A lesson needs this many sentences with words that are known well. */
const ENOUGH = 5;

/** What has to be known well before a lesson can begin, the fewest words that are enough for it. None if it can begin now. */
export function missingWords(state: State, lesson: SentenceLesson): string[] {
  const known = knownWords(state, lesson);
  const missing: string[] = [];
  const need = (words: string[]) => {
    for (const w of words) {
      if (!known.has(w)) missing.push(w);
      known.add(w);
    }
  };
  /** The line that needs the fewest new words. */
  const easiest = (lines: string[][]): string[] => {
    const gaps = lines.map((words) => new Set(words.filter((w) => !known.has(w))).size);
    return lines[gaps.indexOf(Math.min(...gaps))]!;
  };
  const { sentences, chat, answers } = NEEDS.get(lesson.id)!;
  need(chat);
  need(easiest(answers));
  const left = [...sentences];
  for (let i = 0; i < ENOUGH; i++) {
    const words = easiest(left);
    need(words);
    left.splice(left.indexOf(words), 1);
  }
  return missing;
}

/** The learner's own word for some characters. One that waits for later does not count. */
const wordFor = (state: State, hanzi: string): Word | undefined => state.words.find((w) => !w.later && hanOnly(w.hanzi) === hanzi);
/** One right answer from English makes this word one that is known well. One that was never asked may be known, too. */
const nearlyKnown = (p: Progress | undefined, today: string): boolean => !p || p.box >= 3 || (p.box === 2 && isDue(p, today));

/** Before a lesson, no more words than this. */
const MOST_WORDS = 15;
/** So many of them can be new. */
const MOST_NEW = 4;
const roomForWords = (state: State, today: string): number => Math.min(MOST_NEW, roomForNew(state, today));

/** `today` means that a round of words may be enough for it. */
type Ready = 'now' | 'today' | 'later';
function readyFor(state: State, lesson: SentenceLesson, today: string): Ready {
  const missing = missingWords(state, lesson);
  if (!missing.length) return 'now';
  const words = missing.map((w) => wordFor(state, w));
  const unasked = words.filter((w) => w && !state.progress[w.id]).length;
  return missing.length <= MOST_WORDS && unasked <= roomForWords(state, today) && words.every((w) => w && nearlyKnown(state.progress[w.id], today)) ? 'today' : 'later';
}

export const isDone = (state: State, lesson: SentenceLesson): boolean => !!state.plan?.lessons?.[lesson.id];
/** A lesson that is done again keeps its first day. */
export function finishLesson(state: State, { id }: SentenceLesson, today: string): void {
  if (state.plan) state.plan.lessons = { [id]: today, ...state.plan.lessons };
}
/** Lessons that can begin are taken first, but never from further ahead than this. */
const AHEAD = 4;
/** The next lesson, and whether its words are ready. Null after the last one. */
export function nextLesson(state: State, today: string): { lesson: SentenceLesson; ready: Ready } | null {
  const next = LESSONS.filter((l) => !isDone(state, l)).slice(0, AHEAD).map((lesson) => ({ lesson, ready: readyFor(state, lesson, today) }));
  return next.find((l) => l.ready !== 'later') ?? next[0] ?? null;
}

/** The words that a lesson waits for, those that it needs most first. */
const wordsFor = (state: State, lesson: SentenceLesson): Word[] => missingWords(state, lesson).flatMap((w) => wordFor(state, w) ?? []);
/** The same for the next lesson. */
export function lessonWords(state: State, today: string): Word[] {
  const next = nextLesson(state, today);
  return next ? wordsFor(state, next.lesson) : [];
}

/** The card after its words, if some of them did not go well. */
export const waitCard = (state: State, lesson: SentenceLesson): Card => ({
  text: 'These words need a little more time. The lesson starts when you know them well.',
  lines: wordsFor(state, lesson).map((w) => [w.hanzi, w.pinyin, showMeanings(w)].join('|')),
});

/** Ids of the sentences whose words are all known well. For a lesson that is done, all of them if there are too few. */
function openSentences(state: State, lesson: SentenceLesson): string[] {
  const known = knownWords(state, lesson);
  const ids = lesson.sentences.map((_, i) => `${lesson.id}.${i + 1}`);
  const open = ids.filter((_, i) => NEEDS.get(lesson.id)!.sentences[i]!.every((w) => known.has(w)));
  return open.length < ENOUGH ? ids : open;
}

/** The lesson itself: a card and two tries, three times, and then the conversation. Easy sentences come first. */
export function lessonPicks(state: State, lesson: SentenceLesson, random: Random = Math.random): Pick[] {
  const { id } = lesson;
  const ids = openSentences(state, lesson);
  const fresh = (x: string) => (state.progress[x] ? 1 : 0);
  const chosen = new Set(shuffle(ids, random).sort((a, b) => fresh(a) - fresh(b)).slice(0, 6));
  const [a, b, c, d, e, f = c] = ids.filter((x) => chosen.has(x)) as [string, string, string, string, string, string?];
  const card = (n: number): Pick => ({ mode: 'learn', itemId: `${id}/${n}` });
  return [
    card(0), { mode: 'place', itemId: a }, { mode: 'place', itemId: b },
    card(1), { mode: 'order', itemId: c }, { mode: 'order', itemId: d },
    card(2), { mode: 'sentence', itemId: e }, { mode: 'sentence', itemId: f }, { mode: 'sentence', itemId: b },
    ...conversation(lesson),
  ];
}
/** The learner answers, asks back, and hears the answer. */
const conversation = ({ id }: SentenceLesson): Pick[] => [{ mode: 'reply', itemId: `${id}/0` }, { mode: 'reply', itemId: `${id}/1` }, { mode: 'learn', itemId: `${id}/end` }];
/** So many things are in a lesson, for the line at the top. */
export const LESSON_SIZE = 13;

/** Sentences of finished lessons: from memory if they are due, and from tiles if they were never asked. */
function oldSentences(state: State, count: number, today: string, random: Random): Pick[] {
  const ids = LESSONS.filter((l) => isDone(state, l)).flatMap((l) => openSentences(state, l));
  const due = shuffle(ids.filter((x) => state.progress[x] && isDue(state.progress[x], today)), random).sort((a, b) => state.progress[a]!.box - state.progress[b]!.box);
  const fresh = shuffle(ids.filter((x) => !state.progress[x]), random);
  return [...due.map((itemId): Pick => ({ mode: 'sentence', itemId })), ...fresh.map((itemId): Pick => ({ mode: 'order', itemId }))].slice(0, count);
}

/** Sentences of finished lessons, and one of their conversations. Before the first lesson, some with numbers and times. */
function review(state: State, today: string, random: Random): Pick[] {
  const done = LESSONS.filter((l) => isDone(state, l));
  return done.length ? [...oldSentences(state, 7, today, random), ...conversation(oneOf(done, random))] : buildSentences(state, 4, today, random);
}

/** The round of the day: the next lesson, after the words that it needs. Without one, a mix of the finished lessons. */
export function buildLesson(state: State, today: string, random: Random = Math.random): Pick[] {
  const next = nextLesson(state, today);
  if (next?.ready === 'now') return [...oldSentences(state, 3, today, random), ...lessonPicks(state, next.lesson, random)];
  const words = lessonWords(state, today);
  if (!next) return review(state, today, random);
  // Its words were deleted.
  if (!words.length) return [{ mode: 'learn', itemId: `${next.lesson.id}/wait` }, ...review(state, today, random)];
  const fresh = words.filter((w) => isFresh(state.progress[w.id])).slice(0, roomForWords(state, today));
  const met = shuffle(words.filter((w) => !isFresh(state.progress[w.id])).slice(0, MOST_WORDS - fresh.length), random);
  const { id } = next.lesson;
  return [
    { mode: 'learn', itemId: `${id}/${next.ready}` },
    ...fresh.map((w): Pick => ({ mode: 'new', itemId: w.id })),
    // A new word is typed last, when its card is some questions ago.
    ...[...met, ...fresh].map((w): Pick => ({ mode: 'fromEnglish', itemId: w.id })),
    ...(next.ready === 'today' ? [{ mode: 'lesson', itemId: id } as const] : review(state, today, random)),
  ];
}

/** What comes after the words: the lesson, if they went well. If not, the words that it still waits for, and other sentences. */
export const afterWords = (state: State, id: string, today: string, random: Random = Math.random): Pick[] => {
  const lesson = lessonOf(id);
  if (lesson && !missingWords(state, lesson).length) return lessonPicks(state, lesson, random);
  return [{ mode: 'learn', itemId: `${id}/wait` }, ...review(state, today, random)];
};

/** The line under the step of the day. */
export function lessonToday(state: State, today: string): string {
  const done = [...LESSONS].reverse().find((l) => state.plan?.lessons?.[l.id] === today);
  if (done && state.days[today]?.done?.write) return done.title;
  const next = nextLesson(state, today);
  if (!next) return 'A mix of all your lessons';
  return next.ready === 'later' ? `Words for “${next.lesson.title}”` : next.lesson.title;
}

/** Everything that the voice says in a question of a lesson. */
export function saidIn(state: State, { mode, itemId }: Pick): string[] {
  if (['place', 'order', 'sentence'].includes(mode)) return lessonSentence(itemId)?.orders.map((o) => o.hanzi) ?? [];
  const [id, n] = itemId.split('/');
  const lesson = lessonOf(id!);
  if (!lesson || !['learn', 'reply'].includes(mode)) return [];
  if (mode === 'reply' || n === 'end') {
    const { them, turns, end } = chatOf(state, lesson);
    return n === 'end' ? [end.hanzi] : [...(n === '0' ? [them.hanzi] : []), ...turns[Number(n)]!.orders.map((o) => o.hanzi)];
  }
  const { zh, en, lines = [], yes } = lesson.cards[Number(n)] ?? {};
  return [...(zh ? [written(blocksOf(zh), en!).hanzi] : []), ...[...lines, ...(yes ? [yes] : [])].map((l) => readLine(l).hanzi)];
}

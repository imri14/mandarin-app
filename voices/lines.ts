import examples from '../src/data/examples.json';
import { grammar, sandhi, starterLessons, translations } from '../src/lib/content';
import { CONVERSATIONS } from '../src/lib/conversations';
import { addDays } from '../src/lib/dates';
import { DRILLS, readDrill } from '../src/lib/drills';
import { DIALOGUES } from '../src/lib/goals';
import { HOMEWORK, talkAnswers, talkQuestions } from '../src/lib/homework';
import { blocksOf, chatOf, LESSONS, lessonSentence } from '../src/lib/lessons';
import { SOUND_LESSONS, wordsOf } from '../src/lib/phonics';
import { parseLine, type ParsedWord } from '../src/lib/parseVocab';
import { hanOnly, splitPinyin } from '../src/lib/pinyin';
import { FIRST_DAY, MONTH_DAYS, readLine, UNITS } from '../src/lib/plan';
import { ENGLISH, fileOf, isRecorded, nameOf, PERSON, SPEAKERS, voiceOf, VOICES } from '../src/lib/recordings';
import { allSentences, readSentence, written } from '../src/lib/sentences';
import { EXTRA } from '../src/lib/tones';
import { inEnglish } from '../src/lib/walk';
import { toMeanings } from '../src/lib/words';
import type { State } from '../src/lib/types';
import { EXAMPLES } from '../src/screens/numbers';
import { PAIRS } from '../src/screens/talk';

/** One sound file. */
export interface Line {
  file: string;
  voice: number;
  hanzi: string;
  /** Pinyin with tone numbers, a space between words, and the marks from the characters. In English the text, and for a real person the file. */
  say: string;
}

type Text = { hanzi: string; pinyin: string };

/** Marks that are heard, as a stop or as a question. */
const MARKS: Record<string, string> = { '，': ',', '、': ',', '：': ',', '…': ',', '。': '.', '？': '?', '！': '!' };

/** The pinyin with the marks of the characters: 你好，再见。 is ni3hao3 , zai4jian4 . */
export function sayable({ hanzi, pinyin }: Text): string {
  const { syllables, valid } = splitPinyin(pinyin, hanzi);
  const words = pinyin.split(/[^\p{L}\p{M}’]+/u).filter(Boolean).map((word) => splitPinyin(word).syllables.length);
  const count = words.reduce((n, length) => n + length, 0);
  const characters = [...hanzi].filter((c) => /\p{Script=Han}/u.test(c)).length;
  if (!valid || count !== syllables.length || characters !== syllables.length) throw new Error(`${hanzi} does not fit ${pinyin}`);
  const starts = new Set(words.map((_, i) => words.slice(0, i).reduce((n, length) => n + length, 0)));
  const out: string[] = [];
  let i = 0;
  for (const c of hanzi) {
    const mark = MARKS[c];
    if (mark) {
      if (/\d$/.test(out.at(-1) ?? '')) out.push(mark);
    } else if (/\p{Script=Han}/u.test(c)) {
      const { letters, tone } = syllables[i]!;
      // 儿 after another syllable only adds an r to it: na3 and r are nar3.
      if (letters === 'r') out.push(out.pop()!.replace(/\d$/, 'r$&'));
      else out.push((starts.has(i) || !/\d$/.test(out.at(-1) ?? '') ? '' : out.pop()) + letters + tone);
      i++;
    }
  }
  return out.join(' ');
}

/** Everything the app says that no person has recorded. */
export function lines(): Line[] {
  const all = new Map<string, Line>();
  const add = ({ hanzi, pinyin }: Text, voice = voiceOf(hanzi)) => {
    const line = { file: fileOf(hanzi, voice), voice, hanzi, say: sayable({ hanzi, pinyin }) };
    const same = all.get(line.file);
    if (same && (hanOnly(same.hanzi) !== hanOnly(hanzi) || same.voice !== voice)) throw new Error(`${same.hanzi} and ${hanzi} have the same file name`);
    if (!same) all.set(line.file, line);
  };

  const taught = [
    ...starterLessons.flatMap((l) => l.words),
    ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? []), ...(u.more ?? []), ...(u.also ?? [])]).map((l) => parseLine(l) as ParsedWord),
  ];
  // Those of the sound lessons are for a tap on the character. The lessons themselves use single syllables.
  const words: Text[] = [...taught, ...SOUND_LESSONS.flatMap((l) => l.cards.flatMap(wordsOf)), ...EXTRA.map((x) => x.split('/')).map(([hanzi, pinyin]) => ({ hanzi: hanzi!, pinyin: pinyin! }))];
  for (const w of words) {
    // Of two readings, such as 只 zhī and zhǐ, only one can have a file here.
    const readings = new Set(words.filter((x) => x.hanzi === w.hanzi && !isRecorded(x)).map((x) => sayable(x)));
    if (!isRecorded(w) && readings.size === 1) add(w);
  }

  // Listening without the hands also needs the English, and the real people in the same form as the computer.
  const english = [...taught.flatMap((w) => toMeanings(w.english)), ...Object.values<string>(examples).map((l) => readLine(l).english)];
  for (const text of new Set(english.map(inEnglish))) all.set(fileOf(text, ENGLISH), { file: fileOf(text, ENGLISH), voice: ENGLISH, hanzi: text, say: text });
  for (const name of new Set(words.filter(isRecorded).map(nameOf))) all.set(fileOf(name, PERSON), { file: fileOf(name, PERSON), voice: PERSON, hanzi: name, say: `${name}.mp3` });

  for (const d of DIALOGUES) for (const l of d.lines) add(readLine(l.slice(2)), SPEAKERS[l[0]!]);
  for (const { who, turns } of CONVERSATIONS) {
    for (const { says, answers, then } of turns) {
      for (const l of [says, then]) if (l) add(readLine(l), who);
      for (const l of answers) add(readLine(l));
    }
  }
  for (const l of Object.values(examples)) add(readLine(l));
  for (const u of UNITS) for (const l of u.talk.lines) add(readLine(l));
  for (const pair of PAIRS) {
    const [one, two] = pair.split(' ').map((w) => w.split('/')) as [string[], string[]];
    add({ hanzi: `${one[0]}，${two[0]}`, pinyin: `${one[1]}, ${two[1]}` });
  }
  for (const h of HOMEWORK) {
    talkQuestions(h).forEach((l) => add(l));
    // Some answers have the date in them. These are the days of the month, and a week on both sides.
    for (let i = -7; i < MONTH_DAYS + 7; i++) talkAnswers(h, addDays(FIRST_DAY, i)).forEach((l) => add(l));
  }
  for (const g of grammar) {
    for (const c of g.choices.filter((x) => g.answers.includes(x.hanzi))) {
      add({ hanzi: g.sentence.replace('＿', c.hanzi), pinyin: g.pinyin.replace('＿', c.pinyin) });
    }
  }
  for (const t of translations) for (const a of t.answers) add(a);
  for (const s of sandhi) add({ hanzi: s.hanzi, pinyin: s.spoken[0]! });
  for (const id of allSentences()) for (const order of readSentence(id)!.orders) add(order);

  // Without any words that are known, a lesson shows all of the answers to its question.
  const beginner = { words: [], progress: {} } as unknown as State;
  for (const lesson of LESSONS) {
    for (const { zh, en, lines = [], yes } of lesson.cards) {
      if (zh) add(written(blocksOf(zh), en!));
      for (const l of [...lines, ...(yes ? [yes] : [])]) add(readLine(l));
    }
    for (const i of lesson.sentences.keys()) for (const order of lessonSentence(`${lesson.id}.${i + 1}`)!.orders) add(order);
    const { them, turns, end } = chatOf(beginner, lesson);
    for (const l of [them, ...turns.flatMap((t) => t.orders), end]) add(l);
  }

  const asked = HOMEWORK.flatMap((h) => h.questions ?? []).filter((q) => q.mode === 'drill').flatMap((q) => q.items);
  for (const id of new Set([...DRILLS.flatMap((k) => k.values().map((v) => `${k.id}:${v}`)), ...EXAMPLES, ...asked])) {
    const drill = readDrill(id)!;
    // The answer that is said is the one that was typed, or the one nearest to it.
    for (const { hanzi, pinyin } of drill.voice ? drill.answers.slice(0, 1) : drill.answers) add({ hanzi: drill.voice ?? hanzi, pinyin });
  }
  // Today's date is said by the voice of its month and day, so each voice needs the days of the week.
  for (let day = 1; day <= 7; day++) for (let voice = 0; voice < VOICES; voice++) add(readDrill(`weekday:${day}`)!.answers[0]!, voice);
  return [...all.values()];
}

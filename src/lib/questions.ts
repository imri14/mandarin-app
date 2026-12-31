import { grammar, sandhi, translations } from './content';
import { earKind, earStep, isFast, judgeByEar } from './byEar';
import { earProgressId, progressIdOf, readDrill, spoken, type Drill, type KeySet } from './drills';
import { matchEnglish } from './english';
import { exampleFor, gapOf } from './examples';
import { canRead, isListed } from './glossary';
import { chatOf, lessonOf, lessonSentence, saidIn as saidInLesson, waitCard, type Card, type Chat, type LessonSentence, type SentenceLesson } from './lessons';
import { CATCH_PROGRESS, catchIsFast, readCatch, type Catch } from './listening';
import { difference, markName, mixupProgressId } from './mixups';
import { readSound, saidInSound, soundProgressId, tipFor, type SoundCard, type SoundLesson } from './phonics';
import { readNumber } from './numerals';
import {
  checkAnyPinyin, checkPinyin, editDistance, hanOnly, hasHan, pinyinKey, readPinyin, splitPinyin,
  type PinyinResult, type SyllableCheck,
} from './pinyin';
import { shuffle } from './random';
import type { Outcome, Pick, SkillResults } from './scheduler';
import { readSentence, SENTENCE_PROGRESS, type Sentence } from './sentences';
import { readTones, TONES_PROGRESS, type Tones } from './tones';
import type { Answer, Mistake, Skill, State, Word } from './types';
import { choicesFor, levelOf } from './wordCheck';
import { activeWords, shareMeaning, showMeanings } from './words';

export interface Question extends Pick {
  ask: string;
  /** Large Chinese text. */
  hanzi?: string;
  pinyin?: string;
  /** The pinyin of a word that is known. It is only shown when it is asked for. */
  hidden?: string;
  /** Large text that is not Chinese. */
  text?: string;
  english?: string;
  choices?: Answer[];
  /** The same in English only. */
  options?: string[];
  /** `chinese` is typed, with the tone buttons. */
  input: 'chinese' | 'digits' | 'choice' | 'options' | 'tiles' | 'tones' | 'new' | 'say' | 'learn' | 'place';
  /** Said by the speaker button before answering. Only set when it does not give the answer away. */
  sayFirst?: string;
  /** Said at normal speed, not slowed down. */
  fast?: boolean;
  /** Keys to answer with, instead of the phone's keyboard. */
  keys?: KeySet;
  /** How an answer in digits looks. */
  example?: string;
  /** Where the progress is kept, if not under the item itself. */
  progressId?: string;
  /** The sentence that is said, and the thing to catch in it. */
  caught?: Catch;
  /** The words to build a sentence from. */
  sentence?: Sentence;
  /** The same for a sentence of a lesson, which is shown in blocks. */
  line?: LessonSentence;
  lesson?: SentenceLesson;
  card?: Card;
  /** A card of a sound lesson. */
  sound?: { lesson: SoundLesson; card: SoundCard };
  chat?: Chat;
  /** What the learner answered in it. */
  said?: Partial<Answer> | undefined;
  /** Right answers do not move it up, because most of the answer is on the screen. */
  easy?: boolean;
  /** One syllable in four tones. */
  tones?: string[];
  word?: Word;
  /** The word check has already shown that the learner does not know it. */
  failed?: boolean;
  /** For someone who does not know it at once: what the word means, unless the question says so, and then how the answer begins. */
  clues?: { meaning?: string; begins: string };
}

export interface Feedback {
  outcome: Outcome;
  /** One line on what went wrong, or a small note on a right answer. */
  message?: string;
  /** Right, but in plain letters, so the tones are worth a look. */
  toneless?: boolean;
  /** Shown when some syllables were wrong. */
  syllables?: SyllableCheck[];
  /** The same for an answer in characters: which ones of the right answer were missing. */
  missing?: boolean[];
  /** And which ones of what was typed do not belong there. */
  extra?: boolean[];
  answer: { hanzi?: string; pinyin?: string; english?: string };
  /** What was written, in Chinese, if only a word was tapped or digits were typed. A number can be heard, too. */
  yours?: { hanzi: string; pinyin?: string; say?: string };
  /** The number that was written in Chinese instead, in digits. */
  amount?: string;
  why?: string;
  /** Another word that was written instead. */
  other?: Word;
  say: string;
  /** Said after a wrong answer instead, to compare the right one with the other. */
  compare?: string;
  skills: SkillResults;
  mistake?: Pick_<Mistake, 'skill' | 'detail'>;
  /** Free text is hard to judge, so the learner can overrule these. */
  canOverrule?: boolean;
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

/** The cards that every lesson has: two for the words before it, and one for the end. */
const CARDS: Record<string, Card> = {
  today: { text: 'First its words. If they all go well, the lesson starts right after them.' },
  later: { text: 'Some of its words are still new to you, so they come first. The lesson follows when you know them well.' },
  end: { text: '' },
};

const find = <T extends { id: string }>(items: T[], id: string): T | undefined => items.find((x) => x.id === id);

/** The first sound of each syllable: zh… d… for zhīdào. */
const firstSounds = ({ hanzi, pinyin }: Word): string =>
  splitPinyin(pinyin, hanzi).syllables.map(({ letters }) => `${/^[zcs]h|^./u.exec(letters)?.[0]}…`).join(' ');

/** Null if the word was deleted in the meantime. */
export function makeQuestion(state: State, pick: Pick): Question | null {
  const base = { ...pick, input: 'chinese' as const };
  switch (pick.mode) {
    case 'blank': {
      const g = find(grammar, pick.itemId);
      return g
        ? { ...pick, input: 'choice', ask: 'Fill in the blank', hanzi: g.sentence, pinyin: g.pinyin, english: g.english, choices: shuffle(g.choices) }
        : null;
    }
    case 'drill': {
      const d = readDrill(pick.itemId);
      return d ? { ...base, ask: d.ask, text: d.text, keys: d.keys, progressId: progressIdOf(pick.itemId) } : null;
    }
    case 'numberEar': {
      const ear = earKind(pick.itemId);
      if (!ear) return null;
      const { task, options } = ear;
      const { keys, example } = earStep(pick.itemId, '');
      return {
        ...pick,
        // The number itself is not in here, because the screen would show it.
        ask: `Listen, repeat it, then ${task}`,
        ...(options ? { input: 'options', options } : { input: 'digits' }),
        ...(keys ? { keys } : {}),
        ...(example ? { example } : {}),
        sayFirst: spoken(readDrill(pick.itemId)!),
        fast: isFast(state, pick.itemId),
        progressId: earProgressId({ id: pick.itemId.split(':')[0]! }),
      };
    }
    case 'translation': {
      const t = find(translations, pick.itemId);
      return t ? { ...base, ask: 'Translate into pinyin or characters', text: t.english } : null;
    }
    case 'sandhi': {
      const s = find(sandhi, pick.itemId);
      return s
        ? { ...base, ask: 'How do you really say it? Type the tones', hanzi: s.hanzi, pinyin: s.written, english: s.english }
        : null;
    }
  }
  if (pick.mode === 'tones') {
    const { hanzi, choices } = readTones(pick.itemId);
    return { ...pick, input: 'tones', ask: 'Which tone do you hear?', tones: choices, sayFirst: hanzi, progressId: TONES_PROGRESS };
  }
  if (pick.mode === 'mixup') {
    const [said, other] = pick.itemId.split('/').map(markName) as [string, string];
    // Always in the same order, so that their places give nothing away.
    return { ...pick, input: 'options', ask: 'You mix these up. Which one do you hear?', options: [said, other].sort((a, b) => a.localeCompare(b)), sayFirst: said, progressId: mixupProgressId(pick.itemId.split('/')) };
  }
  if (pick.mode === 'sound' || pick.mode === 'soundPair') {
    const { lesson, card, ask, pair } = readSound(pick.itemId) ?? {};
    if (!lesson) return null;
    if (card) return { ...pick, input: 'learn', ask: card.title, sound: { lesson, card } };
    const same = { ...pick, input: 'options' as const, progressId: soundProgressId(lesson.id) };
    if (pair) return { ...same, ask: 'Which one do you hear?', options: pair.map(markName).sort((a, b) => a.localeCompare(b)), sayFirst: markName(pair[0]) };
    const { show, char, options } = ask!;
    return { ...same, ask: ask!.ask, options: shuffle(options), ...(show ? { text: show, sayFirst: show } : {}), ...(char ? { hanzi: char } : {}) };
  }
  if (pick.mode === 'catch') {
    const caught = readCatch(state, pick.itemId);
    return caught && { ...pick, input: 'options', ask: 'Listen to the whole sentence', english: caught.ask, options: caught.options, sayFirst: caught.line.hanzi, fast: catchIsFast(state), caught, progressId: CATCH_PROGRESS };
  }
  if (pick.mode === 'build') {
    const sentence = readSentence(pick.itemId);
    return sentence ? { ...pick, input: 'tiles', ask: 'Put the sentence together', text: sentence.english, sentence, progressId: SENTENCE_PROGRESS } : null;
  }
  if (pick.mode === 'learn') {
    const [id, n] = pick.itemId.split('/') as [string, string];
    const lesson = lessonOf(id);
    if (!lesson) return null;
    if (n === 'wait') return { ...pick, input: 'learn', ask: 'Almost there', lesson, card: waitCard(state, lesson) };
    const card = lesson.cards[Number(n)] ?? CARDS[n];
    return card ? { ...pick, input: 'learn', ask: lesson.title, lesson, card, ...(n === 'end' ? { chat: chatOf(state, lesson) } : {}) } : null;
  }
  if (pick.mode === 'place' || pick.mode === 'order' || pick.mode === 'sentence') {
    const line = lessonSentence(pick.itemId);
    if (!line) return null;
    const same = { ...base, text: line.english, sentence: line, line };
    if (pick.mode === 'sentence') return { ...same, ask: 'Say it out loud, then type it' };
    return pick.mode === 'place'
      ? { ...same, input: 'place', ask: 'Where does it go?', easy: true }
      : { ...same, input: 'tiles', ask: 'Put the sentence together', easy: true };
  }
  if (pick.mode === 'reply') {
    const [id, n] = pick.itemId.split('/') as [string, string];
    const lesson = lessonOf(id);
    if (!lesson) return null;
    const chat = chatOf(state, lesson);
    const line = chat.turns[Number(n)]!;
    return { ...pick, lesson, input: 'tiles', ask: line.english ? `Now ask: “${line.english}”` : 'Answer. Say something true', chat, line, sentence: line };
  }
  const w = find(state.words, pick.itemId);
  if (!w) return null;
  const begins = firstSounds(w);
  const typed = { ...base, word: w, clues: { meaning: showMeanings(w), begins } };
  switch (pick.mode) {
    // Only its place in the round counts, see quiz.ts.
    case 'lesson':
      return null;
    case 'new':
      return { ...pick, input: 'new', ask: 'New word', hanzi: w.hanzi, word: w, failed: !!state.progress[w.id] };
    case 'say':
      return { ...pick, input: 'say', ask: 'Say it out loud in Chinese', text: showMeanings(w), word: w };
    case 'gap': {
      const line = gapOf(w, exampleFor(state, w));
      return line && { ...pick, input: 'choice', ask: 'Which word is missing?', easy: true, ...line, choices: choicesFor(w, activeWords(state)), word: w };
    }
    case 'hear':
    case 'meaning': {
      // Tapped, not typed, because this asks for the Chinese and not for the English spelling.
      const tapped = { ...pick, input: 'options' as const, sayFirst: w.hanzi, options: choicesFor(w, activeWords(state)).map(showMeanings), word: w };
      return pick.mode === 'hear' ? { ...tapped, ask: 'What do you hear?', easy: true } : { ...tapped, ask: 'What does it mean?', hanzi: w.hanzi, ...(levelOf(state.progress[w.id]) === 'known' ? { hidden: w.pinyin } : { pinyin: w.pinyin }) };
    }
    case 'toPinyin':
      return { ...typed, ask: 'Type the pinyin', hanzi: w.hanzi };
    case 'fromEnglish':
      return { ...typed, ask: 'Type it in pinyin or characters', text: showMeanings(w), clues: { begins } };
    case 'listening':
      return { ...typed, ask: 'Type what you hear', sayFirst: w.hanzi };
  }
}

const TONE_NAMES = ['neutral tone', 'tone 1', 'tone 2', 'tone 3', 'tone 4'];
const toneName = (syllable: string) => TONE_NAMES[readPinyin(syllable).tones[0]?.tone ?? 0]!;
const plain = (syllable: string) => syllable.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC');

/** Explains the first syllable that is off. Not if most of them are, or if a whole other word stands there: then it is no slip, and the two lines below each other say more. */
function explain(r: PinyinResult): { message?: string; detail?: string } {
  const i = r.syllables.findIndex((s) => s.status !== 'ok');
  const s = r.syllables[i]!;
  const off = r.syllables.filter((x) => x.status === 'spelling').length;
  if (off > 1 && (off > r.syllables.length / 2 || editDistance(s.got, plain(s.want)) > plain(s.want).length / 2)) return {};
  const where = r.syllables.length > 1 ? `Syllable ${i + 1}` : 'It';
  if (r.verdict === 'tone') {
    if (s.status === 'missing-tone') return { message: `Type the tones too. ${where} is ${s.want}.`, detail: 'tone left out' };
    return { message: `${s.want} is ${toneName(s.want)}. You typed ${toneName(s.got)}.`, detail: `${s.want} typed as ${s.got}` };
  }
  const want = plain(s.want);
  // nu for nü is worth its own hint.
  const dots = s.got === want.replace(/ü/g, 'u') ? ' Type ü with the ü button, or as v.' : '';
  return s.got
    ? { message: `${where} is ${want}, not ${s.got}.${dots}`, detail: `${want} typed as ${s.got}` }
    : { message: `${s.want} is missing.`, detail: `${want} left out` };
}

const FORM_NOTES = {
  spoken: 'That is how it is said. The usual written form is below.',
  dictionary: 'That is right too. Below is how it is said.',
};

function gradePinyin(r: PinyinResult, skill: Skill, answer: Feedback['answer'], say: string): Feedback {
  if (r.verdict === 'correct') {
    const skills = { [skill]: true, ...(r.tonesTyped ? { tone: true } : {}) };
    return { outcome: 'correct', answer, say, skills, ...(r.form ? { message: FORM_NOTES[r.form] } : {}), ...(r.tonesTyped ? {} : { toneless: true }) };
  }
  const { detail, ...message } = explain(r);
  if (r.verdict === 'tone') {
    return { outcome: 'almost', ...message, syllables: r.syllables, answer, say, skills: { [skill]: true, tone: false }, mistake: { skill: 'tone', ...(detail ? { detail } : {}) } };
  }
  return { outcome: 'wrong', ...message, syllables: r.syllables, answer, say, skills: { [skill]: false }, mistake: { skill, ...(detail ? { detail } : {}) } };
}

const wrong = (skill: Skill, answer: Feedback['answer'], say: string, message?: string): Feedback => ({
  outcome: 'wrong',
  answer,
  say,
  skills: { [skill]: false },
  mistake: { skill },
  ...(message ? { message } : {}),
});

/** The right answers that a learner can read. If there are none, those with words of their list, and else the usual one. */
function answersFor(state: State, answers: Answer[]): Answer[] {
  const readable = answers.filter((a) => canRead(state, a.hanzi));
  const listed = readable.length ? readable : answers.filter((a) => isListed(state, a.hanzi));
  return listed.length ? listed : answers.slice(0, 1);
}

/** Grades characters or pinyin against several stored answers. A wrong one is compared with those that fit the learner. */
function gradeChinese(input: string, answers: Answer[], skill: Skill, state?: State): Feedback {
  const readable = state ? answersFor(state, answers) : [];
  if (hasHan(input)) {
    const typed = hanOnly(input);
    const match = answers.find((a) => hanOnly(a.hanzi) === typed);
    if (match) return { outcome: 'correct', answer: match, say: match.hanzi, skills: { [skill]: true } };
    const near = nearest(typed, answers, (a) => hanOnly(a.hanzi), readable);
    return { ...wrong(skill, near, near.hanzi), ...differences(input, near.hanzi) };
  }
  const letters = (text: string) => readPinyin(text).letters;
  const r = checkAnyPinyin(input, answers);
  if (r.verdict !== 'spelling') return gradePinyin(r, skill, answers[r.index]!, answers[r.index]!.hanzi);
  const near = nearest(letters(input), answers, (a) => letters(a.pinyin), readable);
  return gradePinyin(checkPinyin(input, near.pinyin, { hanzi: near.hanzi }), skill, near, near.hanzi);
}

/** The right answer that is nearest to what was typed, or the usual one if none of them is near. So 二十五日 is not marked down for not being 二十五号. */
function nearest(typed: string, answers: Answer[], plain: (a: Answer) => string, readable: Answer[] = []): Answer {
  const first = (list: Answer[]) => list.map((a): [Answer, number] => [a, editDistance(typed, plain(a))]).sort((a, b) => a[1] - b[1])[0]!;
  const [near, distance] = first(answers);
  // One with other words is only right for someone who nearly had it.
  if (readable.length && distance > plain(near).length / 4) return nearest(typed, readable, plain);
  return distance > plain(near).length / 2 ? answers[0]! : near;
}

/** Which characters of the right answer are missing, and which ones of what was typed are wrong or in the wrong place. Nothing if most of it is wrong. */
function differences(typed: string, want: string): Pick_<Feedback, 'missing' | 'extra'> {
  // What the rest of both texts have in common, in the same order: 100 points for a character, and one more if it comes right after another.
  // That keeps a mistake in one piece. In 二十五号十二月 it is 十二月 that is in the wrong place.
  const table = () => Array.from({ length: typed.length + 1 }, () => new Array<number>(want.length + 1).fill(0));
  const rest = table();
  const restAfter = table();
  const take = (i: number, j: number) => (typed[i] === want[j] ? 100 + restAfter[i + 1]![j + 1]! : -Infinity);
  const skip = (i: number, j: number) => Math.max(rest[i + 1]![j]!, rest[i]![j + 1]!);
  for (let i = typed.length - 1; i >= 0; i--) {
    for (let j = want.length - 1; j >= 0; j--) {
      rest[i]![j] = Math.max(take(i, j), skip(i, j));
      restAfter[i]![j] = Math.max(take(i, j) + 1, skip(i, j));
    }
  }
  const isWord = (c: string) => /[\p{L}\p{N}]/u.test(c);
  const missing = Array.from(want, isWord);
  const extra = Array.from(typed, isWord);
  for (let i = 0, j = 0, after = 0; i < typed.length && j < want.length; ) {
    const same = take(i, j) + after >= skip(i, j);
    if (same) extra[i++] = missing[j++] = false;
    else if (rest[i + 1]![j]! > rest[i]![j + 1]!) i++;
    else j++;
    after = same ? 1 : 0;
  }
  return missing.filter(Boolean).length > want.length / 2 ? {} : { missing, extra };
}

/** Grades a random number, time or date, which can be said in many ways. */
function gradeDrill(input: string, drill: Drill): Feedback {
  const usual = drill.answers[0]!;
  const han = hasHan(input);
  // 〇 is another way to write 零, as in 二〇二六年.
  const typed = han ? hanOnly(input).replace(/〇/g, '零') : readPinyin(input).letters;
  const plain = (a: Answer) => (han ? a.hanzi : readPinyin(a.pinyin).letters);

  const same = [...drill.answers, ...drill.also].filter((a) => plain(a) === typed);
  if (same.length) {
    const graded = gradeChinese(han ? typed : input, same, 'grammar');
    const loose = graded.outcome === 'correct' && drill.also.some((a) => a.hanzi === graded.answer.hanzi);
    return loose ? { ...graded, answer: usual, say: usual.hanzi, message: 'That is right too. The usual way is below.' } : graded;
  }

  const model = nearest(typed, drill.answers, plain);
  const digits = /\d/.test(input) && (han || !typed);
  const { message: spelling, ...graded } = han
    ? wrong('grammar', model, model.hanzi)
    : gradePinyin(checkPinyin(input, model.pinyin, { hanzi: model.hanzi }), 'grammar', model, model.hanzi);
  // What a wrong number means shows the mistake better than the spelling does.
  const number = drill.number === undefined || digits ? null : readNumber(input);
  const message = digits
    ? 'Write it in characters or pinyin, without digits.'
    : number === null ? spelling : number === drill.number ? 'The amount is right, but it is said a little differently.' : undefined;
  return {
    ...graded,
    ...(message ? { message } : {}),
    ...(number !== null && number !== drill.number ? { amount: number.toLocaleString('en-US') } : {}),
    ...(han ? differences(input.replace(/〇/g, '零'), model.hanzi) : {}),
    why: drill.why,
  };
}

/** What to do first, if the digits are not a whole answer yet. Nothing is graded then. */
export const unfinished = (q: Question, input: string): string | null =>
  q.mode === 'numberEar' && input !== '?' && !judgeByEar(q.itemId, input) ? earStep(q.itemId, input).hint : null;

/** A number that was heard. It is right or wrong, never almost. */
function gradeByEar(input: string, itemId: string): Feedback {
  const drill = readDrill(itemId)!;
  const answer = { ...drill.answers[0]!, english: drill.text };
  const say = spoken(drill);
  const result = judgeByEar(itemId, input);
  if (result?.right) return { outcome: 'correct', answer, say, skills: { listening: true } };
  const typed = result?.typed;
  return {
    ...wrong('listening', answer, say),
    ...(typed ? { yours: { ...typed.answers[0]!, say: spoken(typed) }, ...differences(typed.answers[0]!.hanzi, answer.hanzi) } : {}),
    mistake: { skill: 'listening', detail: `${drill.text} heard as ${input.trim()}` },
    why: drill.why,
  };
}

/** 面条儿 is also written 面条. After a single character, as in 哪儿, the 儿 makes a different word. */
const withoutEr = ({ hanzi, pinyin }: Word): Answer[] =>
  /..儿$/u.test(hanzi) && splitPinyin(pinyin, hanzi).syllables.at(-1)?.letters === 'r'
    ? [{ hanzi: hanzi.slice(0, -1), pinyin: pinyin.slice(0, -1) }]
    : [];

/**
 * Another word with the same meaning also fits an English prompt, such as 多少 for 几. That is no mistake, but it does not
 * show that the word asked for is known, so there is no answer yet.
 */
export function alsoFits(state: State, q: Question, input: string): Word | undefined {
  const { word } = q;
  if (q.mode !== 'fromEnglish' || !word) return undefined;
  const says = ({ hanzi, pinyin }: Answer) => (hasHan(input) ? hanOnly(input) === hanOnly(hanzi) : checkPinyin(input, pinyin, { hanzi }).verdict === 'correct');
  return grade(state, q, input).outcome === 'wrong' ? state.words.find((o) => o.id !== word.id && shareMeaning(o, word) && says(o)) : undefined;
}

function gradeWord(state: State, q: Question, w: Word, input: string): Feedback {
  const answer = { hanzi: w.hanzi, pinyin: w.pinyin, english: showMeanings(w) };
  if (q.mode === 'meaning' || q.mode === 'hear') {
    if (input === showMeanings(w)) return { outcome: 'correct', answer, say: w.hanzi, skills: { meaning: true } };
    const other = state.words.find((o) => showMeanings(o) === input);
    return wrong('meaning', answer, w.hanzi, other && `“${input}” is ${other.hanzi} ${other.pinyin}.`);
  }

  const skill: Skill = q.mode === 'listening' ? 'listening' : 'spelling';
  const short = q.mode === 'toPinyin' ? [] : withoutEr(w);
  if (hasHan(input)) {
    if (q.mode === 'toPinyin') return wrong(skill, answer, w.hanzi, 'Those are characters. This one asks for the pinyin.');
    const typed = hanOnly(input);
    // By ear alone, 他 and 她 are the same word.
    const soundsSame =
      q.mode === 'listening' && state.words.some((o) => hanOnly(o.hanzi) === typed && pinyinKey(o.pinyin, o.hanzi) === pinyinKey(w.pinyin, w.hanzi));
    if (typed === hanOnly(w.hanzi) || soundsSame || short.some((a) => a.hanzi === typed)) return { outcome: 'correct', answer, say: w.hanzi, skills: { [skill]: true } };
  }

  const spellings = [...[w.pinyin, ...w.altPinyin].map((pinyin) => ({ pinyin, hanzi: w.hanzi })), ...short];
  const r = checkAnyPinyin(input, spellings);
  if (r.verdict === 'correct' && !r.tonesTyped && q.mode === 'listening' && splitPinyin(w.pinyin, w.hanzi).syllables.some((s) => s.tone)) {
    // By ear, the tone is half of the word.
    return {
      outcome: 'almost',
      message: 'The letters are right. Type the tone too.',
      answer,
      say: w.hanzi,
      skills: { listening: true },
      mistake: { skill: 'tone', detail: 'tone left out' },
    };
  }
  if (r.verdict === 'spelling') {
    const others = state.words.filter((o) => o.id !== w.id);
    if (hasHan(input)) {
      const other = others.find((o) => hanOnly(o.hanzi) === hanOnly(input));
      return { ...wrong(skill, answer, w.hanzi), ...differences(input, w.hanzi), ...(other ? { other } : {}) };
    }
    if (matchEnglish(input, w.meanings)) {
      return wrong(skill, answer, w.hanzi, `“${input.trim()}” is the English. The pinyin is ${w.pinyin}.`);
    }
    const mixedUp = others.find((o) => checkPinyin(input, o.pinyin, { hanzi: o.hanzi }).verdict === 'correct');
    if (mixedUp) {
      const graded = gradePinyin(r, skill, answer, w.hanzi);
      return { ...graded, message: `${graded.message ?? ''} You typed ${mixedUp.hanzi} ${mixedUp.pinyin}, ${showMeanings(mixedUp)}.`.trim(), other: mixedUp };
    }
  }
  return gradePinyin(r, skill, answer, w.hanzi);
}

/** A sentence of a lesson that was typed. It may have words that the lesson does not show. */
function gradeTyped(input: string, { typed, orders, english, why }: LessonSentence): Feedback {
  const graded = gradeChinese(input, typed, 'grammar');
  const answer = { ...graded.answer, english };
  if (graded.outcome === 'wrong') return { ...graded, answer, why, canOverrule: true };
  const shown = orders.some((o) => o.hanzi === answer.hanzi);
  if (shown || graded.message) return { ...graded, answer };
  return { ...graded, answer: { ...orders[0]!, english }, say: orders[0]!.hanzi, message: 'That is right too. The usual way is below.' };
}

/** The tiles in the order they were tapped, against every right order. */
export function gradeSentence(input: string, { english, orders, accepted, why }: Sentence): Feedback {
  // An answer with the right words is put right with the same ones.
  const characters = (text: string) => [...hanOnly(text)].sort().join('');
  const same = orders.filter((o) => characters(o.hanzi) === characters(input));
  const near = nearest(input, same.length ? same : orders, (a) => hanOnly(a.hanzi));
  if (accepted.has(input)) {
    const shown = hanOnly(near.hanzi) === input ? near : { hanzi: input };
    return { outcome: 'correct', answer: { ...shown, english }, say: shown.hanzi, skills: { grammar: true } };
  }
  return {
    ...wrong('grammar', { ...near, english }, near.hanzi, same.length ? 'The right words, in another order.' : undefined),
    ...differences(input, near.hanzi),
    why,
  };
}

/** One of four tones, tapped after hearing it. */
function gradeTone(input: string, { hanzi, choices, tone }: Tones): Feedback {
  const pinyin = choices[tone - 1]!;
  const answer = { hanzi, pinyin };
  if (input === pinyin) return { outcome: 'correct', answer, say: hanzi, skills: { tone: true } };
  const graded = wrong('tone', answer, hanzi, `You tapped tone ${choices.indexOf(input) + 1}. This is tone ${tone}.`);
  return { ...graded, mistake: { skill: 'tone', detail: `${pinyin} heard as ${input}` } };
}

/** One of two syllables that are easy to mix up. Both are said after a mistake. */
function gradeMixup(input: string, itemId: string): Feedback {
  const names = itemId.split('/') as [string, string];
  const [pinyin, other] = names.map(markName) as [string, string];
  const answer = { pinyin };
  if (input === pinyin) return { outcome: 'correct', answer, say: pinyin, skills: { listening: true } };
  return { ...wrong('listening', answer, pinyin), compare: `${pinyin}, ${other}`, yours: { hanzi: '', pinyin: other, say: other }, why: difference(...names) };
}

/** A question of a sound lesson, or one of its pairs. A pair that was mixed up comes back in Weak words. */
function gradeSound(input: string, itemId: string): Feedback {
  const { lesson, ask, pair } = readSound(itemId)!;
  if (pair) {
    const graded = gradeMixup(input, pair.join('/'));
    if (graded.outcome === 'correct') return graded;
    return { ...graded, why: tipFor(lesson, pair), mistake: { skill: 'listening', detail: `${markName(pair[0])} heard as ${markName(pair[1])}` } };
  }
  const { show, char, say, options, why } = ask!;
  const right = options[0]!;
  const spoken = say ?? show!;
  // If its pinyin was the answer, it is there already.
  const answer = { ...(char ? { hanzi: char, pinyin: spoken } : show ? { pinyin: show } : {}), ...(char && right === spoken ? {} : { english: right }) };
  if (input === right) return { outcome: 'correct', answer, say: spoken, skills: { listening: true }, why };
  return { ...wrong('listening', answer, spoken), why };
}

/** One thing in a whole sentence. The sentence is the answer, to read along when it is said again. */
function gradeCatch(input: string, { line, right }: Catch): Feedback {
  if (input === right) return { outcome: 'correct', answer: line, say: line.hanzi, skills: { listening: true } };
  return { ...wrong('listening', line, line.hanzi, `You chose “${input}”. It is “${right}”.`) };
}

export function grade(state: State, q: Question, input: string): Feedback {
  switch (q.mode) {
    case 'build':
    case 'place':
    case 'order':
    case 'reply':
      return gradeSentence(input, q.sentence!);
    case 'sentence':
      return gradeTyped(input, q.line!);
    case 'tones':
      return gradeTone(input, readTones(q.itemId));
    case 'mixup':
      return gradeMixup(input, q.itemId);
    case 'sound':
    case 'soundPair':
      return gradeSound(input, q.itemId);
    case 'catch':
      return gradeCatch(input, q.caught!);
    case 'blank': {
      const g = find(grammar, q.itemId)!;
      const right = g.answers.includes(input);
      const best = g.choices.find((c) => c.hanzi === (right ? input : g.answers[0]))!;
      const whole = (word: string) => g.sentence.replace('＿', word);
      const answer = { hanzi: whole(best.hanzi), pinyin: g.pinyin.replace('＿', best.pinyin), english: g.english };
      const graded: Feedback = right
        ? { outcome: 'correct', answer, say: answer.hanzi, skills: { grammar: true } }
        : { ...wrong('grammar', answer, answer.hanzi), yours: { hanzi: whole(input) }, ...differences(whole(input), answer.hanzi) };
      return { ...graded, why: g.why };
    }
    case 'gap': {
      const w = q.word!;
      const line = exampleFor(state, w)!;
      const theirs = q.hanzi!.replace('＿', input);
      return input === w.hanzi
        ? { outcome: 'correct', answer: line, say: line.hanzi, skills: { meaning: true } }
        : { ...wrong('meaning', line, line.hanzi), yours: { hanzi: theirs }, ...differences(theirs, line.hanzi) };
    }
    case 'drill': {
      const drill = readDrill(q.itemId)!;
      const graded = gradeDrill(input, drill);
      return drill.voice ? { ...graded, say: drill.voice } : graded;
    }
    case 'numberEar':
      return gradeByEar(input, q.itemId);
    case 'translation': {
      const t = find(translations, q.itemId)!;
      const graded = gradeChinese(input, t.answers, 'grammar', state);
      return graded.outcome === 'wrong' ? { ...graded, canOverrule: true } : graded;
    }
    case 'sandhi': {
      const s = find(sandhi, q.itemId)!;
      const answer = { hanzi: s.hanzi, pinyin: s.spoken[0]!, english: s.english };
      if (hasHan(input)) return { ...wrong('tone', answer, s.hanzi, 'Type the pinyin with tones for this one.'), why: s.why };
      const r = checkAnyPinyin(input, s.spoken.map((pinyin) => ({ pinyin })), true);
      const written = checkPinyin(input, s.written, { exactTones: true }).verdict === 'correct';
      const graded = gradePinyin(r, 'spelling', answer, s.hanzi);
      // Here the tone is the whole question, so a wrong tone is wrong.
      if (graded.outcome === 'almost') graded.outcome = 'wrong';
      if (written) graded.message = `${s.written} is how it is written. The tone changes when you say it.`;
      return { ...graded, why: s.why };
    }
    default: {
      const w = find(state.words, q.itemId);
      if (!w) throw new Error(`No word ${q.itemId}`);
      return gradeWord(state, q, w, input);
    }
  }
}

/** What the voice says in a question, before or after the answer. */
export function saidIn(state: State, pick: Pick): string[] {
  const lesson = saidInLesson(state, pick);
  if (lesson.length) return lesson;
  if (pick.mode === 'sound' || pick.mode === 'soundPair') return saidInSound(pick.itemId);
  if (pick.mode === 'mixup') return pick.itemId.split('/').map(markName);
  const q = makeQuestion(state, pick);
  return q && q.input !== 'learn' ? [q.sayFirst ?? grade(state, q, '?').say] : [];
}

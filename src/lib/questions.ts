import { grammar, numbers, sandhi, translations } from './content';
import { matchEnglish } from './english';
import { checkAnyPinyin, checkPinyin, hanOnly, hasHan, pinyinKey, readPinyin, type PinyinResult, type SyllableCheck } from './pinyin';
import { shuffle, type Outcome, type Pick, type SkillResults } from './scheduler';
import type { Answer, Mode, Mistake, Skill, State, Word } from './types';
import { shareMeaning, showMeanings } from './words';

export const MODE_NAMES: Record<Mode, string> = {
  meaning: 'Meaning',
  toPinyin: 'Character to pinyin',
  fromEnglish: 'English to Chinese',
  blank: 'Fill in the blank',
  number: 'Numbers',
  translation: 'Translation',
  sandhi: 'Tone changes',
  listening: 'Listening',
};

export interface Question extends Pick {
  ask: string;
  /** Large Chinese text. */
  hanzi?: string;
  pinyin?: string;
  /** Large text that is not Chinese. */
  text?: string;
  english?: string;
  choices?: Answer[];
  /** English answers use the normal keyboard. The rest get the tone buttons. */
  input: 'english' | 'chinese' | 'choice';
  /** Said by the speaker button before answering. Only set when it does not give the answer away. */
  sayFirst?: string;
}

export interface Feedback {
  outcome: Outcome;
  /** One line on what went wrong, or a small note on a right answer. */
  message?: string;
  /** Shown when some syllables were wrong. */
  syllables?: SyllableCheck[];
  answer: { hanzi?: string; pinyin?: string; english?: string };
  why?: string;
  say: string;
  skills: SkillResults;
  mistake?: Pick_<Mistake, 'skill' | 'detail'>;
  /** Free text is hard to judge, so the learner can overrule these. */
  canOverrule?: boolean;
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

const find = <T extends { id: string }>(items: T[], id: string): T | undefined => items.find((x) => x.id === id);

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
    case 'number': {
      const n = find(numbers, pick.itemId);
      return n ? { ...base, ask: 'Write this number in pinyin or characters', text: n.value.toLocaleString('en-US') } : null;
    }
    case 'translation': {
      const t = find(translations, pick.itemId);
      return t ? { ...base, ask: 'Translate into pinyin or characters', text: t.english } : null;
    }
    case 'sandhi': {
      const s = find(sandhi, pick.itemId);
      return s
        ? { ...base, ask: 'How is it actually said? Type the tones too', hanzi: s.hanzi, pinyin: s.written, english: s.english }
        : null;
    }
  }
  const w = find(state.words, pick.itemId);
  if (!w) return null;
  switch (pick.mode) {
    case 'meaning':
      return { ...pick, input: 'english', ask: 'What does it mean in English?', hanzi: w.hanzi, pinyin: w.pinyin, sayFirst: w.hanzi };
    case 'toPinyin':
      return { ...base, ask: 'Type the pinyin', hanzi: w.hanzi };
    case 'fromEnglish':
      return { ...base, ask: 'Type it in pinyin or characters', text: showMeanings(w) };
    case 'listening':
      return { ...base, ask: 'Type what you hear', sayFirst: w.hanzi };
  }
}

const TONE_NAMES = ['neutral tone', 'tone 1', 'tone 2', 'tone 3', 'tone 4'];
const toneName = (syllable: string) => TONE_NAMES[readPinyin(syllable).tones[0]?.tone ?? 0]!;
const plain = (syllable: string) => syllable.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC');

/** Explains the first syllable that is off. */
function explain(r: PinyinResult): { message: string; detail?: string } {
  if (r.verdict === 'spelling' && r.syllables.length > 1 && r.syllables.every((s) => s.status === 'spelling')) {
    return { message: 'That is quite different from the answer.' };
  }
  const i = r.syllables.findIndex((s) => s.status !== 'ok');
  const s = r.syllables[i]!;
  const where = r.syllables.length > 1 ? `syllable ${i + 1}` : 'it';
  if (r.verdict === 'tone') {
    if (s.status === 'missing-tone') return { message: `Type the tones too: ${where} is ${s.want}.`, detail: 'tone left out' };
    return {
      message: `Right spelling, wrong tone: ${s.want} is ${toneName(s.want)}, you typed ${toneName(s.got)}.`,
      detail: `${s.want} typed as ${s.got}`,
    };
  }
  const want = plain(s.want);
  // nu for nü is worth its own hint.
  const dots = s.got === want.replace(/ü/g, 'u') ? ' Type ü with the ü button, or as v.' : '';
  return s.got
    ? { message: `Wrong spelling: ${where} is ${want}, not ${s.got}.${dots}`, detail: `${want} typed as ${s.got}` }
    : { message: `Wrong spelling: ${s.want} is missing.`, detail: `${want} left out` };
}

function gradePinyin(r: PinyinResult, skill: Skill, answer: Feedback['answer'], say: string): Feedback {
  if (r.verdict === 'correct') {
    const message = r.spokenForm
      ? 'That is how it is said. The usual written form is below.'
      : r.tonesTyped
        ? undefined
        : 'No tones typed, so check them below.';
    const skills = { [skill]: true, ...(r.tonesTyped ? { tone: true } : {}) };
    return { outcome: 'correct', answer, say, skills, ...(message ? { message } : {}) };
  }
  const { message, detail } = explain(r);
  if (r.verdict === 'tone') {
    return { outcome: 'almost', message, syllables: r.syllables, answer, say, skills: { [skill]: true, tone: false }, mistake: { skill: 'tone', ...(detail ? { detail } : {}) } };
  }
  return { outcome: 'wrong', message, syllables: r.syllables, answer, say, skills: { [skill]: false }, mistake: { skill, ...(detail ? { detail } : {}) } };
}

const wrong = (skill: Skill, answer: Feedback['answer'], say: string, message?: string): Feedback => ({
  outcome: 'wrong',
  answer,
  say,
  skills: { [skill]: false },
  mistake: { skill },
  ...(message ? { message } : {}),
});

/** Grades characters or pinyin against several stored answers. */
function gradeChinese(input: string, answers: Answer[], skill: Skill): Feedback {
  const first = answers[0]!;
  if (hasHan(input)) {
    const typed = hanOnly(input);
    const match = answers.find((a) => hanOnly(a.hanzi) === typed);
    if (match) return { outcome: 'correct', answer: match, say: match.hanzi, skills: { [skill]: true } };
    return wrong(skill, first, first.hanzi);
  }
  const r = checkAnyPinyin(input, answers);
  // A far-off answer is compared with the main one, not with whichever variant happens to be nearest.
  const answer = r.verdict === 'spelling' ? first : answers[r.index]!;
  const shown = r.verdict === 'spelling' ? checkPinyin(input, first.pinyin, { hanzi: first.hanzi }) : r;
  return gradePinyin(shown, skill, answer, answer.hanzi);
}

function gradeWord(state: State, q: Question, w: Word, input: string): Feedback {
  const answer = { hanzi: w.hanzi, pinyin: w.pinyin, english: showMeanings(w) };
  if (q.mode === 'meaning') {
    if (matchEnglish(input, w.meanings)) return { outcome: 'correct', answer, say: w.hanzi, skills: { meaning: true } };
    return { ...wrong('meaning', answer, w.hanzi), canOverrule: true };
  }

  const skill: Skill = q.mode === 'listening' ? 'listening' : 'spelling';
  if (hasHan(input)) {
    if (q.mode === 'toPinyin') return wrong(skill, answer, w.hanzi, 'Those are characters. This one asks for the pinyin.');
    const typed = hanOnly(input);
    // By ear alone, 他 and 她 are the same word.
    const soundsSame =
      q.mode === 'listening' && state.words.some((o) => hanOnly(o.hanzi) === typed && pinyinKey(o.pinyin, o.hanzi) === pinyinKey(w.pinyin, w.hanzi));
    if (typed === hanOnly(w.hanzi) || soundsSame) return { outcome: 'correct', answer, say: w.hanzi, skills: { [skill]: true } };
  }

  const spellings = [w.pinyin, ...w.altPinyin].map((pinyin) => ({ pinyin, hanzi: w.hanzi }));
  const r = checkAnyPinyin(input, spellings);
  if (r.verdict === 'spelling') {
    const others = state.words.filter((o) => o.id !== w.id);
    // Another word with the same meaning is also a right answer to an English prompt.
    const twin =
      q.mode === 'fromEnglish' &&
      others.find(
        (o) =>
          shareMeaning(o, w) &&
          (hasHan(input) ? hanOnly(input) === o.hanzi : checkPinyin(input, o.pinyin, { hanzi: o.hanzi }).verdict === 'correct'),
      );
    if (twin) {
      return {
        outcome: 'correct',
        answer,
        say: w.hanzi,
        skills: {},
        message: `${twin.hanzi} ${twin.pinyin} also fits. The word asked for is below.`,
      };
    }
    if (hasHan(input)) return wrong(skill, answer, w.hanzi);
    if (matchEnglish(input, w.meanings)) {
      return wrong(skill, answer, w.hanzi, `“${input.trim()}” is the English. The pinyin is ${w.pinyin}.`);
    }
    const mixedUp = others.find((o) => checkPinyin(input, o.pinyin, { hanzi: o.hanzi }).verdict === 'correct');
    if (mixedUp) {
      const graded = gradePinyin(r, skill, answer, w.hanzi);
      return { ...graded, message: `${graded.message} You typed ${mixedUp.hanzi} ${mixedUp.pinyin}, ${showMeanings(mixedUp)}.` };
    }
  }
  return gradePinyin(r, skill, answer, w.hanzi);
}

export function grade(state: State, q: Question, input: string): Feedback {
  switch (q.mode) {
    case 'blank': {
      const g = find(grammar, q.itemId)!;
      const right = g.answers.includes(input);
      const best = g.choices.find((c) => c.hanzi === (right ? input : g.answers[0]))!;
      const answer = {
        hanzi: g.sentence.replace('＿', best.hanzi),
        pinyin: g.pinyin.replace('＿', best.pinyin),
        english: g.english,
      };
      const graded: Feedback = right
        ? { outcome: 'correct', answer, say: answer.hanzi, skills: { grammar: true } }
        : wrong('grammar', answer, answer.hanzi, `Wrong: use ${g.answers.join(' or ')}, not ${input}.`);
      return { ...graded, why: g.why };
    }
    case 'number': {
      const n = find(numbers, q.itemId)!;
      return { ...gradeChinese(input, n.answers, 'grammar'), why: n.why };
    }
    case 'translation': {
      const t = find(translations, q.itemId)!;
      const graded = gradeChinese(input, t.answers, 'grammar');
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

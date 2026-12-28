export interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  /** Other pinyin that also counts as correct. */
  altPinyin: string[];
  meanings: string[];
  lessonIds: string[];
  createdAt: string;
  /** It can wait, so nothing asks for it. Its progress stays. */
  later?: boolean;
  /** It was looked up in a sentence before it was taught, so it comes first. */
  wanted?: boolean;
}

export interface Lesson {
  id: string;
  name: string;
  createdAt: string;
}

export type Skill = 'meaning' | 'spelling' | 'tone' | 'listening' | 'grammar';
export type Mode =
  | 'meaning'
  | 'toPinyin'
  | 'fromEnglish'
  | 'blank'
  | 'drill'
  /** Hear a number, time or date, and type it in digits. */
  | 'numberEar'
  | 'translation'
  | 'sandhi'
  | 'listening'
  /** A new word: a quick check, then a card that teaches it. */
  | 'new'
  /** Hear a new word and tap what it means. */
  | 'hear'
  /** Tap the new word that is missing in its example sentence. */
  | 'gap'
  /** Say a new word from its English, then see and hear it. */
  | 'say'
  /** Hear one syllable and tap its tone. */
  | 'tones'
  /** Hear one of two syllables that the learner mixes up, and tap which one it is. */
  | 'mixup'
  /** A card or a question of a sound lesson. */
  | 'sound'
  /** Hear one of two syllables of a sound lesson, and tap which one it is. */
  | 'soundPair'
  /** Hear a whole sentence and catch one thing in it. */
  | 'catch'
  /** Put a sentence together from tiles. */
  | 'build'
  /** A card of a sentence lesson. */
  | 'learn'
  /** Tap the place of a word in a sentence. */
  | 'place'
  /** Put a sentence of a lesson together from tiles. */
  | 'order'
  /** Say a sentence of a lesson from its English, then type it. */
  | 'sentence'
  /** Answer a question in a small conversation, or ask one back. */
  | 'reply'
  /** Not a question. The lesson comes in its place, if the words before it went well. */
  | 'lesson';

export interface Mistake {
  date: string;
  mode: Mode;
  skill: Skill;
  typed: string;
  /** For a spelling or tone mistake, the syllable that was missed, such as "sheng typed as shang". */
  detail?: string;
}

export interface Progress {
  box: number;
  dueDate: string;
  lastSeen: string;
  /** Days on which it was right, with no mistake since. A tone slip starts it again. */
  run?: number;
  /** The last ten answers, right or not. Only for the random numbers, times and dates, which share one record per kind. */
  recent?: boolean[];
  /** Typed right from English at least once, and not just after the answer was shown. */
  recalled?: boolean;
  /** The last day it was written from English without help, or asked in the weekly check. */
  checked?: string;
  /** The last day it was on a flashcard of the words that are not known for sure. */
  card?: string;
  skills: Partial<Record<Skill, { right: number; wrong: number }>>;
  recentMistakes: Mistake[];
}

export interface Answer {
  hanzi: string;
  pinyin: string;
}

export interface GrammarItem {
  id: string;
  topic: string;
  /** ＿ marks the blank, in the sentence and in the pinyin. */
  sentence: string;
  pinyin: string;
  english: string;
  choices: Answer[];
  answers: string[];
  why: string;
  /** Asked more often in the week of this lesson. */
  lesson?: number;
}

export interface TranslationItem {
  id: string;
  english: string;
  answers: Answer[];
  lesson?: number;
}

export interface SandhiItem {
  id: string;
  hanzi: string;
  english: string;
  written: string;
  spoken: string[];
  why: string;
}

/** One finished piece of a day. The goals on the Today screen are made of these. */
export type Part =
  | 'check'
  | 'known'
  | 'weekly'
  | 'session'
  | 'weak'
  | 'homework'
  | 'listening'
  | 'recall'
  | 'dialogue'
  | 'numbers'
  | 'talk'
  | 'write'
  | 'paper'
  | 'record'
  | 'lesson'
  | 'review'
  /** Flashcards with new words, whenever there is time. */
  | 'cards'
  | 'study'
  /** Rounds from the weak points, as many as they like. */
  | 'free'
  | 'extra';

/** The last time a word was written by hand and checked on a photo, and how often in a row it could be read. */
export interface Written {
  day: string;
  run: number;
}

/** The rounds of the conversation step. */
export type Round = 'words' | 'help' | 'ear' | 'alone';

export interface Day {
  answered: number;
  correct: number;
  /** How often each part was finished. */
  done?: Partial<Record<Part, number>>;
  /** Minutes of all finished parts. Missing only in data from before the plan. */
  minutes?: number;
  /** Seconds of real practice in the app. Missing before the app measured them. */
  time?: number;
  /** Seconds of listening without the hands. */
  heard?: number;
  /** Some of the time is an estimate, because the day began before the app measured it. */
  rough?: boolean;
  /** New words taught. */
  taught?: number;
  /** Words asked in the weekly check. */
  weekly?: number;
  /** How many words were known for sure after the last step of the day. */
  known?: number;
  /** A missed day that an emergency day covers, so that the streak goes on. */
  saved?: boolean;
  /** The conversation of the day, the rounds of it that are done, and the one that was begun. */
  conversation?: { id: string; done: Round[]; now?: Round };
  /** Steps that were put off, in the order they come back in. */
  later?: Part[];
  /** Those that were put off since the last finished one. Once these are all that is left, the day waits. */
  waiting?: Part[];
  /** There is no paper at hand, so words are written with the finger on the screen. */
  noPaper?: boolean;
  /** How often each thing was done on top of the day. */
  more?: Partial<Record<Part, number>>;
}

/** Where the learner is in the plan. Missing until the app with the plan is opened for the first time. */
export interface PlanRecord {
  /** The first day of the month on trial. The days before it are a warm-up. */
  start: string;
  /** Which month this is, from 1. */
  month: number;
  /** Position in units.json. */
  unit: number;
  /** The Monday this unit began. */
  since: string;
  /** This unit goes on for another week. */
  again?: boolean;
  /** Minutes on a normal day: 60, 30 or 15. The last one is a day with only words. */
  minutes: number;
  /** Days with a tutor lesson. 1 is Monday. */
  lessonDays: number[];
  /** There are enough words for conversations and for recordings of yourself. */
  speaks?: boolean;
  /** How many words that takes, if it was changed in Settings. */
  speakFrom?: number;
  /** How the last talk of a unit went: 1 for many stops, 2 for a few, 3 for none. */
  talks: Record<string, number>;
  /** Key words for a talk, by unit. */
  notes: Record<string, string>;
  /** Sentences the learner wrote, newest last. */
  sentences: { day: string; text: string }[];
  /** Milestones that were already celebrated. */
  reached: string[];
  /** By homework, the day on which each of its parts was finished. */
  homework?: Record<string, string[]>;
  /** The parts that belong to those days. Missing if they were done in the usual order. */
  homeworkParts?: Record<string, string[]>;
  /** By word, how writing it by hand went. */
  written?: Record<string, Written>;
  /** By sentence lesson, the day on which it was finished. */
  lessons?: Record<string, string>;
  /** By sound lesson, its last day, how often it was tried, and if it went well enough to go on. */
  sounds?: Record<string, { day: string; tries: number; done?: boolean }>;
  /** By the Sunday it belongs to: how many words a weekly check asked, and how many of them went back to practice. */
  checks?: Record<string, { asked: number; back: number; done?: boolean }>;
  /** By conversation, its last day, and for each question 1 once it was answered with help and 2 once by ear. */
  conversations?: Record<string, { day: string; turns: number[] }>;
}

export interface State {
  version: 1;
  words: Word[];
  lessons: Lesson[];
  /** By word id, by exercise id, or by kind for the random numbers, times and dates. */
  progress: Record<string, Progress>;
  /** Answers given per day, by YYYY-MM-DD. */
  days: Record<string, Day>;
  /** Starter words already added once, so deleted ones stay deleted. */
  seeded: string[];
  lastExport: string | null;
  /** Numbers, times and dates are answered with the normal keyboard, not the character keys. Unset until it is chosen. */
  keyboard?: boolean;
  /** How fast characters are written on the screen: 0.5 is slow and 2 is fast. Missing until it is changed. */
  writing?: number;
  /** How fast the voice talks in listening exercises: 0.75 is slow. Missing until it is changed. */
  voice?: number;
  /** Write by hand was done with the finger on the screen the last time. */
  finger?: boolean;
  /** How often a word is said in Just listen. Missing until it is changed. */
  repeat?: number;
  /** The words of the last rounds of free practice, so that the next ones bring others. */
  free?: string[];
  /** The time of the daily reminder in the iPhone app, such as 19:00, or "off". Missing until it is changed. */
  reminder?: string;
  plan?: PlanRecord;
}

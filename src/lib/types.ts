export interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  /** Other pinyin that also counts as correct. */
  altPinyin: string[];
  meanings: string[];
  lessonIds: string[];
  createdAt: string;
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
  | 'translation'
  | 'sandhi'
  | 'listening';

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
  /** Right answers in a row. A tone slip starts it again. */
  run?: number;
  /** The last ten answers, right or not. Only for the random numbers, times and dates, which share one record per kind. */
  recent?: boolean[];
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
}

export interface TranslationItem {
  id: string;
  english: string;
  answers: Answer[];
}

export interface SandhiItem {
  id: string;
  hanzi: string;
  english: string;
  written: string;
  spoken: string[];
  why: string;
}

export interface State {
  version: 1;
  words: Word[];
  lessons: Lesson[];
  /** By word id, by exercise id, or by kind for the random numbers, times and dates. */
  progress: Record<string, Progress>;
  /** Answers given per day, by YYYY-MM-DD. */
  days: Record<string, { answered: number; correct: number }>;
  /** Starter words already added once, so deleted ones stay deleted. */
  seeded: string[];
  lastExport: string | null;
  /** Numbers, times and dates are answered with the normal keyboard, not the character keys. Unset until it is chosen. */
  keyboard?: boolean;
}

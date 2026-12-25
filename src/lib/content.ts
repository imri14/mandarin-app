import grammarJson from '../data/grammar.json';
import sandhiJson from '../data/sandhi.json';
import translationsJson from '../data/translations.json';
import vocabJson from '../data/vocab.json';
import type { GrammarItem, SandhiItem, TranslationItem } from './types';

export const starterLessons: { lesson: string; words: { hanzi: string; pinyin: string; english: string; later?: boolean }[] }[] = vocabJson;
export const grammar: GrammarItem[] = grammarJson;
export const sandhi: SandhiItem[] = sandhiJson;
export const translations: TranslationItem[] = translationsJson;

import grammarJson from '../data/grammar.json';
import numbersJson from '../data/numbers.json';
import sandhiJson from '../data/sandhi.json';
import translationsJson from '../data/translations.json';
import vocabJson from '../data/vocab.json';
import type { GrammarItem, NumberItem, SandhiItem, TranslationItem } from './types';

export const starterLessons: { lesson: string; words: { hanzi: string; pinyin: string; english: string }[] }[] = vocabJson;
export const grammar: GrammarItem[] = grammarJson;
export const numbers: NumberItem[] = numbersJson;
export const sandhi: SandhiItem[] = sandhiJson;
export const translations: TranslationItem[] = translationsJson;

import { hanOnly, hasHan, numbersToMarks, readPinyin, splitPinyin } from './pinyin';

export interface ParsedWord {
  line: number;
  hanzi: string;
  pinyin: string;
  english: string;
  /** Worth a look, but it can still be saved. */
  warning?: string;
}

export interface ParseProblem {
  line: number;
  text: string;
  reason: string;
}

/** Reads one `字 pinyin,English` line, split at the last comma. */
export function parseLine(text: string, line = 1): ParsedWord | ParseProblem {
  const fail = (reason: string): ParseProblem => ({ line, text, reason });
  const trimmed = text.trim();
  const comma = Math.max(trimmed.lastIndexOf(','), trimmed.lastIndexOf('，'));
  if (comma < 0) return fail('No comma. Write it as 字 pinyin,English');

  const left = trimmed.slice(0, comma).trim();
  const english = trimmed.slice(comma + 1).trim();
  if (!hasHan(left)) return fail('No Chinese characters before the comma');

  const parts = /^([\p{Script=Han}。？！?!…·]+)\s*(.*)$/u.exec(left);
  if (!parts) return fail('The line should start with the Chinese characters');
  const hanzi = parts[1]!;
  const rest = parts[2]!.trim();

  if (!rest) return fail('The pinyin is missing');
  const inner = /^([^,，]*)[,，](.*)$/u.exec(rest);
  if (inner) {
    const meanings = [...inner[2]!.split(/[,，]/), english].map((s) => s.trim()).filter(Boolean);
    return fail(`More than one comma. Try: ${hanzi} ${inner[1]!.trim()},${meanings.join(' / ')}`);
  }
  if (hasHan(rest)) return fail('There are Chinese characters inside the pinyin');
  if (!readPinyin(rest).letters) return fail('The pinyin is missing');
  if (!english) return fail('The English is missing');

  const pinyin = numbersToMarks(rest);
  const { syllables, valid } = splitPinyin(pinyin, hanzi);
  const count = hanOnly(hanzi).length;
  let warning: string | undefined;
  if (!valid) warning = 'This pinyin has an unusual spelling';
  else if (syllables.length !== count) warning = `${count} ${count === 1 ? 'character' : 'characters'} but ${syllables.length} pinyin ${syllables.length === 1 ? 'syllable' : 'syllables'}`;
  else if (syllables.every((s) => s.tone === 0) && !/^[吗呢吧啊的了们]$/.test(hanzi)) warning = 'No tone marks';
  return { line, hanzi, pinyin, english, ...(warning ? { warning } : {}) };
}

/** Reads pasted text, one word per line. Blank lines are skipped. */
export function parseVocab(text: string): { words: ParsedWord[]; problems: ParseProblem[] } {
  const words: ParsedWord[] = [];
  const problems: ParseProblem[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const result = parseLine(raw, i + 1);
    if ('reason' in result) problems.push(result);
    else words.push(result);
  });
  return { words, problems };
}

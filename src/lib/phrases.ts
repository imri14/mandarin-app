const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const NUMBER = '零〇一二两三四五六七八九十百千万';
/** No break after these: a number, because what it counts comes next, and 第, 几 and an opening quote. The number in 星期六 is a day. */
const OPEN = new RegExp(`(^|[^期])[${NUMBER}]$|[第几“‘（《]$`);
/** No break before these: commas and the like, and small endings such as 吗, or the 号 in 手机号. */
const CLOSE = /^[，。？！：、；…”’）》吗呢吧了的们儿院车号]/;
/** The half in 六点半, the day in 星期六. */
const TIME = new RegExp(`^[${NUMBER}半天日]`);

/** Chinese has no spaces. These are the parts of a sentence in which a line may not break. */
export function phrases(text: string): string[] {
  // Anything shorter fits in one line.
  if (text.length < 7) return [text];
  const parts: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    const before = parts.at(-1) ?? '';
    const together = OPEN.test(before) || CLOSE.test(segment) || (/[点期]$/.test(before) && TIME.test(segment));
    if (before && together) parts[parts.length - 1] += segment;
    else parts.push(segment);
  }
  return parts;
}

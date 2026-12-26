import { describe, expect, it } from 'vitest';
import { evenly, isTouch, judge, lengthOf, type Line } from '../src/lib/strokes';

const files = import.meta.glob<{ medians: Line[] }>('../node_modules/hanzi-writer-data/{我,你,他,她,们,好,是,不,在,有,人,这,中,大,来,上,国,个,到,说,会,天,日,月,水,火,木,目,口,今,明,年,星,期,休,茶,书,学,生,老,师,吃,喝,听,写,请,谢,再,见,钱,点,半,分,号,十}.json', { eager: true, import: 'default' });
const strokesOf = (char: string): Line[] => files[`../node_modules/hanzi-writer-data/${char}.json`]!.medians;
/** Drawn a little larger, turned, and next to its place, as with a finger. */
const byHand = (line: Line, dx = 25, dy = -20, size = 1.08, turn = 0.06): Line =>
  line.map(([x, y]) => {
    const [a, b] = [(x - 512) * size, (y - 388) * size];
    return [512 + dx + a * Math.cos(turn) - b * Math.sin(turn), 388 + dy + a * Math.sin(turn) + b * Math.cos(turn)];
  });
const COMMON = Object.keys(files).map((name) => name.at(-6)!);

describe('strokes drawn with a finger', () => {
  it('are right in their place and order, also when they are a little off', () => {
    for (const char of COMMON) {
      const strokes = strokesOf(char);
      strokes.forEach((stroke, i) => expect([char, i + 1, judge(byHand(stroke), strokes, i)]).toEqual([char, i + 1, 'right']));
    }
  });
  it('are seen when they come too early', () => {
    for (const [char, now, drawn] of [['十', 0, 1], ['人', 0, 1], ['国', 0, 1], ['你', 0, 2], ['木', 1, 3], ['口', 0, 2]] as const) {
      const strokes = strokesOf(char);
      expect([char, judge(byHand(strokes[drawn]!), strokes, now)]).toEqual([char, 'later']);
    }
  });
  it('are seen when they begin at the wrong end', () => {
    for (const char of COMMON) {
      const strokes = strokesOf(char);
      expect([char, judge(byHand(strokes[0]!).reverse(), strokes, 0)]).toEqual([char, 'backwards']);
    }
  });
  it('are seen when the finger goes up at the corner', () => {
    const strokes = strokesOf('口');
    const corner = evenly(strokes[1]!, 40).slice(0, 18);
    expect(judge(corner, strokes, 1)).toBe('short');
  });
  it('are wrong when they are something else', () => {
    const strokes = strokesOf('人');
    expect(judge([[100, 0], [500, 40], [900, 0]], strokes, 0)).toBe('wrong');
    expect(judge(evenly([[200, 800], [800, 700], [200, 400], [800, 100]]), strokes, 0)).toBe('wrong');
  });
  it('are not judged after a short touch', () => {
    expect(isTouch([[500, 500]])).toBe(true);
    expect(isTouch([[500, 500], [510, 505]])).toBe(true);
    // The shortest strokes are longer.
    for (const char of COMMON) for (const stroke of strokesOf(char)) expect(lengthOf(stroke)).toBeGreaterThan(60);
  });
});

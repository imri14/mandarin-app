import { startSession } from '../app';
import { buildByEar, buildNumbers, canHear } from '../lib/byEar';
import { drillProgressId, DRILLS, earProgressId, readDrill, spoken, type DrillGroup, type DrillKind } from '../lib/drills';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import { button, foldOut, h, py, speakerButton, zh } from '../ui';

/** A rule, and the questions whose answers show it. */
type Rule = [text: string, ...examples: string[]];

const SECTIONS: { title: string; groups: DrillGroup[]; rules: Rule[] }[] = [
  {
    title: 'Numbers',
    groups: ['small', 'big'],
    rules: [
      ['Each digit comes before its place: 十 is 10, 百 is 100, 千 is 1,000 and 万 is 10,000.', 'n999:365'],
      [
        'English counts in groups of three digits, Chinese in groups of four. Split a big number before its last four digits, and count the left part in 万.',
        'n99999:35000', 'millions:350000', 'millions:3500000', 'millions:35000000',
      ],
      ['Each gap in the middle gets one 零. Zeros at the end are not said.', 'n99999:35020', 'n9999:1005', 'n9999:1500'],
      ['两 before 千 and 万, and usually before 百. 二 before 十 and at the end.', 'n99999:22222'],
      ['15 is 十五, but inside a bigger number 10 is 一十.', 'n999:115'],
    ],
  },
  {
    title: 'Times',
    groups: ['times'],
    rules: [
      ['Hour + 点, then minutes + 分. 2 o’clock is 两点.', 'minute:4:20', 'hour:2:00'],
      ['Minutes under ten start with 零.', 'minute:8:05'],
      ['一刻 is a quarter past, and 半 is half past.', 'hour:8:15', 'hour:8:30'],
      [
        'The part of the day comes first: 早上 until about 9, 上午 until noon, 中午 around 12, 下午 until about 6, then 晚上. After midnight it is 凌晨.',
        'part:7:30', 'part:15:15', 'part:21:00',
      ],
      ['Timetables use the 24-hour clock.', 'timetable:14:05'],
    ],
  },
  {
    title: 'Dates',
    groups: ['dates'],
    rules: [
      ['Go from big to small: 年 year, 月 month, 号 day, 星期 day of the week. In writing, 日 often replaces 号.', 'fullDate:2026-12-25', 'fullDate:2026-12-25 weekday'],
      ['A year is read digit by digit.', 'year:1998', 'year:2005'],
      ['Months and days are plain numbers, always with 二 and never 两.', 'monthDay:2-2'],
      ['Days of the week are numbered from Monday. Sunday is 星期天.', 'weekday:1', 'weekday:6', 'weekday:7'],
      ['For a day and a time, say the day first.', 'dayTime:5 19:30', 'dateTime:3-14 9:15'],
    ],
  },
  {
    title: 'Phone numbers, prices and counting',
    groups: ['daily'],
    rules: [
      ['Phone and room numbers go digit by digit. 1 is yāo, so that nobody hears 七 qī.', 'phone:1024'],
      ['块 is a yuan and 毛 a tenth of it. After 块, the last unit can be left out.', 'price:12.50', 'price:0.80'],
      ['Counting needs a measure word: 本 for books, 杯 for drinks, 只 for cats, 个 for people and most things. 2 is 两 there.', 'count:2 tea', 'count:12 book'],
    ],
  },
];

function record(progressId: string): string {
  const recent = state.progress[progressId]?.recent ?? [];
  if (!recent.length) return 'not tried yet';
  const right = recent.filter(Boolean).length;
  return recent.length < 10 ? `${right} of ${recent.length} right` : `${right} of the last 10 right`;
}

function example(itemId: string): HTMLElement {
  const drill = readDrill(itemId)!;
  const { hanzi, pinyin } = drill.answers[0]!;
  return h('li', { class: 'word' }, h('div', {}, h('span', { class: 'muted' }, drill.text), zh(hanzi), py(pinyin)), speakerButton(spoken(drill)));
}

function kindRow(kind: DrillKind, listen: boolean): HTMLElement {
  const practise = () => startSession(kind.name, buildNumbers(state, [kind], listen));
  const [writing, hearing] = [drillProgressId(kind), earProgressId(kind)];
  const tried = [writing, hearing].some((id) => id in state.progress);
  const both = tried && canHear(kind) && (listen || hearing in state.progress);
  const notes = both ? [`Writing: ${record(writing)}`, `By ear: ${record(hearing)}`] : [tried ? record(writing) : 'Not tried yet'];
  return h('li', { class: 'word' },
    h('div', {}, kind.name, ...notes.map((text) => h('span', { class: 'note plain' }, text))),
    button('Practise', practise, 'small', { 'aria-label': `Practise ${kind.name}` }));
}

export function numbersScreen(): HTMLElement {
  const listen = canSpeak();
  return h(
    'div',
    {},
    h('h1', {}, 'Numbers, times and dates'),
    h('p', {}, 'Every question is random. The kinds you miss come up more often.'),
    button('Practise a mix', () => startSession('Numbers, times and dates', buildNumbers(state, DRILLS, listen)), 'primary'),
    listen && button('Practise by ear', () => startSession('Numbers by ear', buildByEar(state, DRILLS)), 'wide'),
    ...SECTIONS.map(({ title, groups, rules }) => {
      const kinds = DRILLS.filter((k) => groups.includes(k.group));
      return h(
        'section',
        {},
        h('h2', {}, title),
        foldOut(
          `How ${title.toLowerCase()} work`,
          ...rules.map(([text, ...examples]) => h('div', { class: 'rule' }, h('p', {}, text), h('ul', { class: 'words' }, ...examples.map(example)))),
        ),
        h('ul', { class: 'words' }, ...kinds.map((kind) => kindRow(kind, listen))),
      );
    }),
  );
}

import { describe, expect, it } from 'vitest';
import { afterWords, blocksOf, buildLesson, chatOf, finishLesson, LESSON_SIZE, lessonOf, lessonPicks, LESSONS, lessonSentence, lessonToday, lessonWords, missingWords, nextLesson, placesFor, saidIn, wordsIn, type SentenceLesson } from '../src/lib/lessons';
import { starterLessons } from '../src/lib/content';
import { hanOnly } from '../src/lib/pinyin';
import { newPlan, readLine, UNITS } from '../src/lib/plan';
import { grade, makeQuestion } from '../src/lib/questions';
import { emptyState } from '../src/lib/store';
import type { Progress, State, Word } from '../src/lib/types';
import { newId } from '../src/lib/words';
import { fits, seeded, TODAY } from './helpers';

const ids = (l: SentenceLesson) => l.sentences.map((_, i) => `${l.id}.${i + 1}`);
const all = LESSONS.flatMap(ids);
const listed = new Set([
  ...starterLessons.flatMap((l) => l.words.map((w) => hanOnly(w.hanzi))),
  ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? [])]).map((line) => line.split(' ')[0]!),
]);
/** These come to the weekly words next. Until then, the two sentences with them are left out. */
const SOON = ['起', '所', '以'];

const WELL: Progress = { box: 4, dueDate: '2027-01-10', lastSeen: TODAY, skills: { meaning: { right: 1, wrong: 0 }, spelling: { right: 1, wrong: 0 } }, recentMistakes: [], recalled: true };
/** Somebody with these words, all of them known in this way. */
function learner(words: Iterable<string>, how: Partial<Progress> | null = {}): State {
  const state: State = { ...emptyState(), plan: newPlan(TODAY) };
  state.words = [...words].map((hanzi): Word => ({ id: newId(), hanzi, pinyin: '', altPinyin: [], meanings: [hanzi], lessonIds: ['l'], createdAt: TODAY }));
  if (how) for (const w of state.words) state.progress[w.id] = { ...structuredClone(WELL), ...how };
  return state;
}
const everyone = () => learner([...listed, '在', '去']);
const progressOf = (state: State, hanzi: string) => state.progress[state.words.find((w) => w.hanzi === hanzi)!.id]!;
const modes = (picks: { mode: string }[]) => picks.map((p) => p.mode);

describe('the sentence lessons', () => {
  it('are complete', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      expect(l.cards).toHaveLength(3);
      expect(l.sentences.length).toBeGreaterThanOrEqual(9);
      expect(new Set(l.sentences.map((s) => s.en)).size).toBe(l.sentences.length);
      // The three kinds of cards: a pattern, examples, and a mistake to watch out for.
      expect(l.cards[0]!.zh).toBeTruthy();
      expect(l.cards[1]!.zh ?? l.cards[1]!.lines).toBeTruthy();
      expect(l.cards[2]!.no && l.cards[2]!.yes).toBeTruthy();
      for (const c of l.cards) if (c.from) expect([...c.from].sort()).toEqual(blocksOf(c.zh!).map((_, i) => i));
    }
  });
  it('have pinyin that fits the characters', () => {
    for (const l of LESSONS) {
      const lines = [...l.sentences, l.chat.back].flatMap((s) => [s.zh, ...(s.or ?? []), ...(s.also ?? [])]);
      for (const token of [...lines, ...l.cards.flatMap((c) => c.zh ?? []), ...l.chat.you, ...l.stray].flatMap((x) => x.replace(/[{}*]/g, '').split(' '))) {
        const [hanzi, pinyin] = token.split('/');
        if (pinyin) fits(hanzi!, pinyin.replaceAll('|', ' '));
      }
      for (const line of [...l.cards.flatMap((c) => [...(c.lines ?? []), ...(c.yes ? [c.yes] : [])]), l.chat.them, l.chat.end]) fits(readLine(line).hanzi, readLine(line).pinyin);
    }
    for (const s of all.map((id) => lessonSentence(id)!)) s.typed.forEach((a) => fits(a.hanzi, a.pinyin));
    for (const l of LESSONS) chatOf(emptyState(), l).turns.forEach((t) => t.orders.forEach((a) => fits(a.hanzi, a.pinyin)));
  });
  it('use words of the app only', () => {
    const words = LESSONS.flatMap((l) => [...l.sentences, l.chat.back].flatMap((s) => blocksOf(s.zh)).flatMap((b) => wordsIn(b.hanzi)).concat(wordsIn(readLine(l.chat.them).hanzi), wordsIn(readLine(l.chat.end).hanzi)));
    expect([...new Set(words)].filter((w) => !listed.has(w) && !SOON.includes(w))).toEqual([]);
  });
  it('ask for a place that can be missed', () => {
    for (const id of all) {
      const s = lessonSentence(id)!;
      const made = placesFor(s).made.filter((m) => m !== null);
      const right = made.filter((m) => s.accepted.has(m));
      expect({ id, right: right.includes(hanOnly(s.orders[0]!.hanzi)), wrong: right.length < made.length }).toEqual({ id, right: true, wrong: true });
    }
  });
  it('have tiles that are all different, and none that makes another right sentence', () => {
    for (const id of all) {
      const { tiles, accepted, lines } = lessonSentence(id, seeded(3))!;
      expect(new Set(tiles.map((t) => t.hanzi)).size).toBe(tiles.length);
      const extra = tiles.filter((t) => !lines[0]!.some((b) => b.hanzi === t.hanzi));
      for (const t of extra) expect([...accepted].some((a) => a.includes(t.hanzi))).toBe(false);
    }
  });
});

describe('when a lesson begins', () => {
  const [first, second] = LESSONS as [SentenceLesson, SentenceLesson];

  it('waits for the words that it needs, and for no more', () => {
    const missing = missingWords(learner([]), first);
    expect(missing.length).toBeLessThanOrEqual(15);
    expect(missingWords(learner(missing), first)).toEqual([]);
    // The word check is not enough.
    const checked = learner(missing, { recalled: false });
    expect(missingWords(checked, first)).toEqual(missing);
    progressOf(checked, missing[0]!).recalled = true;
    expect(missingWords(checked, first)).toEqual(missing.slice(1));
  });
  it('explains its own small words', () => {
    expect(second.teaches).toContain('不');
    expect(missingWords(learner([]), second)).not.toContain('不');
    // 很 is only shown in the eighth one. It is known from the seventh, or it has to be learned first.
    const [seventh, eighth] = [lessonOf('s7')!, lessonOf('s8')!];
    const state = learner([]);
    expect(missingWords(state, seventh)).not.toContain('很');
    expect(missingWords(state, eighth)).toContain('很');
    expect(missingWords(state, eighth)).not.toContain('也');
    finishLesson(state, seventh, TODAY);
    expect(missingWords(state, eighth)).not.toContain('很');
  });
  it('begins with the words, and goes on with the lesson when they went well', () => {
    const state = learner(missingWords(learner([]), first), { recalled: false });
    expect(nextLesson(state, TODAY)).toEqual({ lesson: first, ready: 'today' });
    expect(lessonToday(state, TODAY)).toBe(first.title);
    const picks = buildLesson(state, TODAY, seeded());
    expect(picks[0]).toEqual({ mode: 'learn', itemId: 's1/today' });
    expect(new Set(modes(picks.slice(1, -1)))).toEqual(new Set(['fromEnglish']));
    expect(picks.at(-1)).toEqual({ mode: 'lesson', itemId: 's1' });
    // One word is still missing, so there is no lesson yet, but a card with that word and some other sentences.
    const [last, ...others] = state.words;
    for (const w of others) state.progress[w.id]!.recalled = true;
    const after = afterWords(state, 's1', TODAY, seeded());
    expect(after[0]).toEqual({ mode: 'learn', itemId: 's1/wait' });
    expect(modes(after.slice(1)).filter((m) => m !== 'build')).toEqual([]);
    expect(makeQuestion(state, after[0]!)).toMatchObject({ ask: 'Almost there', card: { lines: [`${last!.hanzi}||${last!.hanzi}`] } });
    state.progress[last!.id]!.recalled = true;
    expect(modes(afterWords(state, 's1', TODAY))).toHaveLength(LESSON_SIZE);
  });
  it('can begin on the first day, also when a few of its words were never asked', () => {
    const state = learner(missingWords(learner([]), first), { recalled: false });
    const fresh = state.words.slice(0, 4);
    for (const w of fresh) delete state.progress[w.id];
    expect(nextLesson(state, TODAY)!.ready).toBe('today');
    const picks = buildLesson(state, TODAY, seeded());
    // Each new one has its card first, and is typed last.
    expect(modes(picks.slice(1, 5))).toEqual(Array(4).fill('new'));
    expect(picks.slice(-5).map((p) => p.itemId)).toEqual([...fresh.map((w) => w.id), 's1']);
    delete state.progress[state.words[4]!.id];
    expect(nextLesson(state, TODAY)!.ready).toBe('later');
    state.days[TODAY] = { answered: 0, correct: 0, taught: 13 };
    expect(modes(buildLesson(state, TODAY, seeded())).filter((m) => m === 'new')).toHaveLength(2);
  });
  it('teaches a few new words first if some were never learned, and practises the others', () => {
    const words = missingWords(learner([]), first);
    const state = learner(words, { box: 1, dueDate: TODAY, recalled: false });
    for (const w of state.words.slice(0, 5)) delete state.progress[w.id];
    expect(nextLesson(state, TODAY)).toEqual({ lesson: first, ready: 'later' });
    expect(lessonToday(state, TODAY)).toBe('Words for “Say what you do”');
    const picks = buildLesson(state, TODAY, seeded());
    expect(picks[0]!.itemId).toBe('s1/later');
    expect(modes(picks).filter((m) => m === 'new')).toHaveLength(4);
    expect(modes(picks).filter((m) => m === 'fromEnglish')).toHaveLength(words.length - 1);
    expect(modes(picks)).not.toContain('lesson');
    expect(lessonWords(state, TODAY).map((w) => w.hanzi)).toEqual(words);
  });
  it('never asks for a word that waits for later', () => {
    const state = learner(missingWords(learner([]), first), { recalled: false });
    state.words[2]!.later = true;
    expect(lessonWords(state, TODAY)).not.toContain(state.words[2]);
    expect(nextLesson(state, TODAY)!.ready).toBe('later');
  });
  it('takes a lesson from a little further ahead if the next one has to wait', () => {
    const state = everyone();
    expect(nextLesson(state, TODAY)!.lesson).toBe(first);
    // Only the first two lessons ask with 咖啡 in their conversation.
    state.progress[state.words.find((w) => w.hanzi === '你')!.id]!.recalled = true;
    progressOf(state, '呢').box = 1;
    const next = nextLesson(state, TODAY)!;
    expect(next).toMatchObject({ ready: 'now' });
    expect(next.lesson.id).toBe('s3');
  });
  it('goes from an easy try to a sentence from memory, and ends with the conversation', () => {
    for (const l of LESSONS) {
      const picks = lessonPicks(everyone(), l, seeded(5));
      expect(modes(picks)).toEqual(['learn', 'place', 'place', 'learn', 'order', 'order', 'learn', 'sentence', 'sentence', 'sentence', 'reply', 'reply', 'learn']);
      expect(picks).toHaveLength(LESSON_SIZE);
      for (const p of picks) expect(makeQuestion(everyone(), p)).toBeTruthy();
    }
  });
  it('is followed by the next one on another day, after some sentences that are due', () => {
    const state = everyone();
    for (const { itemId, mode } of lessonPicks(state, first, seeded())) {
      if (!['place', 'order', 'sentence'].includes(mode)) continue;
      state.progress[itemId] = { ...structuredClone(WELL), box: 1, dueDate: TODAY };
    }
    finishLesson(state, first, TODAY);
    finishLesson(state, first, '2027-02-01');
    expect(state.plan!.lessons).toEqual({ s1: TODAY });
    const picks = buildLesson(state, TODAY, seeded());
    expect(picks.slice(0, 3).every((p) => p.mode === 'sentence' && p.itemId.startsWith('s1.'))).toBe(true);
    expect(picks[3]).toEqual({ mode: 'learn', itemId: 's2/0' });
    state.days[TODAY] = { answered: 1, correct: 1, done: { write: 1 } };
    expect(lessonToday(state, TODAY)).toBe(first.title);
  });
  it('mixes the old ones when all are done, and always has something to do', () => {
    const state = everyone();
    LESSONS.forEach((l) => finishLesson(state, l, '2027-01-20'));
    expect(nextLesson(state, TODAY)).toBeNull();
    expect(lessonToday(state, TODAY)).toBe('A mix of all your lessons');
    expect(modes(buildLesson(state, TODAY, seeded()))).toEqual([...Array(7).fill('order'), 'reply', 'reply', 'learn']);
    expect(buildLesson({ ...emptyState(), plan: newPlan(TODAY) }, TODAY, seeded()).length).toBeGreaterThan(0);
  });
});

describe('the answers in a lesson', () => {
  const state = everyone();
  const ask = (mode: 'place' | 'order' | 'sentence' | 'reply', itemId: string) => makeQuestion(state, { mode, itemId })!;
  const find = (en: string) => all.find((id) => lessonSentence(id)!.english === en)!;
  const type = (en: string, input: string) => grade(state, ask('sentence', find(en)), input);

  it('are right in every order that people use', () => {
    const q = ask('order', find('I get up at six.'));
    expect(q.easy).toBe(true);
    expect(grade(state, q, '我六点起床')).toMatchObject({ outcome: 'correct', say: '我六点起床。' });
    expect(grade(state, q, '六点我起床')).toMatchObject({ outcome: 'correct', answer: { hanzi: '六点我起床。', pinyin: 'Liù diǎn wǒ qǐchuáng.' } });
    expect(grade(state, q, '我起床六点')).toMatchObject({ outcome: 'wrong', message: 'The right words, in another order.', why: 'The time comes before the verb, never at the end.' });
  });
  it('can be typed in characters or pinyin, with or without tones', () => {
    expect(type('I get up at six.', '我六点起床')).toMatchObject({ outcome: 'correct' });
    expect(type('I get up at six.', 'wǒ liùdiǎn qǐchuáng')).toMatchObject({ outcome: 'correct' });
    expect(type('I get up at six.', 'wo liu dian qichuang')).toMatchObject({ outcome: 'correct', toneless: true });
    expect(type('I get up at six.', 'wǒ liùdiǎn qǐchuàng')).toMatchObject({ outcome: 'almost' });
    expect(type('I get up at six.', 'wo qichuang liu dian')).toMatchObject({ outcome: 'wrong', canOverrule: true, why: 'The time comes before the verb, never at the end.' });
  });
  it('may have words that mean the same, and then the usual sentence is shown', () => {
    const same: [string, string, string][] = [
      ['Do you speak Chinese?', '您会说汉语吗', '你会说中文吗？'],
      ['Where are you?', 'ni zai nali', '你在哪儿？'],
      ['Are you off on Saturday?', '你周六休息吗', '你星期六休息吗？'],
      ['I’m watching a movie tonight.', '我今晚看电影', '我今天晚上看电影。'],
      ['I study Chinese.', '我学中文', '我学习中文。'],
      ['My mom drinks tea.', '我的妈妈喝茶', '我妈妈喝茶。'],
      ['Because I like Chinese music.', '因为我喜欢中国的音乐', '因为我喜欢中国音乐。'],
    ];
    for (const [en, input, usual] of same) expect(type(en, input)).toMatchObject({ outcome: 'correct', say: usual, answer: { hanzi: usual }, message: 'That is right too. The usual way is below.' });
  });
  it('are all right as they are written in the lessons', () => {
    for (const id of all) {
      const q = ask('sentence', id);
      const { orders, typed } = q.line!;
      const wrong = [...typed.map((a) => a.hanzi), ...orders.map((a) => a.pinyin)].filter((text) => grade(state, q, text).outcome !== 'correct');
      expect({ id, wrong }).toEqual({ id, wrong: [] });
    }
  });
  it('in a conversation use words that are known, and can be short', () => {
    const s4 = lessonOf('s4')!;
    expect(grade(state, ask('reply', 's4/0'), '我七点起床')).toMatchObject({ outcome: 'correct' });
    expect(grade(state, ask('reply', 's4/0'), '七点')).toMatchObject({ outcome: 'correct' });
    expect(grade(state, ask('reply', 's4/0'), '我起床七点')).toMatchObject({ outcome: 'wrong', answer: { hanzi: '我七点起床。' } });
    expect(ask('reply', 's4/1').ask).toBe('Now ask: “What time do you go to sleep?”');
    const some = learner(missingWords(learner([]), lessonOf('s12')!));
    const { tiles } = chatOf(some, lessonOf('s12')!).turns[0];
    // Of the three drinks, only this one is known.
    expect(tiles.map((t) => t.hanzi).sort()).toEqual(['我', '想', '喝', '茶'].sort());
    expect(chatOf(learner([]), s4).turns[0].orders.length).toBeGreaterThan(3);
  });
  it('are all on the list of what the voice says', () => {
    for (const l of LESSONS) {
      for (const pick of lessonPicks(state, l, seeded(2))) {
        const said = saidIn(state, pick);
        const q = makeQuestion(state, pick)!;
        if (q.line) for (const o of q.line.orders) expect(said).toContain(grade(state, q, hanOnly(o.hanzi)).say);
        if (pick.mode === 'learn') expect(said.length).toBeGreaterThan(0);
      }
    }
  });
});

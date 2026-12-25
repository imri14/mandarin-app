import { leave } from '../app';
import { closing, credit, finish, todayText } from '../flow';
import { wordsToUse } from '../lib/goals';
import { dayRecord, phase, readLine, UNITS, unitOf, weekday, type Line, type Unit } from '../lib/plan';
import { loadRecording, saveRecording } from '../lib/recorder';
import { save, state } from '../lib/store';
import { showMeanings } from '../lib/words';
import { paint } from '../look';
import { askToStop, button, foldOut, h, py, speakerButton, topBar, zh, type Child } from '../ui';
import { player, take } from './take';

/** The same talk, faster each time. That is what makes it fluent. */
const TAKES = [60, 45, 30];
/** Tone 1 next to tone 4, then tone 2 next to tone 3. */
const PAIRS = ['书/shū 树/shù', '八/bā 爸/bà', '家/jiā 价/jià', '新/xīn 信/xìn', '分/fēn 份/fèn', '十/shí 使/shǐ', '没/méi 美/měi', '白/bái 百/bǎi', '鱼/yú 雨/yǔ', '国/guó 果/guǒ'];
const talkId = (unit: Unit) => `talk-${UNITS.indexOf(unit)}`;
export const meId = (month: number) => `me-${month}`;

/** A review week goes back to the talks with the most stops: one until Wednesday, the other from Thursday. */
function talkUnit(today: string): Unit {
  const plan = state.plan!;
  const unit = phase(plan, today) === 'warmup' ? UNITS[0]! : unitOf(plan);
  if (unit.kind !== 'review') return unit;
  const lessons = UNITS.filter((u) => u.lesson && unit.reviews!.includes(u.lesson));
  const stops = (u: Unit) => plan.talks[UNITS.indexOf(u)] ?? 0;
  return [...lessons].sort((a, b) => stops(a) - stops(b))[weekday(today) <= 3 ? 0 : 1]!;
}

const modelLine = (l: Line): HTMLElement =>
  h('li', { class: 'word sentence' }, h('div', {}, zh(l.hanzi), py(l.pinyin), h('span', { class: 'muted' }, l.english)), speakerButton(l.hanzi));
export const lineList = (lines: Line[]): HTMLElement => h('ul', { class: 'words' }, ...lines.map(modelLine));
const models = (lines: string[]) => lineList(lines.map(readLine));
const questions = (cover: string[]) => h('ol', { class: 'cover' }, ...cover.map((c) => h('li', {}, c)));

function tonePair(pair: string): HTMLElement {
  const [a, b] = pair.split(' ').map((w) => w.split('/')) as [[string, string], [string, string]];
  return h('li', { class: 'word' }, h('div', {}, zh(`${a[0]} ${b[0]}`), py(`${a[1]}, ${b[1]}`)), speakerButton(`${a[0]}，${b[0]}`));
}

/** Offers to send a recording to someone, where the phone can. */
export function shareButton(sound: Blob, name: string, label = 'Share it'): HTMLElement | null {
  // Chrome refuses a type with more to it, such as audio/webm;codecs=opus.
  const [type = ''] = sound.type.split(';');
  const file = new File([sound], `${name}.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type });
  if (!navigator.canShare?.({ files: [file] })) return null;
  return button(label, () => void navigator.share({ files: [file] }).catch(() => {}), 'wide');
}

export function talkScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const unit = talkUnit(today);
  const { topic, cover, lines } = unit.talk;
  const at = UNITS.indexOf(unit);
  /** After the conversation of the day it is one minute. Extra practice is all three. */
  const alone = dayRecord(state, today).conversation?.now === 'alone';
  const takes = alone ? TAKES.slice(0, 1) : TAKES;
  const part = alone ? 'talk' : 'extra';
  const view = h('div', { class: 'work' });
  const show = (title: string, note: string, close: () => void, ...content: Child[]) => {
    view.replaceChildren(topBar(title, note, close), h('div', { class: 'tap' }, ...content));
    scrollTo(0, 0);
  };
  const stop = () => askToStop('Every round you finished counts.', leave);
  paint('green');

  function prepare(): void {
    const notes = h('textarea', {
      class: 'field', id: 'notes', rows: 3, placeholder: 'Key words only, no whole sentences', value: plan.notes[at] ?? '',
      oninput: () => {
        plan.notes[at] = notes.value;
        save();
      },
    });
    const old = h('div');
    void loadRecording(talkId(unit)).then((sound) => sound && old.replaceChildren(h('h2', {}, 'Your last recording'), player(sound, 'Your last recording')));
    show('On your own', '', leave,
      h('h1', {}, topic),
      h('p', { class: 'muted' }, `${takes.length > 1 ? 'You say it three times: in 60, 45 and 30 seconds.' : 'You talk for one minute.'} Only you hear the recording.`),
      questions(cover),
      lines.length > 0 && h('h2', {}, 'You could say'),
      lines.length > 0 && models(lines),
      foldOut('More help',
        h('label', { for: 'notes' }, 'Your notes'),
        notes,
        h('h2', {}, 'Words you could use'),
        h('div', { class: 'chips' }, ...wordsToUse(state, today).slice(0, 16).map((w) => h('span', { title: showMeanings(w) }, zh(w.hanzi), py(w.pinyin)))),
        old,
        foldOut('Warm up your tones',
          h('p', { class: 'muted' }, 'Say each pair after the voice.'),
          h('ul', { class: 'words' }, ...PAIRS.map(tonePair)))),
      h('div', { class: 'onward' }, button('I’m ready', () => speak(0), 'primary next')));
  }

  function speak(i: number): void {
    show(topic, takes.length > 1 ? `Round ${i + 1} of ${takes.length}` : '', i ? stop : prepare,
      plan.notes[at] ? h('p', { class: 'notes' }, plan.notes[at]!) : questions(cover),
      lines.length > 0 && foldOut('Show the sentences', models(lines)),
      take(takes[i]!, 'Start talking', (sound) => {
        credit(part);
        if (i === 0 && takes.length > 1 && lines.length) mend(sound);
        else if (i + 1 < takes.length) speak(i + 1);
        else void rate(sound);
      }, i === 0 ? 'Mistakes are fine. Keep talking until the time is up.' : 'The same again, a little faster.'));
  }

  /** One sentence is put right before the second take. */
  function mend(sound: Blob | null): void {
    show(topic, '', stop,
      h('h1', {}, 'Say the hardest sentence three times'),
      sound && player(sound, 'Round 1'),
      h('p', { class: 'muted' }, 'Listen to each sentence before you say it.'),
      models(lines),
      h('div', { class: 'onward' }, button('Next: 45 seconds', () => speak(1), 'primary next')));
  }

  async function rate(sound: Blob | null): Promise<void> {
    const kept = sound ? await saveRecording(talkId(unit), sound) : false;
    const answer = (n: number) => () => {
      plan.talks[at] = n;
      finish(part, n === 3 ? 'No stops. That is what fluent feels like.' : 'Each round makes the next one easier.', 0);
    };
    show(topic, '', stop,
      h('section', { class: 'prompt' },
        h('h1', {}, 'How often did you stop?'),
        sound && player(sound, 'Your last round'),
        sound && !kept && h('p', { class: 'muted' }, 'This browser does not keep recordings, so share it now if you want to keep it.'),
        sound && weekday(today) === 7 && h('p', { class: 'muted' }, 'It’s Sunday: send this to your tutor, with two questions for the next lesson.'),
        sound && shareButton(sound, `talk-${today}`)),
      h('div', { class: 'options' }, button('Many times', answer(1)), button('A few times', answer(2)), button('Not once', answer(3))));
  }

  prepare();
  return view;
}

/** Two minutes about yourself, once a month, to hear the difference. */
export function recordScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const { cover, lines } = UNITS.at(-1)!.talk;
  const month = plan.month + (phase(plan, today) === 'over' ? 1 : 0);
  const before = h('div');
  if (month > 1) void loadRecording(meId(month - 1)).then((sound) => sound && before.append(h('h2', {}, 'Last month'), player(sound, 'Last month')));
  paint('green');

  const done = async (sound: Blob | null, spoken: number) => {
    const kept = sound ? await saveRecording(meId(month), sound) : false;
    credit('record');
    view.replaceWith(closing(
      'record',
      spoken >= 110 ? 'Two full minutes of Chinese' : `${spoken} seconds of Chinese`,
      [h('section', {},
        sound && h('h2', {}, 'Your recording'),
        sound && player(sound, 'Your recording'),
        h('p', { class: 'muted' }, kept ? 'It stays on this phone. Next month you record it again and hear the difference.' : sound ? 'This browser does not keep recordings, so share it to yourself if you want to compare later.' : 'Nothing was recorded, but the talking counts.'),
        month > 1 && before,
        sound && shareButton(sound, `about-me-${today}`))],
    ));
    scrollTo(0, 0);
  };
  const view = h('div', { class: 'work' },
    topBar('Record yourself', '2 minutes', leave),
    h('div', { class: 'tap' },
      h('h1', {}, 'Two minutes about you'),
      h('p', { class: 'muted' }, 'A few sentences are enough. It is only for you, to compare in a month.'),
      questions(cover),
      foldOut('Sentences to start with', models(lines)),
      take(120, 'Start recording', (sound, spoken) => void done(sound, spoken), 'Short pauses are fine.')));
  return view;
}

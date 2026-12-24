import { go } from '../app';
import { credit, finish, todayText, whatNext } from '../flow';
import { isShortDay, wordsToUse } from '../lib/goals';
import { phase, readLine, UNITS, unitOf, weekday, type Line, type Unit } from '../lib/plan';
import { loadRecording, saveRecording } from '../lib/recorder';
import { save, state } from '../lib/store';
import { showMeanings } from '../lib/words';
import { button, foldOut, h, icon, ICONS, py, speakerButton, zh } from '../ui';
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

function tonePair(pair: string): HTMLElement {
  const [a, b] = pair.split(' ').map((w) => w.split('/')) as [[string, string], [string, string]];
  return h('li', { class: 'word' }, h('div', {}, zh(`${a[0]} ${b[0]}`), py(`${a[1]}, ${b[1]}`)), speakerButton(`${a[0]}，${b[0]}`));
}

const close = () => h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => go('today') }, icon(ICONS.close));
const top = (title: string, note: string) => h('header', { class: 'quiz-top' }, close(), h('strong', {}, title), h('span', { class: 'muted count' }, note));

/** Offers to send a recording to someone, where the phone can. */
function shareButton(sound: Blob, name: string): HTMLElement | null {
  const file = new File([sound], `${name}.${sound.type.includes('mp4') ? 'm4a' : 'webm'}`, { type: sound.type });
  if (!navigator.canShare?.({ files: [file] })) return null;
  return button('Share it', () => void navigator.share({ files: [file] }).catch(() => {}));
}
const only = <T>(...items: (T | null | false | undefined)[]): T[] => items.filter((x): x is T => !!x);

export function talkScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const unit = talkUnit(today);
  const { topic, cover, lines } = unit.talk;
  const at = UNITS.indexOf(unit);
  const models = lines.map(readLine);
  const takes = isShortDay(state, today) ? TAKES.slice(0, 1) : TAKES;
  const view = h('div', { class: 'talk' });
  const show = (...content: (HTMLElement | null | false)[]) => {
    view.replaceChildren(...only(...content));
    scrollTo(0, 0);
  };

  function prepare(): void {
    const notes = h('textarea', {
      class: 'field', id: 'notes', rows: 3, placeholder: 'Key words only, no whole sentences', value: plan.notes[at] ?? '',
      oninput: () => {
        plan.notes[at] = notes.value;
        save();
      },
    });
    const old = h('div');
    void loadRecording(talkId(unit)).then((sound) => sound && old.replaceChildren(h('p', { class: 'muted' }, 'Your last recording of this talk'), player(sound, 'Your last recording')));
    show(
      top('Talk', takes.length > 1 ? `${takes.length} takes` : 'One take'),
      h('h1', {}, topic),
      h('p', { class: 'muted' }, takes.length > 1 ? 'Get ready, then say the same talk three times: 60, 45 and 30 seconds. Mistakes are fine, just keep talking.' : 'Get ready, then talk for a minute. Mistakes are fine, just keep talking.'),
      h('ul', { class: 'cover' }, ...cover.map((c) => h('li', {}, c))),
      foldOut('Warm up your tones with ten pairs', h('p', { class: 'muted' }, 'Say each pair after the voice. The first five are high against falling, the last five rising against low.'), h('ul', { class: 'words' }, ...PAIRS.map(tonePair))),
      lines.length > 0 && h('section', {}, h('h2', {}, 'Sentences to start with'), h('ul', { class: 'words' }, ...models.map(modelLine))),
      h('label', { for: 'notes' }, 'Your notes'),
      notes,
      foldOut('Words you could use', h('div', { class: 'chips' }, ...wordsToUse(state, today).slice(0, 24).map((w) => h('span', { title: showMeanings(w) }, zh(w.hanzi), py(w.pinyin))))),
      old,
      button('I’m ready', () => speak(0), 'primary next'),
    );
  }

  function speak(i: number): void {
    show(
      top(topic, takes.length > 1 ? `Take ${i + 1} of ${takes.length}` : ''),
      h('p', { class: 'muted center' }, i === 0 ? 'Talk until the time is up. If you get stuck, say the next thing you can.' : 'The same talk again, a little faster.'),
      plan.notes[at] ? h('p', { class: 'notes' }, plan.notes[at]!) : null,
      take(takes[i]!, 'Start talking', (sound) => {
        credit('talk');
        if (i === 0 && takes.length > 1 && models.length) mend(sound);
        else if (i + 1 < takes.length) speak(i + 1);
        else void rate(sound);
      }),
    );
  }

  /** One sentence is put right before the second take. */
  function mend(sound: Blob | null): void {
    show(
      top(topic, 'Fix one'),
      sound && player(sound, 'Take 1'),
      h('p', {}, sound ? 'Listen to yourself. Which of these sentences went worst? Play it and say it three times.' : 'Which of these sentences went worst? Play it and say it three times.'),
      h('ul', { class: 'words' }, ...models.map(modelLine)),
      button('Next: take 2, 45 seconds', () => speak(1), 'primary next'),
    );
  }

  async function rate(sound: Blob | null): Promise<void> {
    const kept = sound ? await saveRecording(talkId(unit), sound) : false;
    const answer = (n: number) => () => {
      plan.talks[at] = n;
      finish('talk', n === 3 ? 'No stops. That is what fluent feels like.' : 'Every take makes the next one smoother.', 0);
    };
    show(
      top(topic, 'Listen back'),
      sound && player(sound, 'Your last take'),
      sound && !kept ? h('p', { class: 'notice' }, 'This browser does not keep recordings, so share it now if you want to keep it.') : null,
      h('h2', {}, 'How often did you stop?'),
      h('div', { class: 'options' }, button('Many times', answer(1)), button('A few times', answer(2)), button('Not once', answer(3))),
      sound && shareButton(sound, `talk-${today}`),
    );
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
  const view = h('div', { class: 'talk' });
  const before = h('div');
  if (month > 1) void loadRecording(meId(month - 1)).then((sound) => sound && before.append(h('p', { class: 'muted' }, 'Last month'), player(sound, 'Last month')));

  const done = async (sound: Blob | null, spoken: number) => {
    const kept = sound ? await saveRecording(meId(month), sound) : false;
    credit('record');
    view.replaceChildren(...only(
      h('h1', {}, spoken >= 110 ? 'Two full minutes' : `${spoken} seconds of Chinese`),
      sound && player(sound, 'Your recording'),
      h('p', { class: 'muted' }, kept ? 'It is kept on this phone. Next month you record it again and hear the difference.' : sound ? 'This browser does not keep recordings, so share it to yourself if you want to compare later.' : 'Nothing was recorded, but the talking counts.'),
      month > 1 && before,
      sound && shareButton(sound, `about-me-${today}`),
      whatNext('record'),
    ));
  };
  view.append(
    top('Record yourself', '2 minutes'),
    h('h1', {}, 'Two minutes about you'),
    h('p', {}, 'Say whatever you can, with any words you have. A few sentences are enough. It is only for you, to compare in a month.'),
    h('ul', { class: 'cover' }, ...cover.map((c) => h('li', {}, c))),
    foldOut('Sentences to start with', h('ul', { class: 'words' }, ...lines.map(readLine).map(modelLine))),
    take(120, 'Start recording', (sound, spoken) => void done(sound, spoken)),
  );
  return view;
}

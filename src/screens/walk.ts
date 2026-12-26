import { go, leave } from '../app';
import { todayText } from '../flow';
import { fetchSound } from '../lib/recordings';
import { save, state } from '../lib/store';
import { addListening } from '../lib/time';
import { canWalk, joined, MOST_TIMES, partAt, timesSaid, walk, wordsToHear, type Part } from '../lib/walk';
import { showMeanings } from '../lib/words';
import { paint } from '../look';
import { speedButton, voiceSpeed } from '../speed';
import { button, closeButton, fitted, h, icon, ICONS, py, zh } from '../ui';

/** After so many seconds it begins again. Longer sounds would only take room in the memory of the phone. */
const LENGTH = 20 * 60;

/** A jump to a word ends up to so many seconds away from its beginning. */
const CLOSE = 0.1;

/** The words that were played today, so that the next walk begins with others. Kept next to the saved progress and not in it. */
const KEY = 'mandarin-app-walk';
function heardToday(): string[] {
  try {
    const { day, words } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { day?: string; words?: string[] };
    return day === todayText() && Array.isArray(words) ? words : [];
  } catch {
    return [];
  }
}
function noteHeard(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: todayText(), words: [...heardToday().filter((x) => x !== id), id] }));
  } catch {
    // Then the same words come first again.
  }
}

/** It has a player of its own, because the one for single words is emptied when the phone is locked. */
let player: HTMLAudioElement | null = null;
/** An iPhone lets a page start a sound by itself only if its player was loaded in answer to a tap. */
function open(): void {
  player = new Audio();
  player.load();
  go('walk');
}

/** One line on Today, for the times when the hands and the eyes are busy. */
export function walkLine(): HTMLElement | null {
  if (!canWalk(state)) return null;
  return h('button', { type: 'button', class: 'quick hue teal', onclick: open },
    h('span', { class: 'tile hue teal' }, icon(ICONS.headphones)),
    h('span', {}, h('strong', {}, 'Just listen'), h('span', { class: 'muted' }, 'For a walk or the car')),
    icon(ICONS.next));
}

/** With a bad connection a sound can take forever, and all others would wait for it. */
const PATIENCE = 8000;
const load = (address: string): Promise<ArrayBuffer | null> =>
  Promise.race([fetchSound(address).then((answer) => answer?.arrayBuffer() ?? null).catch(() => null), new Promise<null>((done) => setTimeout(done, PATIENCE, null))]);
/** The iPhone app says whether it can go on with the phone locked. A browser can. */
const goesOnLocked = (): boolean => {
  const { phone } = globalThis as { phone?: { locked?: boolean } };
  return !phone || !!phone.locked;
};

export function walkScreen(): HTMLElement {
  paint('teal');
  const sound = player ?? new Audio();
  player = null;
  sound.loop = true;
  // A new source goes back to the default speed.
  const setSpeed = () => (sound.defaultPlaybackRate = sound.playbackRate = voiceSpeed());
  setSpeed();
  const note = h('p', { class: 'muted' }, goesOnLocked() ? 'You can lock your phone. It goes on.' : 'Keep the app open while you listen.');
  const now = h('div', { class: 'now' }, h('p', { class: 'muted', role: 'status' }, 'Getting your words ready …'));
  const switchIt = h('button', { type: 'button', class: 'speaker large main', disabled: true, onclick: () => (sound.paused ? start() : sound.pause()) });
  const times = h('div', { class: 'often' });
  const speed = speedButton(setSpeed);
  const view = h('div', { class: 'work' }, h('header', { class: 'bar' }, closeButton(leave)),
    h('div', { class: 'walking' }, now, switchIt, times, speed, note));

  const start = () => void sound.play().catch(() => {});
  const matchSwitch = () => {
    switchIt.replaceChildren(icon(sound.paused ? ICONS.play : ICONS.pause));
    switchIt.setAttribute('aria-label', sound.paused ? 'Play' : 'Stop');
  };
  matchSwitch();
  sound.addEventListener('play', matchSwitch);
  sound.addEventListener('pause', matchSwitch);

  let gone = false;
  let soon = 0;
  let address = '';
  addEventListener('hashchange', () => {
    gone = true;
    clearTimeout(soon);
    sound.pause();
    // Or the play button of the headphones would start it again instead of the music.
    sound.removeAttribute('src');
    sound.load();
    URL.revokeObjectURL(address);
    controls(null);
  }, { once: true });

  let words = wordsToHear(state, todayText(), heardToday());
  let parts: Part[] = [];
  /** The part that is played. */
  let at = 0;
  let jumped = false;
  let asked = 0;
  /** Makes the long sound. The one before it goes on until then. */
  async function make(): Promise<void> {
    const mine = ++asked;
    const made = await joined(walk(state, words), LENGTH, load);
    if (gone || mine !== asked) return;
    const first = !parts.length;
    if (!made) {
      if (first) {
        switchIt.hidden = times.hidden = speed.hidden = note.hidden = true;
        now.replaceChildren(h('p', {}, 'The sounds are not on this phone yet. Try again when you are online.'));
      }
      return;
    }
    const goesOn = first || !sound.paused;
    if (!first) {
      addListening(state, Math.max(0, sound.currentTime - parts[at]!.from) / voiceSpeed(), todayText());
      save();
    }
    URL.revokeObjectURL(address);
    address = URL.createObjectURL(made.sound);
    sound.src = address;
    ({ parts } = made);
    at = 0;
    if (first) follow();
    show();
    switchIt.disabled = false;
    if (goesOn) start();
  }
  void make();

  /** How often each word is said. A tap is heard from the word that is played now. */
  const change = (by: number, label: string, path: string) => {
    const b = button('', () => {
      state.repeat = timesSaid(state) + by;
      save();
      showTimes();
      // Someone who wants more than one step taps again right away.
      clearTimeout(soon);
      soon = window.setTimeout(() => {
        const playing = words.indexOf(parts[at]?.word ?? words[0]!);
        words = [...words.slice(playing), ...words.slice(0, playing)];
        void make();
      }, 500);
    }, 'round', { 'aria-label': label });
    b.append(icon(path));
    return b;
  };
  const fewer = change(-1, 'Say each word less often', ICONS.minus);
  const more = change(1, 'Say each word more often', ICONS.plus);
  const number = h('strong', {});
  function showTimes(): void {
    const n = timesSaid(state);
    number.textContent = n === 1 ? 'once' : `${n} times`;
    fewer.disabled = n <= 1;
    more.disabled = n >= MOST_TIMES;
  }
  showTimes();
  times.append(fewer, h('p', { role: 'status' }, 'Each word ', number), more);

  function show(): void {
    const { word, line } = parts[at]!;
    now.replaceChildren(
      fitted(zh(word.hanzi, 'huge')), py(word.pinyin, 'under', word.hanzi), h('p', { class: 'text' }, showMeanings(word)),
      line ? h('div', { class: 'sample' }, zh(line.hanzi), h('p', { class: 'muted' }, line.english)) : '');
    tellPhone(word);
  }

  /** Shows what is played, and writes down what was heard. */
  function follow(): void {
    /** Everything before this part was played to its end. A locked phone may look only now and then, so it can be more than one. */
    const played = (next: number) => {
      if (next <= at) return;
      for (const { word, from, to } of parts.slice(at, next)) {
        addListening(state, (to - from) / voiceSpeed(), todayText());
        noteHeard(word.id);
      }
      save();
    };
    const move = (next: number) => {
      if (next === at) return;
      at = next;
      show();
    };
    sound.addEventListener('timeupdate', () => {
      const next = partAt(parts, sound.currentTime);
      // Right after a jump, the clock can still be a little before the word.
      if (sound.seeking || next < at) return;
      played(next);
      move(next);
    });
    // What was jumped over was not played. But after the last word, the sound jumps back to the first one by itself.
    sound.addEventListener('seeking', () => {
      const next = partAt(parts, sound.currentTime + CLOSE);
      if (next === 0 && at === parts.length - 1 && !jumped) played(parts.length);
      jumped = false;
      move(next);
    });
    const jump = (steps: number) => {
      jumped = true;
      sound.currentTime = parts[(at + steps + parts.length) % parts.length]!.from;
    };
    controls({ play: start, pause: () => sound.pause(), nexttrack: () => jump(1), previoustrack: () => jump(-1) });
  }
  return view;
}

/** The buttons on the locked screen, on the headphones and in the car. */
function controls(actions: Partial<Record<MediaSessionAction, () => void>> | null): void {
  if (!('mediaSession' in navigator)) return;
  for (const name of ['play', 'pause', 'nexttrack', 'previoustrack'] as const) navigator.mediaSession.setActionHandler(name, actions?.[name] ?? null);
  if (!actions) navigator.mediaSession.metadata = null;
}
function tellPhone(word: Parameters<typeof showMeanings>[0] & { hanzi: string; pinyin: string }): void {
  if (!('MediaMetadata' in globalThis)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: `${word.hanzi} ${word.pinyin}`, artist: showMeanings(word), album: 'Mandarin' });
}

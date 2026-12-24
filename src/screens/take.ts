import { record, stayAwake, type Recording } from '../lib/recorder';
import { button, h, icon, ICONS, only, ring, type Child } from '../ui';

/** The seconds are equally wide, so that they stand still. The minute is not, because a wide 1 leaves a gap. */
const clock = (seconds: number): Child[] => [h('i', {}, `${Math.floor(seconds / 60)}:`), String(seconds % 60).padStart(2, '0')];

/** A recording with a button to play it, and a line to go to any place in it. */
export function player(sound: Blob, label: string): HTMLElement {
  // On the page, and not only in memory, it stops by itself when the page changes.
  const audio = h('audio', { src: URL.createObjectURL(sound) });
  const length = () => (Number.isFinite(audio.duration) ? audio.duration : 0);
  const time = h('span', { class: 'muted' });
  const line = h('input', { type: 'range', min: 0, max: 100, step: 0.1, value: 0, 'aria-label': 'Place in the recording', oninput: () => {
    audio.currentTime = (Number(line.value) / 100) * length();
  } });
  const play = h('button', { type: 'button', class: 'speaker', onclick: () => void (audio.paused ? audio.play() : audio.pause()) });
  const show = () => {
    const place = length() && (audio.currentTime / length()) * 100;
    line.value = String(place);
    line.style.setProperty('--place', `${place}%`);
    time.replaceChildren(...only(clock(Math.floor(audio.currentTime || length()))));
    play.setAttribute('aria-label', `${audio.paused ? 'Play' : 'Stop'}: ${label}`);
    play.replaceChildren(icon(audio.paused ? ICONS.play : ICONS.pause));
  };
  // Some browsers find out how long their own recording is only at its end.
  audio.addEventListener('loadedmetadata', () => {
    if (length()) return;
    audio.addEventListener('durationchange', () => void (audio.currentTime = 0), { once: true });
    audio.currentTime = 1e7;
  });
  for (const event of ['play', 'pause', 'ended', 'timeupdate', 'durationchange']) audio.addEventListener(event, show);
  show();
  return h('div', { class: 'player' }, play, line, time, audio);
}

/**
 * A timer for one talk, recorded if the phone allows it.
 * It stops by itself, or earlier by hand. `ended` gets the sound, or null without a recording.
 */
export function take(seconds: number, label: string, ended: (sound: Blob | null, spoken: number) => void, tip: string): HTMLElement {
  const view = h('div', { class: 'take' });
  const face = (left: number) => ring(left, seconds, ...clock(left));
  const start = button(label, () => void run(), 'primary');
  view.append(face(seconds), h('p', { class: 'muted center' }, tip), start);

  async function run(): Promise<void> {
    start.disabled = true;
    const [sound, sleep]: [Recording | null, () => void] = await Promise.all([record(), stayAwake()]);
    if (!view.isConnected) return void (sleep(), sound?.stop());
    const from = Date.now();
    const spoken = () => Math.min(seconds, Math.round((Date.now() - from) / 1000));
    const stop = async (): Promise<void> => {
      clearInterval(timer);
      sleep();
      const time = spoken();
      const blob = (await sound?.stop()) ?? null;
      if (view.isConnected) ended(blob, time);
    };
    let dial = face(seconds);
    const timer = setInterval(() => {
      // Left in the middle: the microphone goes off too.
      if (!view.isConnected || spoken() >= seconds) return void stop();
      const now = face(seconds - spoken());
      dial.replaceWith(now);
      dial = now;
    }, 250);
    view.replaceChildren(
      dial,
      h('p', { class: 'muted live' }, ...(sound ? [icon(ICONS.mic), 'Recording'] : ['No microphone, so just the timer'])),
      // In the first half second it is the second tap for the button before.
      button('Stop here', () => void (spoken() && stop()), 'wide'),
    );
  }
  return view;
}

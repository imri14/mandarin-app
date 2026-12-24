import { record, stayAwake, type Recording } from '../lib/recorder';
import { button, h, icon, ICONS, ring, type Child } from '../ui';

/** The seconds are equally wide, so that they stand still. The minute is not, because a wide 1 leaves a gap. */
const clock = (seconds: number): Child[] => [h('i', {}, `${Math.floor(seconds / 60)}:`), String(seconds % 60).padStart(2, '0')];

/** A sound with the browser's own player. Its address is dropped once the player has left the page. */
export function player(sound: Blob, label: string): HTMLElement {
  return h('audio', { controls: true, src: URL.createObjectURL(sound), 'aria-label': label });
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
      button('Stop here', () => void stop(), 'wide'),
    );
  }
  return view;
}

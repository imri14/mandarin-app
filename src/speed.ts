import { NORMAL } from './lib/speech';
import { save, state } from './lib/store';
import { button, h, icon, SPEAKER } from './ui';

/** How fast the voice talks in listening exercises. A tap on the button takes the next one. */
const SPEEDS = [['normal', 1], ['slow', 0.75], ['slower', 0.6]] as const;
const speedNow = (): number => Math.max(0, SPEEDS.findIndex(([, speed]) => speed === state.voice));
export const voiceSpeed = (): number => SPEEDS[speedNow()]![1];

/** What an exercise says at this rate is said more slowly if the learner wants that, even if it would be fast. */
export const paced = (rate = NORMAL): number => (speedNow() ? Math.min(rate, NORMAL) * voiceSpeed() : rate);

/** The learner chooses how fast it is, and hears it again that way. It stays like this. */
export function speedButton(again: () => void): HTMLElement {
  const view = h('span', { class: 'pace voice' });
  const draw = (): void => {
    const [name] = SPEEDS[speedNow()]!;
    const next = button('', () => {
      state.voice = SPEEDS[(speedNow() + 1) % SPEEDS.length]![1];
      save();
      draw();
      again();
    }, 'small', { 'aria-label': `Speed of the voice: ${name}. Change it` });
    next.append(icon(SPEAKER), `Speed: ${name}`);
    view.replaceChildren(next);
  };
  draw();
  return view;
}

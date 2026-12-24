import files from '../data/recordings.json';
import { pinyinKey } from './pinyin';
import { state } from './store';
import { EXTRA } from './tones';

/** Words said by real people, in public/audio. Each file is named after its pinyin: 本 is ben3. */
const RECORDED = new Set(files);
const address = (name: string): string => `audio/${name}.mp3`;

/** The recording of a word. Null if there is none, or if the word has two readings, because it could be either. */
export function recordingOf(text: string): string | null {
  const readings = [
    ...state.words.filter((w) => w.hanzi === text).map((w) => w.pinyin),
    ...EXTRA.map((x) => x.split('/')).filter(([hanzi]) => hanzi === text).map(([, pinyin]) => pinyin!),
  ];
  const [name = '', ...others] = new Set(readings.map((pinyin) => pinyinKey(pinyin, text)));
  return RECORDED.has(name) && !others.length ? name : null;
}

/** On an iPhone every player needs a tap before it may start by itself, so there is one for all recordings. */
const player = 'Audio' in globalThis ? new Audio() : null;
/** A recording that has not started by then never will. */
const LATE = 1000;
/** Longer than any of them. */
const LONGEST = 4000;
/** After this many that did not start, the phone's voice says every word at once. */
const ENOUGH_MISSES = 2;
let misses = 0;
/** Recordings that are in memory. While one is loading, this is its address. */
const loaded = new Map<string, string>();
/** Ends the recording that is playing. */
let end = (_heard: boolean): void => {};

export const recordingsWork = (): boolean => player !== null && misses < ENOUGH_MISSES;
export const stopRecording = (): void => end(true);

/** False if it did not start. When something else is said it ends early, and that is no failure. */
export function playRecording(name: string): Promise<boolean> {
  stopRecording();
  const sound = player!;
  return new Promise((done) => {
    end = (heard) => {
      end = () => {};
      clearTimeout(late);
      clearTimeout(longest);
      sound.onended = sound.onerror = sound.onpause = null;
      sound.pause();
      done(heard);
    };
    const finish = (heard: boolean) => {
      misses = heard ? 0 : misses + 1;
      end(heard);
    };
    // Some phones say that a sound is playing when there is only silence. Its clock stands still then.
    const late = setTimeout(() => sound.currentTime > 0 || finish(false), LATE);
    const longest = setTimeout(() => finish(true), LONGEST);
    sound.onended = () => finish(true);
    sound.onerror = () => finish(false);
    let resumed = false;
    // A call or another app can stop it, and on some iPhones the phone's voice does.
    sound.onpause = () => {
      if (sound.ended || !sound.paused || resumed) return;
      resumed = true;
      start();
    };
    const start = () => void sound.play().catch(() => {});
    sound.src = loaded.get(name) ?? address(name);
    start();
  });
}

/** Loads the recordings of a round early, so that no word waits for the network. */
export function loadRecordings(texts: string[]): void {
  for (const name of texts.map(recordingOf)) {
    if (!name || loaded.has(name)) continue;
    loaded.set(name, address(name));
    void fetch(address(name))
      .then((answer) => (answer.ok ? answer.blob() : Promise.reject()))
      .then((sound) => loaded.set(name, URL.createObjectURL(sound)))
      .catch(() => loaded.delete(name));
  }
}

if (player && globalThis.document) {
  // Loading it in answer to the first tap is enough to let it start by itself from then on.
  document.addEventListener('click', () => player.paused && player.load(), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return void (misses = 0);
    // Or the play button of the headphones would repeat the last word instead of going on with the music.
    stopRecording();
    player.removeAttribute('src');
    player.load();
  });
}

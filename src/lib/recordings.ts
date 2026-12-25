import files from '../data/recordings.json';
import said from '../data/said.json';
import clearer from '../data/voices.json';
import { hasSyllable, nameOf as syllableName } from './mixups';
import { hasHan, pinyinKey } from './pinyin';
import { hash } from './random';
import { state } from './store';
import { EXTRA } from './tones';

/** Words said by real people, in public/audio. Each file is named after its pinyin: 本 is ben3. */
const RECORDED = new Set(files);
/** Everything else is said by a computer, in public/audio/said. voices/README.md tells how these files are made. */
const SAID = new Set<string>(said);

/** The computer has four voices: a woman, a man, another woman and another man. A text always has the same one. */
export const VOICES = 4;
/** Texts that are not clear in their usual voice, and the voice that says them well. */
const CLEARER: Record<string, number | undefined> = clearer;
/** 我是学生。 and 我是学生 sound the same. */
const bare = (text: string): string => text.replace(/[。？！]$/, '');
export const voiceOf = (text: string): number => CLEARER[bare(text)] ?? hash(bare(text)) % VOICES;
/** The names of two more kinds of files begin with these: English, and real people in the form that lib/walk.ts can join with the rest. */
export const ENGLISH = VOICES;
export const PERSON = VOICES + 1;
/** The two people in a dialogue. */
export const SPEAKERS: Record<string, number> = { A: 0, B: 1 };

export const nameOf = ({ hanzi, pinyin }: { hanzi: string; pinyin: string }): string => pinyinKey(pinyin, hanzi);
export const isRecorded = (word: { hanzi: string; pinyin: string }): boolean => RECORDED.has(nameOf(word));
export const fileOf = (text: string, voice = voiceOf(text)): string => hash(`${voice} ${bare(text)}`).toString(36);

/** How a word is read. A reading that is kept for later does not count if there is another one. */
function readingsOf(text: string): string[] {
  const words = state.words.filter((w) => w.hanzi === text);
  const now = words.filter((w) => !w.later);
  const extra = EXTRA.map((x) => x.split('/')).filter(([hanzi]) => hanzi === text).map(([hanzi, pinyin]) => nameOf({ hanzi: hanzi!, pinyin: pinyin! }));
  return [...new Set([...(now.length ? now : words).map(nameOf), ...extra])];
}
/** A word by a real person. */
function wordOf(text: string): string | null {
  const [name = ''] = readingsOf(text);
  return RECORDED.has(name) ? `audio/${name}.mp3` : null;
}
const saidBy = (text: string, voice?: number): string | null => {
  const file = fileOf(text, voice);
  return SAID.has(file) ? `audio/said/${file}.mp3` : null;
};

/** The files for listening without the hands. All of them have the same form, so that they can be joined to one long sound. */
export const englishSound = (text: string): string | null => saidBy(text, ENGLISH);
export const sentenceSound = (hanzi: string): string | null => saidBy(hanzi);
export function wordSound(word: { hanzi: string; pinyin: string }): string | null {
  if (isRecorded(word)) return saidBy(nameOf(word), PERSON);
  // It could be either.
  return readingsOf(word.hanzi).length > 1 ? null : saidBy(word.hanzi);
}

/** The sound files that say a text, one after the other. Empty if some of it has none. */
export function soundsOf(text: string, voice?: number): string[] {
  // Single syllables are written in pinyin, one or two of them: běn, bǎn.
  if (!hasHan(text)) {
    const names = text.split(', ').map(syllableName);
    return names.every((name) => hasSyllable(name)) ? names.map((name) => `audio/syllables/${name}.mp3`) : [];
  }
  // It could be either.
  if (readingsOf(text).length > 1) return [];
  // A person in a dialogue keeps one voice for every line.
  const whole = (voice === undefined && wordOf(text)) || saidBy(text, voice);
  if (whole) return [whole];
  // Today's date and its weekday, or two words to compare, have a file each.
  const parts = text.split('，');
  const sounds = parts.map((part) => wordOf(part) ?? saidBy(part, voice ?? voiceOf(parts[0]!)));
  return parts.length > 1 && sounds.every((s) => s !== null) ? sounds : [];
}

/** On an iPhone every player needs a tap before it may start by itself, so there is one for all sounds. */
const player = 'Audio' in globalThis ? new Audio() : null;
/** The clock of a sound is looked at this often. If it stands still, the sound is over or has never started. */
const LOOK = 1000;
/** Headphones and cars need a moment before they play anything. */
const STARTING = 3000;
/** Time to load a sound that is not in memory yet. */
const LOADING = 4000;
/** After this many that did not start, the phone's voice says everything at once. A file that is missing does not count. */
const ENOUGH_MISSES = 2;
let misses = 0;
/** Sounds that are in memory. While one is loading, this is its address. */
const loaded = new Map<string, string>();
/** Ends the sound that is playing. */
let end = (_heard: boolean): void => {};
/** Only the newest text goes on with its next sound. */
let turn = 0;

export const soundsWork = (): boolean => player !== null && misses < ENOUGH_MISSES;
/** With them the app can say everything that is its own. Only words that were added by hand need the phone's voice. */
export const hasSounds = (): boolean => player !== null && SAID.size > 0;
export const isPlaying = (): boolean => !!player && !player.paused;
/** Says whether something was heard until now. */
export function stopSounds(): boolean {
  const heard = isPlaying() && player!.currentTime > 0;
  turn++;
  end(true);
  return heard;
}

/** The iPhone app brings its files along and gets new sounds only over Wi-Fi. Until then, they are played from the site. */
const SITE = 'https://imri14.github.io/mandarin-app/';
const onSite = (address: string): string | null => (address.startsWith('audio/') && !/^https?:$/.test(globalThis.location?.protocol ?? 'http:') ? SITE + address : null);
/** Null if there is no such sound, or no connection. */
export async function fetchSound(address: string): Promise<Response | null> {
  for (const from of [address, onSite(address)]) {
    const answer = from && (await fetch(from).catch(() => null));
    if (answer && answer.ok) return answer;
  }
  return null;
}

/** False if one of them did not start. When something else is said they end early, and that is no failure. */
export async function playSounds(sounds: string[], speed = 1): Promise<boolean> {
  stopSounds();
  const mine = turn;
  for (const sound of sounds) {
    if (!(await play(sound, speed))) return false;
    if (mine !== turn) break;
  }
  return true;
}

function play(address: string, speed: number): Promise<boolean> {
  const sound = player!;
  return new Promise((done) => {
    end = (heard) => {
      end = () => {};
      clearTimeout(look);
      sound.onended = sound.onerror = sound.onpause = null;
      sound.pause();
      done(heard);
    };
    const finish = (heard: boolean) => {
      misses = heard ? 0 : misses + 1;
      end(heard);
    };
    const inMemory = loaded.get(address) !== address && loaded.has(address);
    // Some phones say that a sound is playing when there is only silence, and some forget to say that it is over.
    let at = 0;
    let patience = inMemory ? STARTING : LOADING;
    const lookAgain = () => {
      patience -= LOOK;
      if (sound.currentTime <= at && (at || patience <= 0)) return finish(at > 0);
      at = sound.currentTime;
      look = setTimeout(lookAgain, LOOK);
    };
    let look = setTimeout(lookAgain, LOOK);
    sound.onended = () => finish(true);
    let elsewhere = inMemory ? null : onSite(address);
    sound.onerror = () => {
      if (!elsewhere) return end(false);
      patience = LOADING;
      begin(elsewhere);
      elsewhere = null;
    };
    let resumed = false;
    // A call or another app can stop it, and on some iPhones the phone's voice does.
    sound.onpause = () => {
      if (sound.ended || !sound.paused || resumed) return;
      resumed = true;
      start();
    };
    const start = () => void sound.play().catch(() => {});
    const begin = (from: string) => {
      sound.src = from;
      // A new source goes back to the default speed, so that is what has to change.
      sound.defaultPlaybackRate = sound.playbackRate = speed;
      start();
    };
    begin(loaded.get(address) ?? address);
  });
}

/** Plays what the learner has just said, with the player that may start by itself. False if something else was said before it was over. */
export async function playRecording(sound: Blob): Promise<boolean> {
  const before = misses;
  const address = URL.createObjectURL(sound);
  const playing = playSounds([address]);
  const mine = turn;
  await playing;
  URL.revokeObjectURL(address);
  // One that does not play says nothing about the sound files.
  misses = before;
  return mine === turn;
}

/** Loads the sounds of a round early, so that nobody waits for the network. */
export function loadSounds(sounds: string[]): void {
  for (const address of sounds) {
    if (loaded.has(address)) continue;
    loaded.set(address, address);
    void fetchSound(address)
      .then((answer) => answer?.blob() ?? Promise.reject())
      .then((sound) => loaded.set(address, URL.createObjectURL(sound)))
      .catch(() => loaded.delete(address));
  }
}

if (player && globalThis.document) {
  // Loading it in answer to the first tap is enough to let it start by itself from then on.
  document.addEventListener('click', () => player.paused && player.load(), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return void (misses = 0);
    // Or the play button of the headphones would repeat the last word instead of going on with the music.
    stopSounds();
    player.removeAttribute('src');
    player.load();
  });
}

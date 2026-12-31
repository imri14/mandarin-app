import { hasHan } from './pinyin';
import { hasSounds, isPlaying, playSounds, soundsOf, soundsWork, stopSounds } from './recordings';

let voice: SpeechSynthesisVoice | null = null;
const listeners = new Set<() => void>();

const isMandarin = (v: SpeechSynthesisVoice): boolean => /^(zh|cmn)([-_](Hans[-_])?CN)?$/i.test(v.lang);
/** Apple's robotic voices. They come before the natural one in the list, and tones are harder to hear in them. */
const isRobotic = (v: SpeechSynthesisVoice): boolean => /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/.test(v.name);

/** The best Mandarin voice: a natural one first, then one that works without a connection. */
export function bestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const score = (v: SpeechSynthesisVoice) => (isRobotic(v) ? 0 : 2) + (v.localService ? 1 : 0);
  return voices.filter(isMandarin).sort((a, b) => score(b) - score(a))[0] ?? null;
}

function findVoice(): void {
  const before = voice?.voiceURI;
  voice = bestVoice(speechSynthesis.getVoices());
  if (voice?.voiceURI !== before) listeners.forEach((f) => f());
}

if ('speechSynthesis' in globalThis) {
  findVoice();
  // The voices often load a moment after the page, and not every browser says when.
  speechSynthesis.addEventListener?.('voiceschanged', findVoice);
  setTimeout(findVoice, 1000);
  // Phones let a page speak by itself only after it has spoken in answer to a tap. So the first tap says nothing, silently.
  globalThis.document?.addEventListener('click', () => speechSynthesis.speaking || speechSynthesis.speak(new SpeechSynthesisUtterance('')), { once: true });
}

/** Can the app say Chinese here? The phone's own voice says what has no sound file. */
export const canSpeak = (): boolean => voice !== null || hasSounds();
export const canSay = (text: string, who?: number): boolean => (voice !== null && hasHan(text)) || soundsOf(text, who).length > 0;
export const onVoiceChange = (f: () => void): void => void listeners.add(f);

/** The speed of the sound files, on the scale of the phone's voice. */
export const NORMAL = 0.8;
/** With only one voice on the phone, the woman in a dialogue is a little higher and the man lower. */
const PITCH = [1.15, 0.8];

interface How {
  rate?: number | undefined;
  /** A person in a dialogue. */
  who?: number | undefined;
}
/** What is being said. */
let now: { what: string; over: Promise<void> } | null = null;
/** Only the newest text is said. */
let turn = 0;
/** A short silence between a text that is cut off and the next one, or two voices seem to talk into each other. */
const GAP = 200;
let cutAt = -GAP;

/**
 * Plays the sound files of a text, or lets the phone's voice say it. Ends when the sound does.
 * A sound that is playing is not begun again, for example when a card is turned while its word is heard.
 * An iPhone in silent mode plays sound files, but its voice is silent then, and no page can notice that.
 */
export function speak(text: string, { rate = NORMAL, who }: How = {}): Promise<void> {
  const what = [text, rate, who].join();
  if (now?.what === what && isPlaying()) return now.over;
  hush();
  const mine = turn;
  const over = say(text, rate, who, () => mine === turn).then(() => {
    if (mine === turn) now = null;
  });
  now = { what, over };
  return over;
}

/** Someone who cannot listen right now may not want to be heard either. */
let silent = false;
export const setSilent = (on: boolean): void => void (silent = on);
export const isSilent = (): boolean => silent;
/** For what the app says by itself. A tap on a speaker is always heard. */
export const tell = (text: string, how?: How): Promise<void> => (silent ? Promise.resolve() : speak(text, how));

async function say(text: string, rate: number, who: number | undefined, isNewest: () => boolean): Promise<void> {
  const left = cutAt + GAP - performance.now();
  if (left > 0) await new Promise((go) => setTimeout(go, left));
  if (!isNewest()) return;
  const sounds = soundsWork() ? soundsOf(text, who) : [];
  if (sounds.length && (await playSounds(sounds, rate / NORMAL))) return;
  // The phone would read pinyin as English.
  if (!isNewest() || !voice || !hasHan(text)) return;
  const said = new SpeechSynthesisUtterance(text);
  said.voice = voice;
  said.lang = 'zh-CN';
  said.rate = rate;
  said.pitch = who === undefined ? 1 : PITCH[who]!;
  return new Promise((done) => {
    said.onend = said.onerror = () => done();
    // Phones sometimes forget to say that the voice has stopped.
    setTimeout(done, 3000 + (text.length * 500) / rate);
    speechSynthesis.speak(said);
  });
}

export function hush(): void {
  turn++;
  now = null;
  if (stopSounds()) cutAt = performance.now();
  // Some browsers drop the next word if this is called while nothing is playing.
  if (!voice || !(speechSynthesis.speaking || speechSynthesis.pending)) return;
  speechSynthesis.cancel();
  cutAt = performance.now();
}

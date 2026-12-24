import { playRecording, recordingOf, recordingsWork, stopRecording } from './recordings';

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

/** Is there a Chinese voice on this phone? Sentences and numbers need it. */
export const canSpeak = (): boolean => voice !== null;
export const canSay = (text: string): boolean => canSpeak() || recordingOf(text) !== null;
export const onVoiceChange = (f: () => void): void => void listeners.add(f);

/** A real person says a word that is recorded, and the phone's voice says the rest. Ends when the sound does. */
export async function speak(text: string, { rate = 0.8, pitch = 1 }: { rate?: number | undefined; pitch?: number } = {}): Promise<void> {
  hush();
  // The two speakers of a dialogue are the phone's voice, higher and lower, so they keep it for every line.
  const recording = pitch === 1 && recordingsWork() ? recordingOf(text) : null;
  if (recording && (await playRecording(recording))) return;
  if (!voice) return;
  const said = new SpeechSynthesisUtterance(text);
  said.voice = voice;
  said.lang = 'zh-CN';
  said.rate = rate;
  said.pitch = pitch;
  return new Promise((done) => {
    said.onend = said.onerror = () => done();
    // Phones sometimes forget to say that the voice has stopped.
    setTimeout(done, 3000 + (text.length * 500) / rate);
    speechSynthesis.speak(said);
  });
}

export function hush(): void {
  stopRecording();
  // Some browsers drop the next word if this is called while nothing is playing.
  if (voice && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}

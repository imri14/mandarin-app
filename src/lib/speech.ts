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

export const canSpeak = (): boolean => voice !== null;
export const onVoiceChange = (f: () => void): void => void listeners.add(f);

/** Ends when the voice does. A dialogue has two speakers, one of them lower. */
export function speak(text: string, { rate = 0.8, pitch = 1 }: { rate?: number | undefined; pitch?: number } = {}): Promise<void> {
  if (!voice) return Promise.resolve();
  // Some browsers drop the next word if this is called while nothing is playing.
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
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

/** Stops the voice. Never while nothing is playing, for the reason above. */
export const hush = (): void => {
  if (voice && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
};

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
}

export const canSpeak = (): boolean => voice !== null;
export const onVoiceChange = (f: () => void): void => void listeners.add(f);

export function speak(text: string): void {
  if (!voice) return;
  // Some browsers drop the next word if this is called while nothing is playing.
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const said = new SpeechSynthesisUtterance(text);
  said.voice = voice;
  said.lang = 'zh-CN';
  said.rate = 0.8;
  speechSynthesis.speak(said);
}

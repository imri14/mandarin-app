import { sureWords } from './meter';
import { speaks } from './plan';
import type { State } from './types';

/** Speaking needs words first. With this many words that are known for sure, conversations and recordings of yourself begin. */
export const SPEAK_FROM = 150;
/** What can be chosen in Settings. 0 is right now. */
export const SPEAK_CHOICES = [0, 100, SPEAK_FROM, 200];

export const speakFrom = (state: State): number => state.plan!.speakFrom ?? SPEAK_FROM;
const enough = (state: State): boolean => sureWords(state).length >= speakFrom(state);

/** Looked at when a day begins, so that a day does not change while it goes on. Once open it stays open, also when a few words are forgotten. */
export function openSpeaking(state: State): void {
  if (!speaks(state) && enough(state)) state.plan!.speaks = true;
}

export function chooseSpeakFrom(state: State, words: number): void {
  const plan = state.plan!;
  plan.speakFrom = words;
  plan.speaks = enough(state);
}

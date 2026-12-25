import type { InferenceSession } from 'onnxruntime-web/wasm';

/**
 * Runs the small models that read handwriting and hear Mandarin. Everything happens on the phone.
 * Their files are in `audio/`, because the iPhone app loads that folder last and only over Wi-Fi.
 */
const FOLDER = `${import.meta.env.BASE_URL}audio/`;
export type Ort = typeof import('onnxruntime-web/wasm');

export async function load(name: string): Promise<Response> {
  const answer = await fetch(FOLDER + name);
  if (!answer.ok) throw new Error(`${name} is not there`);
  return answer;
}

/** Does something that takes long only once, and tries again the next time if it did not work. */
export function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | null = null;
  return () =>
    (made ??= make().catch((error: unknown) => {
      made = null;
      throw error;
    }));
}
const engine = once(async (): Promise<Ort> => {
  const [ort, wasmBinary] = await Promise.all([import('onnxruntime-web/wasm'), load('reader/engine.wasm').then((answer) => answer.arrayBuffer())]);
  // More than one thread needs headers that GitHub Pages does not send.
  Object.assign(ort.env.wasm, { numThreads: 1, wasmBinary });
  return ort;
});
/** The engine and some of its models, by the names of their files. */
export async function openModels(...names: string[]): Promise<[Ort, ...InferenceSession[]]> {
  const [ort, ...models] = await Promise.all([engine(), ...names.map(async (name) => (await load(name)).arrayBuffer())]);
  const sessions: InferenceSession[] = [];
  for (const model of models) sessions.push(await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }));
  return [ort, ...sessions];
}

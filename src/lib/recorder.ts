/** Recordings stay on this phone, in their own store. They are too big for the backup file. */
const DB = 'mandarin-recordings';

function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('sounds');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = use(open.result.transaction('sounds', mode).objectStore('sounds'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.transaction!.oncomplete = () => open.result.close();
    };
  });
}

/** Kept as bytes, because some iPhones cannot keep a Blob in a private tab. */
interface Kept {
  bytes: ArrayBuffer;
  type: string;
  /** When it was recorded. */
  at: number;
}

/** False when this browser keeps nothing. */
export const saveRecording = (id: string, sound: Blob): Promise<boolean> =>
  sound.arrayBuffer()
    .then((bytes) => withStore('readwrite', (s) => s.put({ bytes, type: sound.type, at: Date.now() } satisfies Kept, id)))
    .then(() => true, () => false);
/** A File, which knows when it was recorded. The first ones were kept as a Blob, without that time. */
export const loadRecording = (id: string): Promise<Blob | null> =>
  withStore<Kept | Blob | undefined>('readonly', (s) => s.get(id)).then(
    (kept) => (!kept || kept instanceof Blob ? kept ?? null : new File([kept.bytes], id, { type: kept.type, lastModified: kept.at })),
    () => null,
  );

export interface Recording {
  /** Null if nothing was recorded. */
  stop: () => Promise<Blob | null>;
}

export const canRecord = (): boolean => 'MediaRecorder' in globalThis && !!navigator.mediaDevices;
/** Null without a microphone, or when it may not be used. */
export async function record(): Promise<Recording | null> {
  if (!canRecord()) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const pieces: Blob[] = [];
    recorder.ondataavailable = (e) => void pieces.push(e.data);
    const ended = new Promise<Blob | null>((resolve) => {
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const sound = new Blob(pieces, { type: recorder.mimeType });
        resolve(sound.size ? sound : null);
      };
    });
    recorder.start();
    return {
      stop: () => {
        if (recorder.state !== 'inactive') recorder.stop();
        return ended;
      },
    };
  } catch {
    return null;
  }
}

/** Keeps the screen on during a talk or a dialogue, where nothing is tapped. */
export async function stayAwake(): Promise<() => void> {
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  return () => void lock?.release();
}

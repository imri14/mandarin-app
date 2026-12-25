# How the app gets its voice

Everything the app says is a sound file, because an iPhone in silent mode plays those but mutes its own voice. Two real people say most of the words: those files are in `public/audio`. A computer says all the rest: those files are in `public/audio/said`, and this folder makes them.

- `lines.ts` lists everything the app can say, with its pinyin.
- `list.mjs` writes that list to a file.
- `say.py` makes the sound files that are missing and deletes those that no line needs any more. It also writes `src/data/said.json`, where the app looks up which ones there are.

- `say.py` also says the English for **Just listen** (`src/lib/walk.ts`), with [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0, another 350 MB), because it says single English words more clearly. The pronunciations come from the list that belongs to the model, and those that are missing there are in `ENGLISH_WORDS`. And it puts the words of the real people into the same form as all other files, so that the app can join them to one long sound.

- `syllables.ts` lists the single syllables that are easy to mix up with those of the words, by the rules in `src/lib/mixups.ts`.
- `syllables.py` loads their recordings from Audio-CMN into `public/audio/syllables`, and writes `src/data/syllables.json`.

After a change on `main`, the action **Make sound files** does all of this by itself, puts the new files on `main` and publishes the app again. That takes a few minutes for a few lines, and about an hour for all of them. Until then the phone's voice says the new lines.

## When the app gets something new to say

Add it to `lines()` in `lines.ts`. Nothing else is needed, because `speak()` finds a file by its text. `npm test` fails if a line does not fit its pinyin, and names things in the known kinds of questions that are not in the list.

Numbers, times and dates come from a fixed set for each kind (`size` in `src/lib/drills.ts`, `VERSIONS` in `src/lib/sentences.ts`), so that each of them can have a file.

The four voices take turns. If one of them does not say a text clearly, give that text another voice in `src/data/voices.json`: 0 and 2 are women, 1 and 3 are men. The voice is part of the file's name, so the action makes the new file and deletes the old one.

## On a computer

Needs Node.js 22 and Python 3.13 or newer.

```
npm install
pip install lameenc miniaudio numpy onnx onnxruntime
node voices/list.mjs lines.json syllables.json
python voices/say.py lines.json
python voices/syllables.py syllables.json
```

`say.py` downloads the voice model first (370 MB). It is [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) under the licence [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), packed by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). It gets the pinyin and not the characters, so every reading and every tone is certain. `third_tones` changes a third tone before another one, as people do when they talk. The model has two weak spots, which `say.py` mends: it adds a sound after a short word if nothing limits the length of each sound, and it lets some first tones fall.

To make a line again, for example after a change in `say.py`, delete its file and run these commands again.

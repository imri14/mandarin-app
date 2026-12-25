# How the app hears Mandarin

- `make-models.py` gets the model, `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20`. Its files are `hear.onnx`, `remember.onnx`, `decide.onnx` and `sounds.txt` in `public/audio/ear`, 5.4 MB together.
- `tones.json` there is the net for the melody, with two layers of 64 and 32. It gets the height and the loudness of the voice around a syllable, and says which of the five tones it is. It has learned from 17,500 syllables in the words of [Audio-CMN](https://github.com/hugolpz/audio-cmn), and from 1,100 sentences by the computer voices of this app, in which many tones were changed on purpose.

## How well it works

Measured with the finished parts in a browser, on 25 December 2026:

| Recordings | Result |
| --- | --- |
| 206 sentences by real people from AISHELL-3, all right | 6 of 1,521 syllables were called wrong (0.4%) |
| 300 sentences by computer voices, the syllables that were right | 1.6% were called wrong |
| The same sentences, 148 wrong tones | 58% were found |
| The same sentences, 75 wrong sounds | 71% were found |

The melody alone gets the tone of single words by real people right in 93% of the cases, and in quick sentences in 60%. It was not tested with learners yet. `SURE` and `MELODY` in `src/lib/ear/check.ts` say how strict it is: with a smaller `SURE` it finds more, and calls more right syllables wrong.

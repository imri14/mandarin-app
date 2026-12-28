"""Makes the sound files for everything the app says that no person has recorded.

  node voices/list.mjs lines.json
  python voices/say.py lines.json

The voice is Kokoro v1.1-zh (Apache 2.0). It gets the pinyin, not the characters, so every reading and every tone is certain.
The English for listening without the hands is said by Kokoro v1.0 (Apache 2.0), and the words of real people are only put into the same form.
Files that are there already are kept, and files that no line needs any more are deleted.
"""
import hashlib
import json
import re
import sys
import tarfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from urllib.request import urlretrieve

import lameenc
import miniaudio
import numpy as np
import onnx
import onnxruntime as ort

APP = Path(__file__).parent.parent
FOLDER = APP / 'public/audio/said'
LIST = APP / 'src/data/said.json'
MODEL = 'kokoro-multi-lang-v1_1'
# The older model says single English words more clearly.
ENGLISH_MODEL = 'kokoro-multi-lang-v1_0'
SOURCE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{}.tar.bz2'
# The files that are needed from each model, as they were when the voices were checked. The packed file around them may change.
FILES = {
    MODEL: {
        'model.onnx': '99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f',
        'tokens.txt': '931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14',
        'voices.bin': 'e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c',
    },
    ENGLISH_MODEL: {
        'model.onnx': 'b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11',
        'tokens.txt': '6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425',
        'voices.bin': '1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29',
        'lexicon-us-en.txt': '7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14',
    },
}
RATE = 24000
# The number of a voice in the model, and its speed. In the order of VOICES in src/lib/recordings.ts: woman, man, woman, man.
SPEAKERS = [(54, 1.0), (91, 1.0), (52, 0.87), (94, 1.1)]

# The numbers of two more kinds of lines, as in recordings.ts, and the English voice, Bella.
ENGLISH, PERSON = 4, 5
ENGLISH_SPEAKER = 2

# No sound is longer than this, in frames of 25 ms, or a short word ends in an extra 啊.
LONGEST = 12
# A last first or third tone has a little more time.
LONGEST_LAST = 16
# With a short silence at the start the men swallow the first word of a sentence. With a long one, short words and the women get an extra sound.
SILENCE = 12
SILENCE_MEN = 40
# A first tone is at most this many semitones lower than the highest sound before it, and the last one at least this loud, as a share of the line.
LOWER = 2.5
LOUD = 0.4

# Where the model works out how high and how loud the voice is.
CURVES = {'pitch': '/If', 'loudness': '/If_1'}

# How the model writes each sound.
INITIALS = dict(zip('b p m f d t n l g k h j q x zh ch sh r z c s'.split(), 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ'))
FINALS = dict(pair.split('=') for pair in (
    'a=ㄚ o=ㄛ e=ㄜ ie=ㄝ ai=ㄞ ei=ㄟ ao=ㄠ ou=ㄡ an=ㄢ en=ㄣ ang=ㄤ eng=ㄥ er=ㄦ i=ㄧ u=ㄨ v=ㄩ ii=ㄭ iii=十 ve=月 ia=压 ian=言 iang=阳 '
    'iao=要 in=阴 ing=应 iong=用 iou=又 ong=中 ua=穵 uai=外 uan=万 uang=王 uei=为 uen=文 ueng=瓮 uo=我 van=元 vn=云').split())
# Syllables without an initial, and short spellings, written out.
WHOLE = dict(pair.split('=') for pair in (
    'yi=i ya=ia ye=ie yao=iao you=iou yan=ian yin=in yang=iang ying=ing yong=iong yu=v yue=ve yuan=van yun=vn '
    'wu=u wa=ua wo=uo wai=uai wei=uei wan=uan wen=uen wang=uang weng=ueng').split())
SHORT = {'iu': 'iou', 'ui': 'uei', 'un': 'uen', 'ue': 've'}


# How English words sound that the model's own list does not have, or has in another meaning.
ENGLISH_WORDS = dict(pair.split('=') for pair in (
    "animals=ˈænəməlz arrived=əɹˈIvd bookshop=bˈʊkʃˌɑp dogs=dˈɔɡz family's=fˈæməliz hobbies=hˈɑbiz lived=lˈɪvd live=lˈɪv minutes=mˈɪnəts "
    "movies=mˈuviz noticed=nˈOtəst parents=pˈɛɹənts puts=pˈʊts questions=kwˈɛsʧənz that's=ðˈæts towards=tˈɔɹdz vegetables=vˈɛʤtəbəlz tv=tˌivˈi what's=wˈʌts "
    "where's=wˈɛɹz xi'an=ʃˌiˈɑn mr=mˈɪstəɹ am=ˌAˈɛm pm=pˌiˈɛm used=jˈust 15=fˌɪftˈin 500=fˈIv_hˈʌndɹəd").split())
# Small words are weak in front of others.
WEAK = dict(pair.split('=') for pair in 'a=ə an=ən and=ənd at=ət for=fəɹ from=fɹəm of=əv the=ðə to=tə was=wəz'.split())


def sounds(syllable):
    """xue2 as the model writes it."""
    letters, tone = syllable[:-1].replace('ü', 'v'), syllable[-1]
    r = letters.endswith('r') and letters != 'er'
    if r:
        letters = letters[:-1]
    if letters in WHOLE:
        initial, final = '', WHOLE[letters]
    else:
        initial = re.match('[zcs]h|[bpmfdtnlgkhjqxrzcs]|', letters)[0]
        final = letters[len(initial):]
        if initial in ('j', 'q', 'x'):
            final = re.sub('^u', 'v', final)
        final = SHORT.get(final, final)
        if final == 'i' and initial in ('z', 'c', 's'):
            final = 'ii'
        if final == 'i' and initial in ('zh', 'ch', 'sh', 'r'):
            final = 'iii'
    return (INITIALS[initial] if initial else '') + FINALS[final] + ('R' if r else '') + (tone if tone != '0' else '5')


def third_tones(words, characters):
    """A third tone before another one becomes a second tone. `words` is what is said without a stop, each word a list of syllables."""
    syllables = [s for w in words for s in w]
    starts = {sum(map(len, words[:i])) for i in range(len(words))}

    def stops(i):
        """Is there a small stop before syllable i? 上午九点五十 is 上午, 九点 and 五十. 请给我两杯茶 is 请给我 and 两杯茶."""
        before = characters[:i]
        return (before[-1] in '点百' or (i in starts and characters[i] in '五九两几') or before.endswith(('给我', '给你', '小朋友'))
                or (before.endswith('五') and characters[i] in '早晚'))

    def change(start, end):
        """All of these are third tones."""
        cut = None
        if end - start > 3:
            # 我也很好 is 我也 and 很好.
            cut = min((i for i in starts if start < i < end), key=lambda i: abs(2 * i - start - end), default=None)
        elif end - start == 3 and start + 1 in starts and start + 2 not in starts:
            # 我可以 is 我 and 可以.
            cut = start + 1
        if cut:
            change(start, cut)
            change(cut, end)
        else:
            for i in range(start, end - 1):
                syllables[i] = syllables[i][:-1] + '2'

    start = 0
    for i in range(1, len(syllables) + 1):
        if i == len(syllables) or syllables[i][-1] != '3' or syllables[i - 1][-1] != '3' or stops(i):
            if syllables[start][-1] == '3':
                change(start, i)
            start = i
    left = iter(syllables)
    return [[next(left) for _ in w] for w in words]


def written(line):
    """A line as the model writes it."""
    # 儿 after another syllable is only the r at its end: 哪儿 is nar3, but 二 is er4.
    characters = re.sub(r'\W', '', line['hanzi'])
    out, at = '', 0
    for phrase in re.findall(r'[^,.?!]+|[,.?!]', line['say']):
        phrase = phrase.strip()
        if phrase in ',.?!':
            out += phrase
            continue
        words = [re.findall(r'[a-zü]+\d', w) for w in phrase.split()]
        mine = ''
        for syllable in sum(words, []):
            mine += characters[at]
            at += 2 if re.fullmatch(r'(?!er)\w+r\d', syllable) else 1
        out += '/'.join(''.join(map(sounds, w)) for w in third_tones(words, mine))
    assert at == len(characters), line
    return out if out[-1] in '.?!' else out + '.'


def english(text):
    """An English text as the model writes it."""
    text = re.sub(r'\b([ap])\.m\.', r'\1m', text.lower().replace('’', "'")).replace('mr.', 'mr')
    parts = re.findall(r"[a-z0-9']+|[,.?!]", text)
    out = ''
    for part, after in zip(parts, [*parts[1:], '.']):
        if part in ',.?!':
            out = out.rstrip() + part + ' '
            continue
        weak = WEAK.get(part) if after not in ',.?!' else None
        # I am has the same letters as a.m.
        own = None if part == 'am' and 'i am' in text else ENGLISH_WORDS.get(part)
        out += (weak or own or lexicon[part]).replace('_', ' ') + ' '
    out = out.rstrip()
    return out if out[-1] in '.?!' else out + '.'


def finish(sound):
    """Cuts the silence at both ends and makes every file equally loud."""
    level = np.sqrt(np.convolve(sound**2, np.ones(480) / 480, 'same'))
    loud = np.where(level > 0.02 * level.max())[0]
    start, end = max(0, loud[0] - 1200), min(len(sound), loud[-1] + 3600)
    sound = sound[start:end] * (0.125 / np.sqrt(np.mean(sound[loud] ** 2)))
    peak = np.abs(sound).max()
    if peak > 0.9:
        # Only the few highest peaks get lower.
        over = np.abs(sound) > 0.7
        sound[over] = np.sign(sound[over]) * (0.7 + 0.2 * np.tanh((np.abs(sound[over]) - 0.7) / 0.2))
    fade = np.linspace(0, 1, 240)
    sound[:240] *= fade
    sound[-240:] *= fade[::-1]
    return sound


def mp3(sound):
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(40)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    encoder.silence()
    return bytes(encoder.encode((sound * 32767).astype(np.int16).tobytes()) + encoder.flush())


def fetch(model, folder):
    """Each model has about 350 MB, so they are not in the repository."""
    archive, _ = urlretrieve(SOURCE.format(model))
    with tarfile.open(archive) as files:
        files.extractall(folder, [f'{model}/{name}' for name in FILES[model]], filter='data')


def check(model, folder):
    for name, right in FILES[model].items():
        with open(folder / model / name, 'rb') as file:
            assert hashlib.file_digest(file, 'sha256').hexdigest() == right, f'{name} is not the one that was checked'


def reads(node):
    """Everything that a part of the model needs, also inside its loops."""
    return [*node.input, *(name for a in node.attribute if a.HasField('g') for inner in a.g.node for name in reads(inner))]


def prepare(folder):
    """Cuts the model in two: plan.onnx tells how long, how high and how loud each sound is, and sing.onnx says it, with changes to these."""
    if (folder / 'sing.onnx').exists():
        return
    model = onnx.load(folder / 'model.onnx')
    graph = model.graph
    # Without a limit, the last sound of a short line goes on and ends in an extra 啊 or 呀.
    [at] = [i for i, n in enumerate(graph.node) if n.op_type == 'Clip' and n.input[0] == '/Round_output_0']
    graph.node[at].input[0] = 'length'
    graph.node.insert(at, onnx.helper.make_node('Min', ['/Round_output_0', 'longest'], ['length']))
    graph.input.append(onnx.helper.make_tensor_value_info('longest', onnx.TensorProto.FLOAT, [1, None]))
    for name, node in CURVES.items():
        [at] = [i for i, n in enumerate(graph.node) if n.name == node]
        curve = graph.node[at].output[0]
        graph.node[at].output[0] = name
        graph.node.insert(at + 1, onnx.helper.make_node('Add', [name, f'more_{name}'], [curve]))
        graph.input.append(onnx.helper.make_tensor_value_info(f'more_{name}', onnx.TensorProto.FLOAT, [1, None]))
    audio, lengths = [o.name for o in graph.output]
    onnx.save(model, folder / 'sing.onnx')

    needed, nodes = {lengths, *CURVES}, []
    for node in reversed(graph.node):
        if needed & set(node.output):
            nodes.insert(0, node)
            needed.update(reads(node))
    inputs, weights = ([x for x in part if x.name in needed] for part in (graph.input, graph.initializer))
    outputs = [graph.output[1], *(onnx.helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, [1, None]) for name in CURVES)]
    plan = onnx.helper.make_graph(nodes, 'plan', inputs, outputs, weights)
    onnx.save(onnx.helper.make_model(plan, opset_imports=model.opset_import, ir_version=model.ir_version), folder / 'plan.onnx')


def start(file):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    return ort.InferenceSession(file, options, providers=['CPUExecutionProvider'])


def letters_and_voices(folder):
    """The number of each letter, and the voices."""
    ids = {l[0]: int(l[1:].split()[-1]) for l in (folder / 'tokens.txt').read_text('utf8').split('\n') if l}
    return ids, np.fromfile(folder / 'voices.bin', dtype=np.float32).reshape(-1, 510, 256)


def load(folder):
    """Each model only if it is there, because it is only there if a line needs it."""
    global plan, sing, ids, styles, reader, english_ids, english_styles, lexicon
    if (folder / MODEL).exists():
        plan, sing = (start(folder / MODEL / f'{name}.onnx') for name in ('plan', 'sing'))
        ids, styles = letters_and_voices(folder / MODEL)
    if (folder / ENGLISH_MODEL).exists():
        reader = start(folder / ENGLISH_MODEL / 'model.onnx')
        english_ids, english_styles = letters_and_voices(folder / ENGLISH_MODEL)
        lexicon = {}
        for line in (folder / ENGLISH_MODEL / 'lexicon-us-en.txt').read_text('utf8').splitlines():
            word, _, letters = line.partition(' ')
            lexicon.setdefault(word, letters.replace(' ', ''))


def level(text, lengths, pitch, loudness):
    """What to add to the pitch and the loudness, so that a first tone is high and level. In 星期一 the model lets all three of them fall."""
    semitones = lambda n: 2 ** (n / 12)
    goal, loud = pitch.copy(), loudness.copy()
    # The model starts with a silent sound. The pitch has two steps for each of its frames.
    ends = 2 * np.cumsum(lengths)
    begin = start = ends[0]
    before = None
    for i, c in enumerate(text, 1):
        if c in ',.?!/':
            start = ends[i]
            if c != '/':
                begin, before = start, None
        elif c in '12345':
            steps = np.arange(start, ends[i])
            start = ends[i]
            sound = steps[pitch[steps] > 40]
            so_far = pitch[begin:ends[i]]
            so_far = so_far[so_far > 40]
            last = text[i:i + 1] in ('', *',.?!')
            if c == '2' and last and len(so_far):
                # The last 文 of 中文 can fall as 问 does.
                sound = np.arange(ends[i - 2], min(ends[i - 1] + 6, ends[i]))
                third = max(len(sound) // 3, 1)
                if np.median(pitch[sound[-third:]]) < np.median(pitch[sound[:third]]):
                    goal[sound] = np.percentile(so_far, 95) * np.linspace(0.7, 0.95, len(sound))
                    loud[sound] = np.maximum(loud[sound], np.median(loudness[pitch > 40]) * LOUD)
            if c != '1':
                before = None
                continue
            line, n = pitch[sound], len(sound)
            if n < 4 or not len(so_far):
                high = end = 0
            else:
                high = np.median(line[n // 8:max(n * 2 // 3, n // 8 + 3)])
                end = np.median(line[n * 3 // 4:n * 7 // 8 + 1])
            # Of several first tones in a row, each is at most a little lower than the one before.
            want = high if before is None else np.clip(high, before * semitones(-1), before * semitones(1))
            # The last sound of 三十一 falls so low that it is heard as 三十亿.
            want = max(want, np.percentile(so_far, 95) * semitones(-LOWER)) if len(so_far) else want
            if want and (end < want * semitones(-2) or high < want * semitones(-1)):
                if last:
                    # There the voice can stop before the sound is over.
                    sound = steps[(pitch[steps] > 40) | ((steps >= ends[i - 2]) & (steps < ends[i - 1]))]
                    loud[sound] = np.maximum(loud[sound], np.median(loudness[pitch > 40]) * LOUD)
                shape = np.maximum(pitch[sound], 40)
                shape = np.where(pitch[sound] > 40, shape / np.median(shape), 1)
                goal[sound] = want * np.clip(shape, 0.7, 1.4) ** 0.2
            before = want or None
    smooth = lambda change: np.convolve(np.pad(change, 3, 'edge'), np.ones(7) / 7, 'valid')[None].astype(np.float32)
    return smooth(goal - pitch), smooth(loud - loudness)


def longest(text, voice):
    tones = [i for i, c in enumerate(text) if c in '12345']
    silence = SILENCE_MEN if voice % 2 and len(tones) > 3 else SILENCE
    return [silence, *(LONGEST_LAST if c in '13' and i == tones[-1] else LONGEST for i, c in enumerate(text)), LONGEST]


def speak(text, voice):
    speaker, speed = SPEAKERS[voice]
    tokens = [ids[c] for c in text]
    given = {
        'tokens': np.array([[0, *tokens, 0]], dtype=np.int64),
        'style': styles[speaker, len(tokens)][None],
        'speed': np.array([speed], dtype=np.float32),
        'longest': np.array([longest(text, voice)], dtype=np.float32),
    }
    pitch, loudness = level(text, *(x.reshape(-1) for x in plan.run(None, given)))
    return sing.run(['audio'], {**given, 'more_pitch': pitch, 'more_loudness': loudness})[0].reshape(-1)


def speak_english(text):
    tokens = [english_ids[c] for c in english(text)]
    given = {
        'tokens': np.array([[0, *tokens, 0]], dtype=np.int64),
        'style': english_styles[ENGLISH_SPEAKER, len(tokens)][None],
        'speed': np.array([1], dtype=np.float32),
    }
    return reader.run(['audio'], given)[0].reshape(-1)


def recorded(name):
    """A word by a real person."""
    sound = miniaudio.decode_file(str(APP / 'public/audio' / name), miniaudio.SampleFormat.FLOAT32, 1, RATE)
    return np.array(sound.samples, dtype=np.float32)


def make(line):
    if line['voice'] == ENGLISH:
        try:
            sound = speak_english(line['say'])
        except KeyError as word:
            # One new word must not keep all other lines without a sound. Until it is in ENGLISH_WORDS, the phone's own voice says it.
            print(f"::warning::No sound file for '{line['say']}', because the voice does not know {word}. Add it to ENGLISH_WORDS.", flush=True)
            return
    elif line['voice'] == PERSON:
        sound = recorded(line['say'])
    else:
        sound = speak(written(line), line['voice'])
    (FOLDER / f"{line['file']}.mp3").write_bytes(mp3(finish(sound)))


if __name__ == '__main__':
    lines = json.loads(Path(sys.argv[1]).read_text('utf8'))
    FOLDER.mkdir(parents=True, exist_ok=True)
    needed = {l['file'] for l in lines}
    for file in FOLDER.glob('*.mp3'):
        if file.stem not in needed:
            file.unlink()
    new = [l for l in lines if not (FOLDER / f"{l['file']}.mp3").exists()]
    print(len(lines), 'sound files,', len(new), 'of them new', flush=True)
    if new:
        models = Path(sys.argv[2] if len(sys.argv) > 2 else '.')
        for model in {ENGLISH_MODEL if l['voice'] == ENGLISH else MODEL for l in new if l['voice'] != PERSON}:
            if not (models / model).exists():
                fetch(model, models)
            check(model, models)
        if (models / MODEL).exists():
            prepare(models / MODEL)
        with ProcessPoolExecutor(4, initializer=load, initargs=(models,)) as pool:
            for i, _ in enumerate(pool.map(make, new), 1):
                if i % 100 == 0:
                    print(i, flush=True)
    names = sorted(f.stem for f in FOLDER.glob('*.mp3'))
    LIST.write_text('[\n' + ',\n'.join('  ' + ', '.join(f'"{n}"' for n in names[i:i + 12]) for i in range(0, len(names), 12)) + '\n]\n', 'utf8')

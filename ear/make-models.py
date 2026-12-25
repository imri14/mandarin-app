"""Gets the small model that hears Mandarin, from the project sherpa-onnx (Apache 2.0).

    python ear/make-models.py <repository folder>

The job "Get the model that hears" runs it after a change in this folder. The model is made to notice single words in
Chinese and English. It writes down sounds with their tones and not characters, so it can hear what a learner really says.
"""
import hashlib, io, sys, tarfile
from pathlib import Path
from urllib.request import urlopen

NAME = 'sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20'
SOURCE = f'https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/{NAME}.tar.bz2'
SHA256 = '68447f4fbc67e70eee3a93961f36e81e98f47aef73ce7e7ca00885c6cd3616a6'
FILES = {
    'encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx': 'hear.onnx',
    'decoder-epoch-13-avg-2-chunk-16-left-64.onnx': 'remember.onnx',
    'joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx': 'decide.onnx',
    'tokens.txt': 'sounds.txt',
}

archive = urlopen(SOURCE).read()
assert hashlib.sha256(archive).hexdigest() == SHA256, 'This is not the model that was checked'
out = Path(sys.argv[1]) / 'public/audio/ear'
out.mkdir(parents=True, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(archive)) as files:
    for name, short in FILES.items():
        (out / short).write_bytes(files.extractfile(f'{NAME}/{name}').read())
        print(short, (out / short).stat().st_size)

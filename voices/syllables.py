"""Loads the recordings of single syllables that the app needs for sounds that are easy to mix up.

  node voices/list.mjs lines.json syllables.json
  python voices/syllables.py syllables.json

They are from Audio-CMN (CC BY-SA 4.0), said by Chen Wang. Files that are there already are kept, and files that nothing needs any more are deleted.
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

APP = Path(__file__).parent.parent
FOLDER = APP / 'public/audio/syllables'
LIST = APP / 'src/data/syllables.json'
# This version of the collection, so that the files never change.
SOURCE = 'https://raw.githubusercontent.com/hugolpz/audio-cmn/3b48e380c5eb5d23c1d3d815d52c182a812c81c8/64k/syllabs/cmn-{}.mp3'
# Smaller than this it is no sound.
LEAST = 2000


def load(name):
    """False for a syllable that was not recorded."""
    try:
        with urlopen(SOURCE.format(name), timeout=30) as answer:
            sound = answer.read()
    except HTTPError as error:
        if error.code == 404:
            return False
        raise
    if len(sound) < LEAST:
        return False
    (FOLDER / f'{name}.mp3').write_bytes(sound)
    return True


if __name__ == '__main__':
    needed = json.loads(Path(sys.argv[1]).read_text('utf8'))
    FOLDER.mkdir(parents=True, exist_ok=True)
    for file in FOLDER.glob('*.mp3'):
        if file.stem not in needed:
            file.unlink()
    new = [n for n in needed if not (FOLDER / f'{n}.mp3').exists()]
    with ThreadPoolExecutor(8) as pool:
        found = sum(pool.map(load, new))
    print(len(needed), 'syllables,', found, 'of them new,', len(new) - found, 'not recorded')
    names = sorted(f.stem for f in FOLDER.glob('*.mp3'))
    LIST.write_text('[\n' + ',\n'.join('  ' + ', '.join(f'"{n}"' for n in names[i:i + 12]) for i in range(0, len(names), 12)) + '\n]\n', 'utf8')

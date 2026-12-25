"""Makes the two small models that read handwriting, from PP-OCRv6 small (Apache 2.0).

    pip install rapidocr onnxruntime onnx numpy
    python reader/make-models.py <repository folder>

The job "Make the handwriting reader" runs it after a change in this folder.

The detector stays as it is. The reader keeps only common Chinese characters and what is on a keyboard, because it knows
18,710 characters and the app never needs the others. Both are saved with half precision, and are widened again when they
are loaded, so that the app loads 12 MB and not 31 MB.
"""
import json, re, sys
from pathlib import Path

import numpy as np
import onnx
import rapidocr
from onnx import TensorProto, helper, numpy_helper

repo = Path(sys.argv[1])
models = Path(rapidocr.__file__).parent / 'models'
out = repo / 'public/audio/reader'
out.mkdir(parents=True, exist_ok=True)


def halve(model):
    """Weights as 16-bit numbers, each with a Cast in front of its first use."""
    graph, casts = model.graph, []
    for tensor in graph.initializer:
        if tensor.data_type != TensorProto.FLOAT or np.prod(tensor.dims) < 64:
            continue
        name, values = tensor.name, numpy_helper.to_array(tensor)
        tensor.CopyFrom(numpy_helper.from_array(values.astype(np.float16), name + '_half'))
        casts.append(helper.make_node('Cast', [name + '_half'], [name], to=TensorProto.FLOAT))
    nodes = list(graph.node)
    del graph.node[:]
    graph.node.extend(casts + nodes)


def keep(model, places):
    """Only these characters are left in the last layer."""
    size = 18710
    weights = {t.name: t for t in model.graph.initializer}
    for tensor in weights.values():
        if size in tensor.dims:
            values = numpy_helper.to_array(tensor)
            tensor.CopyFrom(numpy_helper.from_array(np.take(values, places, axis=list(tensor.dims).index(size)), tensor.name))
            print('cut', tensor.name, list(tensor.dims))


def constants_to_weights(model):
    nodes = [n for n in model.graph.node if n.op_type != 'Constant']
    for n in model.graph.node:
        if n.op_type == 'Constant':
            tensor = n.attribute[0].t
            tensor.name = n.output[0]
            model.graph.initializer.append(tensor)
    del model.graph.node[:]
    model.graph.node.extend(nodes)


detector = onnx.load(models / 'PP-OCRv6_det_small.onnx')
constants_to_weights(detector)
halve(detector)
onnx.save(detector, out / 'find.onnx')

reader = onnx.load(models / 'PP-OCRv6_rec_small.onnx')
known = next(p.value for p in reader.metadata_props if p.key == 'character').split('\n')
common = {bytes((a, b)).decode('gbk', 'ignore') for a in range(0xB0, 0xD8) for b in range(0xA1, 0xFF)}
in_app = set(re.findall(r'[\u4e00-\u9fff]', ''.join(p.read_text() for p in (repo / 'src/data').glob('*.json'))))
wanted = common | in_app | {chr(c) for c in range(0x21, 0x7F)}
kept = [(i + 1, c) for i, c in enumerate(known) if c in wanted]
print('kept', len(kept), 'missing from the reader', sorted(in_app - {c for _, c in kept}))
constants_to_weights(reader)
keep(reader, [0] + [i for i, _ in kept])
del reader.metadata_props[:]
del reader.graph.value_info[:]
reader.graph.output[0].type.tensor_type.shape.dim[2].dim_value = len(kept) + 1
halve(reader)
onnx.save(reader, out / 'read.onnx')
(out / 'characters.txt').write_text(''.join(c for _, c in kept))

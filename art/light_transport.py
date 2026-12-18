"""Bake short-range visibility into the rigid car meshes using Blender's BVH.
Run with blender --background --factory-startup --python art/light_transport.py -- kaido tsuru.
Use --study to put a comparison copy in .qa. Run after exporting the cars.
"""
import json
import math
import struct
import sys
import time
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
CHANNEL = '_CAVITY'
ZERO = Vector((0, 0, 0))
SKIP = {'Glass', 'Mirror', 'Optic', 'Head', 'Tail', 'Vermilion', 'Instruments', 'BrakeBar', 'Amber', 'Reversing'}
MOVING = ('Hub_', 'Spin_', 'Steering', 'Tach', 'Speed', 'Boost')


def placement(node):
    if 'matrix' in node:
        flat = node['matrix']
        return Matrix(tuple(flat[i:i+4] for i in range(0, 16, 4))).transposed()
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    return Matrix.LocRotScale(Vector(node.get('translation', ZERO)), Quaternion((w, x, y, z)),
                              Vector(node.get('scale', (1, 1, 1))))


def primitive_data(model, data, index):
    a = model['accessors'][index]
    v = model['bufferViews'][a['bufferView']]
    offset = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = {'SCALAR': 1, 'VEC3': 3}[a['type']]
    fmt = {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}[a['componentType']]
    unit = struct.Struct('<' + fmt * n)
    stride = v.get('byteStride', unit.size)
    for i in range(a['count']):
        value = unit.unpack_from(data, offset+i*stride)
        yield Vector(value) if n == 3 else value[0]


def cosine_disk(count):
    # A Fibonacci disk lifts to a cosine-weighted hemisphere. Use one
    # coherent pattern on neighbouring vertices, including hard seams.
    result = []
    for i in range(count):
        a = (i+.5)/count
        b = i*2.399963229728653
        result.append(Vector((math.sqrt(a)*math.cos(b), math.sqrt(a)*math.sin(b), math.sqrt(1-a))))
    return result


def occlusion(bvh, pos, n, hemisphere):
    # Rotation from the north pole without a discontinuity at the horizon.
    if n.z < -.99999:
        rot = Matrix.Diagonal(Vector((1., -1., -1.)))
    else:
        a = 1. / (1. + n.z)
        b = -n.x*n.y*a
        rot = Matrix(((1.-n.x*n.x*a, b, n.x), (b, 1.-n.y*n.y*a, n.y), (-n.x, -n.y, n.z)))
    origin = pos + n*.00118
    tight = shelter = 0.
    trace = bvh.ray_cast
    for ray in hemisphere:
        dist = trace(origin, rot @ ray, .83)[3]
        if dist is None:
            continue
        tight += 1./(1. + (dist/.037)**2)
        shelter += (1.-dist/.83)**2
    scale = 255./len(hemisphere)
    return round(tight*scale), round(shelter*scale)


def bake(name, study, count):
    source = ROOT / 'public' / 'models' / (name+'.glb')
    dest = ROOT / '.qa' / (name+'-bake.glb') if study else source
    raw = source.read_bytes()
    gltf, version, size, length, tag = struct.unpack_from('<4sIII4s', raw)
    assert gltf == b'glTF' and version == 2 and size == len(raw) and tag == b'JSON'
    model = json.loads(raw[20:20+length])
    binary = bytearray(raw[28+length:28+length+model['buffers'][0]['byteLength']])
    assert len(model['buffers']) == 1
    receivers = {}
    geometry = {}
    static_verts, static_triangles = [], []
    local_bvh = {}
    start = time.monotonic()

    def scan(index, parent, moving=None):
        node = model['nodes'][index]
        label = node.get('name', '')
        transform = parent @ placement(node)
        if not moving and label.startswith(MOVING):
            moving = label
        if 'mesh' in node:
            for shape in model['meshes'][node['mesh']]['primitives']:
                material = model['materials'][shape['material']].get('name', '')
                if material in SKIP:
                    continue
                attrs = shape['attributes']
                key = attrs['POSITION']
                if key not in geometry:
                    src = list(primitive_data(model, binary, key))
                    normals = list(primitive_data(model, binary, attrs['NORMAL']))
                    indices = list(primitive_data(model, binary, shape['indices']))
                    geometry[key] = (src, normals, indices)
                src, normals, indices = geometry[key]
                vtx = [transform @ v for v in src]
                vertices, triangles = local_bvh.setdefault(moving, ([], [])) if moving else (static_verts, static_triangles)
                base = len(vertices)
                vertices.extend(vtx)
                triangles.extend(zip(*[iter([base+i for i in indices])]*3))
                if key not in receivers:
                    normal = transform.to_3x3().inverted().transposed()
                    receivers[key] = (moving, vtx, [(normal @ n).normalized() for n in normals], [])
                receivers[key][3].append(attrs)
        for kid in node.get('children', []):
            scan(kid, transform, moving)

    for index in model['scenes'][model.get('scene', 0)]['nodes']:
        scan(index, Matrix.Identity(4))
    # Moving rigid assemblies occlude themselves, never the stationary
    # shell. This avoids 'painted' shadows after turning the steering wheel.
    trees = {None: BVHTree.FromPolygons(static_verts, static_triangles, all_triangles=True)}
    for group, (verts, tris) in local_bvh.items():
        trees[group] = BVHTree.FromPolygons(verts, tris, all_triangles=True)
    direction = cosine_disk(count)
    unique = sum(len(v) for _, v, _, _ in receivers.values())
    print(name, 'vertices', unique, 'rays/side', count, flush=True)
    done = 0
    for key, (moving, verts, normals, materials) in receivers.items():
        tree = trees[moving]
        values = bytearray()
        for pos, normal in zip(verts, normals):
            if normal.length_squared < .85:
                values.extend((0, 0, 0, 0))
                continue
            values.extend(occlusion(tree, pos, normal, direction))
            values.extend(occlusion(tree, pos, -normal, direction))
        reference = materials[0].get(CHANNEL)
        if reference is None:
            if len(binary)%4:
                binary.extend(bytes(4-len(binary)%4))
            view = len(model['bufferViews'])
            model['bufferViews'].append(dict(buffer=0, byteLength=len(values), byteOffset=len(binary), target=34962))
            reference = len(model['accessors'])
            model['accessors'].append(dict(bufferView=view, componentType=5121, normalized=True, count=len(verts), type='VEC4'))
            binary.extend(values)
        else:
            view = model['bufferViews'][model['accessors'][reference]['bufferView']]
            assert view['byteLength'] == len(values)
            offset = view['byteOffset']
            binary[offset:offset+len(values)] = values
        for attrs in materials:
            attrs[CHANNEL] = reference
        done += len(verts)
        if done//25000 != (done-len(verts))//25000:
            print(name, done, '/', unique, 'vertices', round(time.monotonic()-start, 2), 's', flush=True)
    model['buffers'][0]['byteLength'] = len(binary)
    js = json.dumps(model, separators=(',', ':')).encode('utf8')
    js += b' ' * (-len(js)%4)
    binary.extend(bytes(-len(binary)%4))
    out = struct.pack('<4sIII4s', b'glTF', 2, 28+len(js)+len(binary), len(js), b'JSON') + js
    out += struct.pack('<I4s', len(binary), b'BIN\0') + binary
    if dest == source and source.read_bytes() != raw:
        raise RuntimeError('New Blender export detected, rerun the bake')
    tmp = dest.with_suffix('.baking')
    tmp.write_bytes(out)
    tmp.replace(dest)
    print(name, 'finished', len(out), 'bytes', round(time.monotonic()-start, 2), 's', flush=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    study = '--study' in args
    for name in args:
        if name in ('kaido', 'tsuru'):
            bake(name, study, 16 if study else 64)

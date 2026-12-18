"""Loss-bounded packing for the rigid site meshes produced by build.py.

A shared grid keeps adjoining faces coincident even across material splits.
Positions have <0.1 mm error per axis and normals <0.4 degrees angular
error. Keep the 16 bit pigments for the darker occluded surfaces and leave
UVs in floating point for tiled grain and close inspection of signs.
"""
import json
import struct
import numpy as np
from pathlib import Path


def compact(source,destination):
    data=source.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    gltf=json.loads(data[20:20+size])
    src=memoryview(data)[28+size:]
    translation=[0.,2.,-4.]
    radius=5.5
    packing={}
    for obj in gltf['nodes']:
        if 'mesh' not in obj:continue
        assert not any(k in obj for k in ('translation','scale','matrix','children','rotation'))
        obj.update(translation=translation,scale=[radius]*3)
        for prim in gltf['meshes'][obj['mesh']]['primitives']:
            for key in ('POSITION','NORMAL'):
                a=gltf['accessors'][prim['attributes'][key]]
                assert a['type']=='VEC3' and a['componentType']==5126 and not a.get('byteOffset')
                packing[a['bufferView']]=(a,key)
    out=bytearray()
    for i,view in enumerate(gltf['bufferViews']):
        start=view.get('byteOffset',0)
        chunk=src[start:start+view['byteLength']]
        if i in packing:
            a,key=packing[i]
            vec=np.frombuffer(chunk,dtype='<f4').reshape((a['count'],3))
            if key=='POSITION':
                v=(vec-translation)/radius
                assert np.abs(v).max()<1.
                values=np.rint(v*32767).astype('<i2')
                a.update(componentType=5122,min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
            else:
                values=np.rint(np.clip(vec,-1,1)*127).astype('i1')
                a['componentType']=5120
            a['normalized']=True
            # glTF vertex attribute alignment requires four-byte strides.
            chunk=np.pad(values,((0,0),(0,1))).tobytes()
            view['byteStride']=len(chunk)//a['count']
        view.update(byteOffset=len(out),byteLength=len(chunk))
        out.extend(chunk)
        out.extend(b'\0'*(-len(out)%4))
    gltf['buffers'][0]['byteLength']=len(out)
    gltf.setdefault('extensionsUsed',[]).append('KHR_mesh_quantization')
    gltf.setdefault('extensionsRequired',[]).append('KHR_mesh_quantization')
    doc=json.dumps(gltf,separators=(',',':')).encode()
    doc+=b' '*(-len(doc)%4)
    head=struct.pack('<4sIII4s',b'glTF',2,28+len(doc)+len(out),len(doc),b'JSON')
    destination.write_bytes(head+doc+struct.pack('<I4s',len(out),b'BIN\0')+out)


if __name__=='__main__':
    import sys
    compact(Path(sys.argv[1]),Path(sys.argv[2]))

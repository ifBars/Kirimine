"""Read only the lower pressings of our cars. No stock part is exported with a kit."""
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from light_transport import primitive_data,cosine_disk,occlusion
import json,struct


ROOT=Path(__file__).resolve().parents[2]
MODELS=ROOT/'public'/'models'


def read(file):
    raw=file.read_bytes()
    tag,version,size,length,chunk=struct.unpack_from('<4sIII4s',raw)
    assert tag==b'glTF' and version==2 and len(raw)==size and chunk==b'JSON'
    table=json.loads(raw[20:20+length])
    return table,bytearray(raw[28+length:28+length+table['buffers'][0]['byteLength']])


def shapes(table,owner):
    for index in owner['children']:
        node=table['nodes'][index]
        if 'mesh' not in node:
            continue
        assert not any(k in node for k in ('matrix','translation','rotation','scale')),node['name']
        yield from table['meshes'][node['mesh']]['primitives']


def vertices(table,data,shape):
    return list(primitive_data(table,data,shape['attributes']['POSITION']))


def append_triangle_set(table,data,shape,points,triangles,local,limit=None):
    cursor=len(points)
    points.extend(local)
    ids=iter(primitive_data(table,data,shape['indices']))
    for a,b,c in zip(ids,ids,ids):
        if limit is None or min(local[a].y,local[b].y,local[c].y)<limit:
            triangles.append((cursor+a,cursor+b,cursor+c))


class Stock:
    """Spatial reference for the moulding seams and the final contact-light bake."""
    def __init__(self,name):
        self.name=name
        self.fastback=name=='tsuru'
        self.points,self.triangles=[],[]
        table,data=read(MODELS/(name+'.glb'))
        body=next(n for n in table['nodes'] if n['name']=='Body')
        for shape in shapes(table,body):
            material=table['materials'][shape['material']]['name']
            if material not in ('Pearl','Satin','Shutline','Rubber','Steel','Titanium','Aluminium','Chrome','Caliper'):
                continue
            append_triangle_set(table,data,shape,self.points,self.triangles,vertices(table,data,shape),.72)
        self.surface=BVHTree.FromPolygons(self.points,self.triangles,all_triangles=True)

    def contact(self,guide,normal,tolerance=15):
        """Cast across a seam from outside, leaving room for a compressed gasket."""
        hit=self.surface.ray_cast((guide+normal*80)*.001,-normal,.17)[0]
        if hit is None:
            return guide
        depth=(hit*1000-guide).dot(normal)
        return guide+normal*min(tolerance,max(-tolerance,depth))


def finish(source,dest,cars,samples):
    """Pack the same four channels as the stock cars. Each style self-shades
    against its own geometry and the matching stock shell in local car space.
    """
    table,data=read(source)
    rays=cosine_disk(samples)
    totals={}
    for node in table['nodes']:
        if 'children' not in node:
            continue
        label=node['name']
        stock=cars['tsuru' if label.startswith('Tsuru') else 'kaido']
        pts,faces=list(stock.points),list(stock.triangles)
        work=[]
        for primitive in shapes(table,node):
            attrs=primitive['attributes']
            local=vertices(table,data,primitive)
            normals=list(primitive_data(table,data,attrs['NORMAL']))
            append_triangle_set(table,data,primitive,pts,faces,local)
            work.append((attrs,local,normals))
        totals[label]=len(faces)-len(stock.triangles)
        print(label,totals[label],'triangles',len(work),'batches',flush=True)
        if not samples:
            continue
        tree=BVHTree.FromPolygons(pts,faces,all_triangles=True)
        for attrs,points,normals in work:
            data.extend(bytes(-len(data)%4))
            start=len(data)
            for p,n in zip(points,normals):
                assert n.length_squared>.87
                data.extend(occlusion(tree,p,n,rays))
                data.extend(occlusion(tree,p,-n,rays))
            view=len(table['bufferViews'])
            table['bufferViews'].append(dict(buffer=0,byteOffset=start,byteLength=len(data)-start,target=34962))
            attrs['_CAVITY']=len(table['accessors'])
            table['accessors'].append(dict(bufferView=view,componentType=5121,count=len(points),
                                           normalized=True,type='VEC4'))
    assert len(totals)==4
    table['buffers'][0]['byteLength']=len(data)
    data.extend(bytes(-len(data)%4))
    js=json.dumps(table,separators=(',',':')).encode('utf8')
    js+=b' '*(-len(js)%4)
    result=struct.pack('<4sIII4s',b'glTF',2,28+len(js)+len(data),len(js),b'JSON')+js
    result+=struct.pack('<I4s',len(data),b'BIN\0')+data
    source.write_bytes(result)
    source.replace(dest)
    print('Combined',sum(totals.values()),'triangles,',len(result),'bytes',flush=True)

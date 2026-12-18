"""CPU validation of an editable truck or a fresh, independent GLB import."""
from collections import Counter, defaultdict
from math import isfinite
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
import bpy,sys

HERE=Path(__file__).resolve().parent
QA=HERE/'.qa'
draft='--draft' in sys.argv
packed='--glb' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
if packed:
    path=QA/'draft.glb' if draft else HERE.parents[1]/'public'/'models'/'delivery.glb'
    bpy.ops.import_scene.gltf(filepath=str(path))
else:
    path=QA/'draft.blend' if draft else HERE/'delivery.blend'
    bpy.ops.wm.open_mainfile(filepath=str(path))

bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
summary=Counter()
parts=[]
bounds=[]
for obj in bpy.context.scene.objects:
    assert obj.type in ('EMPTY','MESH'),obj
    if obj.type!='MESH':continue
    ob=obj.evaluated_get(deps)
    mesh=ob.data
    mesh.calc_loop_triangles()
    vs=[ob.matrix_world@v.co for v in mesh.vertices]
    faces=[tuple(t.vertices) for t in mesh.loop_triangles]
    assert len(vs)>2 and len(faces)>0
    assert all(isfinite(x) for p in vs for x in p),obj.name
    assert all(t.area>1e-12 for t in mesh.loop_triangles),obj.name
    assert len({i for f in faces for i in f})==len(vs),obj.name
    assert not any(e.is_loose for e in mesh.edges),obj.name
    assert all((vs[e.vertices[0]]-vs[e.vertices[1]]).length>1e-6 for e in mesh.edges),obj.name
    test=mesh.copy()
    ok=not test.validate(verbose=False)
    bpy.data.meshes.remove(test)
    assert ok,'Invalid data in '+obj.name
    summary.update(meshes=1,triangles=len(faces),vertices=len(vs))
    low=Vector([min(p[i] for p in vs) for i in range(3)])
    high=Vector([max(p[i] for p in vs) for i in range(3)])
    bounds.append((low,high))
    if not packed:parts.append((obj.name,vs,BVHTree.FromPolygons(vs,faces,all_triangles=True)))
minimum=[min(low[i] for low,_ in bounds) for i in range(3)]
maximum=[max(high[i] for _,high in bounds) for i in range(3)]
print('CHECKED',path,dict(summary),'bounds',*[tuple(round(x,5) for x in pt) for pt in (minimum,maximum)])
assert abs(minimum[2])<.0001
if packed:
    assert len(bpy.data.materials)==6
    assert summary['triangles']<50000 and summary['meshes']<=6
else:
    # A local adjacency audit complements the final multiview check. Evaluate
    # true triangle contact or <= 1.5 mm between the closest surfaces.
    for a,_,x in parts:
        if not a.startswith('Fruit boxes'):continue
        for b,_,y in parts:
            if b in ('Rolled canvas','Heavy duck canvas'):
                assert not x.overlap(y), 'Box protrusion through '+b
    parent=list(range(len(parts)))
    def head(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    gap=.0015
    def nearby(i,j):
        (a,b),(c,d)=bounds[i],bounds[j]
        return all(a[k]<=d[k]+gap and c[k]<=b[k]+gap for k in range(3))
    for i,(a,vs,x) in enumerate(parts):
        for j in range(i):
            if head(i)==head(j) or not nearby(i,j):continue
            b,ws,y=parts[j]
            if x.overlap(y) or any(y.find_nearest(v,gap)[0] is not None for v in vs) or any(
                    x.find_nearest(v,gap)[0] is not None for v in ws):
                parent[head(j)]=head(i)
    clusters=defaultdict(list)
    for i,(label,*_) in enumerate(parts):clusters[head(i)].append(label)
    groups=sorted(clusters.values(),key=len,reverse=True)
    print('ASSEMBLY',len(groups[0]),'parts in main assembly of',len(parts))
    for group in groups[1:]:
        print('  contact review:',len(group),group[:8])
    if '--strict' in sys.argv:assert len(groups)==1, 'Inspect unconnected parts'

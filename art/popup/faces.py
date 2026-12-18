"""Identify the pop-up hardware authored in the original Tsuru Blender file.

    blender -b --factory-startup --disable-autoexec -P art/popup/faces.py

No export or scene write. Match source vertices against the batched car so
the projectors can move without changing their authored optical coordinates.
"""
import bpy, sys, json, struct
from pathlib import Path
from collections import defaultdict

ROOT=Path(__file__).resolve().parents[2]
sys.dont_write_bytecode=True
sys.path.insert(0,str(ROOT/'art'))
from light_transport import primitive_data
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'art/fastback/tsuru.blend'),load_ui=False,use_scripts=False)
scene=bpy.context.scene
bpy.context.view_layer.update()
selection={
    'Raised headlight lid','Side shroud','Wing of lid','Lamp shroud flute',
    'Cover screw','Bezel','Lid nose','Lid rolled edge','Lamp seat',
    'Projector bezel','Black annulus','Silver reflector','Light crown',
    'Glass pupil','Refractor','Optical cover','Hinge seal','Pod pivot reveal',
}
hardware=[]
parts=defaultdict(set)
expected=defaultdict(int)
def key(x,y,z):
    return (round(x,5),round(y,5),round(z,5))
for o in scene.objects['Body'].children:
    name=o.name.split('.')[0]
    if name not in selection: continue
    coords=[o.matrix_world@v.co for v in o.data.vertices]
    if not all(p.y>1.51 and p.z>.525 for p in coords):
        print('skip unrelated',o.name)
        continue
    hardware.append(o)
    static=name in ('Hinge seal','Pod pivot reveal')
    tag=o.active_material.name,static
    parts[tag].update(key(v.x,v.z,-v.y) for v in coords)
    expected[tag]+=len(o.data.loop_triangles)

raw=(ROOT/'public/models/tsuru.glb').read_bytes()
n=struct.unpack_from('<I',raw,12)[0]
table=json.loads(raw[20:20+n])
data=raw[28+n:]
ranges={}
for obj in table['nodes']:
    if 'mesh' not in obj or not obj['name'].startswith('Body_'):continue
    shape=table['meshes'][obj['mesh']]['primitives'][0]
    mat=table['materials'][shape['material']]['name']
    for stationary in (False,True):
        tag=mat,stationary
        if tag not in parts:continue
        vertices=list(primitive_data(table,data,shape['attributes']['POSITION']))
        selected=[key(*p) in parts[tag] for p in vertices]
        ids=iter(primitive_data(table,data,shape['indices']))
        runs=[]
        for i,face in enumerate(zip(ids,ids,ids)):
            if all(selected[k] for k in face):
                if not runs or runs[-1][0]+runs[-1][1]!=i: runs.append([i,0])
                runs[-1][1]+=1
        count=sum(r[1] for r in runs)
        assert count==expected[tag],(mat,count,expected[tag])
        ranges.setdefault(mat,[]).extend(runs)
total=0
runtime=(ROOT/'src/render/car/popup.ts').read_text()
stale=[]
for mat,blocks in ranges.items():
    start=min(b[0] for b in blocks)
    end=max(b[0]+b[1] for b in blocks)
    assert sum(b[1] for b in blocks)==end-start
    total+=end-start
    entry=f'{mat}:[{start},{end-start}]'
    print(entry)
    if entry not in runtime:
        stale.append(entry)
assert not stale,('Update the material ranges in popup.ts and repeat the fit check',stale)
assert (len(hardware),total,len(ranges))==(116,5212,10)
print('Verified',len(hardware),'Blender meshes and',total,'triangles in',len(ranges),'material batches')

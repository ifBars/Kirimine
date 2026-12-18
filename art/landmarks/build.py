"""Run Blender from the project root after paint.py.

Use -- --quick at the end to preview a shell without altering the shipped files.
"""
import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from model import *
from pack import compact
import time

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.view_settings.view_transform='AgX'
scene.frame_start=scene.frame_end=1

from tea import kiosk
from wayside import shrine,shelter
sites=[]
stats={}
t0=time.time()
for name,offset,author in [('Kiosk',-11,kiosk),('Shrine',0,shrine),('Shelter',8,shelter)]:
    site=Site(name,offset)
    author(site)
    if not site.parts:continue
    site.occlude()
    site.build()
    sites.append(site)
    stats[name]={'bounds':site.bounds(),'triangles':sum(len(f)-2 for b in site.parts.values() for f in b.faces)}
    print(name,stats[name],round(time.time()-t0,2),'seconds',flush=True)
if not sites:raise ValueError('No scenery built')
bpy.context.view_layer.update()
(QA/'build.json').write_text(json.dumps(stats,indent=2))
source=QA/'quick.blend' if QUICK else ROOT/'art'/'landmarks'/'landmarks.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
for site in sites:site.build(True)
bpy.context.view_layer.update()
out=QA/'quick.glb' if QUICK else ROOT/'public'/'models'/'landmarks.glb'
raw=out if QUICK else QA/'intermediate.glb'
bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',export_yup=True,
                         export_animations=False,export_normals=True,export_texcoords=True,
                         export_vertex_color='ACTIVE',export_all_vertex_colors=False,
                         export_extras=False,export_image_format='AUTO')
if not QUICK:
    out.parent.mkdir(exist_ok=True,parents=True)
    compact(raw,out)
print('Export',out,out.stat().st_size,'bytes')

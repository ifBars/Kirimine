"""blender --background --factory-startup --python-exit-code 1 --python art/delivery/build.py"""
from pathlib import Path
import bpy,sys,time
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.frame_start=scene.frame_end=1
from kit import *
from cab import make_cab
from chassis import make_chassis
from bed import make_bed
t=time.time()
make_cab()
make_chassis()
make_bed()
if DRAFT:
    block(root,'Bumper study',SKIN,(0,.371,1.542),(1.36,.286,.177),.035,3)
    for side in (-1,1):
        block(root,'Lens study',PALE,(side*.472,.726,1.563),(.351,.161,.04),.016,2)
        block(root,'Marker study',AMBER,(side*.605,.725,1.575),(.064,.158,.041),.008)
    block(root,'Load study',GREEN,(0,.924,-.38),(1.242,.525,1.012),.067,3)
else:
    from detail import outfit
    from cargo import delivery
    outfit()
    delivery()

bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(QA/'draft.blend' if QUICK else HERE/'delivery.blend'),compress=True)
if not DRAFT and '--source' not in sys.argv:
    from publish import package
    package(QA/'draft.glb' if QUICK else ROOT/'public'/'models'/'delivery.glb')
print('Complete',len(scene.objects),'parts',round(time.time()-t,2),'s')

"""Articulated native study using the same 116 source parts, axis and
bonnet reveal as the running model. Never modify the master fastback file.
Run from the repository root to record the fitted reveal and actual motor
poses, save a copy to .qa/popup/Tsuru-headlamps.blend and render CPU views.

    bun art/popup/check.ts --proof
    blender -b --factory-startup --disable-autoexec -t 4 --python-exit-code 1 -P art/popup/rig.py -- front1 pod9 pod31 front61
"""
from pathlib import Path
import sys,json,bpy,os
from mathutils import Vector
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from faces import ROOT,scene,hardware
from meshkit import joint,mesh,xyz

qa=ROOT/'.qa/popup'
motion=json.loads((qa/'motion.json').read_text())
body=scene.objects['Body']
at=Vector(motion['axis'])
shaft=joint('HeadlampShaft',body,at)
carrier=joint('HeadlampCarrier',shaft,-at)
for lamp in hardware:
    lamp.parent=carrier
numbers=iter(motion['xyz'])
ids=iter(motion['index'])
line=mesh('PodReveal',body,bpy.data.materials['Shutline'],list(zip(numbers,numbers,numbers)),list(zip(ids,ids,ids)))
numbers=iter(motion['lipXYZ'])
ids=iter(motion['lipIndex'])
lip=mesh('PodReturn',body,bpy.data.materials['Pearl'],list(zip(numbers,numbers,numbers)),list(zip(ids,ids,ids)))
frames=motion['frames']
scene.frame_start,scene.frame_end=1,len(frames)
scene.render.fps=100
scene.render.fps_base=100*motion['seconds']/(len(frames)-1)
def visibility(parts,visible,frame):
    for part in parts:
        part.hide_render=part.hide_viewport=not visible
        part.keyframe_insert('hide_render',frame=frame)
        part.keyframe_insert('hide_viewport',frame=frame)
for frame,pose in enumerate(frames,1):
    shaft.location.z=pose['height']
    shaft.keyframe_insert('location',index=2,frame=frame)
    shaft.rotation_euler.x=pose['angle']
    shaft.keyframe_insert('rotation_euler',index=0,frame=frame)
    if frame==1 or pose['rim']!=frames[frame-2]['rim']:
        visibility([line,lip],pose['rim'],frame)
    if frame==1 or pose['shaft']!=frames[frame-2]['shaft']:
        visibility(hardware,pose['shaft'],frame)
scene.frame_set(1)
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=int(os.environ.get('SAMPLES','5'))
scene.cycles.use_denoising=True
scene.cycles.max_bounces=3
scene.render.resolution_x=int(os.environ.get('SIDE','852'))
scene.render.resolution_y=round(scene.render.resolution_x*.573)
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Overcast')
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value=(.66,.74,.87,1.)
bg.inputs['Strength'].default_value=.48
def aim(ob,eye,target):
    ob.location=xyz(eye)
    ob.rotation_euler=(Vector(xyz(target))-ob.location).to_track_quat('-Z','Y').to_euler()
for loc,size,power in [
    ((-2.8,2.4,-.61),(2.8,.64),303),
    ((.74,2.91,-2.55),(3.88,.48),205),
    ((1.91,.88,-4.19),(.73,2.14),82),
    ((-2.95,.39,-3.38),(.4,3.),84),
    ((1.45,1.63,2.26),(2.6,.65),186)]:
    lamp=bpy.data.lights.new('Strip','AREA')
    lamp.energy=power
    lamp.shape='RECTANGLE'
    lamp.size,lamp.size_y=size
    obj=bpy.data.objects.new('Strip',lamp)
    scene.collection.objects.link(obj)
    aim(obj,loc,(0,.63,-.95))
camera=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'))
scene.collection.objects.link(camera)
scene.camera=camera
camera.data.clip_start=.02
views={
    'pod':((1.18,1.192,-2.895),(.522,.669,-1.823),53),
    'low':((1.78,.804,-2.745),(.541,.642,-1.872),61),
    'plan':((.557,1.71,-1.775),(.532,.652,-1.833),45),
    'front':((2.14,1.55,-4.615),(.05,.585,-1.31),45),
    'close':((.086,.942,-3.317),(-.456,.651,-1.851),62),
    'travel':((1.054,.921,-2.56),(.524,.675,-1.893),47),
}
names=sys.argv[sys.argv.index('--')+1:]
if not names:names=['front1','pod1','pod17','pod31','pod61']
for request in names:
    key=request.rstrip('1234567890')
    frame=int(request[len(key):])
    scene.frame_set(frame)
    eye,target,focal=views[key]
    aim(camera,eye,target)
    camera.data.lens=focal
    if request==names[0]:
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(qa/'Tsuru-headlamps.blend'),compress=True)
    scene.render.filepath=str(qa/(request+'.png'))
    bpy.ops.render.render(write_still=True)

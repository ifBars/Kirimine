"""Independent Cycles CPU render from the exported GLB or an editable work stage."""
from pathlib import Path
import bpy,sys
from math import radians
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
QA=HERE/'.qa'
bpy.ops.wm.read_factory_settings(use_empty=True)
if '--draft' in args or '--authored' in args:
    f=QA/'draft.blend' if '--draft' in args else HERE/'delivery.blend'
    bpy.ops.wm.open_mainfile(filepath=str(f))
else:
    f=QA/'draft.glb' if '--quick' in args else ROOT/'public'/'models'/'delivery.glb'
    bpy.ops.import_scene.gltf(filepath=str(f))
bpy.context.view_layer.update()
src=list(bpy.context.scene.objects)
assert all(o.type in ('MESH','EMPTY') for o in src)
print('INSPECT',f,sum(len(o.data.polygons) for o in src if o.type=='MESH'),'polygons',len(src),'objects')
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=12 if '--full' in args else 4
scene.cycles.max_bounces=5
scene.cycles.use_denoising=True
scene.cycles.denoising_use_gpu=False
scene.render.threads_mode='FIXED'
scene.render.threads=5
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Broad fill')
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.71,.78,.92,1)
bg.inputs['Strength'].default_value=.68

def xyz(p):return Vector((p[0],-p[2],p[1]))
def aim(o,t):o.rotation_euler=(xyz(t)-o.location).to_track_quat('-Z','Y').to_euler()
def box(p,watts,size,col):
    bpy.ops.object.light_add(type='AREA',location=xyz(p))
    o=bpy.context.object
    o.data.energy=watts
    o.data.size=size
    o.data.color=col
    aim(o,(0,.63,.04))
box((2.68,4.1,2.8),353,3.9,(1.,.93,.79))
box((-2.7,3.4,-2.68),492,2.68,(.78,.87,1.))
box((-1.15,1.5,4.32),87,2.1,(1.,.85,.74))
bpy.ops.mesh.primitive_plane_add(size=500,location=(0,0,-.001))
floor=bpy.context.object
gm=bpy.data.materials.new('Slate')
gm.diffuse_color=(.105,.119,.136,1.)
floor.data.materials.append(gm)
bpy.ops.object.camera_add()
cam=bpy.context.object
scene.camera=cam
cam.data.clip_start=.013
cam.data.sensor_fit='HORIZONTAL'
views={
 'hero':((3.46,2.13,4.92),(0,.834,.08),53),
 'delivery':((-4.52,1.43,3.52),(0,.803,-.08),46),
 'front':((0,.834,6),(0,.834,0),2.9),
 'back':((0,.834,-6),(0,.834,0),2.9),
 'left':((6,.834,0),(0,.834,0),3.88),
 'right':((-6,.834,0),(0,.834,0),3.88),
 'top':((0,8,0),(0,.834,0),4.83),
 'bottom':((0,-8,0),(0,.834,0),4.83),
 'rear':((-3.1,2.21,-4.75),(0,.814,-.227),51),
 'nose':((1.212,1.01,3.97),(.13,.84,1.24),56),
 'hardware':((2.37,1.284,-2.94),(.344,.741,-1.026),59),
 'load':((-1.847,2.85,-3.327),(0,.771,-.633),59),
 'wheel':((1.514,.578,1.387),(.566,.30,.965),46),
 'gate':((-.412,.818,-2.345),(-.344,.77,-1.635),56),
 'label':((.626,1.631,1.824),(.443,1.535,1.336),56),
}
for v in args:
    if v.startswith('--'):continue
    p,t,lens=views[v]
    ortho=lens<10
    floor.hide_render=v=='bottom'
    cam.data.type='ORTHO' if ortho else 'PERSP'
    if ortho:cam.data.ortho_scale=lens
    else:cam.data.lens=lens
    cam.location=xyz(p)
    aim(cam,t)
    width=1540 if '--full' in args else (536 if ortho else 884)
    scene.render.resolution_x=width
    scene.render.resolution_y=int(width*(.88 if v in ('top','bottom') else .6667))
    scene.render.filepath=str(QA/(v+'.png'))
    bpy.ops.render.render(write_still=True)

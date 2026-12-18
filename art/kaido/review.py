"""CPU studio inspection in a clean Blender scene, independent of runtime lights.
blender -b --factory-startup --python-exit-code 1 -P art/kaido/review.py -- driver wheel cabin
Use --draft for the temporary export, --study for just the dash and --full for final quality.
"""
from pathlib import Path
from math import radians,tan
from mathutils import Vector
from tempfile import gettempdir
import sys,bpy

ROOT=Path(__file__).resolve().parents[2]
QA=Path(gettempdir())/'Kirimine_Kaido_review'
QA.mkdir(parents=True,exist_ok=True)
args=sys.argv[sys.argv.index('--')+1:]
full='--full' in args
bpy.ops.wm.read_factory_settings(use_empty=True)
if '--study' in args:
    sys.path.insert(0,str(ROOT/'art'))
    from coachwork import body,joint
    from kaido.wheel import make_wheel
    from kaido.dash import make_dash
    room=joint('Cabin',body)
    make_dash(room)
    make_wheel(room)
else:
    path=QA/'kaido.glb' if '--draft' in args else ROOT/'public'/'models'/'kaido.glb'
    bpy.ops.import_scene.gltf(filepath=str(path))

scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=9 if full else 4
scene.cycles.max_bounces=3
scene.cycles.use_denoising=True
scene.cycles.denoising_use_gpu=False
scene.render.threads_mode='FIXED'
scene.render.threads=5
scene.render.resolution_percentage=100
scene.render.resolution_x,scene.render.resolution_y=(1536,864) if full else (1088,612)
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Roadside')
world=scene.world.node_tree
env=world.nodes.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(str(ROOT/'public'/'textures'/'forest.hdr'))
world.nodes.get('Background').inputs['Strength'].default_value=.637
world.links.new(env.outputs['Color'],world.nodes.get('Background').inputs['Color'])

def xyz(p):
    return Vector((p[0],-p[2],p[1]))

def aim(o,p):
    o.rotation_euler=(xyz(p)-o.location).to_track_quat('-Z','Y').to_euler()

bpy.ops.object.light_add(type='SUN',location=(-3,8,6))
sun=bpy.context.object
sun.data.energy=4.7
sun.data.angle=.097
sun.data.color=(1.,.83,.61)
aim(sun,(0,.7,0))

def soft(p,t,watts,size,color):
    bpy.ops.object.light_add(type='AREA',location=xyz(p))
    o=bpy.context.object
    o.data.energy=watts
    o.data.shape='DISK'
    o.data.size=size
    o.data.color=color
    aim(o,t)
    return o

fill=soft((-.22,1.092,.004),(.32,.66,-.28),9.,.38,(.98,.96,1.))
rim=soft((.52,1.15,.045),(-.47,.72,.083),6.4,.22,(.88,.93,1.))
soft((1.4,2.4,1.3),(.54,1.,.11),106.,1.8,(.95,.97,1.))
bpy.ops.mesh.primitive_plane_add(size=100,location=(0,0,-.002))
ground=bpy.context.object
mat=bpy.data.materials.new('Floor')
mat.diffuse_color=(.04,.044,.042,1)
ground.data.materials.append(mat)
bpy.ops.object.camera_add()
cam=bpy.context.object
scene.camera=cam
cam.data.clip_start=.021
cam.data.clip_end=1000
cam.data.sensor_fit='HORIZONTAL'
views={
    'driver':((.36,1.072,.272),(.36,.916,-.728),68),
    'wheel':((.355,.839,.188),(.327,.688,-.144),66),
    'cabin':((.36,1.072,.272),(-.05,.54,-.473),78),
    'stack':((.14,.929,.159),(.007,.586,-.312),53),
    'left':((.29,1.091,-.05),(-.51,.772,.367),67),
    'door':((-.206,.88,-.08),(.66,.674,-.01),54),
    'shelf':((.07,1.121,.312),(.07,.825,1.16),68),
    'canopy':((.05,.834,.128),(.182,1.243,-.174),64),
    'nose':((2.06,1.454,-3.09),(.374,.567,-1.418),37),
    'front':((3.13,1.312,-4.75),(.0,.634,-.29),30),
    'rear':((-3.95,1.473,5.71),(.0,.695,.43),26),
}
for view in args:
    if view.startswith('--'):continue
    outside=view in ('nose','front','rear')
    for o in scene.objects:
        if o.type=='MESH' and o.active_material and o.active_material.name=='Glass':
            o.hide_render=not outside
            o.active_material.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.36
    fill.hide_render=rim.hide_render=outside
    p,t,fov=views[view]
    cam.location=xyz(p)
    aim(cam,t)
    cam.data.lens=18./(tan(radians(fov*.5))*16/9)
    scene.render.filepath=str(QA/(view+'.png'))
    bpy.ops.render.render(write_still=True)

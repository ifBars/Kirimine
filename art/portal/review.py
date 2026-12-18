"""Import the actual portal GLB into a clean scene and light it for inspection."""
import bpy,math,sys
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parent
ROOT=BASE.parents[1]
QA=BASE/'.qa'
args=sys.argv[sys.argv.index('--')+1:]
quick=args[0]=='quick'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(QA/'quick.glb' if quick else ROOT/'public'/'models'/'portal.glb'))
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=3 if quick else 6
scene.cycles.use_denoising=True
scene.cycles.max_bounces=2
scene.render.threads_mode='FIXED'
scene.render.threads=5
scene.render.resolution_percentage=100
scene.render.resolution_x,scene.render.resolution_y=(1024,625) if quick else (1472,848)
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Forest')
node=scene.world.node_tree.nodes
env=node.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(str(ROOT/'public'/'textures'/'forest.hdr'))
sky=node.get('Background')
sky.inputs['Strength'].default_value=.54
scene.world.node_tree.links.new(env.outputs['Color'],sky.inputs['Color'])
# Flat studio floor with a dark strip indicating the roadway.
for size,z,value in [(120.,0.,.061),(8.7,.003,.038)]:
    bpy.ops.mesh.primitive_plane_add(size=size,location=(0,24,z))
    floor=bpy.context.object
    floor.scale.y=13
    mat=bpy.data.materials.new('Base')
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(value,value,value,1)
    floor.data.materials.append(mat)
bpy.ops.object.light_add(type='SUN',location=(-8,-11,10))
sun=bpy.context.object
sun.data.energy=5.33
sun.data.angle=.058
sun.data.color=(1.,.84,.61)
sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
for i in range(9):
    for x in [-3.05,3.05]:
        bpy.ops.object.light_add(type='POINT',location=(x,1.92+i*5.174,5.622))
        l=bpy.context.object
        l.data.color=(1.,.48,.14)
        l.data.energy=96*(1.-i*.08)
        l.data.shadow_soft_size=.85
bpy.ops.object.camera_add()
cam=bpy.context.object
scene.camera=cam
views={
    'front':((-1.49,-29.84,1.83),(-.23,2,4.17),49),
    'finish':((-1.81,-42,2.53),(-.11,1,3.86),68),
    'quarter':((-5.64,-20.54,2.83),(-.19,2.3,3.809),34),
    'crown':((2.442,-7.71,6.894),(.03,.21,8.111),42),
    'bore':((-1.91,-2.84,1.419),(1.21,11.78,2.16),22),
    'slab':((-8.1,-8.58,1.89),(-6.105,1.51,2.31),31),
}
for view in args[1:]:
    p,t,lens=views[view]
    cam.location=p
    cam.data.lens=lens
    cam.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(QA/(view+'.png'))
    bpy.ops.render.render(write_still=True)

"""Import the actual gallery GLB into a clean scene and light it for inspection."""
import bpy,math,sys
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parent
ROOT=BASE.parents[1]
QA=BASE/'.qa'
args=sys.argv[sys.argv.index('--')+1:]
quick=args[0]=='quick'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(QA/'quick.glb' if quick else ROOT/'public'/'models'/'gallery.glb'))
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
bpy.ops.object.light_add(type='SUN',location=(-11,-9,8))
sun=bpy.context.object
sun.data.energy=5.33
sun.data.angle=.058
sun.data.color=(1.,.84,.61)
sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
for i in range(6):
    bpy.ops.object.light_add(type='POINT',location=(-.51,4+8*i,4.79))
    l=bpy.context.object
    l.data.color=(1.,.36,.077)
    l.data.energy=41.
    l.data.shadow_soft_size=.53
bpy.ops.object.camera_add()
cam=bpy.context.object
scene.camera=cam
views={
    'entry':((-2.5,-14,1.79),(-.38,1,3.18),33),
    'road':((-1.8,2.77,1.57),(-.06,22,2.25),23),
    'under':((.4,14.33,1.098),(1.58,23,2.591),23),
    'pier':((-10,-6,2.),(-3.2,5.3,3.16),32),
    'vines':((3.97,-4.006,4.21),(1.13,.58,5.984),39),
    'wall':((.216,5.92,1.353),(4.88,8.072,2.12),33),
    'side':((-35,-14,7.1),(.01,20,2.23),31),
    'top':((-32.88,-26.19,26.35),(.04,18.2,2.11),38),
    'rear':((2.8,65.71,2.81),(.15,46,3.38),42),
}
for view in args[1:]:
    p,t,lens=views[view]
    cam.location=p
    cam.data.lens=lens
    cam.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(QA/(view+'.png'))
    bpy.ops.render.render(write_still=True)

"""Fixed, oblique roadside and close cameras for reviewing the fresh GLB import."""
from pathlib import Path
import sys,math
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
QA=ROOT/'.qa'/'landmarks'
args=sys.argv[sys.argv.index('--')+1:]
quick=args[0]=='quick'
path=QA/'quick.glb' if quick else QA/'packed.glb' if args[0]=='packed' else ROOT/'public'/'models'/'landmarks.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(path))
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=3 if quick else 7
scene.cycles.use_denoising=True
scene.cycles.max_bounces=2
scene.render.threads_mode='FIXED'
scene.render.threads=6
scene.render.resolution_percentage=100
scene.render.resolution_x,scene.render.resolution_y=(1080,704) if quick else (1440,880)
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Sunlit forest')
node=scene.world.node_tree.nodes
env=node.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(str(ROOT/'public'/'textures'/'forest.hdr'))
sky=node.get('Background')
sky.inputs['Strength'].default_value=.54
scene.world.node_tree.links.new(env.outputs['Color'],sky.inputs['Color'])
bpy.ops.mesh.primitive_plane_add(size=90)
ground=bpy.context.object
mat=bpy.data.materials.new('Roadside')
mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.095,.099,.084,1)
ground.data.materials.append(mat)
bpy.ops.object.light_add(type='SUN',location=(11,-9,7))
sun=bpy.context.object
sun.data.energy=4.65
sun.data.angle=.092
sun.data.color=(1.,.86,.64)
sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=bpy.context.object
scene.camera=cam
def B(v):
    return Vector((v[0],-v[2],v[1]))

views={
    'tea':('Kiosk',(5.7,2.0,11.7),(.2,1.91,-2.65),43),
    'shop':('Kiosk',(-.6,1.63,14.6),(0,1.98,-2.3),47),
    'cash':('Kiosk',(4.77,1.54,3.72),(2.645,1.115,-.63),48),
    'detail':('Kiosk',(2.001,1.36,1.161),(2.413,.846,-.304),55),
    'door':('Kiosk',(-3.82,1.74,3.82),(-1.48,1.58,-1.15),41),
    'service':('Kiosk',(9.04,2.68,-15.74),(.35,1.86,-3.69),44),
    'gate':('Shrine',(1.83,1.55,7.14),(0,2.18,-3.1),42),
    'lantern':('Shrine',(-2.38,1.57,1.22),(-1.97,.96,-.98),43),
    'hall':('Shrine',(1.05,2.3,-2.04),(0,2.4,-6.92),34),
    'altar':('Shrine',(3.84,4.1,-3.18),(.1,2.31,-6.13),35),
    'approach':('Shrine',(-4.02,2.13,6.53),(0,2.16,-2.95),47),
    'stop':('Shelter',(2.91,1.73,6.28),(0,1.23,-1.19),43),
    'shelter':('Shelter',(-2.38,1.58,5.87),(.1,1.17,-1.34),46),
    'bus':('Shelter',(2.62,1.56,2.29),(1.72,1.42,-.46),47),
    'seat':('Shelter',(-1.81,1.12,1.99),(-.27,.926,-1.32),44),
}
for v in args[1:]:
    group,c,t,lens=views[v]
    for ob in scene.objects:
        if ob.parent: ob.hide_render=ob.parent.name!=group
    focus=bpy.data.objects[group].location
    cam.location=focus+B(c)
    cam.data.lens=lens
    cam.rotation_euler=(B(t)-B(c)).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(QA/(v+'.png'))
    bpy.ops.render.render(write_still=True)

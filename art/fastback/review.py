"""Re-import a GLB or open its editable .blend in a fresh CPU-only process.
Run blender -b --factory-startup -t 5 -P art/fastback/review.py --
    public/models/tsuru.glb closeup driver controls console passenger seats
"""
import bpy, math, os, sys
from mathutils import Vector
from pathlib import Path

base = Path(__file__).resolve().parents[2]
filename, folder, *selected = sys.argv[sys.argv.index('--')+1:]
source = Path(filename).resolve()
out = base/'.qa'/'tsuru'/folder
out.mkdir(parents=True, exist_ok=True)
if source.suffix == '.glb':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
else:
    bpy.ops.wm.open_mainfile(filepath=str(source))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = int(os.environ.get('SAMPLES','6'))
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.render.resolution_x = int(os.environ.get('SIDE','1060'))
scene.render.resolution_y = round(scene.render.resolution_x*.61)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Bright studio')
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.7,.8,1,1)
bg.inputs['Strength'].default_value=.51


def pos(t):
    return Vector((t[0],-t[2],t[1]))


def aim(ob,target):
    ob.rotation_euler=(pos(target)-ob.location).to_track_quat('-Z','Y').to_euler()


def softbox(p,t,size,power,color):
    data=bpy.data.lights.new('Diffusion','AREA')
    data.size=size
    data.energy=power
    data.color=color
    obj=bpy.data.objects.new('Diffusion',data)
    scene.collection.objects.link(obj)
    obj.location=pos(p)
    aim(obj,t)
    return obj


for p,t,s,lum,color in [
    ((-1.8,2.2,-.75),(0,.75,0),1.8,151,(.84,.92,1.)),
    ((1.4,2.3,.46),(0,.65,.14),2.1,130,(1.,.87,.77)),
    ((.18,1.47,-2.),(0,.65,0),1.54,91,(1.,.97,.87)),
    ((-.65,1.9,2.6),(0,.81,0),1.7,168,(.7,.8,1.))]:
    softbox(p,t,s,lum,color)
inside = softbox((-.04,1.146,.282),(.11,.71,-.286),.56,5,(1,.95,.87))

camera = bpy.data.objects.new('Eye',bpy.data.cameras.new('Eye'))
scene.collection.objects.link(camera)
scene.camera=camera
camera.data.clip_start=.025
views={
    'driver':((.36,1.092,.239),(.36,.963,-.761),15.9),
    'controls':((.294,.971,.243),(.301,.712,-.312),24.4),
    'console':((-.274,1.023,.341),(.075,.544,-.073),25.1),
    'passenger':((-.291,1.049,.285),(.04,.657,-.482),16.5),
    'seats':((-.014,.971,-.585),(.033,.724,.359),19.3),
    'door':((-.045,.968,.258),(.702,.612,-.041),23.8),
    'header':((.062,.81,.23),(.205,1.202,-.043),18.3),
    'wheel':((.329,.905,.097),(.363,.742,-.226),21.),
    'front':((3.745,1.41,-5.6),(0,.65,-.32),51),
    'back':((-3.43,1.71,5.1),(0,.63,.47),47),
    'face':((0,.684,-8),(0,.63,-.5),65),
    'tail':((0,.684,8),(0,.63,.5),65),
    'left':((-9,.71,0),(0,.64,0),56),
    'right':((9,.71,0),(0,.64,0),56),
    'top':((0,9,.01),(0,.64,0),34),
}
for key in selected:
    p,t,f = views[key]
    external=key in ('front','back','face','tail','left','right','top')
    inside.hide_render=external
    for ob in scene.objects:
        if ob.type=='MESH' and ob.active_material and ob.active_material.name=='Glass':
            ob.hide_render=not external
    camera.location=pos(p)
    aim(camera,t)
    camera.data.lens=f
    scene.render.filepath=str(out/(key+'.png'))
    bpy.ops.render.render(write_still=True)


"""Headless CPU studio. Import one aero asset and a stock car, then cycle the same cameras."""
from pathlib import Path
import bpy,sys,os
from math import pi,tan,atan2
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
file,folder,car,*frames=sys.argv[sys.argv.index('--')+1:]
folder=ROOT/'.qa'/'aero'/folder
folder.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str((ROOT/file).resolve()))
sc=bpy.context.scene
kits={k:sc.objects[car.title()+k] for k in ['Street','Circuit']}
for ob in sc.objects:
    if ob.type=='MESH':
        ob.hide_render=True
for k in kits.values():
    k.location=(0,0,0)
models=ROOT/os.environ.get('REVIEW_MODELS','public/models')
bpy.ops.import_scene.gltf(filepath=str(models/(car+'.glb')))
body=sc.objects['Body']
pearl=next(ob.active_material for ob in body.children if ob.type=='MESH' and ob.active_material.name.startswith('Pearl'))
for k in kits.values():
    k.parent=body
    for ob in k.children:
        if ob.active_material.name.startswith('Pearl'):
            ob.data.materials[0]=pearl

sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.samples=int(os.environ.get('SAMPLES','6'))
sc.cycles.use_denoising=True
sc.cycles.max_bounces=4
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=bpy.data.worlds.new('Softbox studio')
sc.world.use_nodes=True
bg=sc.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.66,.72,.9,1)
bg.inputs['Strength'].default_value=.41
side=int(os.environ.get('SIDE','880'))


def p(t):
    return Vector((t[0],-t[2],t[1]))


def aim(obj,t):
    obj.rotation_euler=(p(t)-obj.location).to_track_quat('-Z','Y').to_euler()


def box(position,target,size,power,color):
    lamp=bpy.data.lights.new('Strip','AREA')
    lamp.shape='RECTANGLE'
    lamp.energy=power
    lamp.color=color
    lamp.size, lamp.size_y=size
    ob=bpy.data.objects.new('Strip',lamp)
    sc.collection.objects.link(ob)
    ob.location=p(position)
    aim(ob,target)


bpy.ops.mesh.primitive_plane_add(size=100,location=(0,0,-.003))
floor=bpy.context.active_object
mat=bpy.data.materials.new('Slate')
mat.use_nodes=True
mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.093,.104,.122,1.)
floor.data.materials.append(mat)
for loc,size,intensity,color in [
    ((0.,4.9,-1.34),(3.,5.6),448,(.95,.97,1.)),
    ((3.72,2.86,.44),(.47,6.3),437,(1.,.947,.83)),
    ((-4.1,2.43,.35),(.29,5.6),495,(.81,.877,1.)),
    ((-1.6,1.83,-4.125),(1.91,.46),297,(.9,.95,1.)),
    ((1.74,1.13,4.56),(2.3,.76),253,(.87,.91,1.)),
    ((-.73,.96,5.82),(2.47,1.4),73,(1.,.83,.74)),
    ((2.14,.61,-4.35),(2.2,1.23),86,(1.,.94,.91))]:
    box(loc,(0,.57,0),size,intensity,color)
camera=bpy.data.objects.new('Proof',bpy.data.cameras.new('Proof'))
sc.collection.objects.link(camera)
camera.data.clip_start=.014
sc.camera=camera
positions={
    'front':((3.94,1.21,-5.53),(.03,.58,-.395),51),
    'rear':((-3.86,1.13,5.53),(-.02,.6,.39),51),
    'chase':((0,1.31,5.94),(0,.62,1.23),59),
    'face':((0,.62,-5.76),(0,.58,-1.38),55),
    'side':((-8.15,.74,.38),(0,.57,0),55),
    'forefoot':((-1.55,.406,-1.712),(-.869,.191,-.817),52),
    'rearfoot':((-1.48,.318,1.62),(-.855,.171,.82),49),
    'sockets':((1.03,.326,-2.878),(.489,.219,-2.175),61),
    'rudders':((.267,.345,3.067),(.012,.176,2.168),33),
    'feet':((.368,.567,.123),(.393,.316,-.467),22),
    'passenger':((-.37,.578,.137),(-.363,.342,-.496),23),
    'lockR':((3.08,.607,-2.053),(.943,.269,-1.428),44),
    'lockOut':((-3.08,.607,-1.13),(-.843,.269,-1.355),44),
    'rearlock':((-2.57,.56,1.549),(-.884,.281,1.283),44),
    'lock':((-3.08,.607,-2.053),(-.943,.269,-1.428),44),
    'frontlip':((1.24,.56,-4.23),(.12,.252,-2.137),35),
    'reartray':((-.91,.62,4.67),(-.025,.266,2.04),43.5),
    'spat':((-2.18,.593,2.911),(-.62,.224,1.973),49),
    'back':((0,.45,4.72),(0,.31,2.17),39.5),
    'sill':((-2.47,.53,-1.63),(-.87,.224,.0),31),
    'rocker':((-3.27,.34,.05),(-.84,.192,0),31),
    'dam':((2.21,.624,-2.705),(.694,.222,-2.031),49),
    'bottom':((0,-8.4,.02),(0,.238,0),35),
    'drop':((.21,.71,-2.893),(.51,.221,-2.21),39),
    'exit':((.96,.49,3.008),(0,.164,2.165),46),
}
for request in frames:
    style,key=request.split('-')
    for label,kit in kits.items():
        for child in kit.children:
            child.hide_render=style.lower()!=label.lower()
    original={}
    if key in ('lock','lockR','lockOut'):
        t=tan(-.825 if key=='lock' else .825)
        for label,side_sign in (('FL',-1),('FR',1)):
            rack=atan2(t,1.-side_sign*.74*t/2.5)
            hub=sc.objects['Hub_'+label]
            original[hub]=hub.matrix_basis.copy()
            hub.rotation_mode='ZXY'
            hub.rotation_euler=(0,-.019,(pi if side_sign<0 else 0)-rack)
    if key in ('feet','passenger') and 'led' not in locals():
        led=bpy.data.lights.new('Footwell','AREA')
        led.shape='RECTANGLE'
        led.size,led.size_y=.9,.215
        led.energy=6.5
        lamp=bpy.data.objects.new('Footwell',led)
        sc.collection.objects.link(lamp)
        lamp.location=p((0,.56,-.174))
        aim(lamp,(0,.34,-.494))
    if 'led' in locals():
        lamp.hide_render=key not in ('feet','passenger')
    floor.hide_render=key=='bottom'
    sc.render.resolution_x=side
    sc.render.resolution_y=round(side*(.496 if key in ('back','frontlip','reartray','side','rocker') else .618))
    eye,target,lens=positions[key]
    camera.location=p(eye)
    aim(camera,target)
    camera.data.lens=lens
    sc.render.filepath=str(folder/(car+'-'+request+'.png'))
    bpy.ops.render.render(write_still=True)
    for hub,transform in original.items():
        hub.matrix_basis=transform

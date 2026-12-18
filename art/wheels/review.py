"""Isolated CPU views. Imported car geometry is used only in mounted proof shots."""
from pathlib import Path
import sys, os
import bpy, bmesh
from mathutils import Vector, Matrix
from math import pi

root=Path(__file__).resolve().parents[2]
out=root/'.qa'/'tsuru'/'rims'
source,label,*views=sys.argv[sys.argv.index('--')+1:]
proof=out/label
proof.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
if source.endswith('.blend'):
    bpy.ops.wm.open_mainfile(filepath=str(Path(source).resolve()))
else:
    bpy.ops.import_scene.gltf(filepath=str(Path(source).resolve()))
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.samples=int(os.environ.get('SAMPLES','10'))
sc.cycles.use_denoising=True
sc.cycles.max_bounces=4
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=bpy.data.worlds.new('Overcast studio')
sc.world.use_nodes=True
bg=sc.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.63,.72,.89,1)
bg.inputs['Strength'].default_value=.37
designs=('Kiri','Kumo','Shiro','Raika')
models={name:sc.objects['Spin_'+name] for name in designs}
placement={name:obj.location.copy() for name,obj in models.items()}
stock=os.environ.get('FIT_CAR')
side=int(os.environ.get('SIDE','852'))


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


def surface(name,rgb):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*rgb,1.)
    return mat


def preserve(geom,material):
    # Same partition as the renderer. Coordinates in the spin object are X
    # along the axle and Blender Y,Z perpendicular to the rolling direction.
    brake=material in ('Steel','Aluminium','Titanium','Shutline')
    work=bmesh.new()
    work.from_mesh(geom)
    def keep(face):
        def radius2(v):
            return v.co.y*v.co.y+v.co.z*v.co.z
        return (brake and all(v.co.x<=.0455 and radius2(v)<=.171**2 for v in face.verts)
                or all(radius2(v)>=.231**2 for v in face.verts))
    bmesh.ops.delete(work,geom=[f for f in work.faces if not keep(f)],context='FACES')
    work.to_mesh(geom)
    work.free()


if stock:
    bpy.ops.import_scene.gltf(filepath=str(root/'public'/'models'/(stock+'.glb')))
    axle=sc.objects['Spin_FR']
    for obj in axle.children:
        mat=obj.active_material.name.split('.')[0]
        if mat!='Tyre':
            obj.data=obj.data.copy()
            preserve(obj.data,mat)
    center=Vector((.802,.316,-1.294))
    for obj in models.values():
        obj.parent=axle
    bpy.ops.mesh.primitive_plane_add(size=50,location=(0,0,-.001))
    bpy.context.active_object.data.materials.append(surface('Floor',(.093,.107,.129)))
else:
    center=Vector((0,0,0))
    bpy.ops.mesh.primitive_plane_add(size=50,location=(-.136,0,0),rotation=(0,pi/2,0))
    bpy.context.active_object.data.materials.append(surface('Slate',(.05,.057,.068)))
for loc,size,intensity,color in [
        ((.51,1.38,.7),(2.8,.23),68,(1,.935,.82)),
        ((1.01,.27,-1.35),(.27,1.8),49,(.75,.87,1.)),
        ((.89,.42,1.68),(.39,1.6),49,(1.,.96,.91)),
        ((.53,-.88,-.27),(1.8,.17),19,(.75,.81,1.)),
        ((1.94,.98,-.21),(1.8,1.8),37,(1.,1.,1.))]:
    box(center+Vector(loc),center,size,intensity,color)
camera=bpy.data.objects.new('Proof',bpy.data.cameras.new('Proof'))
sc.collection.objects.link(camera)
sc.camera=camera
camera.data.clip_start=.015
for key in views:
    all_models=key in ('front','hero','back','left','right','top')
    for name,obj in models.items():
        obj.location=placement[name] if all_models else Vector((0,0,0))
        for child in obj.children_recursive:
            child.hide_render=not all_models and key.split('-')[0]!=name
    cam_angles={'front':(2.89,0,0),'hero':(2.6,.67,-1.43),'left':(.006,.46,-2.76),
                'right':(.006,.46,2.76),'back':(-2.89,0,0),'top':(.46,2.77,0)}
    sc.render.resolution_x=side
    sc.render.resolution_y=side
    if all_models:
        sc.objects['Plane'].hide_render=key in ('top','back','left','right')
        camera.location=p(cam_angles[key])
        aim(camera,(0,0,0))
        camera.data.lens=81 if key in ('front','hero','back') else 71
    else:
        if key.endswith('-side'):
            offset=(1.18,.235,-.828)
        elif key.endswith('-detail'):
            offset=(.666,.188,-.28)
        elif key.endswith('-back'):
            offset=(-1.31,.139,-.44)
        else:
            offset=(1.61,.007,-.003)
        camera.location=p(center+Vector(offset))
        aim(camera,center)
        camera.data.lens=(66 if stock else 89)*(.9 if key.endswith('-side') else 1)
    sc.render.filepath=str(proof/(key+'.png'))
    bpy.ops.render.render(write_still=True)

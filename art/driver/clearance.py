"""Optional mesh-level check. Run `bun art/driver/check.ts --clearance`.

Bun supplies the actual runtime pose matrices in wheel space. Blender
then intersects each deformed glove with every mesh in that wheel, so
even a moving finger hitting a spoke or a raised stitch is measurable.
"""
import json
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
MODELS = HERE.parents[1]/'public'/'models'
BASIS = np.array(((1.,0,0,0), (0,0,-1.,0), (0,1.,0,0), (0,0,0,1)))


def positions(vertices):
    coords=np.empty(len(vertices)*3,dtype='float32')
    vertices.foreach_get('co',coords)
    return coords.reshape((-1,3)).astype('float64')


def triangles(ob):
    return [tuple(face.vertices) for face in ob.data.polygons]


def check(model):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in ('driver',model):
        bpy.ops.import_scene.gltf(filepath=str(MODELS/(name+'.glb')))
    scene=bpy.context.scene
    hands={}
    for side in 'LR':
        ob=scene.objects['Grip_'+side+'_GloveLeather']
        rest=positions(ob.data.vertices)
        keys=ob.data.shape_keys.key_blocks
        shapes=np.stack([positions(k.data)-rest for k in list(keys)[1:]])
        hands[side]=(rest,shapes,triangles(ob))
    pivot=scene.objects['Steering']
    inverse=pivot.matrix_world.inverted()
    wheels=[]
    for ob in pivot.children_recursive:
        if ob.type!='MESH':
            continue
        transform=inverse@ob.matrix_world
        points=[transform@v.co for v in ob.data.vertices]
        wheels.append((ob.name,BVHTree.FromPolygons(points,triangles(ob),all_triangles=True)))
    assert wheels, 'Missing wheel geometry'
    poses=json.loads((HERE/'.qa'/(model+'-poses.json')).read_text())
    assert len(poses)>1000
    contacts=[]
    for pose in poses:
        # Three.js matrices are column major. Convert both sides of the
        # local transform to Blender Z-up before applying it to the hand.
        transform=BASIS@np.array(pose['transform']).reshape((4,4)).T@BASIS.T
        rest,shapes,faces=hands[pose['hand']]
        local=rest+np.einsum('ijk,i->jk',shapes,np.array(pose['weights']))
        points=local@transform[:3,:3].T+transform[:3,3]
        glove=BVHTree.FromPolygons(points.tolist(),faces,all_triangles=True)
        for name,wheel in wheels:
            overlap=glove.overlap(wheel)
            if overlap:
                contacts.append((name,pose['hand'],pose['steer'],len(overlap)))
    print(model,len(poses),'hand poses,',len(contacts),'intersections',flush=True)
    assert not contacts, contacts[:8]


for car in ('kaido','tsuru'):
    check(car)

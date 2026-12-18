"""Review the actual posed game vertices in Blender after check.ts --proof."""
import json
from pathlib import Path

import bpy
from mathutils import Vector


def aim(obj, offset, centre=(0, 0, 0)):
    obj.location = Vector(centre) + Vector(offset)
    obj.rotation_euler = (-Vector(offset)).to_track_quat('-Z', 'Y').to_euler()


def import_pose(name):
    data = json.loads((folder / f'{name}.json').read_text())
    faces = data['indices']
    mesh = bpy.data.meshes.new(name)
    # Three.js is Y up. Keep triangle order while rotating the model to Z up.
    mesh.from_pydata([(x, -z, y) for x, y, z in data['pos']], [],
                     [faces[i:i + 3] for i in range(0, len(faces), 3)])
    mesh.update()
    if mesh.validate():
        raise ValueError(f'Invalid geometry in {name}')
    attribute = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    for i, value in enumerate(attribute.data):
        value.color = data['colors'][i * 3:i * 3 + 3] + [1]
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(plumage)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return obj


folder = Path(__file__).parent / '.qa'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 6
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 640
scene.render.resolution_y = 464
scene.world = bpy.data.worlds.new('Sky')
if not scene.world.node_tree:
    scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.54, .61, .73, 1)
plumage = bpy.data.materials.new('Plumage')
if not plumage.node_tree:
    plumage.use_nodes = True
shader = plumage.node_tree.nodes['Principled BSDF']
vertex = plumage.node_tree.nodes.new('ShaderNodeVertexColor')
vertex.layer_name = 'Color'
plumage.node_tree.links.new(vertex.outputs['Color'], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .91
shader.inputs['Specular IOR Level'].default_value = .24
for position, energy, size in [((.65, .98, .86), 45, .83), ((-.45, -.49, .49), 10, .72)]:
    bpy.ops.object.light_add(type='AREA')
    lamp = bpy.context.object
    aim(lamp, position)
    lamp.data.energy = energy
    lamp.data.size = size

bpy.ops.object.camera_add()
camera = bpy.context.object
scene.camera = camera
camera.data.type = 'ORTHO'
views = {
    'perch': [(1, -.22, .08), (-.53, .87, .17)],
    'launch': [(.5, .67, .61)],
    'downstroke': [(.51, .7, -.24)],
    'flight': [(.1, .26, .96)],
    'glide': [(.07, .1, -1), (.42, .7, .62)],
}
for pose, positions in views.items():
    bird = import_pose(pose)
    for j, angle in enumerate(positions):
        aim(camera, Vector(angle) * 2.5, (0, -.041, -.04 if pose == 'perch' else 0))
        camera.data.ortho_scale = {'perch': .765, 'glide': 1.84}.get(pose, 1.28)
        scene.render.filepath = str(folder / f'{pose}{j}.png')
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(bird, do_unlink=True)

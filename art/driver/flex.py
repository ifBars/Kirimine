"""Grip shape keys. Distances in metres, in the wheel tangent frame."""
from base import *

DIGITS = ('Little', 'Ring', 'Middle', 'Index')
RELEASE = 'Release'


def pressure(point, s):
    """Drape the fingers around the deeper spoke saddles of either wheel.

    The spoke lies behind the rim. The distal phalanx has to straighten
    first. Moving it along the rim normal instead would pierce the spoke.
    Apply this to every garment layer in exactly the same rest frame.
    """
    x, y, z = point.x*s, point.z, -point.y
    x += y*y/(2*RADIUS)
    # The opposed thumb is on the driver side of the rim, above the index.
    thumb = fade(.015,.032,y)*fade(.027,.006,x)*fade(-.001,.009,z)
    fingers = fade(.013,-.001,z)*(1.-thumb)
    palm = fade(.023,.042,z)*fade(.073,.048,z)
    # Ease the thumb, roll the palm back, let the distal joints uncurl.
    tip = fade(.032,-.026,x)*fingers
    release = Vector((s*(.0105*tip+.0045*fingers-.003*thumb+.0021*palm),
                      .0094*tip-.012*thumb-.0042*palm,
                      .004*thumb+(y-.002)*.11*fingers))
    yield RELEASE,release
    # Each finger can ride a spoke on its own. Close to the knuckles
    # their influence overlaps very slightly, where the glove is connected.
    for i, label in enumerate(DIGITS):
        centre = (i-1.5)*.02265
        w = fade(.012,.01095,abs(y-centre))
        # Two sections preserve the depth of the pad at the fingertip.
        arc = fade(.026,-.016,x)
        bend = fade(.011,-.005,z)
        depth = .013*fade(.031,.003,x)+.022*arc
        yield label,Vector((s*.008*arc*w*fingers,depth*w*bend*(1.-thumb),0))


def build_keys(ob, s, controls=None):
    """In Blender each garment panel follows sliders on its parent grip.
    The GLB uses the same shapes on a single batched mesh per hand.
    """
    points = [v.co.copy() for v in ob.data.vertices]
    if not points:
        return
    targets = {n:[] for n in (RELEASE, *DIGITS)}
    for point in points:
        for name, delta in pressure(point, s):
            targets[name].append(delta)
    for name, offsets in targets.items():
        if controls is not None and not any(v.length_squared > 1e-12 for v in offsets):
            continue
        if not ob.data.shape_keys:
            ob.shape_key_add(name='Basis',from_mix=False)
        key = ob.shape_key_add(name=name,from_mix=False)
        key.value = 0.
        for vertex, point, delta in zip(key.data, points, offsets):
            vertex.co = point+delta
        if controls is not None:
            driver = key.driver_add('value').driver
            driver.type = 'AVERAGE'
            var = driver.variables.new()
            var.name = 'grip'
            var.type = 'SINGLE_PROP'
            var.targets[0].id = controls
            var.targets[0].data_path = f'["{name}"]'


def native_controls():
    for side in SIDES:
        parent = bpy.data.objects['Grip_'+axis(side)]
        for name in (RELEASE,*DIGITS):
            parent[name] = 0.
            parent.id_properties_ui(name).update(min=0., max=1.)
        for ob in parent.children:
            if ob.type=='MESH':
                build_keys(ob,side,parent)


def clear_controls():
    # The native master keeps its controllers. Bake new batched keys only
    # in the transient export copy to avoid evaluating hundreds of drivers.
    for ob in bpy.context.scene.objects:
        if ob.type=='MESH' and ob.data.shape_keys:
            ob.shape_key_clear()
    bpy.context.view_layer.update()

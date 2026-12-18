"""Blender construction kit, in metres with X right, Y up, Z to the street."""
import bpy
from collections import defaultdict
from functools import lru_cache
from math import sin,cos,pi,sqrt
from pathlib import Path
from random import Random
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree
import json
import sys

ROOT=Path(__file__).resolve().parents[2]
QA=ROOT/'.qa'/'landmarks'
ATLAS=json.loads((QA/'atlas.json').read_text(encoding='utf-8'))
QUICK='--quick' in sys.argv
R=Random(380)
tau=2*pi
X=(1,0,0)
Y=(0,1,0)
Z=(0,0,1)


def blender(p):
    return (p[0],-p[2],p[1])


@lru_cache(None)
def rgb(s):
    def to_linear(c):
        return c/12.92 if c<.04045 else ((c+.055)/1.055)**2.4
    return tuple(to_linear(int(s[i:i+2],16)/255.) for i in (0,2,4))


def lerp(a,b,t):
    return a+(b-a)*t


def shade(mat, k):
    return (mat[0],mat[1],k*(mat[2] if len(mat)>2 else 1.))


def tile(label,u,v):
    x,y,w,h=ATLAS[label]
    return ((x+.5+(w-1)*u)/2048.,1.-(y+.5+(h-1)*(1.-v))/1536.)


# A material is shared across all objects of a surface family. Vertex colors
# carry the base pigmentation, local wear and baked occlusion into glTF.
SURFACES={
    'Timber':('grain',.71,0.,1.1),
    'Stone':('masonry',.83,0.,1.6),
    'Wash':('wash',.67,.025,1.65),
    'Sheet':('sheet',.55,.38,1.61),
    'Metal':('wash',.34,.71,.65),
    'Enamel':('wash',.29,.16,.84),
    'Glass':(None,.15,.43,1),
    'Print':('artwork',.57,.03,1),
    'Drinks':('artwork',.33,.10,1),
    'Bulb':(None,.25,.12,1),
    'Warm':(None,.45,.06,1),
}
images={}
materials={}


def get_material(key):
    if key in materials: return materials[key]
    name,rough,metal,_=SURFACES[key]
    mat=bpy.data.materials.new('Pass '+key)
    mat.use_nodes=True
    mat.use_backface_culling=False
    node=mat.node_tree.nodes
    link=mat.node_tree.links.new
    bsdf=node.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(1,1,1,1)
    bsdf.inputs['Roughness'].default_value=rough
    bsdf.inputs['Metallic'].default_value=metal
    color=node.new('ShaderNodeVertexColor')
    color.layer_name='Pigment'
    color.location=(-650,-160)
    if name:
        tex=node.new('ShaderNodeTexImage')
        if name not in images:
            image=bpy.data.images.load(str(QA/(name+'.jpg')))
            image.pack()
            images[name]=image
        tex.image=images[name]
        tex.location=(-700,340)
        multi=node.new('ShaderNodeMixRGB')
        multi.blend_type='MULTIPLY'
        multi.inputs[0].default_value=1
        multi.location=(-360,190)
        link(tex.outputs['Color'],multi.inputs[1])
        link(color.outputs['Color'],multi.inputs[2])
        link(multi.outputs[0],bsdf.inputs['Base Color'])
        if key=='Drinks':
            link(tex.outputs['Color'],bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value=.48
    else:
        link(color.outputs['Color'],bsdf.inputs['Base Color'])
    if key in ['Bulb','Warm']:
        bsdf.inputs['Emission Color'].default_value=rgb('cbebff' if key=='Bulb' else 'ffc381')+(1.,)
        bsdf.inputs['Emission Strength'].default_value=2.13 if key=='Bulb' else 1.5
    if key=='Glass':
        bsdf.inputs['Alpha'].default_value=.195
        mat.surface_render_method='BLENDED'
    materials[key]=mat
    return mat


class Batch:
    def __init__(self):
        self.verts=[]
        self.faces=[]
        self.uv=[]
        self.smooth=[]
        self.colors=[]

    def extend(self,other):
        base=len(self.verts)
        self.verts.extend(other.verts)
        self.faces.extend(tuple(base+i for i in f) for f in other.faces)
        self.uv.extend(other.uv)
        self.smooth.extend(other.smooth)
        self.colors.extend(other.colors)

    def attach(self,group,name,mat):
        me=bpy.data.meshes.new(name)
        me.from_pydata([blender(p) for p in self.verts],[],self.faces)
        me.materials.append(get_material(mat))
        me.polygons.foreach_set('use_smooth',self.smooth)
        uv=me.uv_layers.new(name='Paint')
        uv.data.foreach_set('uv',self.uv)
        vcol=me.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='CORNER')
        vcol.data.foreach_set('color',self.colors)
        me.color_attributes.active_color=vcol
        me.update()
        ob=bpy.data.objects.new(name,me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent=group
        return ob


class Site:
    def __init__(self,name,offset):
        self.name=name
        self.offset=offset
        self.parts=defaultdict(Batch)
        self.section='Structure'
        self.root=None

    def geo(self,mat,verts,faces,uv=None,smooth=False,grain=None,project=None,brightness=None):
        key,tint=mat[:2]
        base=rgb(tint)
        factor=mat[2] if len(mat)>2 else 1.
        batch=self.parts[(self.section,key)]
        start=len(batch.verts)
        verts=list(map(Vector,verts))
        batch.verts.extend(verts)
        if uv is None:
            us,vs=R.random()*2,R.random()*2
            size=SURFACES[key][3] if project is None else project
        for n,f in enumerate(faces):
            batch.faces.append(tuple(start+i for i in f))
            batch.smooth.append(smooth if isinstance(smooth,bool) else smooth[n])
            if uv is None:
                a,b,c=(verts[i] for i in f[:3])
                normal=(b-a).cross(c-a).normalized()
                vaxis=Vector(grain if grain else Y)
                if abs(normal.dot(vaxis))>.91:
                    vaxis=Vector(Z if abs(normal.z)<.91 else X)
                uaxis=vaxis.cross(normal).normalized()
                vaxis=normal.cross(uaxis)
                if grain is not None:
                    uaxis*=2.4
            for i in f:
                p=verts[i]
                batch.uv.extend(uv[i] if uv is not None else
                      (p.dot(uaxis)/size+us,p.dot(vaxis)/size+vs))
                k=factor*(brightness[i] if brightness else 1.)
                batch.colors.extend([min(1.,k*c) for c in base]+[1.])

    def box(self,mat,p,size,r=0.,rot=None):
        """Machined edge strips with explicit corner cuts, no tiny modifiers."""
        center=Vector(p)
        radius=Vector(size)*.5
        basis=Euler(rot).to_matrix() if isinstance(rot,tuple) else rot
        if min(radius)<=0: raise ValueError((p,size))
        r=min(.8*min(radius),r)
        verts=[]
        faces=[]
        def point(offset):
            return center+(basis@offset if basis else offset)
        if not r:
            verts=[point(Vector((x*radius.x,y*radius.y,z*radius.z)))
                   for z in (-1,1) for y in (-1,1) for x in (-1,1)]
            faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)]
        else:
            strips=defaultdict(list)
            corners=defaultdict(list)
            for i in range(3):
                j,k=(i+1)%3,(i+2)%3
                for t in (-1,1):
                    loop=[]
                    for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                        d=[0,0,0]
                        d[i],d[j],d[k]=t,a,b
                        v=Vector([q*(radius[n]-(0 if n==i else r)) for n,q in enumerate(d)])
                        idx=len(verts)
                        for e in (j,k):
                            key=list(d)
                            key[e]=0
                            strips[tuple(key)].append(idx)
                        corners[tuple(d)].append(idx)
                        verts.append(point(v))
                        loop.append(idx)
                    faces.append(tuple(loop if t>0 else reversed(loop)))
            for q in strips.values():
                # First two indices are on one flat face. Pick the closer
                # remaining point to go around the edge, then orient outwards.
                a,b,c,d=q
                if (verts[b]-verts[c]).length_squared>(verts[b]-verts[d]).length_squared:
                    c,d=d,c
                faces.append((a,b,c,d))
            faces += list(corners.values())
            for i in range(6,len(faces)):
                A,B,C=(verts[j] for j in faces[i][:3])
                if (B-A).cross(C-A).dot(A-center)<0:
                    faces[i]=faces[i][::-1]
        grain=None
        if mat[0]=='Timber':
            idx=max(range(3),key=lambda i:radius[i])
            grain=Vector((X,Y,Z)[idx])
            if basis: grain=basis@grain
        self.geo(mat,verts,faces,grain=grain)

    def beam(self,mat,a,b,dx,dy,r=0):
        v=Vector(b)-Vector(a)
        basis=v.to_track_quat('Z','Y').to_matrix()
        self.box(mat,(Vector(a)+Vector(b))*.5,(dx,dy,v.length),r,basis)

    def rod(self,mat,a,b,r,segments=10,tip=None,caps=True):
        self.pipe(mat,[a,b],[r,tip if tip is not None else r],segments,caps)

    def pipe(self,mat,knots,rad,segments=8,caps=True):
        points=list(map(Vector,knots))
        verts=[]
        faces=[]
        smooth=[]
        prev=None
        for j,p in enumerate(points):
            v=(points[min(j+1,len(points)-1)]-points[max(j-1,0)]).normalized()
            if prev is None:
                ref=Vector(Z if abs(v.z)<.9 else Y)
                prev=v.cross(ref).normalized()
            e=(prev-v*prev.dot(v)).normalized()
            f=v.cross(e)
            prev=e
            r=rad[j] if isinstance(rad,list) else rad
            for i in range(segments):
                t=tau*i/segments
                verts.append(p+r*(cos(t)*e+sin(t)*f))
                if j:
                    base=(j-1)*segments
                    a,b=base+i,base+(i+1)%segments
                    faces.append((a,b,b+segments,a+segments))
                    smooth.append(True)
        if caps:
            faces.extend([tuple(reversed(range(segments))),tuple(range(len(verts)-segments,len(verts)))])
            smooth.extend([False,False])
        self.geo(mat,verts,faces,smooth=smooth,grain=(points[-1]-points[0]).normalized() if mat[0]=='Timber' else None)

    def quad(self,mat,a,b,c,d):
        self.geo(mat,[a,b,c,d],[(0,1,2,3)])

    def sail(self,mat,nu,nv,fn,label=None,smooth=False,rev=False,tint=None):
        verts=[]; faces=[]; uv=[]; brightness=[]
        for j in range(nv+1):
            for i in range(nu+1):
                u,v=i/nu,j/nv
                verts.append(fn(u,v))
                if label:uv.append(tile(label,u,v))
                if tint:brightness.append(tint(u,v))
                if not i or not j:continue
                n=len(verts)-1
                seq=(n-nu-2,n-nu-1,n,n-1)
                faces.append(seq[::-1] if rev else seq)
        self.geo(mat,verts,faces,uv or None,smooth=smooth,brightness=brightness or None)

    def face(self,label,center,w,h,normal=Z,lit=False):
        n=Vector(normal).normalized()
        axis=Vector(Y).cross(n)
        self.sail(('Drinks' if lit else 'Print','ffffff'),1,1,
            lambda u,v:Vector(center)+axis*(u-.5)*w+Vector(Y)*(v-.5)*h,label)

    def build(self,baked=False):
        if self.root is None:
            self.root=bpy.data.objects.new(self.name,None)
            self.root.empty_display_size=.15
            self.root.location=(self.offset,0,0)
            bpy.context.scene.collection.objects.link(self.root)
        if baked:
            for c in self.root.children:
                data=c.data
                bpy.data.objects.remove(c,do_unlink=True)
                bpy.data.meshes.remove(data)
            combined=defaultdict(Batch)
            for (_,family),part in self.parts.items():
                combined[family].extend(part)
            for family,merged in combined.items():
                merged.attach(self.root,self.name+' '+family,family)
        else:
            for (zone,family),part in self.parts.items():
                part.attach(self.root,zone+' '+family,family)

    def bounds(self):
        return [[round(op(p[i] for b in self.parts.values() for p in b.verts),4)
                 for i in range(3)] for op in (min,max)]

    def occlude(self):
        """Short distance ambient visibility in model space, baked per corner.

        The ground and grip points stay dark even in the diffuse forest light.
        Directional and time of day lighting are left to the game.
        """
        if QUICK: return
        verts=[]; faces=[]
        for (_,key),b in self.parts.items():
            if key=='Glass': continue
            count=len(verts)
            verts.extend(b.verts)
            faces.extend(tuple(i+count for i in f) for f in b.faces)
        bvh=BVHTree.FromPolygons(verts,faces)
        count=9
        dirs=[]
        for i in range(count):
            t=i*2.399963
            r=sqrt((i+.45)/count)
            dirs.append((cos(t)*r,sin(t)*r,sqrt(1-r*r)))
        cache={}
        for (_,key),b in self.parts.items():
            if key in ['Bulb','Warm','Glass','Drinks']:continue
            n=0
            for f in b.faces:
                first=b.verts[f[0]]
                normal=(b.verts[f[1]]-first).cross(b.verts[f[2]]-first).normalized()
                center=sum((b.verts[i] for i in f),Vector())/len(f)
                Xaxis=normal.orthogonal().normalized()
                Zaxis=normal.cross(Xaxis)
                rays=[Xaxis*a+Zaxis*z+normal*y for a,z,y in dirs]
                for i in f:
                    p=b.verts[i]
                    pivot=p.lerp(center,.155)+normal*.002
                    key2=tuple(round(a*59) for a in pivot)+tuple(round(a*4) for a in normal)
                    if key2 not in cache:
                        shadow=0.
                        for d in rays:
                            dist=bvh.ray_cast(pivot,d,.91)[3]
                            if dist is not None:
                                shadow+=(1.-dist/.91)**1.28
                        fade=.97-.72*shadow/count
                        fade*=.65+.35*min(1.,max(0.,p.y/.19))
                        cache[key2]=fade
                    v=cache[key2]
                    for k in range(3):
                        b.colors[n+k]*=v
                    n+=4

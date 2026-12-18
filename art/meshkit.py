"""Small Blender construction primitives in the game's x right, y up, z back space."""
import math
from math import cos, sin, pi
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler


def lerp(a, b, t):
    return a+(b-a)*t


def clamp(f):
    return max(0., min(1., f))


def fade(a,b,f):
    t=clamp((f-a)/(b-a))
    return t*t*(3-2*t)


def profile(keys):
    """Monotone cubic spline for station lines and fair cross sections."""
    def slope(i):
        return (keys[i+1][1]-keys[i][1])/(keys[i+1][0]-keys[i][0])
    def tangent(i):
        if i == 0: return slope(0)
        if i == len(keys)-1: return slope(i-1)
        a,b=slope(i-1),slope(i)
        return 0 if a*b<=0 else 2*a*b/(a+b)
    tangents=[tangent(i) for i in range(len(keys))]
    def sample(x):
        i=0
        while i < len(keys)-2 and keys[i+1][0] < x:
            i+=1
        x0,y0=keys[i]
        x1,y1=keys[i+1]
        w=x1-x0
        t=clamp((x-x0)/w)
        s=1-t
        return (1+2*t)*s*s*y0+t*s*s*w*tangents[i]+(1+2*s)*t*t*y1-s*t*t*w*tangents[i+1]
    return sample


def xyz(p):
    return (p[0], -p[2], p[1])


def color(s):
    return tuple(((int(s[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))+(1,)


def material(name, rgb, roughness=.45, metallic=0., coat=0., emission=None, alpha=1.):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.use_backface_culling=False
    mat.diffuse_color=color(rgb)[:3]+(alpha,)
    p=mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=color(rgb)
    p.inputs['Metallic'].default_value=metallic
    p.inputs['Roughness'].default_value=roughness
    p.inputs['Coat Weight'].default_value=coat
    p.inputs['Coat Roughness'].default_value=.125
    if emission:
        p.inputs['Emission Color'].default_value=color(emission[0])
        p.inputs['Emission Strength'].default_value=emission[1]
    if alpha<1:
        p.inputs['Alpha'].default_value=alpha
        mat.surface_render_method='BLENDED'
    return mat


def object_of(name,data,parent=None,location=(0,0,0)):
    ob=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent=parent
    ob.location=xyz(location)
    return ob


def joint(name,parent=None,location=(0,0,0)):
    ob=object_of(name,None,parent,location)
    ob.empty_display_type='PLAIN_AXES'
    ob.empty_display_size=.06
    ob['bas_role']='pivot'
    return ob


def mesh(name,parent,mat,verts,faces,smooth=True,uv=None):
    data=bpy.data.meshes.new(name)
    data.from_pydata([xyz(v) for v in verts],[],faces)
    data.materials.append(mat)
    if smooth:
        data.polygons.foreach_set('use_smooth',[True]*len(faces))
    if uv:
        layer=data.uv_layers.new(name='Layout')
        for poly in data.polygons:
            for i in poly.loop_indices:
                layer.data[i].uv=uv[data.loops[i].vertex_index]
    data.update()
    return object_of(name,data,parent)


def grid(name,parent,mat,nu,nv,fn,reverse=False,uv=False,wrap=False):
    verts=[]
    tex=[]
    faces=[]
    width=nu if wrap else nu+1
    for j in range(nv+1):
        for i in range(width):
            u,v=i/nu,j/nv
            verts.append(fn(u,v))
            if uv: tex.append((u,v))
            if j and (wrap or i):
                a=(j-1)*width+(i-1)%width
                b=(j-1)*width+i
                face=(a,b,b+width,a+width)
                faces.append(face[::-1] if reverse else face)
    return mesh(name,parent,mat,verts,faces,uv=tex)


def bevel(obj,r,steps=3):
    if r:
        b=obj.modifiers.new('Machined edge','BEVEL')
        b.width=r
        b.segments=steps
        b.harden_normals=True
        n=obj.modifiers.new('Face weighting','WEIGHTED_NORMAL')
        n.keep_sharp=True
    return obj


def block(name,parent,mat,p,size,r=0,angles=(0,0,0),steps=3):
    rot=Euler(angles).to_matrix()
    verts=[Vector(p)+rot @ Vector((x*size[0]/2,y*size[1]/2,z*size[2]/2))
           for z in (-1,1) for y in (-1,1) for x in (-1,1)]
    faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)]
    return bevel(mesh(name,parent,mat,verts,faces,False),r,steps)


def hull(name,parent,mat,a,b,r=0):
    """Two equal loops, ordered counterclockwise looking toward the first."""
    n=len(a)
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,j,j+n,i+n))
    return bevel(mesh(name,parent,mat,a+b,faces,False),r,3)


def oval(name,parent,mat,p,scale,n=20,angles=(0,0,0)):
    rot=Euler(angles).to_matrix()
    def point(a,b):
        return Vector(p)+rot @ Vector((scale[0]*cos(a)*sin(b),scale[1]*cos(b),scale[2]*sin(a)*sin(b)))
    rings=n//2
    verts=[point(0,0)]
    for j in range(1,rings):
        verts.extend(point(i*2*pi/n,j*pi/rings) for i in range(n))
    last=len(verts)
    verts.append(point(0,pi))
    faces=[]
    for i in range(n):
        k=(i+1)%n
        faces.extend([(0,k+1,i+1),(last,last-n+i,last-n+k)])
        for j in range(rings-2):
            a=1+j*n
            faces.append((a+i,a+k,a+n+k,a+n+i))
    return mesh(name,parent,mat,verts,faces)


def tube(name,parent,mat,points,r,segments=6,closed=False,caps=False):
    knots=list(map(Vector,points))
    verts=[]
    faces=[]
    tangent=None
    for j,p in enumerate(knots):
        back=knots[j-1] if (j or closed) else knots[0]
        front=knots[(j+1)%len(knots)] if (j<len(knots)-1 or closed) else p
        direction=(front-back).normalized()
        if tangent is None:
            tangent=direction.orthogonal().normalized()
        else:
            tangent=(tangent-direction.dot(tangent)*direction).normalized()
        normal=direction.cross(tangent)
        radius=r(j/(len(knots)-1)) if callable(r) else r
        for i in range(segments):
            angle=2*pi*i/segments
            verts.append(p+radius*(tangent*cos(angle)+normal*sin(angle)))
            if j or closed:
                hi=j*segments
                lo=((j-1)%len(knots))*segments
                k=(i+1)%segments
                faces.append((lo+i,lo+k,hi+k,hi+i))
    if caps and not closed:
        faces.extend([tuple(reversed(range(segments))),tuple(range(len(verts)-segments,len(verts)))])
    ob=mesh(name,parent,mat,verts,faces)
    if caps and not closed:
        ob.data.polygons[-1].use_smooth=False
        ob.data.polygons[-2].use_smooth=False
    return ob


def bar(name,parent,mat,a,b,r,n=12,r1=None,open_end=False):
    return tube(name,parent,mat,[a,b],r if not r1 else lambda u:lerp(r,r1,u),n,caps=not open_end)


def ring(name,parent,mat,p,r,wire,axis=2,n=40,steps=6):
    def fn(u,v):
        a=2*pi*u
        b=2*pi*v
        d=r+wire*cos(b)
        co=[d*cos(a),d*sin(a),wire*sin(b)]
        return tuple(t+co[(i+2-axis)%3] for i,t in enumerate(p))
    verts=[fn(i/n,j/steps) for j in range(steps) for i in range(n)]
    faces=[]
    for j in range(steps):
        for i in range(n):
            k=(i+1)%n
            row=j*n
            row2=((j+1)%steps)*n
            faces.append((row+i,row+k,row2+k,row2+i))
    return mesh(name,parent,mat,verts,faces)


def lathe(name,parent,mat,points,n=48):
    verts=[]
    faces=[]
    for j,(radius,x) in enumerate(points):
        assert radius>0
        for i in range(n):
            a=i*2*pi/n
            verts.append((x,radius*cos(a),radius*sin(a)))
            if j:
                lo=(j-1)*n
                k=(i+1)%n
                faces.append((lo+i,lo+k,lo+k+n,lo+i+n))
    return mesh(name,parent,mat,verts,faces)

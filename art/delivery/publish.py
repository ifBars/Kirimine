"""Compile evaluated rigid parts into one scenery mesh with six surface batches."""
from kit import *
from mathutils.bvhtree import BVHTree
from struct import pack
from collections import Counter
import json

def game(v):
    # Blender coordinates to authored X-right, Y-up coordinates.
    return (v.x,v.z,-v.y)

def capture():
    deps=bpy.context.evaluated_depsgraph_get()
    stats=Counter()
    batches={k:[] for k in surfaces}
    positions,triangles=[],[]
    rejects=[]
    for obj in bpy.context.scene.objects:
        if obj.type!='MESH':continue
        part=obj.evaluated_get(deps)
        data=part.data
        data.calc_loop_triangles()
        mat=data.materials[0]
        role=mat['surface']
        base=mat.diffuse_color[:3]
        vertices=[game(part.matrix_world @ v.co) for v in data.vertices]
        orient=part.matrix_world.to_3x3()
        loops=[(l.vertex_index,game((orient @ n.vector).normalized())) for l,n in zip(data.loops,data.corner_normals)]
        start=len(positions)
        if role!='Glass':positions+=vertices
        for tri in data.loop_triangles:
            pts=[(vertices[loops[i][0]],loops[i][1],base) for i in tri.loops]
            if tri.area<1e-10:
                rejects.append(obj.name)
                continue
            batches[role].append(pts)
            if role!='Glass':
                triangles.append([start+i for i in tri.vertices])
            stats[role]+=1
    print('Triangles',sum(stats.values()),dict(stats))
    print('Removed degenerate triangles',len(rejects),dict(Counter(rejects).most_common(8)))
    return batches,BVHTree.FromPolygons(positions,triangles,all_triangles=True)

def renderer(bvh):
    # Fixed cosine-weighted spiral over the local hemisphere. A short scale
    # resolves folded sheet metal. A wider one seats the chassis and the load.
    count=8 if QUICK else 35
    rays=[]
    for i in range(count):
        rho=sqrt((i+.41)/count)
        theta=2.39996323*i
        rays.append((rho*cos(theta),rho*sin(theta),sqrt(1-rho*rho)))
    def shade(pos,normal,base,role):
        if role=='Glass':return base
        n=Vector(normal)
        a=n.orthogonal().normalized()
        b=n.cross(a)
        origin=Vector(pos)+.00134*n
        occluded=0
        for x,y,z in rays:
            direction=x*a+y*b+z*n
            distance=bvh.ray_cast(origin,direction,.358)[3]
            if distance is not None:
                occluded+=.55*(1.-fade(.0,.13,distance))+.45*(1.-fade(.02,.35,distance))
        h,ny=pos[1],normal[1]
        # Keep white paint legible in the deep shadows underneath the cab.
        amb=max(.225,1.-.82*occluded/count)
        amb*=.74+.26*fade(.08,.84,h)
        amb*=.92+.08*ny
        if role=='Enamel':
            # A restrained warm film near the tyres, cool clean enamel above.
            patina=(1-fade(.17,.52,h))*(.72+.16*sin(5*pos[0]+28*pos[2])+.11*cos(36*pos[2]))
            return tuple(v*amb*(1.-k*patina) for v,k in zip(base,(.133,.17,.206)))
        return tuple(v*amb for v in base)
    return shade

def package(destination):
    batches,bvh=capture()
    bake=renderer(bvh)
    gltf={'asset':{'version':'2.0','generator':'Kirimine delivery, Blender rigid mesh compiler'},
          'scene':0,'scenes':[{'nodes':[0]}],
          'nodes':[{'name':'Delivery','mesh':0,'scale':[2.,2.,2.]}],
          'meshes':[{'name':'Delivery','primitives':[]}],
          'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization'],
          'bufferViews':[],'accessors':[],'materials':[]}
    payload=bytearray()
    def add_buffer(chunk,stride=0):
        desc={'buffer':0,'byteOffset':len(payload),'byteLength':len(chunk),'target':34962 if stride else 34963}
        if stride:desc['byteStride']=stride
        gltf['bufferViews'].append(desc)
        payload.extend(chunk)
        payload.extend(bytes(-len(payload)%4))
        return len(gltf['bufferViews'])-1
    def accessor(view,offset,kind,typ,n,normalized=True,**opts):
        row={'bufferView':view,'componentType':kind,'type':typ,'count':n,'byteOffset':offset,**opts}
        if normalized:row['normalized']=True
        gltf['accessors'].append(row)
        return len(gltf['accessors'])-1
    def quantized(vec,scale):
        return tuple(round(max(-1.,min(1.,v*scale))*32767) for v in vec)

    total,vertex_count=0,0
    for kind,triangles in batches.items():
        if not triangles:continue
        gloss,metal,coat,alpha=surfaces[kind]
        material={'name':'Delivery '+kind,'doubleSided':True,
                  'pbrMetallicRoughness':{'baseColorFactor':[1.,1.,1.,alpha],
                                          'roughnessFactor':gloss,'metallicFactor':metal}}
        if coat:
            if 'KHR_materials_clearcoat' not in gltf['extensionsUsed']:
                gltf['extensionsUsed'].append('KHR_materials_clearcoat')
            material['extensions']={'KHR_materials_clearcoat':{'clearcoatFactor':coat,'clearcoatRoughnessFactor':.18}}
        if alpha<1.:material['alphaMode']='BLEND'
        # Keep precision where the direct glints are narrow. The rougher
        # surfaces get compact normals. Pigments stay linear on import.
        polished=kind in ('Enamel','Glass','Lens','Zinc')
        dark=kind in ('Rubber','Trim')
        labels={}
        vertices=bytearray()
        indices=[]
        lo=[32767]*3
        hi=[-32767]*3
        for tri in triangles:
            a,b,c=(Vector(quantized(t[0],.5)) for t in tri)
            if (b-a).cross(c-a).length_squared<.5:continue
            ordered=[]
            for position,norm,color in tri:
                assert max(map(abs,position))<2 and .99<sum(v*v for v in norm)<1.01
                point=quantized(position,.5)
                n=quantized(norm,1) if polished else tuple(round(v*127) for v in norm)
                key=(point,n,color)
                if key not in labels:
                    labels[key]=len(labels)
                    for j,q in enumerate(point):lo[j]=min(lo[j],q);hi[j]=max(hi[j],q)
                    pigment=bake(position,norm,color,kind)
                    maximum=65535 if dark else 255
                    rgb=tuple(round(maximum*clamp(t)) for t in pigment)
                    vertices+=pack('<4h'+('4h' if polished else '4b')+('4H' if dark else '4B'),
                                   *point,0,*n,0,*rgb,maximum)
                ordered.append(labels[key])
            if len(set(ordered))==3:indices.extend(ordered)
        n=len(labels)
        assert 0<n<65536
        vertex_count+=n
        total+=len(indices)//3
        data=add_buffer(vertices,20)
        faces=add_buffer(pack('<%dH'%len(indices),*indices))
        attributes={'POSITION':accessor(data,0,5122,'VEC3',n,min=lo,max=hi),
                    'NORMAL':accessor(data,8,5122 if polished else 5120,'VEC3',n),
                    'COLOR_0':accessor(data,16 if polished else 12,5123 if dark else 5121,'VEC4',n)}
        index=accessor(faces,0,5123,'SCALAR',len(indices),False,min=[min(indices)],max=[max(indices)])
        prim={'mode':4,'attributes':attributes,'indices':index,'material':len(gltf['materials'])}
        gltf['meshes'][0]['primitives'].append(prim)
        gltf['materials'].append(material)
    gltf['buffers']=[{'byteLength':len(payload)}]
    doc=json.dumps(gltf,separators=(',',':')).encode()
    doc+=b' '*(-len(doc)%4)
    header=pack('<4sIII4s',b'glTF',2,28+len(doc)+len(payload),len(doc),b'JSON')
    out=header+doc+pack('<I4s',len(payload),b'BIN\0')+payload
    destination.write_bytes(out)
    print('Mesh',total,'triangles',vertex_count,'vertex records',len(gltf['materials']),'surface batches')
    print('Saved',destination,len(out),'bytes')

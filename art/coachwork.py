from pathlib import Path
import sys
import bpy

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent

from meshkit import *
from math import sqrt, exp

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.view_settings.view_transform='AgX'
scene.frame_start=scene.frame_end=1
bpy.context.preferences.filepaths.save_version=0

PREVIEW='--shape' in sys.argv
FRONT=-2.235
REAR=2.204
AXLES=(-1.294,1.291)
TYRE=.316
SIDES=(-1,1)
car=joint('Kaido_RZ')
body=joint('Body',car)

paint=material('Pearl','e7e5df',.235,.34,.88)
trim=material('Satin','17191b',.38,.29)
gap=material('Shutline','08090a',.88)
gasket=material('Rubber','151519',.78)
window=material('Glass','14212b',.115,.43,.55,alpha=.82)
mirror=material('Mirror','b6c9d4',.095,.92)
alloy=material('Aluminium','a3a4a8',.23,.88)
tire=material('Tyre','1c1c1e',.78,.04)
bronze=material('Forged','886b49',.28,.83,.22)
rotor=material('Steel','7a7677',.45,.76)
red=material('Caliper','ac180e',.31,.42)
red_lens=material('Ruby','740911',.19,.31,.47,('b20a0d',.18))
tail=material('Tail','e3170b',.23,.2,.55,('ff1605',2.2))
head=material('Head','e3e5ed',.15,.34,.6,('ffecd3',.78))
amber=material('Amber','da5e0e',.22,.28,.5,('ee610c',.53))
cabin=material('Leather','23232a',.58,.08)
fabric=material('Suede','28262a',.82,.05)
plate=material('Registration','eeeedd',.26,.23)
chrome=material('Chrome','e5e2da',.18,.94)

# The belt, tumblehome, flare, arch lip and bumper returns use the same station
# functions. The front and rear faces can then wrap smoothly around both corners.
height=profile([(FRONT,.596),(-2.1,.63),(-1.82,.71),(-1.39,.774),(-.83,.803),
                (-.36,.814),(.6,.831),(1.23,.863),(1.68,.884),(1.99,.888),(REAR,.87)])
width=profile([(FRONT,.846),(-2,.891),(-1.37,.908),(-.77,.883),(-.09,.877),
               (.58,.891),(1.25,.926),(1.65,.922),(2.02,.907),(REAR,.868)])
side_section=profile([(0,-.068),(.035,-.035),(.12,-.038),(.24,-.023),(.52,-.003),
                      (.75,.005),(.79,0),(.83,.003),(.936,.004),(1,-.008)])
floor=.121

def nose(z):
    return fade(1.53,2.24,abs(z))


def zround(z,q):
    return z - math.copysign(nose(z)*(.067*q*q+.116*q**8),z)


def corner(z):
    return height(z)-.06


def aux_y(z):
    return 1. if z>0 else .86


def closest(z):
    return AXLES[0] if z<0 else AXLES[1]


def arch(z):
    dd=abs(z-closest(z))
    r=.362
    if dd>r+.02: return floor
    if dd>r: return lerp(TYRE,floor,(dd-r)/.02)
    return TYRE+.364*sqrt(max(0,1.-(dd/r)**2))


def side_xyz(sign,z,y,extra=0):
    t=clamp((y-floor)/(corner(z)-floor))
    dz=z-closest(z)
    r=sqrt(dz*dz+max(0,y-TYRE)**2)
    flare=(.027*exp(-((r-.368)/.108)**2)+.009*exp(-((r-.369)/.018)**2))*(1.-fade(.79,1.,t))
    x=width(z)+side_section(t)+flare
    return (sign*(x+extra),y,zround(z,1.))


def deck(z,q,dy=0):
    t=abs(q)
    y=height(z)-.016*t*t-.044*t**23
    y+=.012*fade(.81,1.14,-z)*(1.-fade(.02,.24,abs(t-.685)))
    return ((width(z)-.008)*q,y+dy,zround(z,q))


def end_xyz(s,q,y,d=0):
    z=FRONT if s<0 else REAR
    x=side_xyz(1,z,y)[0]*q
    t=clamp((y-floor)/(corner(z)-floor))
    inset=.041*fade(.0,.24,t)*(1.-fade(.47,.53,t))+.023*fade(.64,.79,t)
    return (x,y,zround(z,q)+s*(d-inset*(1.-q**8)))


def arch_zs():
    result=[lerp(FRONT,REAR,i/76) for i in range(77)]
    for center in AXLES:
        result=[z for z in result if abs(z-center)>.403]
        result.extend(center+.362*cos(i*pi/40) for i in range(41))
        for s in SIDES:
            result.extend([center+s*x for x in (.365,.38,.382,.396)])
    return sorted(result)


def make_shell():
    zs=arch_zs()
    for s in SIDES:
        grid('Pressed quarter',body,paint,len(zs)-1,18,
             lambda u,v: side_xyz(s,z:=zs[round(u*(len(zs)-1))],lerp(arch(z),corner(z),v)),s>0)
        grid('Lip roll',body,paint,len(zs)-1,2,
             lambda u,v:side_xyz(s,z:=zs[round(u*(len(zs)-1))],arch(z)+.006*v,-.028*v),s<0)
        for center in AXLES:
            archline=[z for z in zs if abs(z-center)<.383]
            grid('Arch liner',body,gap,len(archline)-1,1,
                 lambda u,v:side_xyz(s,z:=archline[round(u*(len(archline)-1))],arch(z)+.005,-.021-v*.38))
            grid('Inner tub',body,gap,len(archline)-1,1,
                 lambda u,v:(s*.606,lerp(.119,arch(archline[round(u*(len(archline)-1))])+.005,v),
                             archline[round(u*(len(archline)-1))]))
        grid('Sill return',body,paint,18,5,
             lambda u,v:side_xyz(s,lerp(-.9,.9,u),lerp(.108,.216,v),.049+.026*sin(v*pi)-.028*v))
        block('Side skirt',body,trim,(s*.844,.108,0),(.138,.021,1.83),.008)
    # Bonnet and boot close at their ends. Keep the area inside the cabin open.
    for name,a,b in [('Bonnet',FRONT,-.805),('Decklid',1.494,REAR)]:
        grid(name,body,paint,44,28,lambda u,v:deck(lerp(b,a,v),2*u-1))
    for s in SIDES:
        grid('Waist',body,paint,11,56,lambda u,v:deck(lerp(-.805,1.494,v),s*(.835+.165*u)),s>0)
    for s,z in [(-1,FRONT),(1,REAR)]:
        grid('Upper rolled edge',body,paint,44,5,
             lambda u,v:end_xyz(s,2*u-1,lerp(corner(z),max(corner(z)+.0025,deck(z,2*u-1)[1]),v),.023*(1-(2*u-1)**8)*v),s<0)
        grid('Fascia',body,paint,48,34,
             lambda u,v:end_xyz(s,2*u-1,lerp(floor,corner(z),v)),s<0)
    block('Chassis',body,gap,(0,.174,.0),(1.365,.119,4.14),.045)
    block('Rear valance',body,trim,(0,.151,1.965),(1.58,.077,.395),.038)
    block('Undertray',body,trim,(0,.123,-1.956),(1.61,.044,.388),.017)


roof_h=profile([(-.92,.779),(-.79,.886),(-.215,1.228),(-.072,1.274),(.295,1.304),
                (.715,1.279),(.852,1.251),(1.12,1.135),(1.52,.896),(1.62,.854)])
roof_w=profile([(-.92,.764),(-.66,.705),(-.16,.603),(.38,.61),(.766,.62),(1.15,.657),(1.62,.75)])


def roof(z,q,dy=0):
    y=roof_h(z)-(.029*q*q+.021*q**10)
    bow=-.06*(1.-q*q)*(1.-fade(-.26,.43,z))+.053*(1.-q*q)*fade(.52,1.15,z)
    return (q*roof_w(z),y+dy,z+bow)


def pane(s,z,t,outside=0):
    a=Vector(deck(z,s*.895,-.003))
    b=Vector(roof(z,s))
    x,y,z=a.lerp(b,t)
    return (x+s*(outside+.016*sin(pi*t)),y,z)


def make_greenhouse():
    for name,a,b,mat in [('Windscreen',-.87,-.133,window),('Roof',-.133,.806,paint),
                         ('RearGlass',.806,1.56,window)]:
        grid(name,body,mat,30,20,lambda u,v:roof(lerp(b,a,v),2*u-1))
        if mat==window:
            for z in (a,b):
                tube('Window reveal',body,gasket,[roof(z,i/14-1,.002) for i in range(29)],.012)
    for s in SIDES:
        def glazing(u,v):
            return pane(s,lerp(lerp(-.704,-.008,v),lerp(1.299,.774,v),u),.072+.855*v,.002)
        grid('Quarter window',body,window,32,10,glazing,s<0)
        for label,a,b in [
            ('A pillar',lambda t:-.87,lambda t:lerp(-.675,.027,t)),
            ('C pillar',lambda t:lerp(1.278,.751,t),lambda t:1.56),
        ]:
            grid(label,body,paint,18,18,lambda u,v:pane(s,lerp(a(v),b(v),u),v,.003),s>0)
        grid('Window sill',body,trim,40,2,lambda u,v:pane(s,lerp(-.71,1.31,u),.081*v,.004))
        grid('Roof rail',body,paint,28,3,lambda u,v:pane(s,lerp(-.104,.823,u),.91+.09*v,.002))
        for t in (0,1):
            tube('Window seal',body,trim,[glazing(i/32,t) for i in range(33)],.014)
            tube('Pillar seal',body,gasket,[glazing(t,i/16) for i in range(17)],.013)
        grid('B pillar',body,trim,3,10,lambda u,v:pane(s,.701+.056*u-.159*v,.081+.84*v,.008))
        tube('Roof drip moulding',body,paint,[roof(lerp(-.854,1.57,i/50),s,-.005) for i in range(51)],.019,9,caps=True)


def wingpoint(x,t,h):
    q=x/.902
    return (x,.995+.019*q*q+.004*sin(pi*t)+h,1.967+.21*t-.112*q**4)


def make_wing():
    for s in SIDES:
        lower=[(s*x,.87,z) for x,z in [(.575,1.82),(.652,1.82),(.656,2.09),(.596,2.09)]]
        upper=[(s*x,1.005,z) for x,z in [(.642,1.957),(.681,1.957),(.68,2.103),(.645,2.103)]]
        hull('Wing pedestal',body,paint,lower,upper,.012)
    for h in [-.022,.013]:
        grid('Aerofoil',body,paint,42,6,
             lambda u,v:wingpoint(1.804*u-.902,v,h*(.69+.4*sin(v*pi))),h>0)
    for t in (0,1):
        grid('Wing edge',body,paint,42,1,lambda u,v:wingpoint(1.804*u-.902,t,lerp(-.022,.013,v)*.69))
    for s in SIDES:
        block('Wing tip',body,paint,(s*.899,1.014,1.96),(.023,.044,.220),.011,(0,-s*.085,0))
    block('Third brake',body,red_lens,(0,.993,2.177),(.645,.021,.013),.005)




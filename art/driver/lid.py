"""Integral helmet. Visor, gasket and graphics reuse the same curved shell."""
from base import *

sections=[
  (-.14,.082,.145,.079),(-.136,.09,.149,.09),(-.128,.099,.153,.099),
  (-.098,.108,.16,.114),(-.084,.111,.162,.122),(-.061,.114,.16,.127),
  (-.044,.116,.15,.13),(-.024,.118,.142,.132),(.0,.12,.138,.132),
  (.031,.119,.136,.13),(.053,.116,.131,.126),(.081,.107,.12,.115),
  (.099,.096,.103,.105),(.114,.081,.085,.089),(.126,.06,.064,.064),
  (.133,.04,.042,.043),(.137,.017,.018,.019),(.1376,.005,.005,.005)]
breadth,fore,aft=[profile([(row[0],row[i]) for row in sections]) for i in (1,2,3)]


def shell(a,h,pad=0):
    x=breadth(h)
    z=(fore(h)+aft(h))*.5
    lower=1.-fade(-.147,-.016,h)
    projection=.0095*lower*math.exp(-(a% (2*pi)-pi)**2/.65)
    y=h+.071*lower*((1.-cos(a))*.5)**.954
    crown=.0016*fade(.034,.084,h)*fade(.136,.09,h)*math.exp(-((abs(sin(a))-.34)/.098)**2)
    return Vector(((x+pad+crown)*sin(a),y,
                  z-fore(h)-(z+pad+crown-projection)*cos(a)-.006*lower*cos(a)**11))


def make_helmet(study):
    rows=sorted(set([r[0] for r in sections]+samples(-.138,.136,19)))
    band('Pressed helmet',head,helmet,rows,shell,52,True,True,True)
    band('Lower edge',head,foam,[-.141,-.137,-.132,-.129],lambda a,h:shell(a,h,.0023),52,True)
    def window(u,v,offset=0.,border=0.):
        a=(u*2.-1.)*(1.38+.133*v+border*9)
        k=abs(2*u-1)
        h=lerp(-.041+.016*k**2+.022*k**9-border,.052+.006*k**3-.004*k**8+border,v)
        return shell(a,h,offset+.0035*sin(pi*v)+.0014*cos(a)*sin(pi*v))
    grid('Rubber eye seal',head,foam,40,10,lambda u,v:window(u,v,.0055,.0041),True)
    grid('Iridium shield',head,visor,40,10,lambda u,v:window(u,v,.0077),True)
    if study:
        return
    # A turned gasket compresses against the balaclava. The chin has a
    # deeper lip, while the nape rolls up toward the back of the shell.
    band('Neck roll',head,trim,[(-.141,-.022),(-.146,-.011),(-.145,-.004),
         (-.142,.001),(-.138,.0026)],lambda a,t:shell(a,*t),44,True)
    tube('Chin seal',head,lining,[shell(i*pi/24,-.13,.0026) for i in range(48)],.00126,5,True)
    for y in (0.,1.):
        tube('Shield lip',head,trim,[window(u,y,.0074) for u in samples(0,1,41)],.00155,5)
    # The glare strip sits on the lens, including the change in curvature
    # at the brow. A small tear-off tab sits just above the lower seal.
    grid('Visor shade',head,foam,42,3,lambda u,v:
         window(.017+.966*u,.845+.15*v+.017*cos(2*pi*u)*(1.-v),.00862))
    grid('Shade edge',head,lining,42,1,lambda u,v:
         window(.019+.962*u,.837+.018*v+.017*cos(2*pi*u),.00889))
    for i,m in enumerate((red,piping,piping)):
        grid('Brow insignia',head,m,3,2,lambda u,v:
             window(.459+.027*i+.016*u+.015*v,.869+.081*v,.00949))
    for m,offset,h in [(foam,.012,.052),(lining,.014,.026)]:
        grid('Lens catch',head,m,6,3,lambda u,v:
             window(.368+.056*u,.002+v*h,offset-.0032*(2*u-1)**4))
    for i in range(3):
        a=.391+.009*i
        tube('Thumb rib',head,trim,[window(a,t,.01455) for t in (.003,.023)],.00072,5)
    # Set the chin slots into a moulded faceplate. The dark opening is
    # sunk between the enamel reveal and the inner baffle.
    for s in SIDES:
        def intake(u,v,h):
            a=.076+.382*u+.051*v
            y=-.0765+.0165*v+.006*u*u
            return shell(s*a,y,h)
        grid('Chin intake reveal',head,lining,11,4,
             lambda u,v:intake(u,v,.0026-.00136*abs(2*v-1)**2))
        grid('Chin intake grille',head,shadow,11,4,
             lambda u,v:intake(.031+.938*u,.075+.85*v,.00298))
        for k in range(3):
            def blade(u,v):
                x=.184+.244*k+.125*u
                return intake(x,.032+.935*v,.0031+.0015*sin(pi*u))
            grid('Vent blade',head,lining,3,3,blade)
        # White scoops with a visibly recessed leading mouth. Their
        # forward lip follows the crown curvature, including the ridge.
        for a,h,size in ((.478,.088,1.),(2.842,.059,.86)):
            def scoop(u,v,pad):
                w=size*(.144-.033*v)
                q=s*(a+(2*u-1)*w)
                y=h+size*(.024*v-.009-.003*cos(pi*(u-.5)))
                return shell(q,y,pad)
            grid('Vent inset',head,trim,10,4,lambda u,v:
                 scoop(u,.23*v,.0014+.0078*sin(pi*u)**.63*v))
            grid('Inlet scoop',head,helmet,10,6,lambda u,v:
                 scoop(u,.215+.785*v,.00134+.00812*sin(pi*u)**.63*(1.-v)**.66))
            tube('Vent return',head,lining,[scoop(u,.216,.0015+.00769*sin(pi*u)**.63)
                 for u in samples(.02,.98,10)],.00087,4)
    for s in SIDES:
        # Quarter-turn pivot cover and the small indexing screw in front.
        # The backing flange extends beyond the flat edge of the eyeport.
        for z,y,r in [(-.021,.034,.0154),(-.049,.018,.0069)]:
            def ax(x):
                return (s*x,y,z)
            x=.131 if r>.01 else .122
            bar('Pivot seal',head,trim,ax(.106),ax(x),r+.0023,20)
            bar('Pivot flange',head,silver,ax(x),ax(x+.0014),r,20,r-.00082)
            bar('Visor screw',head,foam,ax(x+.0014),ax(x+.0024),.736*r,16)
            bar('Bolt head',head,silver,ax(x+.0024),ax(x+.003),.483*r,12)
            bar('Hex socket',head,trim,ax(x+.003),ax(x+.00316),.247*r,6)
        for i in range(5):
            t=pi*(.52+.149*i)
            p=Vector((s*.1324,.034+.012*cos(t),-.021+.012*sin(t)))
            bar('Detent hole',head,foam,p,p+Vector((s*.00041,0.,0.)),.00127,7)
        for i in range(2):
            a=1.751+.111*i
            grid('Ear intake',head,trim,6,3,lambda u,v:
                 shell(s*(a+.077*u+.051*v),.011+.018*v-.002*(2*u-1)**2,.00123))
        # Thin double pennant wrapping around the ear and rising at the rear.
        for y,w,m in [(-.12,.008,trim),(-.101,.018,red),(-.076,.004,copper)]:
            def stripe(u,v):
                a=lerp(.679,pi,u)
                return shell(s*a,y+.022*sin(u*pi*.46)+(.1+.9*fade(.0,.33,u))*v*w,.0015)
            grid('Ear flashes',head,m,24,3,stripe)
        # Push-off tab at the trailing edge of the shield.
        p=window(.5+s*.481,.116,.009)
        bar('Shield tab',head,foam,p,p+Vector((s*.005,.001,-.003)),.007,10,.0052)
        bar('Tear off pin',head,silver,p+Vector((s*.005,.001,-.003)),
            p+Vector((s*.006,.001,-.003)),.0034,10)
    # A fine stripe sweeps from the cheek to meet the rear extractor.
    for s in SIDES:
        grid('Crown accent',head,red,22,2,lambda u,v:
             shell(s*(.903+1.602*u),.065+.045*sin(pi*u*.856)
                   +(.0008+.0043*sin(pi*u))*v,.00185))
    # Quarter turn pins for the head restraint.
    for s in SIDES:
        point=shell(s*2.2,-.057,.001)
        d=Vector((s*.91,.0,.42))
        for mat,a,b,r in [(foam,-.003,.004,.013),(silver,.004,.012,.009),
                          (trim,.012,.013,.005),(silver,.013,.015,.0034)]:
            bar('Restraint pin',head,mat,point+a*d,point+b*d,r,12)

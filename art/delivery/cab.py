"""The pressed cab, wraparound corners and separate inset glazing."""
from kit import *

Y0,Y1=.955,1.669
SHOULDER=.581
AXLE=.955
WY=.257
width=profile([(.21,.672),(.58,.692),(.598,.692),(.61,.686),(.621,.697),
               (.727,.699),(.885,.697),(.896,.694),(.905,.697),(.955,.694),
               (1.041,.691),(1.594,.646),(1.669,.640),(1.708,.631),
               (1.737,.610),(1.748,.574),(1.757,.479)])
front=profile([(.21,1.511),(.581,1.543),(.598,1.548),(.61,1.541),(.625,1.553),
               (.882,1.57),(.907,1.569),(.955,1.558),(1.018,1.536),(1.669,1.239),
               (1.708,1.213),(1.737,1.178),(1.748,1.126),(1.757,1.028)])
back=profile([(.21,.322),(.60,.285),(.955,.281),(1.58,.301),(1.669,.308),
              (1.708,.32),(1.737,.35),(1.748,.398),(1.757,.486)])
CORNER=.065

def face(k,u,y,d=0):
    # The four surfaces all progress counterclockwise when seen in elevation.
    h=width(y)-CORNER
    if k==0:
        return ((2*u-1)*h,y,front(y)-.024*(2*u-1)**2+d)
    if k==2:
        return ((1-2*u)*h,y,back(y)+.008*(2*u-1)**2-d)
    a=front(y)-.024-CORNER
    b=back(y)+.008+CORNER
    return ((1 if k==1 else -1)*(width(y)+d),y,lerp(a,b,u if k==1 else 1-u))

def corner(k,t,y):
    f=front(y)-.024-CORNER
    b=back(y)+.008+CORNER
    a=(k+t)*pi/2
    return ((width(y)-CORNER)*(1 if k in (0,1) else -1)+CORNER*sin(a),y,
            (f if k in (0,3) else b)+CORNER*cos(a))

def ring(y):
    segments=(10,5,10,5) if y>=Y1 else (10,1,6,1)
    return [p for k,n in enumerate(segments) for p in
            [face(k,j/n,y) for j in range(n)]+[corner(k,j/5,y) for j in range(5)]]

def band(parent,name,heights,paint=WHITE):
    return strip(parent,name,paint,[ring(y) for y in heights],closed=True)

def window(parent,k):
    # Fit rounded openings to the true tapered pillars. Sample the shoulder
    # and top seam using the same station grid that closes both roof skins.
    if k==0:
        title='Screen'
        margin,Yb,Yt,R=.018,1.009,1.619,.047
    elif k==2:
        title='Backlight'
        margin,Yb,Yt,R=.083,1.14,1.565,.055
    else:
        title='Door glass'
        margin,Yb,Yt,R=.055,1.001,1.595,.045
    ys=[Yb, Yb+R*.076, Yb+R*.293, Yb+R*.617, Yb+R]
    ys+= [lerp(Yb+R,Yt-R,i/4) for i in range(1,4)]
    ys+= [Yt-R,Yt-R*.617,Yt-R*.293,Yt-R*.076,Yt]
    neck=1.14 if k in (0,2) else .84
    def edge(y):
        delta=max(0,Yb+R-y,y-Yt+R)
        return margin+(R-sqrt(max(0,R*R-delta*delta)))/neck
    def row(y,d=0):
        a=edge(y)
        return [face(k,lerp(a,1-a,j/10),y,d) for j in range(11)]
    def skirt(low):
        ye=Yb if low else Yt
        limit=Y0 if low else Y1
        rows=[]
        for y in [lerp(limit,ye,i/3) for i in range(4)]:
            rows.append([face(k,u,y) for u in [0]+[lerp(edge(ye),1-edge(ye),j/10) for j in range(11)]+[1]])
        strip(parent,title+' sill' if low else title+' header',WHITE,rows,not low)
    skirt(True)
    skirt(False)
    for j in range(2):
        strips=[]
        for y in ys:
            t=edge(y)
            lo,hi=(0,t) if j==0 else (1-t,1)
            strips.append([face(k,lo,y),face(k,hi,y)])
        strip(parent,title+' jamb',WHITE,strips)
    def loop(d):
        return (row(Yb,d)[:-1]+[face(k,1-edge(y),y,d) for y in ys[:-1]]+
                row(Yt,d)[:0:-1]+[face(k,edge(y),y,d) for y in ys[:0:-1]])
    strip(parent,title+' rabbet',SEAL,[loop(.001),loop(-.021)],closed=True)
    tube(parent,title+' insert',SEAL,loop(.002),.012 if k!=2 else .014,5,True)
    strip(parent,title,GLASS,[row(y,-.009) for y in ys])
    strip(parent,'Cab quarter',WHITE,[[corner(k,i/5,y) for i in range(6)]
          for y in [Y0]+ys+[Y1]])
    if k==0:
        # Two pressed wiper arms and separate blade standoffs.
        for x in [-.288,.287]:
            def pt(dx,y,d):
                return face(0,.5+.5*(x+dx)/(width(y)-CORNER),y,d)
            rod(parent,'Wiper ferrule',SEAL,pt(.096,.979,.0),pt(.096,.988,.031),.016,9)
            tube(parent,'Wiper arm',BLACK,[pt(.096,.986,.024),pt(.074,1.02,.042),
                 pt(-.052,1.046,.044),pt(-.114,1.045,.024)],.0068,6,False,True)
            blade=[pt(u,1.037+.082*(u+.1),.009) for u in (-.314,-.191,-.065,.065)]
            tube(parent,'Squeegee',SEAL,blade,.008,5,False,True)
        tube(parent,'Window sprayer',BLACK,[face(0,u,.966,.004) for u in (.45,.463)],.009,5,cap=True)
    elif k!=2:
        a,b=(.06,.943) if k==1 else (.057,.94)
        pts=[face(k,u,Yb+.012,.007) for u in (a,.5,b)]
        tube(parent,'Belt weatherstrip',BLACK,pts,.014,6,cap=True)
        # A separate door cut line curves up both stiles, around the top seal.
        # Follow the press-line relief so the narrow return stays exposed.
        pts=[]
        rise=[.611,.621,.628,.727,.884,.896,.905,.955,1.041,1.14,1.30,1.47,1.587]
        for y in rise:pts.append(face(k,.014,y,.0019))
        for u,y in ((.047,1.619),(.123,1.638),(.732,1.638),(.969,1.624)):
            pts.append(face(k,u,y,.0019))
        for y in reversed(rise):pts.append(face(k,.989,y,.0019))
        pts+=[face(k,v,.605,.002) for v in (.81,.22)]
        tube(parent,'Door shut',SEAM,pts,.0045,4,True)

def lower(parent):
    # The wheel opening is cut completely through the outer skin, with a
    # separate return around the lip and a dark wheelhouse set behind it.
    y0=.231
    r=.308
    zf=front(.58)-CORNER-.024
    for s in (-1,1):
        lip=[(AXLE-r,y0)]+[(AXLE-r*cos(i*pi/26),WY+r*sin(i*pi/26)) for i in range(27)]+[(AXLE+r,y0)]
        rim=[(.302,.325),(.363,.239),(.417,y0)]+lip+[(zf,y0),(zf,.584),(.302,.584)]
        def off(x,pts):
            return [(s*(x+.047*(y-.581)),y,z) for z,y in pts]
        prism(parent,'Stamped front wing',WHITE,off(.652,rim),off(.692,rim),.004)
        tube(parent,'Rolled arch edge',WHITE,off(.692,lip),.008,6,cap=True)
        strip(parent,'Front wheelhouse',SHADE,[off(.474,lip),off(.666,lip)],s<0)
        for j in (0,3):
            if (s>0)!=(j==0):continue
            strip(parent,'Toe corner',WHITE,[[corner(j,i/5,y) for i in range(6)] for y in (y0,.49,.585)])
    strip(parent,'Valance pressing',WHITE,[[face(0,i/10,y) for i in range(11)] for y in (y0,.49,.585)])
    block(parent,'Cab footwell',BLACK,(0,.392,1.336),(1.18,.32,.183),.032,2)
    block(parent,'Seat riser',BLACK,(0,.565,.806),(1.31,.10,.945),.012)
    block(parent,'Engine cover',DULL,(0,.464,.437),(1.28,.238,.331),.022)
    block(parent,'Cab rear pan',WHITE,(0,.469,.302),(1.306,.242,.041),.012)
    for x in (-.49,-.18,.18,.49):
        block(parent,'Cab stiffener',WHITE,(x,.829,.284),(.071,.407,.031),.008)

def make_cab():
    shell=group('Pressed steel')
    lower(shell)
    band(shell,'Waist pressings',[.578,.598,.606,.61,.614,.621,.628,.727,.884,.896,.905,Y0])
    for k in range(4):window(shell,k)
    # Raised crown and rolled edge. Fill the roof between the final rounded
    # corners, then cap the short rain gutter all the way round.
    band(shell,'Roof pressing',[Y1,1.692,1.708,1.724,1.737,1.748,1.757])
    # A shallow compound curve, sampled across both axes. Keep a separate
    # loop around the gutter so it catches the sky without a radial crease.
    edge=ring(1.757)
    crown=[edge]
    for s in (.954,.819,.65,.475,.245,.092):
        loop=[]
        for x,_,z in edge:
            x*=s
            z=(z-.757)*s
            h=1.757+.008*(1.-(x/.479)**2)*(1.-(z/.271)**2)
            loop.append((x,h,z+.757))
        crown.append(loop)
    n=len(edge)
    k=n*(len(crown)-1)
    quads=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j)
           for i in range(len(crown)-1) for j in range(n)]
    fan=[(k+i,k+(i+1)%n,k+n) for i in range(n)]
    mesh(shell,'Crown',WHITE,[p for row in crown for p in row]+[(0,1.765,.757)],quads+fan)
    tube(shell,'Roof drip channel',WHITE,ring(1.67),.011,5,True)
    for s in (-1,1):
        for x in (.319,.479):
            tube(shell,'Roof pressing bead',WHITE,[(s*x,1.748,.424),(s*x,1.758,.53),
                 (s*x,1.761,.79),(s*x,1.759,.987),(s*x,1.744,1.124)],.007,5,cap=True)
    return shell

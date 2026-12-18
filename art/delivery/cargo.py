"""A hand-tensioned canvas sheet and stacked returnable bottle crates."""
from kit import *

CZ=-.36
W,D=.563,.488
# Sample rows exactly at the crease and the two ties. Each cord follows the
# corresponding top edge instead of passing through a smoothed approximation.
XS=(-.534,-.498,-.44,-.358,-.278,-.19,-.126,-.079,-.045,-.02,.012,.061,.137,.229,.317,.421,.49,.534)
ZS=(.087,.041,-.027,-.116,-.166,-.198,-.229,-.303,-.37,-.454,-.545,-.61,-.661,-.692,-.718,-.771,-.809)
def ridge(x,z):
    # The left parcels are slightly taller, the central fold follows the
    # hollow between the boxes and the two loads are cinched down together.
    c=x+.017+.023*sin(11*z)+.011*cos(15*z+1)
    hollow=.031*(1.-fade(0,.105,abs(c)))
    press=sum(.017*max(0.,1-abs(z-v)/.078) for v in (-.198,-.692))
    rattle=.006*sin(18*x+8*z)+.004*cos(24*z-8*x)
    settle=.014*(1.-fade(.0,.11,abs(z+.43)))
    return 1.263-.047*fade(-.085,.028,c)-hollow-press-settle+rattle

def point(x,z):
    # Roll the corners into the side returns without flattening the crown.
    corner=fade(.456,.536,abs(x))*fade(.364,.451,abs(z-CZ))
    return (x*(1.-.034*corner),ridge(x,z)-.013*corner,CZ+(z-CZ)*(1.-.039*corner))

def drape(p):
    roof=[[point(x,z) for x in XS] for z in ZS]
    strip(p,'Rolled canvas',GREEN,roof)
    outline=roof[0][:-1]+[row[-1] for row in roof[:-1]]+roof[-1][:0:-1]+[row[0] for row in roof[:0:-1]]
    rows=[]
    for t in (0,.12,.29,.455,.557,.645,.747,.841,.925,1.):
        row=[]
        for j,(x,h,z) in enumerate(outline):
            y0=.83+.039*sin(8.42*x+16.25*z)+.012*cos(37*z-15*x)
            y=lerp(y0,h-.036,t)
            phi=TAU*j/len(outline)
            offset=min(abs(z+.198),abs(z+.692))
            pinch=1.-fade(.0,.144,offset)
            # A fan of diagonal folds narrows at each tension point.
            folds=.022*sin(16*phi+5.86*t)+.019*cos(11*phi-4*t)+.01*sin(24*phi-7.32*t)
            folds+=.013*sin(31*t-.624*phi+3.*sin(phi*7.))
            bulge=.022*(1-t)+.007*cos(6*t+phi*4)-.014*pinch
            out=bulge+folds*(.98-.66*t)*(1.-.57*pinch)
            row.append((x*(1+(out+.029)/W),y,CZ+(z-CZ)*(1+(out+.035)/D)))
        rows.append(row)
    for f,drop in ((.68,.009),(.0,.0)):
        rows.append([(x*(1.+f*.048),y-drop,CZ+(z-CZ)*(1.+f*.064)) for x,y,z in outline])
    strip(p,'Heavy duck canvas',GREEN,rows,False,True)
    # Set the boxes inboard to leave the hollow between them and give the
    # cinched fabric room to settle under the weight of the two ties.
    for s in (-1,1):
        high=1.207 if s<0 else 1.166
        block(p,'Fruit boxes',BROWN,(s*.294,(high+.676)*.5,CZ),(.398,high-.676,.836),.017)
    for top,hook in ((-.198,-.197),(-.692,-.849)):
        path=[]
        for s in (-1,1):
            h=ridge(s*.534,top)
            brace=[(s*.719,.918,hook),(s*.71,.976,hook),(s*.695,1.01,hook),
                   (s*.569,h-.021,top),(s*.555,h-.003,top)]
            path+=brace if s<0 else brace[::-1]
            if s<0:
                # The dry line bridges low points rather than sinking into a
                # crease. Its supports are the upper hull of this cross section.
                crown=[]
                for x in XS:
                    y=ridge(x,top)+.006
                    while len(crown)>1:
                        a,b=crown[-2:]
                        if (b[1]-a[1])*(x-b[0])>(y-b[1])*(b[0]-a[0]):break
                        crown.pop()
                    crown.append((x,y,top))
                path+=crown
            tube(p,'Hitch',CORD,[(s*.68,1.027,hook+.007),(s*.695,1.012,hook+.015),
                  (s*.715,.986,hook+.014),(s*.724,.922,hook+.011),(s*.709,.914,hook-.013),
                  (s*.719,.923,hook-.014),(s*.717,.98,hook-.011),(s*.696,1.012,hook-.012),
                  (s*.665,1.034,hook+.021)],.005,5,cap=True)
            m.oval('Half hitch',p,CORD,(s*.692,1.014,hook),(.017,.018,.019),8)
            if s==1:
                tube(p,'Tag end',CORD,[(s*.695,1.015,hook),(s*.731,.989,hook+.041),
                    (s*.742,.948,hook+.056),(s*.737,.896,hook+.047),(s*.743,.867,hook+.052)],.005,5,cap=True)
        tube(p,'Hemp tie',CORD,path,.0073,5,cap=True)
    for z in (-.771,.041):
        tube(p,'Seam welt',GREEN,[(x,ridge(x,z)+.002,z) for x in XS[1:-1]],.0035,4,cap=True)

def crate(parent,s,layer,mat):
    p=group(('Right' if s<0 else 'Left')+' stack '+str(layer+1),parent)
    cx,cz=s*.279,-1.232
    cy=.676+layer*.255
    width=.526
    length=.561
    def add(name,x,y,z,w,h,d,r=0,m=mat):
        return block(p,name,m,(cx+x,cy+y,cz+z),(w,h,d),r)
    if not layer:
        # The bottom crates are entirely below the steel sides. Retain
        # their structural dimensions and the two visible stacking lips.
        add('Lower crate',0,.127,0,width-.026,.254,length-.026,.009)
        for y in (.027,.236):add('Stack rim',0,y,0,width,.036,length,.005)
        return
    add('Tray base',0,.013,0,width-.017,.026,length-.017,.006)
    for side in (-1,1):
        x=side*(width*.5-.011)
        z=side*(length*.5-.011)
        for y,h in ((.028,.021),(.14,.024),(.239,.033)):
            add('Moulded rim',0,y,z,width,h,.022,.003)
            add('Moulded rim',x,y,0,.022,h,length-.044,.003)
        for u in (-.181,.181):
            add('Hand slot end',u,.187,z,.142,.073,.021)
            add('Hand slot end',x,.187,u,.019,.073,.164)
        for i in range(7):
            add('Crate rib',(i-3)*.079,.084,z,.016,.101,.017)
            add('Crate rib',x,.084,(i-3)*.081,.017,.101,.016)
        for u in (-1,1):
            add('Corner guard',x,.129,u*(length*.5-.021),.029,.228,.026)
        if layer:
            add('Return ticket',.168,.188,z+side*.0115,.079,.041,.002,m=LITE)
            # Ink bars are one thin mesh per label at each end of the crate.
            marks=[]
            for j,w in enumerate((.004,.002,.003,.006,.002,.002,.004,.003)):
                u=.142+j*.007
                marks.extend((cx+u+dx,cy+.18+dy,cz+z+side*.01295)
                             for dx,dy in ((0.,0.),(w,0.),(w,.017),(0.,.017)))
            faces=[tuple(range(i,i+4))[::side] for i in range(0,len(marks),4)]
            mesh(p,'Return stamp',SEAM,marks,faces,False)
    body=paint('Tea brown','382D1D','Lens') if s<0 else paint('Green bottle','264D3A','Lens')
    # Bottles held by the plastic dividers, visible through the lattice and
    # above the top rim. Each neck catches a small highlight in the road sun.
    for i in range(3):
        for j in range(3):
            x=cx+(i-1)*.147
            z=cz+(j-1)*.156
            if (s,i,j) in ((-1,0,2),(-1,2,2),(1,2,1)):continue
            rod(p,'Flask',body,(x,cy+.025,z),(x,cy+.225,z),.062,8,.058)
            rod(p,'Paper wrap',LITE,(x,cy+.074,z),(x,cy+.152,z),.064,8,.063)
            rod(p,'Shoulder',body,(x,cy+.224,z),(x,cy+.258,z),.058,8,.026)
            rod(p,'Neck',body,(x,cy+.253,z),(x,cy+.282,z),.025,8)
            rod(p,'Cap',HARD if j!=s+1 else WHITE,(x,cy+.279,z),(x,cy+.297,z),.029,8)
    for i in (-1,1):
        add('Divider',i*.074,.117,0,.008,.183,.501)
        add('Divider',0,.117,i*.078,.484,.183,.008)

def delivery():
    p=group('Tea room delivery')
    drape(p)
    for s in (-1,1):
        crate(p,s,0,CRATE)
        crate(p,s,1,GOLD if s<0 else CRATE)

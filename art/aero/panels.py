"""Moulded Street returns and the wider Circuit tray. Measurements in millimetres."""
from sections import *


# Each row pairs a pickup on the shell with a point on the bottom return.
# X, distance from the axle midpoint, height, same three again for the return,
# then the overhang of the street lip. The fastback has a much tighter nose.
K_CHIN=[
    (0,2223,161,0,2307,103,12),
    (180,2220,161,180,2303,103,12),
    (342,2208,161,342,2293,102,13),
    (469,2193,161,473,2280,102,15),
    (526,2181,161,534,2271,102,17),
    (604,2171,161,618,2253,102,18),
    (689,2146,161,709,2227,102,19),
    (759,2097,167,789,2196,103,19),
    (807,2052,169,838,2133,104,18),
    (827,1968,171,852,2047,105,17),
    (845,1902,179,859,1956,105,16),
    (857,1812,194,869,1854,106,15),
    (870,1739,195,881,1759,106,13),
    (879,1695,163,886,1697,109,9),
]

T_CHIN=[
    (0,2289,123,0,2358,106,11),
    (170,2283,123,170,2352,105,11),
    (316,2266,126,321,2334,104,12),
    (421,2246,131,430,2314,104,13),
    (484,2232,139,498,2296,104,15),
    (557,2191,145,575,2268,104,17),
    (632,2148,152,647,2229,104,18),
    (682,2102,156,708,2172,104,19),
    (720,2052,160,752,2096,105,19),
    (758,1995,163,784,2024,105,18),
    (791,1947,174,818,1943,105,16),
    (817,1877,183,843,1861,106,13),
    (847,1785,190,862,1782,106,12),
    (864,1718,180,876,1716,106,10),
    (870,1695,151,880,1697,108,8),
]


def stay(parent,stock,ribs,sign):
    """A clear path either side of the intercooler, with adjustable barrel and locknuts."""
    fast=stock.fastback
    x=486 if fast else 519
    axis=Vector((0,0,-1))
    anchor=stock.contact(Vector((sign*x,249 if fast else 271,-2170)),axis,70)
    # The fastback mounting strip curves sharply into its oil cooler. Conform
    # the rear flange locally before turning it out into a level washer face.
    def socket(radius,projection,follow):
        loop=[]
        for i in range(14):
            a=2*pi*i/14
            point=anchor+Vector((radius*cos(a),radius*sin(a),0))
            foot=stock.contact(point,axis,13)
            loop.append(point.lerp(foot,follow)+axis*projection)
        return loop
    rise=10 if fast else 4.5
    cap=13.8 if fast else 15.3
    sweep('Upper rubber seat',parent,rubber,[
        socket(cap-1.1,-3.9,1),socket(cap,1.,1),
        socket(cap-.4,1.8+rise*.53,.38),socket(cap-1.5,rise,0)])
    pivot=anchor+axis*(rise+11)
    plate=min(ribs,key=lambda r:abs(r.edge().x-sign*(545 if fast else 563)))
    bolt=plate.edge(-19,1.5)
    lower=bolt+UP*9
    dowel(parent,anchor+axis*(rise-1.5),pivot,11,metal,'Spherical fitting',12,6.7)
    dowel(parent,bolt-UP*3,bolt+UP*2,14,rubber,'Foot',14)
    dowel(parent,bolt,lower,11,metal,'Lower spherical fitting',12,7)
    along=(pivot-lower).normalized()
    dowel(parent,lower-UP*1,pivot,3.9,metal,'Tie rod',8)
    for t in (.071,.791):
        point=lower.lerp(pivot,t)
        dowel(parent,point,point+along*19,6.2,carbon,'Adjuster',10)
        for d in (0,17):
            dowel(parent,point+along*d,point+along*(d+4),7.2,metal,'Locknut',6)


def chin(parent,stock,circuit):
    keys=T_CHIN if stock.fastback else K_CHIN
    full=[(-x,z,y,-bx,bz,by,e) for x,z,y,bx,bz,by,e in reversed(keys[1:])]+keys
    ribs=guide(stock,full,3,-1)
    for r in ribs:
        x=abs(r.base.x)
        turn=fade(2240,1760,-r.base.z)
        if not stock.fastback:
            # Wrap over the Kaido's squared-off undertray shoulders.
            r.relief=3.8+12.3*fade(667,783,x)*fade(2012,2137,-r.base.z)
        if circuit:
            r.projection+=55-30*turn+11*fade(328,620,x)
            r.depth=15.7
            r.base.y+=1.2
            # Turn the lip up at the very ends behind the vane.
            r.base.y+=3.4*fade(1840,1695,-r.base.z)
        else:
            r.depth=12.5
    mould(parent,ribs,paint,'Bumper extension',1.19)
    blade(parent,ribs,circuit,64)
    if circuit:
        for sign in SIDES:
            wing=sorted([r for r in ribs if r.base.x*sign>710 and -r.base.z<2165],
                        key=lambda r:r.base.z)
            fence(parent,wing,[(0,8),(.15,26),(.53,83),(.86,123),(1,106)],lean=-24)
            stay(parent,stock,ribs,sign)
            stud(parent,wing[2].edge(-20,1),UP,5.3)


def endcap(parent,circuit,sign,rear):
    """A flanged cap on the open ends of the Kaido sill return."""
    direction=1 if rear else -1
    axis=Vector((0,0,direction))
    x0=23.7 if rear else 0.
    profile=[(816,108),(846,106),(897,106),(902,112),(916,126),
             (931,141),(938.2,154),(937.9,159),(934,170),(924,185),
             (911,201),(898.7,215.1),(882,215.7),(874,211),(851,181)]
    def section(z,k):
        return [Vector((sign*(x0+893+k*(x-893)),155+k*(y-155),z*direction)) for x,y in profile]
    sweep('Sill end shield',parent,rubber,[section(890.6,.902),section(896.7,.97),
          section(900.5,1),section(902.5,.992),section(904.1,.95)])
    for x,y in ((904,139),(895,183)):
        point=Vector((sign*(x+x0),y,direction*904.3))
        if circuit:
            stud(parent,point,axis,4.6)
        else:
            dowel(parent,point-axis*2,point+axis*1.82,6.2,carbon,'Push clip',8,4.2)


def rocker(parent,stock,circuit,sign):
    fast=stock.fastback
    rows=[]
    # The painted stock rocker flares upwards in front of the rear tyre. Match
    # this at every station, then let a continuous lip sweep past its crown.
    zs=(-893,-881,-851,-815,-771,-704,-621,-497,-324,-152,0,167,312,454,
        556,639,688,723,758,792,823,845,862,879,890)
    normal=Vector((sign,0,0))
    for z in zs:
        t=(z+893)/1783
        rear=fade(470,906,z)
        front=fade(-560,-910,z)
        y=137+(35 if fast else 40)*rear+23*front
        if circuit:
            y-=5-6*rear-3*front
        top=stock.contact(Vector((sign*916,y,z)),normal,88)+normal*1.7
        spread=profile([(-893,935),(-742,920),(-442,907),(-8,899),
                        (444,909),(666,928),(820,950),(891,960)])(z) if fast else (
            profile([(-893,937),(-776,921),(-464,919),(33,918),(530,922),
                     (741,930),(843,947),(890,959)])(z))
        # The outer edge of the blade traces a small waist, then widens
        # around the rear jacking point. Conceal the existing return below.
        base=Vector((sign*(spread+6),103.2+3.1*(2*t-1)**2,z))
        if circuit:
            e=min(997-spread-6,45+13*rear+4*front)
        else:
            e=10+6*rear+4*front
        r=Rib(top,base,normal,e,t,17 if circuit else 13.5)
        if not fast:
            r.relief=4.6
        rows.append(r)
    if not fast:
        for rear in (False,True):
            endcap(parent,circuit,sign,rear)
    mould(parent,rows,carbon if circuit else paint,'Rocker fairing',.92)
    blade(parent,rows,circuit,68)
    if circuit:
        fence(parent,rows[13:],[(0,6),(.28,17),(.56,49),(.83,91),(.95,103),(1,102)],lean=-81)
        for r in (rows[2],rows[7],rows[12],rows[18]):
            stud(parent,r.edge(-19,1),UP,4.5)
    else:
        # A small dark line returns along the base of the side moulding.
        tube('Sill piping',parent,rubber,[r.point(.874,3.25)*.001 for r in rows],.0016,5,caps=True)


K_SPAT=[
    (606,2165,197,618,2209,109,13),
    (669,2150,197,683,2202,107,15),
    (741,2134,197,755,2191,106,18),
    (781,2061,204,818,2166,105,18),
    (817,2037,218,862,2120,104,18),
    (841,1988,233,878,2055,104,17),
    (862,1938,246,881,1973,104,17),
    (874,1873,243,890,1888,105,15),
    (881,1808,231,896,1810,106,13),
    (890,1741,211,903,1742,108,11),
    (897,1697,187,908,1697,109,9),
]
T_SPAT=[
    (623,2082,279,624,2094,107,13),
    (657,2056,282,670,2071,106,15),
    (694,2011,283,718,2038,105,17),
    (728,1960,277,764,1991,104,19),
    (769,1915,280,804,1936,104,19),
    (816,1869,277,836,1882,105,17),
    (851,1837,265,866,1829,105,15),
    (873,1796,246,881,1779,106,12),
    (885,1748,218,893,1734,107,11),
    (891,1698,178,901,1698,109,9),
]


def spat(parent,stock,circuit,sign):
    rows=guide(stock,T_SPAT if stock.fastback else K_SPAT,3,1,sign)
    for r in rows:
        flare=sin(pi*r.t)
        if not stock.fastback:
            r.relief=25*fade(.012,.175,r.t)*fade(.53,.257,r.t)
        if circuit:
            r.projection+=21+34*flare
            r.depth=17.6
            r.base.z+=7*(1-r.t)
        else:
            r.depth=13.8
    mould(parent,rows,paint,'Rear apron',1.55)
    blade(parent,rows,circuit,53)
    if circuit:
        # Return a tapered endplate toward the tyre. The two upper edges
        # are deliberately at different heights so the pair reads in profile.
        fence(parent,list(reversed(rows[4:])),[(0,11),(.26,32),(.66,82),(.96,127),(1,116)],lean=-52)
        for r in (rows[2],rows[-5]):
            stud(parent,r.edge(-17,1),UP,5.2)

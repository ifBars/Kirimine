"""Seventeen-inch split spokes. All rolling parts are local to the axle pivot."""
from form import *
from inscriptions import GLYPHS


def sidewall(spin):
    # Molded size lettering on the flat face, readable in wheel-level photos.
    for i,c in enumerate('245/40 R17'):
        if c==' ':
            continue
        for path in ([[(0,0),(1,1)]] if c=='/' else GLYPHS[c]):
            def point(u,v):
                theta=.26-.055*i-.034*u
                radius=.251+.015*v
                return (.11534,radius*cos(theta),radius*sin(theta))
            closed = path[0] == path[-1]
            marks = [point(u,v) for u,v in (path[:-1] if closed else path)]
            tube('Moulded size',spin,trim,marks,.00112,3,closed)


def wheel(hub, spin):
    # Axial channels are part of the tread section. The outer sidewall tapers
    # around the rolled rim and remains visible when the steering is loaded.
    lathe('Radial tyre', spin, tire, [
        (.207,-.104), (.246,-.115), (.268,-.115), (.29,-.109), (.307,-.098),
        (.314,-.086), (.316,-.067), (.316,-.059), (.309,-.058), (.309,-.051),
        (.316,-.050), (.316,-.022), (.310,-.020), (.310,-.012), (.316,-.011),
        (.316,.011), (.310,.012), (.310,.020), (.316,.022), (.316,.050),
        (.309,.051), (.309,.058), (.316,.059), (.316,.067),
        (.314,.086), (.307,.098), (.29,.109), (.268,.115), (.246,.115), (.207,.104)], 56)
    for r,x in ((.235,.112),(.248,.115),(.283,.1116)):
        ring('Mould line', spin, tire, (x,0,0), r, .00165, 0, 52, 4)
    sidewall(spin)
    for i in range(42):
        angle = pi*i/21
        for side in SIDES:
            def channel(u, v):
                a = angle + .085*v + .012*u
                r = .316 - .0091*v**3
                return (side*(.049+.049*v),r*cos(a),r*sin(a))
            grid('Directional cut',spin,gap,1,3,channel)
        if i % 7 in (0,1,2):
            grid('Tread index',spin,rubber,1,1,lambda u,v:(
                .1158-.0019*v, (.252+.019*v)*cos(angle+.106*u+.033*v),
                (.252+.019*v)*sin(angle+.106*u+.033*v)))
    lathe('Wheel barrel',spin,steel,[(.208,-.113),(.217,-.112),(.218,.103),(.205,.091),(.2,.056),(.194,-.104),(.208,-.112)],52)
    lathe('Diamond turned lip',spin,chrome,[(.193,.068),(.202,.09),(.211,.107),(.218,.111),
                                          (.224,.11),(.226,.108),(.224,.101),(.211,.095)],56)
    lathe('Inner rebate',spin,forged,[(.176,.05),(.185,.078),(.193,.085),(.199,.083),(.201,.071)],52)
    ring('Lip line',spin,trim,(.101,0,0),.208,.0018,0,56,4)
    bar('Ventilated disc', spin, steel, (.014,0,0),(.037,0,0), .169,40)
    bar('Radial bell',spin,titanium,(.036,0,0),(.043,0,0),.091,32)
    for r in (.107,.155):
        ring('Cut track',spin,alloy,(.037,0,0),r,.0013,0,42,4)
    for i in range(25):
        a = 2*pi*i/25
        r = (.12,.134,.148,.154,.116)[i%5]
        bar('Drill',spin,gap,(.036,r*cos(a),r*sin(a)),(.038,r*cos(a),r*sin(a)),.0036,6)
    # Each wide root divides into a pair of flared legs. A dark rebate and a
    # chamfer leave a bright narrow shoulder visible under grazing reflections.
    for i in range(5):
        a = 2*pi*i/5+.21
        def loc(r,w,x):
            return (x, r*cos(a)-w*sin(a), r*sin(a)+w*cos(a))
        def rounded(f):
            return math.copysign(abs(f)**.44,f)
        for branch in SIDES:
            def rib(u,v):
                t = 2*pi*u
                w = branch*(.014+.036*v)
                return loc(.052+.147*v, w+(.022-.008*sin(v*2.58))*rounded(cos(t)),
                           .057+.0175*rounded(sin(t))+.021*fade(.13,.82,v))
            grid('Twin-strut spoke',spin,forged,10,6,rib,wrap=True)
        seat = lambda x:loc(.052,0,x)
        bar('Lug recess',spin,trim,seat(.063),seat(.084),.011,10)
        bar('Lug',spin,gold,seat(.083),seat(.092),.0079,6,.007)
    bar('Forged centre',spin,forged,(.039,0,0),(.075,0,0),.083,32,.073)
    bar('Button',spin,trim,(.074,0,0),(.093,0,0),.036,24,.031)
    ring('Button lip',spin,chrome,(.092,0,0),.031,.0021,0,24,5)
    for offset in (-.006,.006):
        block('Button crest',spin,gold,(.094,offset,0),(.002,.004,.026),0,(-.61,0,0))
    a = pi/5+.21
    def valve(x,r):
        return (x,r*cos(a),r*sin(a))
    bar('Valve stem',spin,rubber,valve(.081,.194),valve(.103,.187),.0045,8)
    bar('Valve cap',spin,steel,valve(.101,.187),valve(.109,.186),.005,8)
    block('Two pot housing',hub,caliper,(.022,.031,.135),(.065,.147,.06),.017,(-.26,0,0),2)
    block('Spring',hub,chrome,(.055,.034,.131),(.003,.071,.008),0,(-.26,0,0))
    bar('Driveshaft',hub,steel,(-.229,0,0),(.008,0,0),.032,14)
    bar('Bearing',hub,trim,(-.081,0,0),(.012,0,0),.055,16)

"""Anchored rockfall post in metres. +Z faces the road, +Y is vertical.

The cable seats and the procedural web share the same dimensions. Keep the
0.360 m pitch, 0.058 rake and rear face in sync with render/roadside/netting.ts.
"""
from meshkit import bar, block, hull, material


def post(group, cast, steel, fittings, oxide, pin):
    zinc = material("Weathered", "626865", .49, .56)
    rake = .058

    # Bed the broad foot in the coping. Four threaded ends carry the washers,
    # nuts and a little exposed stud above the plate.
    block("Mortar pad",group,cast,(0,-.011,0),(.393,.035,.348),.004,steps=1)
    block("Footplate",group,zinc,(0,.020,0),(.384,.032,.337),.004,steps=1)
    for x in (-.142,.142):
        for z in (-.118,.118):
            bar("Weather ring",group,oxide,(x,.035,z),(x,.042,z),.034,8)
            bar("Anchor nut",group,steel,(x,.041,z),(x,.063,z),.024,6)
            bar("Anchor stud",group,pin,(x,.062,z),(x,.073,z),.013,7)

    def section(name, mat, width, z, depth, low=.036, high=2.079):
        def loop(y):
            return [(x,y,t-rake*y) for x,t in [
                (-width/2,z+depth/2),(width/2,z+depth/2),
                (width/2,z-depth/2),(-width/2,z-depth/2)]]
        hull(name,group,mat,loop(low),loop(high))

    # Rolled H section. Exposed webs, flanges and a narrow folded cap keep
    # the outline legible against brighter trees.
    section("Web",zinc,.013,0,.134)
    for side in (-1,1):
        section("Flange",zinc,.142,.073*side,.014)
        section("Toe",oxide,.143,.073*side,.016,.034,.053)
        tri=[(.005*side,.036),(.159*side,.036),(.006*side,.343)]
        if side<0:tri.reverse()
        hull("Lateral gusset",group,cast,[(x,y,-.009-rake*y) for x,y in tri],
                [(x,y,.009-rake*y) for x,y in tri])
        for x in (-.046,.046):
            tri=[(.074,.036),(.153,.036),(.074,.248)]
            if side>0:tri.reverse()
            hull("Toe stay",group,cast,[(x-.005,y,side*z-rake*y) for z,y in tri],
                    [(x+.005,y,side*z-rake*y) for z,y in tri])
    block("Crown",group,steel,(0,2.081,-.121),(.158,.022,.177),.004,steps=1)

    # Keeper and two through-bolts at each strand. The tension cables land
    # behind the upright on the mountain side, caught by the keeper plates.
    for i in range(6):
        y=.153+.360*i
        z=-rake*y
        block("Rope keeper",group,steel,(0,y,z-.110),(.107,.061,.017))
        for x in (-.036,.036):
            bar("Grip pin",group,pin,(x,y,z-.134),(x,y,z-.073),.009,6)
            bar("Keeper nut",group,fittings,(x,y,z-.132),(x,y,z-.116),.015,6)
        if i%2==1:
            block("Fastener tab",group,steel,(0,y,z+.083),(.094,.041,.011))
            for x in (-.032,.032):
                bar("Ferrule",group,pin,(x,y,z+.087),(x,y,z+.099),.011,6)
    return group

"""Primary hard surfaces for Tsuru ZX. The panel network uses physical stations, in metres."""
from math import sqrt, exp, tanh
from meshkit import *

NOSE, REAR = -2.277, 2.157
FRONT_GLASS, HATCH = -.963, 1.836
AXLES = (-1.294, 1.291)
FLOOR, TYRE = .12, .316
SIDES = (-1, 1)
TUMBLE = .888

car = joint('Tsuru_ZX')
body = joint('Body', car)
paint = material('Pearl', 'bc1a20', .185, .37, .94)
trim = material('Satin', '202026', .34, .27)
gap = material('Shutline', '07080a', .83)
rubber = material('Rubber', '14161b', .71, .03)
glass = material('Glass', '122330', .095, .42, .61, alpha=.79)
mirror = material('Mirror', 'b3c1cf', .081, .92)
chrome = material('Chrome', 'e8e5de', .156, .94)
alloy = material('Aluminium', 'b1b5b9', .24, .85)
tire = material('Tyre', '1a1a1c', .71, .035)
forged = material('Forged', 'a0a1a3', .26, .86, .28)
steel = material('Steel', '717378', .47, .79)
caliper = material('Caliper', 'ab1711', .29, .43)
ruby = material('Ruby', '800718', .169, .29, .53, ('a7000c', .18))
tail = material('Tail', 'e2160b', .204, .19, .54, ('ff1606', 2.12))
head = material('Head', 'ece8e0', .141, .32, .66, ('ffebce', .81))
amber = material('Amber', 'e36b0e', .236, .34, .51, ('f86414', .58))
cabin = material('Leather', '25242a', .54, .08)
suede = material('Suede', '2f2c32', .82, .035)
plate = material('Registration', 'f1eedc', .29, .23)
ink = material('Ink', '12352e', .41, .23)
titanium = material('Titanium', '554e5b', .29, .79)
brake = material('BrakeBar', 'd11e13', .196, .09, .48, ('ff1b05', .33))
instruments = material('Instruments', '181719', .51, 0, 0, ('ffaf55', 1.13))
smoke = material('BlackLight', '21121b', .145, .39, .68)
optic = material('Optic', 'a0b4c7', .11, .51, .66, alpha=.375)
reverse = material('Reversing', 'e3ded3', .23, .55, .29, ('f3e7d2', .5))
gold = material('Gold', 'd6af61', .28, .82)
dial = material('Dial', '14151a', .48)
needle = material('Vermilion', 'f53714', .31, .22, .39, ('ff4011', 1.66))


def steps(a, b, n):
    return [lerp(a, b, i/n) for i in range(n + 1)]


def curve(name, parent, mat, points, thickness, section=6, closed=False):
    return tube(name, parent, mat, points, thickness, section, closed, not closed)


class Network:
    """Coincident patch borders share topology so highlights can cross the return."""
    def __init__(self):
        self.vertices, self.faces, self.lookup = [], [], {}

    def vertex(self, p):
        key = tuple(round(x, 7) for x in p)
        if key not in self.lookup:
            self.lookup[key] = len(self.vertices)
            self.vertices.append(p)
        return self.lookup[key]

    def patch(self, xs, ys, fn, flip=False):
        prev = None
        for y in ys:
            row = [self.vertex(fn(x, y)) for x in xs]
            if prev:
                for i in range(1, len(xs)):
                    f = tuple(dict.fromkeys([prev[i-1], prev[i], row[i], row[i-1]]))
                    if len(f) >= 3:
                        self.faces.append(f[::-1] if flip else f)
            prev = row

    def submit(self, name, parent, mat):
        return mesh(name, parent, mat, self.vertices, self.faces)


# The central bonnet is slightly lower than the two peaks at the front axle.
spine = profile([(NOSE, .512), (-2.211, .555), (-2.03, .598), (-1.71, .672),
                 (-1.32, .721), (-.964, .758), (-.58, .787), (.08, .784), (.65, .803),
                 (1.32, .84), (1.711, .852), (1.917, .846), (2.09, .837), (REAR, .798)])
width = profile([(NOSE, .785), (-2.214, .84), (-2.033, .878), (-1.51, .925),
                 (-1.216, .929), (-.645, .89), (-.199, .882), (.495, .891),
                 (.964, .935), (1.399, .945), (1.708, .929), (2.058, .882), (REAR, .818)])
haunch = profile([(NOSE, .004), (-1.856, .017), (-1.327, .077), (-1.10, .060),
                  (-.57, .016), (.28, .005), (.91, .046), (1.293, .053),
                  (1.65, .025), (1.90, .008), (REAR, 0)])
waist = profile([(0., -.091), (.105, -.072), (.27, -.043), (.46, -.027),
                 (.545, -.026), (.645, -.012), (.751, .001), (.832, .004),
                 (.937, .001), (.979, -.004), (1., -.013)])


def wrap_z(z, q):
    # Blend to a plan radius at both ends, leaving the actual hub stations unchanged.
    t = fade(1.756, abs(NOSE if z < 0 else REAR), abs(z))
    return z - math.copysign((.113*q*q + .126*q**8) * t, z)


def top(z, q, lift=0):
    k = abs(q)
    fender = haunch(z) * (1.262*k*k - .262*k**6)
    y = spine(z) + fender - .013*k**2 - .051*k**21
    # Swage either side of the bonnet power bulge.
    y += .012 * exp(-((k-.54)/.081)**2) * fade(.87, 1.31, -z) * fade(2.175, 1.885, -z)
    return ((width(z) - .013)*q, y+lift, wrap_z(z, q))


def arch(z):
    d = min(abs(z-x) for x in AXLES)
    if d > .379:
        return FLOOR
    if d > .353:
        return lerp(TYRE, FLOOR, (d-.353)/.026)
    return TYRE+.348*sqrt(max(0., 1.-(d/.353)**2))


def side(sign, z, y, out=0.):
    h = top(z, 1.)[1]
    t = clamp((y-FLOOR)/(h-FLOOR))
    local = min(abs(z-x) for x in AXLES)
    r = sqrt(local*local+max(0., y-TYRE)**2)
    roll = .031*exp(-((r-.362)/.103)**2)+.007*exp(-((r-.355)/.014)**2)
    blade = .009*fade(-.82, -.27, z)*fade(.87, .63, z)*exp(-((y-(.242+.035*z))/.019)**2)
    x = width(z) + waist(t) + (roll+blade)*(1.-fade(.87, 1., t))
    return (sign*(x+out), y, wrap_z(z, 1.))


def bumper_curve(sign, y):
    if sign < 0:
        return (-.043 * (1.-fade(.142, .196, y)) - .061 * fade(.161, .218, y) * fade(.350, .255, y)
                + .014 * fade(.262, .341, y) * fade(.459, .387, y))
    return (-.046 * fade(.311, .194, y) + .016 * fade(.268, .394, y) * fade(.556, .488, y)
            - .024*fade(.5, .57, y)*fade(.789, .728, y))


def fascia(sign, q, y, out=0):
    z = REAR if sign > 0 else NOSE
    correction = bumper_curve(sign, y)*fade(.0, .058, top(z, q)[1]-y)*(1.-q**8)
    if sign < 0:
        aperture = fade(.129,.17,y)*fade(.354,.309,y)*fade(.687,.52,abs(q))
        correction -= .102*aperture
    x = side(1, z, y)[0]*q
    return (x, y, wrap_z(z, q)+sign*(out+correction))


def face(sign, x, y, out=0.):
    z = REAR if sign > 0 else NOSE
    return fascia(sign, x/side(1, z, y)[0], y, out)


def arch_stations():
    values = [v for v in steps(NOSE, REAR, 83) if min(abs(v-x) for x in AXLES) > .422]
    values += [FRONT_GLASS, HATCH]
    for hub in AXLES:
        values.extend(hub+.353*cos(i*pi/36) for i in range(37))
        for sign in SIDES:
            values.extend(hub+sign*x for x in (.359, .368, .376, .379, .394, .416))
    values.extend([NOSE+.021, NOSE+.05, REAR-.025, REAR-.058])
    return sorted(set(values))


def monocoque():
    shell = Network()
    zs = arch_stations()
    # Full-width end panels meet both the fenders and a fine-radius shoulder.
    qs = steps(0., TUMBLE, 19)[:-1] + steps(TUMBLE, 1., 7)
    full = [-q for q in reversed(qs[1:])] + qs
    heights = steps(0., .8, 14)[:-1] + [.80, .838, .885, .92, .941, .965, .982, .993, 1.]
    for sign in SIDES:
        shell.patch(zs, heights, lambda z, v: side(sign, z, lerp(arch(z), top(z, 1)[1], v)), sign > 0)
        shell.patch(qs[-8:], zs, lambda q,z: top(z, sign*q), sign > 0)
        for hub in AXLES:
            arc = [z for z in zs if abs(z-hub) <= .37901]
            grid('Folded wheel lip', body, paint, len(arc)-1, 2,
                 lambda u,v: side(sign, z:=arc[round(u*(len(arc)-1))], arch(z)+v*.004, -.024*v), sign < 0)
            # Close only the region above the chassis. A full circular cap
            # underneath the hub would extend through the road.
            def tub(z,v):
                p = side(sign,z,arch(z)+.003,-.021)
                return (lerp(p[0],sign*.548,v),p[1]-.009*v,p[2])
            grid('Arch liner',body,gap,len(arc)-1,2,lambda u,v:tub(arc[round(u*(len(arc)-1))],v))
            inner = [tub(z,1.) for z in arc]
            inner.append((sign*.548,.275,hub))
            last = len(inner)-1
            mesh('Inner wheel well',body,rubber,inner,[(last,i,(i+1)%last) for i in range(last)])
        z = REAR if sign > 0 else NOSE
        shell.patch(full, heights,
                    lambda q,v: fascia(sign, q, lerp(FLOOR, top(z, q)[1], v)), sign < 0)
    for stations in [[z for z in zs if z <= FRONT_GLASS], [z for z in zs if z >= HATCH]]:
        shell.patch(full[7:-7], stations, lambda q,z: top(z,q), True)
    shell.submit('Main pressing', body, paint)
    # Deep rocker extension. Both ends turn up just in front of the wheel lips.
    for s in SIDES:
        def skirt(u, v):
            z = lerp(-.914, .907, u)
            k = abs(u*2.-1.)
            tip = .043*k**6
            y = lerp(.101, .192+tip, v)
            x = width(z)-.002+.014*k*k+.016*sin(pi*v)-.059*v**4
            return (s*x, y, z)
        grid('Ducted side skirt', body, paint, 28, 9, skirt, s>0)
        grid('Carbon sill', body, trim, 28, 3, lambda u,v: Vector(skirt(u,0))+Vector((s*(.012-.111*v),-.004-.014*v,0)))
        for end in (0.,1.):
            grid('Rocker cap',body,trim,2,9,
                 lambda u,v: Vector(skirt(end,v)).lerp(Vector((s*.777,skirt(end,v)[1],skirt(end,v)[2])),u))
    block('Belly pan', body, gap, (0, .17, -.053), (1.237, .132, 3.922), .047)
    block('Rear valance core', body, rubber, (0,.191,1.804), (1.214,.135,.279),.044)


# Greenhouse. Use the same waist and the same longitudinal parameter on every
# pane, rail and pillar to maintain glass clearance through the fastback sweep.
roof_line = profile([(FRONT_GLASS,spine(FRONT_GLASS)), (-.775,.863), (-.347,1.118),
                     (-.162,1.202), (.012,1.244), (.285,1.263), (.505,1.249),
                     (.718,1.207), (1.125,1.089), (1.514,.956), (HATCH,spine(HATCH))])
roof_breadth = profile([(FRONT_GLASS,.779),(-.685,.724),(-.256,.635),(.033,.588),
                        (.384,.591),(.697,.612),(1.273,.669),(HATCH,.755)])
GLASS_START, GLASS_END = -.731, 1.463
ROOF_START, ROOF_END = -.118, .659


def roof(z,q,lift=0):
    f = fade(FRONT_GLASS, -.691, z)*fade(HATCH, 1.44, z)
    belt = top(z, q*TUMBLE)
    width_q = lerp(belt[0], q*roof_breadth(z), f)
    crown = lerp(spine(z)-belt[1], .031*q*q+.021*q**12, f)
    bow = (-.079*fade(.34,-.25,z)+.092*fade(.496,1.273,z))*(1.-q*q)
    return (width_q, roof_line(z)-crown+lift, lerp(belt[2],z+bow,f))


def column(s,z,v,out=0):
    a = Vector(top(z, s*TUMBLE))
    b = Vector(roof(z,s))
    lift = clamp((b.y-a.y)*7)
    p = a.lerp(b,v)
    p.x += s*(.022*sin(v*pi)*lift+out)
    return tuple(p)


def limits(z):
    h = max(.024, roof(z,1.)[1]-top(z,TUMBLE)[1])
    lower = min(.32, .015/h)
    overlay = .025+.037*fade(-.105,-.723,z)+.056*fade(.609,1.389,z)
    upper = max(lower+.046, 1.-overlay/h)
    return lower, upper


def quarter(s,z,v,out=0):
    a,b = limits(z)
    return column(s,z,lerp(a,b,v),out)


def greenhouse():
    for name, a, b, n, mat in [('Windscreen', FRONT_GLASS, ROOF_START, 17, glass),
                                ('Canopy', ROOF_START, ROOF_END, 12, paint),
                                ('Fastback glass', ROOF_END, HATCH, 24, glass)]:
        grid(name, body, mat, 32, n, lambda u,v: roof(lerp(a,b,v), 2*u-1), True)
        if mat == glass:
            for z in [a,b]:
                curve('Glazing reveal',body,trim,[roof(z,q,.002) for q in steps(-1,1,30)],.0095,7)
    for s in SIDES:
        trim_z = steps(GLASS_START, GLASS_END, 48)
        for label, interval in [('A post',steps(FRONT_GLASS, GLASS_START, 8)),
                                ('Haunch fillet',steps(GLASS_END, HATCH, 13))]:
            # A single pole closes each tapered fillet.
            patch = Network()
            patch.patch(interval, steps(0,1,8), lambda z,v: column(s,z,v), s>0)
            patch.submit(label,body,paint)
        grid('Glass sill', body, trim, 48, 2, lambda u,v:column(s,z:=lerp(GLASS_START,GLASS_END,u),limits(z)[0]*v))
        grid('Canopy rail', body, paint, 48, 4, lambda u,v:column(s,z:=lerp(GLASS_START,GLASS_END,u),
                                                               lerp(limits(z)[1],1.,v)),s>0)
        grid('Wraparound side glass', body, glass, 48, 8, lambda u,v:quarter(s,lerp(GLASS_START,GLASS_END,u),v),s>0)
        for end in (0.,1.):
            curve('Waist seal',body,rubber,[quarter(s,z,end,.001) for z in trim_z],.009,6)
        for z in (GLASS_START,GLASS_END):
            curve('Window corner',body,rubber,[quarter(s,z,v,.001) for v in steps(0,1,6)],.009,6)
        # Black, rear-raked centre post. The hatch continues behind the side quarterlight.
        grid('Door post', body, trim, 3, 11, lambda u,v:quarter(s,.591+.065*u+.104*v,v,.005),s>0)
        curve('Water channel',body,paint,[roof(z,s,-.003) for z in steps(FRONT_GLASS+.04,HATCH-.052,63)],.012,8)
        for a,b in [(FRONT_GLASS+.019,ROOF_START),(ROOF_END,HATCH-.045)]:
            curve('Rain seal',body,trim,[roof(z,.973*s,.002) for z in steps(a,b,24)],.008,6)


def lip(q,v):
    # Curved trailing edge integrated into the hatch. The base is grown from the
    # actual deck underneath to give the wing a continuous, supported root.
    z = lerp(1.891+.105*q*q, REAR, v)
    scale = 1.-.63*q**6
    x,y,w = top(z,q*.975)
    return (x, y+scale*(.047*v+.065*v**2)-.007, w+.073*scale*v*v)


def trailing(q,t):
    p = Vector(lip(q,1.))
    root = Vector(top(REAR,.975*q))+Vector((0,-.011,0))
    return tuple(root.lerp(p,t)+Vector((0,0,.012*sin(pi*t))))


def tail_lip():
    grid('Ducktail',body,paint,46,12,lambda u,v:lip(2*u-1,v),True)
    grid('Trailing edge',body,paint,46,6,lambda u,v:trailing(2*u-1,v))
    for s in SIDES:
        grid('Ducktail tip',body,paint,12,4,
             lambda u,v: Vector(top(lerp(1.996,REAR,u),s*.975,-.008)).lerp(Vector(lip(s,u)),v))
    curve('Turned lip', body, paint, [lip(q,1.) for q in steps(-1,1,52)], .008, 7)

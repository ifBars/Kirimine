"""Foley tied to the cars and their surroundings, generated in Earshot Forge.
The few close effects here belong to specific mechanical actions on screen.
"""
from powertrain import *

def strike(seed,f,sec=.21,sharp=1):
    # Rubber bush, stop and stamped steel. A short, damped secondary contact
    # travels through the body rather than a full-volume metallic sample.
    r=dsp.rng(seed);t=time(sec)
    base=dsp.modal(np.array([1,1.59,2.87,3.25,4.17,6.6,7.31,8.93,11.4])*f,
                   [.029,.024,.02,.021,.013,.009,.014,.005,.009],
                   [.84,.8,.84,.66,.37,.29,.31,.21,.17],sec,r,jitter=.04,glide=.11)
    short=dsp.modal_cloud(450,7200,29,.031,.0043,sec,r,tilt=.4)
    transient=band(r.standard_normal(len(t)),800,6800)*np.exp(-t/.0048)
    z=base*.8+sharp*(norm(short)*.76+.8*transient)
    return norm(envelope(hp(z,94),.0004,.041))

def exhaust(seed,level):
    # Short expansion following a fuel cut, with reflections from the pipe.
    r=dsp.rng(seed)
    t=time(.305)
    pressure=dsp.osc(124.+283*np.exp(-t/.0069))*np.exp(-t/.039)
    fire=(band(r.standard_normal(len(t)),80,5100)*np.exp(-t/.0138)+.87*pressure)
    raw=norm(fire)+.62*strike(seed,103,.305)
    fire=raw.copy()
    for i in range(1,4):fire+=(-.493)**i*echo(raw,.0047*i)
    return envelope(np.tanh(hp(fire,51)*2.6),.0009,.06)*level

def bypass(seed):
    # When load disappears under boost the valve vents in decreasing pulses.
    r=dsp.rng(seed);t=time(.409);span=1.-np.exp(-t/.121)
    speed=1.-.77*span
    flutter=.74+.26*dsp.osc(speed*28.+4,phase=.745)
    raw=r.standard_normal(len(t))
    wind=dsp.svf(raw,1590+1420*speed,3.16,'bandn')
    wind+=.71*dsp.svf(raw,4730*speed,2.18,'bandn')
    out=(wind+.025*dsp.osc(1220+1703*speed))*flutter*np.exp(-t*10.5)
    return norm(envelope(soft(out),.016,.048))

def soft(x):
    return np.tanh(1.6*x)

def transmission(c,seed):
    y=np.zeros(len(c.t))
    def drop(at,x,g):
        m=min(len(x),len(y)-at)
        if m>0:y[at:at+m]+=x[:m]*g
    changes=np.flatnonzero(np.diff((np.abs(c.shift)>.48).astype(int))>0)+1
    for j,k in enumerate(changes):
        if c.speed[k]<2:continue
        r=seed+k
        boost=c.boost[k]
        inside=c.inside[k]
        drop(k,strike(r,136),.22+.32*inside)
        if c.shift[k]>0 and boost>.265:
            drop(k+at(.026),bypass(r),(.179+.279*boost)*(1.-.43*inside))
            if boost>.63:drop(k+at(.047),exhaust(r,boost),.395)
        if c.shift[k]<0:
            drop(k+at(.022),strike(r+73,182),.14+.18*inside)
        i=k+at(.044)
        while i<len(c.t) and abs(c.shift[i])>.5:i+=1
        if i<len(c.t):drop(i,strike(r+5,114,.21,.45),.364+.28*inside)
    return y

def pavement(c,seed):
    # Load on the two axles, a resonant tyre cavity and granular spray.
    # The pitch of the tread blocks is set by road speed and circumference.
    r=dsp.rng(seed);n=len(c.t)
    speed=c.speed
    pace=np.clip(speed/26.,0.,1.47)
    wet=c.wet*(1.-.96*c.gallery)
    spin=np.clip(c.spin,0,15)
    roll=r.standard_normal(n)
    gravel=unit(band(roll,73,503),.18)*.058
    gravel+=unit(band(roll,256,1220))*.034
    cavity=dsp.svf(roll,218.+.49*speed,4.54,'bandn')
    tread=dsp.svf(roll,(speed+.36*spin)*29+142,1.6,'bandn')
    gravel+=unit(cavity)*.036+unit(tread)*.048
    gravel*=np.clip(.86+.207*wobble(n,r,17.2)+.114*wobble(n,r,50),.32,1.37)
    gravel*=.9+.09*dsp.osc(speed/2.03)
    # Trigger axle compression on the red stripes painted by road.ts. At
    # 22 m/s the gallery markings pass each wheel about 15 times per second.
    bumps=np.zeros(n)
    for i,offset in enumerate((1.2,-1.43)):
        station=c.road+offset
        hits=np.zeros(n)
        crossing=np.flatnonzero(np.diff(np.floor(station*.67+.5))>0)+1
        crossing=crossing[(station[crossing]>2075.539)&(station[crossing]<2109.539)]
        if not len(crossing):continue
        hits[crossing]=r.uniform(.55,.94,len(crossing))
        bumps+=ss.oaconvolve(hits,strike(seed+32+i,91+16*i,.16,.21))[:n]
    gravel+=.225*bumps
    # Individual particles landing on the wheel arches. Short, rolling
    # contact, with the strongest spray behind the rear quarter.
    rain=r.standard_normal(n)*np.maximum(0,r.random(n)-.917)**1.65
    splatter=unit(band(rain,1250,5270))
    splash=np.clip(.86+.186*wobble(n,r,6.9)+.109*wobble(n,r,39),.13,1.41)
    gravel+=wet*splash*(.067-.019*c.front)*splatter
    # Only a stationary microphone catches a fast car displacing air. The
    # transient follows the centre of pressure past the lens and then drops.
    passby=np.exp(-np.square((c.front+.09)/.5))*c.fixed
    weight=np.clip(9./np.maximum(1.,c.dist),0.,1.)
    wake=unit(band(roll,48,236))*.252+unit(band(roll,408,1490))*.124
    skirt=unit(band(roll,1160,5370))*.061
    gravel+=(wake+skirt)*passby*weight
    return gravel*pace**1.08*(1.-.31*c.inside)

def mechanism(stem,meta):
    # Headlamp hinge and two stops. The lamp position comes from the same
    # animated linkage captured in the close-up.
    q=next(q for q in EDIT if q['id']=='lids')
    lift=np.array(meta['lids']['lamp'])
    up=np.flatnonzero(lift>0)[0]
    down=np.flatnonzero(lift>.999)[0]
    align=(q['at']+up)/24
    t=time((down-up)/24)
    x=np.sin(np.pi*t/t[-1])**.26
    s=271.+48.*x+2.2*wobble(len(t),dsp.rng(12),22)
    servo=dsp.osc(s)*.23+dsp.osc(s*3.74)*.14+dsp.osc(s*6.52)*.066
    servo+=unit(band(dsp.noise(len(t)/SR,dsp.rng(30)),937,4411))*.16
    for i,pan in enumerate([-.32,.32]):
        lag=.012*i
        place(stem,strike(81+i,285),align+lag,-27.4,pan)
        place(stem,fade(servo*x,.061,.064),align+lag,-37.8,pan)
        place(stem,strike(91+i,218),align+len(t)/SR+lag,-24.2,pan)
        place(stem,strike(82+i,366),align+len(t)/SR+lag+.025,-28,pan)
    # Wipe endpoints measured on the picture. Rubber changes direction and
    # the wiper motor seats against its lower stop, then lifts again.
    for j,(start,end,delta) in enumerate([(32.313,32.724,1),(32.862,33.235,-1),(33.235,33.661,1)]):
        r=dsp.rng(918+j)
        t=time(end-start)
        u=t/(end-start)
        pressure=np.sin(u*np.pi)**.71
        sound=dsp.svf(dsp.noise(end-start,r),560+764*pressure,1.27,'bandn')
        rubber=dsp.osc(284+103*(1.-pressure)+22*wobble(len(t),r,21))*.049
        z=norm(fade((rubber+sound)*pressure,.03,.04))
        for k in range(2):
            piece=z*np.sqrt(1.+(u*2-1)*delta*(1 if k else -1)*.55)
            buf=np.zeros((len(t),2));buf[:,k]=piece
            place(stem,buf,start,-31-(3 if j==0 else 0))
        if end<33.49:place(stem,lp(strike(112+j,145),2270),end,-23.46,.18*delta)
    # End the return stroke when the camera goes outside.
    t=dsp.t_of(LEN)
    stem*=shape(t,(0,1),(32.29,1),(32.45,.05),(32.51,1),(33.48,1),(33.52,0))[:,None]

def droplets(length,seed,density,car):
    # Multiple simultaneous impacts, not drops being pitched into a pond.
    # A wet panel damps the impulse very quickly. Vary the contact patch,
    # source distance and panel stiffness with the size of the drop.
    y=np.zeros((at(length),2))
    r=dsp.rng(seed)
    for k in range(51):
        t=time(.052)
        low=r.uniform(310,1040)
        high=r.uniform(2400,8210)
        life=r.uniform(.0016,.0054)
        hit=band(r.standard_normal(len(t)),low,high,1)*np.exp(-t/life)
        body=dsp.modal_cloud(low*.8,high*.74,21,.0112,.0025,len(t)/SR,r,tilt=1.3)
        tap=norm(hp(norm(hit)+.76*norm(body),307)*(1.-np.exp(-t/.00047)))
        taps=np.zeros(len(y))
        weight=.91+.14*wobble(len(y),r,4.)
        for a in r.uniform(0,length,int(length*density/51)):
            j=min(len(taps)-1,at(a))
            taps[j]=(.131+r.random()**4)*weight[j]
        full=ss.oaconvolve(taps,tap)[:len(y)]
        place(y,full,0,0,r.uniform(-.89,.89))
    return fade(lp(y,2830 if car else 5170),.321,.408)

def effects(meta):
    y=empty()
    mechanism(y,meta)
    for start,end,density,level,inside in [(10.574,13.97,1710,-49.9,False),
            (32.46,33.63,2210,-43.2,True),(53.913,57.743,1860,-47.6,False)]:
        water=droplets(end-start,at(start),density,inside)
        place(y,avg(water,level),start)
    return y

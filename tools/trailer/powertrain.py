"""The two cars, synthesised from their 120 Hz driving performances.

One combustion clock per car, including across angle changes. The engines
have distinct firing orders, two exhaust geometries, induction and gear mesh.
No sample bank, pre-recorded car or noise loop is involved.
"""
from functools import lru_cache
from scipy.ndimage import gaussian_filter1d
from studio import *

def smooth(x,m):
    return uniform_filter1d(x,at(m),mode='nearest')

def unit(x,seconds=.112):
    # Bring out passing resonances without surges when an engine order
    # coincides with the peak of the exhaust or the airbox.
    r=hold(x,seconds)
    scale=np.maximum(r,np.median(r)*.45+1.e-9)
    return x/smooth(scale,seconds*.6)

def glide(x,b):
    y=np.asarray(x,float)
    k=np.exp(-1./(b*SR))
    return ss.lfilter([1.-k],[1.,-k],y,zi=[k*y[0]])[0]

def bandshape(x,peaks):
    for f,level,q in peaks:x=tone(x,f,level,q)
    return x

def wobble(n,r,rate):
    return dsp.wander(n/SR,r,rate,octaves=2)

@lru_cache(None)
def impulse(six,cyl,hot):
    # One valve event. Pressure release, primary and junctions, then the
    # acoustic termination of the tailpipe. Distances in m, hot gas in m/s.
    s=.081
    t=time(s)
    order=[0,4,2,5,1,3] if six else [0,2,3,1]
    pos=order[cyl]
    r=dsp.rng(107*pos+(166 if six else 48))
    length=([.502,.436,.361,.346,.462,.532] if six else [.515,.337,.413,.59])[pos]
    velocity=548 if hot else 464
    def tap(x,length,speed):
        return np.interp(t-length/speed,t,x,left=0)
    opening=.000068 if hot else .000155
    tau=(.00057 if hot else .00131)*(1+r.uniform(-.077,.10))
    e=(1-np.exp(-t/opening))*np.exp(-t/tau)
    e-=.38*tap(e,.63,velocity)
    e=hp(lp(e,5420 if hot else 2380),62,1)
    raw=e.copy()
    for j in range(1,5):raw+=(-.615)**j*tap(e,j*2*length,velocity)
    raw=tap(raw,length-.286+(.151 if six and cyl%2 else 0),velocity)
    for l,coef,cut in ((.304 if six else .386,-.413,4420),(.76,.332,3520),(1.78,-.414,2160),(3.09,.314,1570)):
        reflected=raw.copy()
        for j in range(1,4):
            reflected=lp(reflected,cut,1)
            raw+=coef**j*tap(reflected,j*2*l,velocity-81)
    modes=dsp.modal([131,202,265,404,558,720,874,1080,1377,2035,2855,3493,4161],
         [.023,.019,.014,.011,.019,.009,.016,.009,.005,.006,.006,.005,.002],
         [.18,.36,.27,.32,.41,.19,.44,.23,.24,.19,.18,.11,.091],s,r,jitter=.041)
    raw=norm(raw)+norm(modes)*(.38 if six else .274)
    y=envelope(hp(raw,64),.00003,.016)
    return y/np.sqrt(y@y+1e-9)

def combustion(rpm,load,six,cut,r):
    # Schedule each cylinder at a fractional sample between the two turns
    # of the crank. Small timing and pressure variations act per firing.
    n=len(rpm); cylinders=6 if six else 4
    spread=[1,.852,1.049,.919,1.054,.88] if six else [1.084,.768,1.063,.84]
    cycles=np.cumsum(rpm)*(cylinders/(120*SR))+r.random()
    start=np.arange(1,cycles[-1],dtype=int)
    fire=np.interp(start,cycles,np.arange(n))
    atfire=np.clip(fire.astype(int),0,n-1)
    burn=load[atfire]
    jitter=r.normal(0.,1.,len(fire))*(1.04+(1.-burn)*1.5+np.clip((1800-rpm[atfire])/270,0,3))
    fire=np.clip(fire+jitter,0,n-2)
    i=fire.astype(int);d=fire-i
    uneven=r.normal(0.,1.,len(fire))
    force=np.asarray(spread)[start%cylinders]*(1.+uneven*(.126+.18*(1-burn)))
    force*=1.-cut[atfire]*r.uniform(.45,.96,len(fire))
    power=np.zeros(n)
    pulse=np.zeros(n)
    for c in range(cylinders):
        ix=start%cylinders==c
        for hot in (False,True):
            energy=force*(.15+.85*burn if hot else .85-.71*burn)
            taps=np.zeros(n)
            taps[i[ix]]=energy[ix]*(1.-d[ix])
            taps[i[ix]+1]=energy[ix]*d[ix]
            power+=ss.oaconvolve(taps,impulse(six,c,hot))[:n]
            pulse+=taps
    power=bandshape(power,[(155,3,2.39),(310,-1.4,2.36),(575,3.3,2.2),
                            (826 if six else 730,4,3),(1212,-2.05,1.73),(2390,2.75,1.71)])
    return unit(power),pulse

def race_engine(c,seed):
    r=dsp.rng(seed)
    six=c.six
    n=len(c.rpm)
    rpm=glide(c.rpm,.021)
    road_rpm=np.maximum(rpm,850)*c.pitch
    # Torque ripple, missed fuel on a shift, flywheel and a small amount
    # of real scatter between power strokes. No retrigger on a camera cut.
    load=glide(.82*c.throttle+.18*c.boost,.031)
    shift=glide(abs(c.shift),.012)
    cut=np.maximum(.86*shift,smooth(c.limiter,.012))
    rpm_noise=.0057*wobble(n,r,11)+.00182*wobble(n,r,42)
    rpm_noise+=(.0085*wobble(n,r,5)+.006*wobble(n,r,18))*np.clip((2120-rpm)/1160,0,1)
    rpm_noise+=.0112*wobble(n,r,9.1)*c.skid
    mechanical=road_rpm*(1.+rpm_noise)
    power,pulse=combustion(mechanical,load,six,cut,r)
    fundamental=mechanical/(20 if six else 30)
    # Combustion orders at the common collector, including the unequal
    # contributions of the twin scrolls. A wavelength crossing an intake
    # resonance has a vowel-like formant even when engine speed is changing.
    ph=r.uniform(0,1)
    inlet=np.zeros(n); note=np.zeros(n)
    # Upper bands radiate from the bell end of the pipe.
    for h in range(1,13):
        f=fundamental*h
        a=(1,.56,.31,.231,.185,.177,.131,.089,.067,.063,.055,.041)[h-1]
        profile=.69+.51*np.exp(-((f-224)/91)**2)+.32*np.exp(-((f-661)/158)**2)
        profile+=.81*np.exp(-((f-1161)/272)**2)+.56*np.exp(-((f-2400)/476)**2)
        profile*=1.+(.032+.007*h)*wobble(n,r,17.+h)
        part=dsp.osc(f,phase=ph*h+.044*r.normal())
        pressure=1.+.23*(load-.5)*np.log(h)
        note+=part*a*profile*pressure
        box=(1.41*np.exp(-((f-507)/180)**2)+.955*np.exp(-((f-870)/263)**2)+.41)
        inlet+=dsp.osc(f,phase=ph*h+.26+.17*r.normal())*box*a*pressure
    for order,weight in ([(.333,.195),(.5,.348),(.667,.156),(1.5,.221),(1.333,.144),(2.5,.135)]
                         if six else [(.25,.143),(.5,.375),(.75,.164),(1.5,.284),(2.5,.145),(3.5,.086)]):
        phase=r.random()
        note+=dsp.osc(fundamental*order,phase=phase)*weight*(1.32-.5*load+.21*wobble(n,r,13))
    # The fast irregular pressure component follows valve events, so the
    # manifold texture doesn't sound like a constant layer of broadband air.
    raw=r.standard_normal(n)
    excitation=ss.lfilter([.093],[1,-.932],pulse)
    gas=raw*(.06*np.abs(power)+excitation)
    gas=bandshape(band(gas,330,4800),[(591,5.7,3.4),(1110,5.2,2.04),(2450,1.8,2.54)])
    gas=unit(gas)*(.108+.081*load)
    note=unit(hp(note,49))
    inlet=unit(hp(inlet,88))
    stack=power*(.446 if six else .54)+note*.95+gas
    intake=inlet*.78+power*.46+gas*.83
    # Spin of the compressor and helical gears. Audibility depends on air
    # flow and on which side of the car the lens is mounted.
    boost=glide(c.boost,.087)
    turbo=dsp.osc(1328+boost*2240+rpm*.046+wobble(n,r,28)*15,phase=.29)*boost**2*.027
    gear=dsp.osc((mechanical/60)*(15.1 if six else 17.4),phase=.096)
    rev=np.clip((rpm-1540.)/4900,0,1)
    gear*=.029*rev*(1.-.65*load)*(1.-shift)
    stack=unit(band(np.tanh(stack*.728),45,6540))
    intake=unit(lp(np.tanh(intake*.845),6400))
    v=np.clip((c.front+1.)*.5,0,1.)
    y=stack*(1.-.74*v)+intake*(.125+.68*v)
    y=unit(y)+turbo+gear
    # Sharpness tracks cylinder pressure, not film position.
    speedColor=3820.+2600*load+950*rev-2130*np.clip((2250-rpm)/1230,0,1)
    y=dsp.svf(y,speedColor,.735,'low')
    y=bandshape(hp(y,68),[(91,-3.51,1.29),(188,1.66,1.26),(697,-1.43,1.12),(1590,1.91,1.18),(3300,1.37,1.1)])
    up=glide(np.maximum(0,c.shift),.024)
    loud=(.55+.40*load+.155*rev)*(1.-.61*up-.19*cut)
    loud*=1.-.44*np.clip((2260-rpm)/1450,0,1)
    loud*=1.+.071*wobble(n,r,7.5)+.05*wobble(n,r,17)+.049*wobble(n,r,69)
    return y*loud

def rubber(c,seed):
    # Two independently excited contact patches. The stick/slip frequency
    # depends on normal load and velocity at the rear axle, not crank speed.
    n=len(c.rpm)
    if np.max(c.skid)<.025:return np.zeros(n)
    r=dsp.rng(seed)
    slip=np.abs(c.slip);side=np.abs(np.sin(slip)*c.speed)
    velocity=np.sqrt(side**2+(.42*c.spin)**2)
    level=np.clip(.79*c.skid+.21*np.clip((velocity-1.1)/8.,0.,1.),0.,1.)
    pressure=glide(level,.057)
    loaded=glide(np.clip(velocity/10.,0.,1.),.091)
    y=np.zeros(n)
    for i,(f0,strength) in enumerate([(1126,.9),(891,.77),(1286,.56),(771,.39)]):
        drag=gaussian_filter1d(velocity[::400],3,mode='nearest')
        slope=np.interp(np.arange(n)/400,np.arange(len(drag)),np.gradient(drag)*120)
        base=(f0-107*loaded+68.*np.tanh(slope/12)-.49*c.speed)
        variation=36*wobble(n,r,2.34)+12*wobble(n,r,5.9)+9.4*wobble(n,r,22)+9.8*wobble(n,r,132)
        f=(base+variation)*np.sqrt(c.pitch)
        g=np.clip(.63+.163*wobble(n,r,3.04)+.061*wobble(n,r,17)+.076*wobble(n,r,70),.04,1)
        x=dsp.svf(r.standard_normal(n),f,16.8+18*g,'bandn')
        x+=.51*dsp.svf(r.standard_normal(n),f*2.011,15,'bandn')
        inst=f+26*wobble(n,r,189)
        z=dsp.osc(inst,phase=r.random())+.268*dsp.osc(inst*2.011,phase=r.random())
        voice=z*g*.743+.484*unit(x,.092)+.078*unit(band(r.standard_normal(n),1390,5110))
        y+=strength*voice*g
    y=np.tanh(y*.87)
    y=hp(lp(y,4750),450)
    y=tone(y,2600,-.85)
    return y*pressure**1.42*(.97+.54*loaded)

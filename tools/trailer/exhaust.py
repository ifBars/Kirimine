"""Propagation from the unequal-length exhaust runners to the camera."""
from powertrain import *

def tube(x,t,meters,rate,loss=-.54,rolloff=5350):
    # Two reflections at the collector and end. A changing acoustic velocity
    # makes a standing resonance move as the exhaust temperature rises.
    k=meters/rate
    body=lp(x,rolloff)
    y=x+loss*np.interp(t-k,t,body,left=0)
    z=lp(body,rolloff*.61)
    y+=loss**2*np.interp(t-k*2,t,z,left=0)
    y+=loss**3*np.interp(t-k*3,t,z,left=0)
    return y

def collectors(c,seed):
    r=dsp.rng(seed);n=len(c.rpm)
    t=dsp.t_of(n)
    six=c.six
    rev=glide(c.rpm,.029)
    load=glide(.87*c.throttle+.13*c.boost,.023)
    full=np.clip((rev-1180)/5540,0,1)
    free=np.clip((rev-3030)/3370,0,1)
    skid=glide(c.skid,.039)
    jitter=.0028*wobble(n,r,8.1)+.00222*wobble(n,r,67)
    jitter+=.015*(1.-full)**2*wobble(n,r,5.8)+.013*skid*wobble(n,r,3.1)
    jitter+=.006*skid*wobble(n,r,17)
    crank=rev*c.pitch*(1.+jitter)
    nCyl=6 if six else 4
    # Unequal primary and secondary tubes. The order on the long straight
    # six alternates the fore and aft scrolls. Arrival times are not even.
    nturns=np.cumsum(crank)*(nCyl/(120*SR))
    fires=np.arange(1,nturns[-1]-1,dtype=int)
    time=np.interp(fires,nturns,t)
    asc=np.round(time*SR).astype(int)
    order=fires%nCyl
    heat=glide(.16+load*.6+full*.205,.087)
    v=435+135*heat
    vel=v[asc]
    a=np.array([.419,.487,.443,.496,.443,.511] if six else [.533,.379,.385,.54])[order]
    phase=order%2
    energy=((np.array([1.05,.8,.98,.91,1.08,.986] if six else [1.1,.946,1.04,.9])[order]))
    energy*=1.+r.normal(0,1,len(order))*(.154+.122*(1-load[asc])+.17*(1-full[asc]))
    energy*=1.-.81*abs(c.shift[asc])*r.uniform(.51,1.,len(fires))
    delay=a/vel
    arrivals=time+delay+r.normal(0,1,len(fires))*(.000048+.00012*(1.-full[asc])**3)
    z0,z1,burn=[np.zeros(n) for i in range(3)]
    def fire(dst,ts,amp):
        active=(ts>=0)&(ts<t[-1]-.00005)
        j=ts[active]*SR
        weight=amp[active];idx=j.astype(int)
        f=j-idx
        np.add.at(dst,idx,weight*(1-f))
        np.add.at(dst,idx+1,weight*f)
    for i,g in enumerate([z0,z1]):
        for k,fac in enumerate([1,-.51,.201,-.081]):
            fire(g,arrivals+delay*2*k,energy*fac*(phase==i))
    fire(burn,time,energy)
    # Valve opening and reflected low pressure wave. Turbulence is at its
    # peak during blowdown and when the turbine unloads after a shift.
    x=dsp.t_of(590)
    z=(1.-np.exp(-x/.000061))*np.exp(-x/.000772)
    z-=.55*np.interp(x-.000773,x,z,left=0)
    z-=.26*np.interp(x-.00223,x,z,left=0)
    p=hp(z,83)
    airspeed=v-56.
    def press(x,l):
        out=ss.oaconvolve(x,p)[:n]
        out=tube(out,t,l,v,-.617,4400)
        out=np.interp(t-.5*l/v,t,out,left=0)
        return out
    aft=press(z1,.86 if six else .64)
    fore=press(z0,.41 if six else .56)
    manifold=fore+aft
    # Split-runner exhaust and mismatched harmonics. At high RPM, time
    # displacement between adjacent banks causes the half-order to move.
    pipe=tube(manifold,t,1.552,airspeed,.405,2790)
    pipe=tube(pipe,t,.494,airspeed,-.412)
    pipe=tube(pipe,t,5.711 if six else 4.915,airspeed-28,.26,1500)
    pipe=hp(unit(pipe),68)
    air=unit(band(r.standard_normal(n),250,5120))
    jet=(np.abs(pipe)+np.abs(unit(manifold))*.4+.08)
    noise=air*jet*(.156+.076*load)
    pipe=bandshape(pipe,[(189,2.1,1.62),(303,-.98,2.9),(640,1.8,2.79),(876,2.34,3.45),(1920,2.54,2.19)])
    line=unit(lp(np.tanh((pipe+noise)*(.54+.58*load)),6800))
    rate=crank*(nCyl/120)
    # Induction beat. Each pair of throttle bodies feeds a common plenum.
    organ=np.zeros(n)
    # Keep multiplicative flutter separate from FM.
    for h,amp in [(1,1),(.5,.367 if six else .249),(1.5,.19),(2,.388),(2.5,.08),(3,.326),(4,.209),(5,.128),(6,.094),(7,.09),(8,.051)]:
        f=rate*h
        a=.8+.27*np.exp(-((f-170)/101)**2)+.27*np.exp(-((f-835)/167)**2)
        if h==.5:a*=.8+.9*free
        if h>1:a*=.89+.295*load+.091*wobble(n,r,9.36)
        z=dsp.osc(f,phase=.743*h+.105*r.normal())
        organ+=z*a*amp
    organ=unit(hp(organ,53))
    induction=ss.oaconvolve(burn,p)[:n]
    induction=tube(induction,t,.763,v*.716,-.72)
    induction=tube(induction,t,1.546,v*.67,.33)
    induction=unit(tone(tone(hp(induction,126),697,3.81,2.41),1198,4.4,2.7))
    intake=unit(np.tanh((induction+.24*air*(np.abs(induction)+.12))*.845))
    axle=np.clip(.5+.5*c.front,0.,1.)
    y=line*(1.12-.405*axle)+organ*.174+intake*(.145+.553*axle)+unit(manifold)*.339
    y=unit(hp(y,74))
    y=bandshape(y,[(93,-2.65,1.5),(174,1.4,1.5),(344,-1,2.13),(625,-1.2,.78),(1274,1.18,1.32),(2950,2.6,.95)])
    y=dsp.svf(y,1890+2380*full+2260*load,.74,'low')
    gr=glide(abs(c.shift),.026)
    thrust=(.53+.334*load+.185*free)*(1.-.57*gr)
    thrust*=1.-.42*np.clip((2100.-rev)/1250,0,1)
    thrust*=1.+.047*wobble(n,r,7.7)+.036*wobble(n,r,47)+skid*.011*wobble(n,r,13)
    return y*thrust

def resonator(dry,pipe,c):
    # Suppress the drone when an engine order sits right on a resonance.
    # Follow the *heard* firing rate, including the camera's closing speed.
    f=np.maximum(32,glide(c.rpm,.022)*c.pitch/(20 if c.six else 30))
    low=dsp.svf(dry,f,4.1,'bandn')
    frac=hold(low,.084)/np.maximum(.013,hold(dry,.084))
    focus=smooth(np.clip((frac-.527)/.392,0,1)**1.46,.046)*np.clip((f-95)/50,0,1)
    y=dry-low*focus*.812
    # Keep the shorter pulses of the two real-time exhaust paths present
    # when the dominant tone in the tailpipe is being attenuated.
    port=band(dry-low*.75,410,3100)+.21*band(pipe,341,3680)
    y+=np.tanh(port*3.)*focus*(.487+.169*c.throttle)
    return y*(1.+focus*.137)

def engine(c,seed):
    # The mechanically transmitted sound and the two tailpipe outlets are
    # spatially separate. Their difference in arrival time moves continuously
    # as the car passes a fixed camera and during the tracking shots.
    block=race_engine(c,seed)
    pipe=collectors(c,seed)
    r=dsp.rng(seed+211)
    n=len(c.rpm)
    high=np.clip((c.rpm-3200.)/2300.,0,1)
    d=.0021+.0041*(1.-c.front)-.00032*wobble(n,r,6.5)
    tail=np.interp(c.t-d,c.t,pipe,left=0)
    near=c.inside
    # Cabins transmit much more through their structure than through open
    # air. Narrow the passband slightly around the primaries under load.
    dry=block*(.709+.084*c.front)+tail*(.449+.278*high-.12*c.front)
    dry+=.203*lp(pipe,275)
    dry=bandshape(dry,[(715,-1.83,2.5),(405,-.99,.91),(187,1.31,1.6),(2250,-1.25,.8)])
    # A close stationary camera behind the car picks up the muffler and
    # floor pan. Keep that perspective for a parked shot even if the
    # driver starts rolling in its final frames.
    if np.median(c.speed)<.2:
        dry=tone(dry,110,3.4,1.11)+.106*lp(pipe,375)
    else:
        dry=resonator(dry,pipe,c)
    dry+=.046*unit(band(dry,2120,5700))*(.7+c.throttle)*high
    cabin=bandshape(dry,[(137,2.45,1.52),(723,-2.94,1.51),(2580,-2.84,1.69)])
    return hp(dry*(1.-near)+cabin*near,59)

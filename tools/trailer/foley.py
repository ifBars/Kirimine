"""Perspective and sync for ONE MORE. Requires the frame-checked telemetry.
Atmosphere here is made by the scene: tyre contact, drops on metal and glass,
the tunnel, and the wake of a passing car. No library recordings."""
import sys
from types import SimpleNamespace
from powertrain import *
from exhaust import engine as engine_signal
from contact import transmission, pavement, effects

HZ=120
HANDLE=72
DATA=json.loads((MIX/'telemetry.json').read_text())
SHOTS={q['id']:q for q in EDIT}
# The editor switches cameras during these takes. The engine, turbo, tread and
# clutch keep their phase. Only the listener's surroundings and location change.
RUNS={'release':['release','grid'],
      'gallery':['gallery','bands','brake','flick','commit','opposite','hold','skim','arc','exit'],
      'gain':['gain','beside','limiter','win','runout']}
JOINED={s for run in RUNS.values() for s in run[1:]}

# Relative production sound trims, in dB. Attenuation and microphone direction
# are computed independently from geometry for each car.
TRIM={'defeat':2.4,'needle':.6,'cutback':-1.3,'spray':.37,'noise':3.85,'ember':-4.45,
      'release':1.57,'grid':.4,'redline':.94,'whistle':3.86,'valley':2.7,
      'glove':1.4,'spear':.85,'lids':-.1,'fog':-1.5,'precipitation':.67,
      'wipers':-.18,'ruby':-.82,'gallery':1.6,'bands':.1,'brake':.42,'flick':-.9,
      'commit':.63,'opposite':-1.7,'hold':-2.21,'skim':-2.13,'arc':.98,'exit':.17,'chase':-1.25,
      'gain':-1.95,'beside':.53,'limiter':-.53,'win':2.43,'runout':-3.4,'idle':-4.1,'again':5.27}

def controls(seq,which):
    values={}
    for j,name in enumerate(seq):
        q=SHOTS[name]; data=DATA[name]
        a=data['cars'][which]
        six=a['six']
        raw={k:np.array(v) for k,v in a.items() if k!='six'}
        dist=raw['dist']
        src=np.asarray(data['source'])
        length=len(src)
        assert length==q['n']*5+2*HANDLE+1
        def span(k):
            start=0 if not j else HANDLE
            end=length if j+1==len(seq) else length-HANDLE-1
            return k[start:end]
        if j and abs(last-src[HANDLE])>1e-6:raise ValueError('Broken race clock '+name)
        last=src[-1-HANDLE]
        fixed=q.get('space')=='fixed'
        interior=q.get('view')=='driver'
        # Interpolate microphone transit at the *retimed* velocity. A lens
        # cut cannot impart 300 m/s to the source, so differentiate first.
        closing=gaussian_filter1d(np.gradient(dist)*HZ,1.7,mode='nearest')
        rate=gaussian_filter1d(np.gradient(src)*HZ,2.5,mode='nearest')
        raw['pitch']=(.75+.25*rate)*343./(343.+np.clip(closing,-60.,60.))
        raw['closing']=closing
        raw['fixed']=np.full(length,float(fixed))
        raw['delay']=np.minimum(.123,dist/343.)
        raw['wet']=np.full(length,1. if q.get('sky')=='rain' else .19 if q.get('sky')=='shower' else .015)
        raw['inside']=np.full(length,float(interior))
        raw['gallery']=np.interp(raw['road'],[2050,2059,2104,2116],[0,1,1,0])
        if name=='runout':
            # The finish tunnel begins 42 m beyond the beam. Its return
            # starts at the mouth and fills in as each car goes inside.
            raw['gallery']=np.interp(raw['road'],[2913,2917,2928],[0,.39,1])
        if interior and not which:
            raw['pan']=np.zeros(length)
            raw['front']=np.full(length,.25)
        if name in ('redline','spear','lids') and not which:raw['front']*=.86
        delta=TRIM[name]
        if which:delta+=(-.61 if fixed else -9.7 if interior else -6.2 if name in ('hold','brake','glove') else -3.25)
        # Distance rolloff of close and roadside rigs. Include the larger
        # solid angle of a pair of cars passing directly under the bridge.
        if fixed:
            focus=6.9 if name in ('defeat','win','whistle','noise') else 4.17
            spatial=20*np.log10(np.clip(focus/np.hypot(dist,1.92),.071,1.21))
            if name in ('valley','arc'):spatial=5.+.73*spatial
        elif interior and not which:spatial=np.zeros(length)
        else:spatial=15.*np.log10(6.9/np.hypot(dist,3.21))
        raw['gain']=delta+np.minimum(2.33,spatial)
        for k,v in raw.items():values.setdefault(k,[]).append(span(v))
    # Leave handles for natural J / L cuts, arrival time and reflections.
    low={k:np.concatenate(items) for k,items in values.items()}
    ticks=np.arange(len(low['rpm']))/HZ
    t=np.arange(round(ticks[-1]*SR))/SR
    listener={'pan','front','dist','delay','pitch','closing','fixed','inside','gain','wet'}
    arr={}
    for k,v in low.items():
        if k in listener:
            v=gaussian_filter1d(v,2.45 if k!='pitch' else 3.62,mode='nearest')
        arr[k]=np.interp(t,ticks,v)
    # Retard source controls independently of the picture clock. Pitch
    # includes the Doppler factor, so do not resample the rendered audio.
    delay=arr['delay']
    for k in ('rpm','shift','throttle','limiter','spin','brake','gear','boost','skid','speed','slip'):
        arr[k]=np.interp(t-delay,t,arr[k])
    return SimpleNamespace(**arr,six=six,t=t-HANDLE/HZ)

def direct(src,pan):
    return np.stack([src*np.sqrt(1.-pan),src*np.sqrt(1.+pan)],axis=1)

def unobstructed(src,c):
    # Early, oblique reflections from the asphalt and hillside. Reduce highs
    # through the firewall and over the long path of an aerial lens.
    cutoff=np.clip(10500.-c.dist*181.-c.inside*7470.,1750,9850)
    x=dsp.svf(src,cutoff,.71,'low')
    pan=np.clip(c.pan*(.67+.16*c.fixed),-.88,.88)
    close=np.sqrt(np.maximum(.03,1.-pan*pan))
    point=direct(x,pan)
    base=c.t
    delay=.00036+.0021/(1.+c.dist*.3)+.00017*c.pan
    ground=np.interp(base-delay,base,lp(x,3400),left=0)
    point+=direct(ground*.213,pan*.91)
    w=lp(x,2980)
    for j in range(2):
        lag=(.0128 if j else .0086)+(.0071 if j else -.0048)*pan+.003*close
        bounce=np.interp(base-lag,base,w,left=0)
        point[:,j]+=bounce*(.117+.121*c.gallery)*(.7+.45*close)
    return point

def cut_envelope(t,start,stop,key):
    # Time the graphic flashes by the first rev, then let each source ring
    # into black for a fraction of a second. Do not gate the tails of rooms.
    lead,tail=.067,.129
    if key in ('defeat','needle','cutback','noise'):lead,tail=.026,.147
    if key=='spray':lead,tail=.237,.147
    if key=='release':lead=.323
    if key=='ember':lead,tail=.211,.32
    if key=='idle':lead,tail=.514,.059
    if key=='gain':tail=.366
    if key=='again':lead,tail=.041,.31
    fadein=np.clip((t-start+lead)/lead,0,1)
    fadeout=np.clip((stop+tail-t)/tail,0,1)
    return np.sin(fadein*np.pi/2)**2*np.sin(fadeout*np.pi/2)**2

def scene(key):
    seq=RUNS.get(key,[key])
    length=sum(SHOTS[k]['n'] for k in seq)/24
    atFrame=SHOTS[key]['at']
    for j in range(len(DATA[key]['cars'])):
        c=controls(seq,j)
        seed=311+atFrame*19+j
        if not j:
            body=np.zeros((len(c.t),2))
            road=np.zeros_like(body)
            texture=np.zeros_like(body)
        motor=engine_signal(c,seed)
        scrub=rubber(c,seed+17)
        pressure=gain(c.gain-18.91)*(.729 if j and key not in ("defeat","whistle","noise","gain") else 1.)
        gate=cut_envelope(c.t,0,length,key)
        direct_gain=gate*pressure
        engine=motor*direct_gain
        tires=scrub*direct_gain*(1.-.45*c.inside)*(1.76 if key=="cutback" else 1.19)
        # The third flash is just above road level in the two streams of
        # water behind the accelerating car. Listen through the tyre spray.
        close_wet=key=='spray' and not j
        rolling=pavement(c,seed+5)*(2.37 if close_wet else 1.)
        shifts=transmission(c,seed+41)*(1.47 if close_wet or key=='needle' else 1.)
        texture+=unobstructed((rolling+shifts)*direct_gain*1.16,c)
        body+=unobstructed(engine,c)
        road+=unobstructed(tires,c)
        if np.max(c.gallery)>.07:
            # Wall reflections keep decaying when the camera clears the exit.
            near=room(engine*c.gallery,1.44 if key=='gain' else .908,.017,seed+8,3970,96)[:len(c.t)]
            body+=near*.51
    return (atFrame/24-HANDLE/HZ),body,road,texture

def flyby():
    # Print the game's own procedural motor through the final roadside mic.
    # Use its lower exhaust note for the arrival, preserve the film motor's
    # high revs, Doppler shift and moving contact patch on the pass.
    q=SHOTS['again']
    folder=WORK/'sound'/'again'
    take=json.loads((folder/'shot.json').read_text())
    assert take['rate']==SR and take['channels']==2 and take['settings']==q
    pcm=np.fromfile(folder/'car.f32',dtype='<f4').reshape(-1,2)
    pre,post=.041,.31
    pad=at(take['pad'])
    length=at(q['n']/24)
    x=pcm[pad-at(pre):pad+length+at(post)].astype(np.float64)
    x=tone(tone(tone(hp(x,35),154,1.85,.95),517,-1.75,1.54),3070,-1.25,.71)
    x=tone(x,5970,1.15,.75)
    x=.61*x+.39*np.tanh(3.3*(x+x**3*2.5))/2.75
    x=comp(x,-19,1.78,.043)
    x*=gain(-16.81)/rms(x[at(pre):at(pre)+length])
    t=dsp.t_of(len(x))-pre
    env=.48+.66/np.sqrt(1.+((t-.52)*5.9)**2)
    return fade(x*env[:,None],pre*1.65,post*1.6),q['at']/24-pre

def foley():
    motors=empty(); tires=empty(); surface=empty()
    only=set(sys.argv[1:])
    for key in DATA:
        if key in JOINED or (only and key not in only):continue
        t,body,road,texture=scene(key)
        if key=='again':
            dry,start=flyby()
            body=.243*body+.147*hp(body,560)
            road*=.69
            texture*=.84
            place(motors,dry,start)
            place(motors,room(dry,2.74,.055,628,5110,112),start,-12.3)
        place(motors,body,t)
        place(tires,road,t)
        place(surface,texture,t)
        print('pass',key,round(t+.6,2),round(float(db(peak(body))),1),round(float(db(peak(road))),1),flush=True)
    mechanism=effects(DATA)
    surface+=mechanism
    full=motors+tires+surface
    # Distant delayed energy is shared across cuts. The road is bounded by a
    # close retaining wall on one side, with a longer forest return opposite.
    reflections=room(full,1.17,.037,371,3990,141)[:LEN]*.215
    reflections+=echo(lp(full,2860),.054)[:,::-1]*.111
    reflections+=room(full,2.94,.128,175,3000,196)[:LEN]*.083
    prefix='scratch-' if only else ''
    print_bus(prefix+'mechanism',mechanism)
    print_bus(prefix+'surface',surface)
    print_bus(prefix+'motors',motors)
    print_bus(prefix+'tires',tires)
    print_bus(prefix+'return',reflections)
    print_bus(prefix+'cars',full+reflections)
if __name__=='__main__':foley()

"""ONE MORE. Original 120 BPM score, voiced in Earshot Forge at 48 kHz.
A short ascending semitone and a falling fifth follow the timer through
muted struck steel, low strings, overdriven bass and the last exposed note.
All instruments begin as resonators, oscillators or generated air.
"""
from studio import *
from functools import lru_cache

def hz(m):return 440*2**((m-69)/12)
def panned(y,a):
    return np.stack([y*np.sqrt(1-a),y*np.sqrt(1+a)],axis=1)
def tuned_air(s,r,f):return dsp.svf(dsp.noise(s,r),f,7,'bandn')

@lru_cache(None)
def struck(note,seed=1,metal=False):
    # Four wound strings share a very short lacquered soundboard response.
    r=dsp.rng(seed);s=2.68;t=time(s);f=hz(note)
    x=np.zeros_like(t);pluck=r.uniform(.16,.22)
    for i in range(1,min(31,int(11200/f))):
        f0=f*i*np.sqrt(1+.000071*i*i)
        amp=np.sin(i*np.pi*pluck)/(i**1.14)
        life=(1.21 if metal else .725)/(1+.16*i)
        motion=f0*(1+.0049*np.exp(-t*18)+.00096*np.sin(t*21.2))
        x+=dsp.osc(motion,phase=.04)*amp*np.exp(-t/life)
    x+=norm(band(dsp.noise(s,r),400,9100)*np.exp(-t*216),-12)
    x=tone(tone(tone(hp(x,93),306,3.7,3),813,1.7,3.1),2200,-2)
    if metal:x+=bell(seed+43,f,1.21)[:len(x)]*.656
    return norm(envelope(x,.0017,.18))

@lru_cache(None)
def brake_drum(f=69,seed=1,hard=False):
    # The lower drum has head and shell modes with different pitch recovery.
    r=dsp.rng(seed);s=1.81;t=time(s)
    x=np.zeros_like(t)
    for i,(ratio,weight,life) in enumerate([(1,1,.272),(1.49,.48,.153),(2.107,.475,.188),(2.31,.31,.137),(2.653,.16,.108),(2.884,.18,.093),(3.621,.18,.07),(5.206,.168,.041),(6.43,.119,.062),(10.75,.154,.024)]):
        q=f*ratio*(1+r.uniform(-.011,.011))
        dynamic=q*(1+.285*np.exp(-t/.035)+.74*np.exp(-t/.0037))
        x+=dsp.osc(dynamic,phase=r.uniform(-.09,.25))*weight*np.exp(-t/life)
    x=norm(x)
    shell=dsp.modal_cloud(151,7600,32,.146,.018,s,r,tilt=-.99)
    thud=norm(shell)*.39+norm(band(dsp.noise(s,r),390,8200)*np.exp(-t*123))*.51
    if hard:thud+=.65*norm(band(dsp.noise(s,r),1450,12000)*np.exp(-t*37))
    x+=thud
    x=norm(hp(lp(np.tanh(2.21*x),10200),32))
    return envelope(x,.000184,.19)

def strings(notes,span,seed,bright,accent=0):
    # Small, individually drifting sections. Arcs in brightness follow the
    # direction of each bow change instead of modulating every note in step.
    r=dsp.rng(seed)
    span+=.28
    t=time(span)
    x=np.zeros((len(t),2))
    for j,n in enumerate(notes):
        f=hz(n)
        for k in range(4):
            drift=dsp.wander(span,r,3.72+r.uniform(-.6,.55))
            vib=np.sin(2*np.pi*r.uniform(4.63,5.5)*t+r.uniform(0,6))
            ratio=2**((r.normal(0,5.75)+2.58*drift+4.19*vib+11*np.exp(-t/.18))/1200)
            source=dsp.osc(f*ratio,'saw',phase=r.random())
            source+=.33*dsp.osc(1.0011*f*ratio,'tri',phase=r.random())
            source*=1.+.11*drift+.074*np.cos(t*7+r.random()*6)
            x+=panned(source,[-.81,.72,-.413,.255][k]*(-1 if j%2==1 else 1))*min(1,(170/f)**.34)
    out=[]
    for y in x.T:
        y=tone(tone(tone(y,255,1.82,2.2),548,2.3,2.69),1370,-2.2,1.27)
        y=tone(hp(y,86),2450,2.92,2.09)
        cutoff=bright*(.48+.39*np.sin(np.pi*t/span)+.3*t/span+.3*np.exp(-t*6))
        y=dsp.svf(y,cutoff,.68,'low')
        bow=air(span,r.integers(4000),1810,4,4,.33,15)
        y+=avg(bow,db(rms(y))-28)
        out.append(y)
    y=np.stack(out,axis=1)
    bow=shape(t,(0,.5),(span*.37,.805),(span-.41,1),(span,.53))
    if accent:bow*=1+accent*np.sin(t*4*np.pi-.7)
    y=fade(y*bow[:,None],min(.5,.177*span),.326)
    return avg(y,-20)
def horn(note,span,seed):
    r=dsp.rng(seed);t=time(span)
    x=np.zeros((len(t),2))
    for j in range(9):
        f=hz(note)*[1,2,1,1,2,1.5,2,1.5,1][j]
        detune=dsp.wander(span,r,4.1)
        f=f*(1+r.uniform(-.006,.006)+.0033*detune-.035*np.exp(-t/.074))
        v=dsp.osc(f,'saw',phase=r.random())
        v+=dsp.osc(f*1.9998,'sine',phase=r.random())*.28
        cutoff=(2710-940*t/span)*(.26+.7*np.exp(-t*.74)+.07*detune)
        v=dsp.svf(v,cutoff,.8,'low')
        v+=.028*tuned_air(span,r,np.clip(f*5,200,900))
        x+=panned(v,r.uniform(-.71,.71))
    x=tone(tone(tone(x,722,2.64,1.4),283,2.3,1.6),1690,-4.9,.9)
    y=hp(np.tanh(x*.92),63)
    return avg(fade(lp(y,3020),.074,.33),-20)
@lru_cache(None)
def reese(note,seed,span):
    r=dsp.rng(seed);f=hz(note);t=time(span)
    g=dsp.wander(span,r,4.8)
    pre=f*(1+.007*g+.084*np.exp(-t/.012))
    x=.7*dsp.osc(pre*1.003,'saw',phase=r.random())+.51*dsp.osc(pre*.977,'saw',phase=.24)
    x+=.47*dsp.osc(pre*2.01,'square',phase=.61)+.35*dsp.osc(pre*.506,'saw')
    x=hp(tone(np.tanh(x*3.3),420,4.5,2.7),63)
    cutoff=np.clip(370+915*np.exp(-t*9)+157*g,280,1900)
    x=dsp.svf(x,cutoff,1.08,'low')
    y=np.tanh(x*1.37+.28*dsp.osc(pre*.5))
    y=lp(tone(tone(y,91,2),890,-3,1.8),2800)
    x=norm(y)+.756*dsp.osc(pre*.5)
    return avg(fade(hp(x,27),.005,min(.095,span*.31)),-20)
def bow(notes,seed):
    """Small divisi section playing through the bar lines. Notes are joined
    with short finger slides. Pitch and pressure follow independent gestures."""
    r=dsp.rng(seed)
    s=notes[-1][0]+.42
    t=time(s)
    base=np.ones_like(t)*notes[0][1]
    strength=np.ones_like(t)*notes[0][2]
    for i in range(1,len(notes)):
        st,n,a=notes[i]
        z=np.clip((t-st+.078)/.107,0,1)
        base+=(n-notes[i-1][1])*z*z*(3.-2.*z)
        v=np.clip((t-st+.129)/.229,0,1)
        strength+=(a-notes[i-1][2])*v*v*(3.-2.*v)
    sound=np.zeros((len(t),2))
    for j,pan in enumerate([-.78,.79,-.41,.35,-.91,.59]):
        vibrato=np.sin(2*np.pi*t*r.uniform(4.75,5.94)+dsp.wander(s,r,3.9)*.98+r.uniform(0,6.28))
        pitch=(base+(.123+strength*.096)*vibrato+.033*dsp.wander(s,r,7.6)+r.normal(0,.081))
        if j in (4,5):pitch-=12
        freq=hz(pitch)
        phase=r.uniform(0,1)
        y=np.zeros_like(t)
        for harmonic,weight in enumerate([.875,.55,.195,.26,.2,.152,.079,.1,.11,.06,.057,.052,.03],1):
            y+=dsp.osc(freq*harmonic,phase=(phase*harmonic+r.uniform(-.15,.15))%1)*weight
        y=dsp.svf(y,1340+strength*3100,.74,'low')
        y+=avg(band(dsp.noise(s,r),966,7450),-35)
        sound+=panned(y*(1.+dsp.wander(s,r,7.4)*.12),pan)
    sound=tone(tone(tone(sound,532,3,2.5),1019,-1.8,1.17),2375,2.5,1.6)
    return avg(fade(sound*strength[:,None],.168,.38),-20)

def distant(span,f,seed):
    r=dsp.rng(seed)
    t=time(span); x=np.zeros(len(t))
    # Head modes, shell, mallet and air column. Strike a few cm off centre.
    for k,(ratio,amp,sec) in enumerate([(1.,1,.398),(1.59,.52,.215),(2.13,.43,.192),(2.34,.37,.184),(2.89,.17,.154),(3.44,.19,.095),(3.79,.184,.128),(4.61,.108,.114),(5.38,.14,.111),(6.64,.124,.068),(7.86,.087,.06)]):
        fo=f*ratio*(1+r.uniform(-.016,.016))
        dyn=1.+(.203+.066*r.random())*np.exp(-t/.043)+.309*np.exp(-t/.0049)
        for j in [0,1]:
            x+=amp*dsp.osc(fo*dyn*(1.+j*r.uniform(.004,.015)),phase=r.uniform(-.03,.18))*np.exp(-t/sec)*.63
    membranes=dsp.modal_cloud(132,3250,56,.181,.013,span,r,tilt=-.7)
    high=band(dsp.noise(span,r),900,11250)*np.exp(-t*107)
    attack=band(dsp.noise(span,r),155,6200)*np.exp(-t*78)
    y=norm(x)+.43*norm(membranes)+.38*norm(attack)+.31*norm(high)
    y=hp(np.tanh(tone(y,217,-1.5,1.2)*1.89),36.5)
    return norm(envelope(y,.00023,.28))
def signature():
    # Isolate the title return so the long hall never leaks backwards into
    # the last line. A major third at the top of the final D changes the
    # colour of the motif we kept in minor throughout the race.
    body,keys,drums,sub=empty(),empty(),empty(),empty()
    # After the word and a one-second drive-by the melody gets to finish.
    # Low concert metal, two banks of bowed strings and a suspended fourth.
    for t,s,n,lev in [(58.476,1.61,[34,46,53,62,65,69,74],-3.5),
                      (59.94,1.07,[36,48,55,62,64,67,72],-4.8),
                      (60.92,2.68,[38,50,57,62,66,69,76],-5.9)]:
        place(body,strings(n,s,int(t*28),2910),t,lev)
        place(body,horn(n[0],s,int(t*31)),t,lev-1.1)
    for t,n,vol in [(58.5,74,-17.65),(59.265,77,-21),(59.976,79,-19.7),(60.99,81,-19.1),(61.73,76,-25),(62.485,74,-20)]:
        a=struck(n,4,True)
        place(keys,a,t,vol)
        place(keys,lp(a,2690),t+.495,vol-10,.52)
    place(body,bow([(0,81,.66),(.522,82,.71),(.98,81,.93),(1.53,79,.77),(2.03,76,.66),
                    (2.51,74,1.),(3.23,74,.81),(4.64,74,0)],271),58.467,-7.21)
    place(body,bow([(0,65,.82),(.68,69,.82),(1.44,67,1.),(2.55,67,.97),(3.06,66,.9),
                    (4.47,66,0)],502),58.5,-10)
    for t,n,amp in [(58.5,34,-2.7),(60,36,-5.3),(61,38,-5.7)]:
        place(sub,reese(n,4,.894),t,amp)
        place(sub,dsp.sub_drop(3.2,dsp.rng(at(t)),134,hz(n-12),.097,.669,.58,.13),t,amp-7.7)
    hit=brake_drum(59,135)
    place(drums,hit,58.497,-8.5)
    place(drums,room(hit,3.2,.021,885,3700,46),58.5,-13.1)
    for j in range(4):
        y=impact(j+15,88+11*j,.93)
        place(drums,y,58.49+.013*j,-15.1-j*.55,[-.23,.63,-.89,.34][j])
    # Lower mallet and its sympathetic second head hit just behind the steel.
    place(drums,distant(2.54,52,307),58.503,-12.4,.12)
    place(drums,distant(1.7,89,308),58.527,-17.52,-.5)
    place(sub,dsp.sub_drop(2.37,dsp.rng(at(57.5)),112,36.7,.103,.464,.45,.16),57.5,-14.7)
    drums=ring(drums,-10.5,1.08,91,6850,.023,24)
    keys=ring(keys,-4.75,3.15,147,5290,.031,84)
    body=ring(body,-9.12,2.41,125,3990,.029,9)
    y=drums*.78+body*.84+keys*.91+sub*.83
    t=dsp.t_of(len(y))
    rides=shape(t,(0,-1),(58.45,-1.1),(58.51,.06),(59.98,-.64),
                (61.11,-1.29),(62.22,-2.2),(63.5,-6.1),(64.52,-22),(64.94,-78))
    y=tone(tone(hp(y,27),358,-1.9),2400,-1.2)
    return comp(y,-17,1.92,.075)*gain(rides)[:,None]

@lru_cache(None)
def marcato(n,variant,short):
    """Six players hitting the string together, with a bowed attack, body
    resonances and different release times for each player."""
    r=dsp.rng(93+int(n)*15+variant)
    f=hz(n);s=.39 if short else .615;t=time(s)
    y=np.zeros((len(t),2))
    for j,pan in enumerate([-.82,.79,-.5,.38,.1,-.23]):
        v=2 if j in (3,5) else 1
        st=r.uniform(0,.011)
        t1=np.clip(t-st,0,s)
        phase=r.random()
        pitch=f*v*(1.+r.normal(0,.0037)+.00116*wobble_control(s,r,17)+.029*np.exp(-t1/.016))
        x=dsp.osc(pitch,'saw',phase=phase)+dsp.osc(pitch*2.003,'tri',phase=phase)*.325
        x+=.241*tuned_air(s,r,1920+r.integers(1500))*np.exp(-t1*20)
        g=(1-np.exp(-t1/r.uniform(.005,.021)))**1.4
        g*=np.exp(-t1/(.069 if short else .152)*r.uniform(.88,1.2))
        g*=np.exp(-np.maximum(0,t1-(.075 if short else .185))/.055)
        z=dsp.svf(x,870.+2570*np.exp(-t1/.054),.77,'low')
        y+=panned(g*z,pan)
    y=tone(tone(tone(y,262,2.44,2.4),516,2.18,2.7),1331,-2.6,1.2)
    return norm(fade(hp(y,86),.004,.07))

def wobble_control(s,r,rate):
    return dsp.wander(s,r,rate,octaves=2)

def felt(n,seed):
    # Three unison strings. The strike point rejects every ninth partial.
    r=dsp.rng(seed);s=4.75;t=time(s);f=hz(n)
    out=np.zeros((len(t),2))
    for j,pan in enumerate([.02,-.515,.51]):
        y=np.zeros(len(t));detune=r.uniform(-.00159,.00159)
        for i in range(1,min(13,int(8900/f))):
            freq=f*i*(1.+detune)*np.sqrt(1+.000108*i*i)
            scale=np.sin(i*np.pi*.113)/(i**1.34)
            decay=1.73/(1+i*.165)
            env=np.exp(-t/decay)*(.66+.34*np.exp(-t/.172))
            if i>4:env*=np.exp(-t/.57)
            y+=scale*env*np.sin((t*freq+.00099*freq*(1.-np.exp(-t/.045)))*2*np.pi)
        out+=panned(y,pan)
    out=hp(tone(tone(out,355,1.71),1950,-2.6),53)
    return norm(fade(lp(out,3950),.009,.631))

def undertow(body,keys,drums,sub):
    for i,(start,duration,notes,vol,color) in enumerate([
        (-1.57,5.48,[38,50,57,74],-14.5,802),
        (2.91,4.17,[38,50,57,63],-14.6,1009),
        (6.03,4.3,[38,45,50,57],-13.1,954),
        (9.15,5.12,[38,45,50,57,63],-11.1,1170),
        (12.22,2.145,[45,57,61,69],-10.3,1610),
        (34.82,2.79,[45,52,57,64,73],-8.6,2110),
        (36.55,2.52,[38,50,57,62],-13,1350)]):
        place(body,strings(notes,duration,842+i,color),start,vol)
    for j,(t,n,level) in enumerate([(.018,50,-21.52),(.044,74,-28.3),(3.124,63,-24.3),(6.118,57,-23.4),
                                      (9.268,50,-26.2),(10.74,38,-21.7),(13.05,45,-25.4),
                                      (35.543,57,-23.4)]):
        place(keys,felt(n,723+j),t,level)
    # The opening clock is a small treated rim and a distant head.
    for k in range(27):
        t=k*.5
        if not k%4:place(sub,lp(brake_drum(66,k),475),t,-21.6)
        if k%2==1 or k>17:
            tick=lp(struck(62+k%4,k%5,True),2450)[:at(.12)]
            tail=fade(tick*np.exp(-time(.12)*34),.001,.037)
            place(keys,tail,t,-30+(2 if k>15 else 0),-.43 if k%4==3 else .46)

def pulse(strings_track,drums):
    r=dsp.rng(941)
    # 3+3+2 eighth notes. On close cuts the celli divide the figure, while
    # the basses and large drums stay in half time.
    for start,root,steps,vol in [
        (14,38,8,-20),(16,34,8,-19.4),(18,38,8,-15.6),(20,38,6,-15.7),
        (21.5,36,8,-15.7),(23.5,34,8,-18.46),(25.5,36,10,-16),
        (28,38,8,-15.6),(30,34,8,-14.62),(32,36,8,-14),(34,33,8,-12.5),
        (36,38,8,-17.5),(38,38,10,-15.6),(42.5,34,6,-13.93),(44,36,8,-14.5),
        (46,38,8,-13.2),(48,34,6,-13.4),(49.5,36,5,-14.4)]:
        for k in range(steps):
            accent=k%8 in [0,3,6]
            t=start+k*.25+r.uniform(-.007,.006)
            if start<18 and not accent:continue
            n=root+[12,19,12,12,19,24,19,12][k%8]
            if root==33 and k%4==3:n=61
            place(strings_track,marcato(n,k%3,not accent),t-.008,vol-(0 if accent else 3.89))
            if accent:
                place(strings_track,marcato(root,k%3,False),t+.004,vol-.61)
            if 30<=start<=35 or 45<=start<49:
                place(strings_track,marcato(n+12,(k+1)%3,True),t+.113,vol-7.41,r.uniform(-.72,.63))
    # Give the drum players their own stream. Its starting position keeps
    # the original mallet timing and placement independent of the last bar.
    r=dsp.rng(941)
    r.bit_generator.advance(184)
    for j,t in enumerate([14,16.0,17.5,18,19,20.76,21.5,23.5,25.5,26.5,27.5,28,29.5,30,31,32,33,34,34.75,35.5,36,37.5,38,39,40,40.5,42.5,43.25,44,45.5,46,47,48,48.75,49.5,50.5]):
        emphasis=t in (14,18,21.5,25.5,30,34,36,38,40.5,42.5,46,48,49.5)
        level=(-10.6 if emphasis else -14.5)-(3.14 if t<18 or t==40.5 else 0.)
        place(drums,distant(1.6,[59,62,71][j%3],74+j),t,level,r.uniform(-.166,.166))
        place(drums,distant(1.44,[87,119,132,94][j%4],121+j),t+r.uniform(.013,.032),level-4.417,(-1)**j*.627)

def ascent(body):
    # The long bow peaks on the exit. Descend by step under the chase
    # shots and hand the last note over to the violas on the dashboard.
    line=[(0,69,.28),(.68,72,.51),(1.19,74,.91),(2.03,77,.57),(3.01,76,.79),
          (3.52,79,.91),(4,81,1.),(5.04,81,.74),(5.51,82,.67),(6.02,81,.79),
          (6.98,79,.73),(7.5,76,.94),(8.41,76,.79),(8.83,74,.57),(9,74,0)]
    place(body,bow(line,369),41.99,-10.2)

def home_straight(body,keys,sub):
    # Hold the D across the whole acceleration. The harmony changes under
    # it at 48 and 49.5. The ninth resolves as the camera moves overhead.
    # No new attack at the timing beam. Let the tail ring beyond the cut.
    place(body,bow([(0,62,.22),(.91,62,.51),(1.86,65,.8),(3.36,65,.74),
                    (3.52,64,.89),(4.47,64,1.),(4.89,62,.85),(5.66,62,.53),
                    (6.62,62,0)],480),45.961,-11.25)
    # Let the upper strings outlast the moving air as the brakes come on.
    place(body,bow([(0,77,.23),(.54,77,.34),(1.11,76,.51),(1.63,76,.58),
                    (2.41,74,.76),(3.35,74,.92),(3.88,74,.79),
                    (4.42,74,.43),(4.86,74,0)],612),48.237,-12.77)
    place(body,strings([50,57,62,69,74],3.93,653,1940),48.207,-11.29)
    place(body,strings([38,50,57,62,69],1.98,782,2220),50.555,-5.89)
    place(keys,felt(50,451),50.923,-17.66,-.04)
    place(keys,felt(69,452),50.947,-22.53,.2)
    # The bass sustains the last two beats, losing its upper harmonics
    # independently of the bowed parts and road sound.
    x=lp(reese(38,7,1.684),198)
    place(sub,fade(x,.191,.83),50.656,-6.23)
    # Carry the open fifth into the tunnel below the radio. Pass the A
    # up an octave over the matched tail lamps and leave the driver the
    # last word. Keep the pulse out until the one-second pass.
    place(body,strings([50,57,62,69],2.61,318,978),52.012,-10.63)
    place(body,bow([(0,69,.22),(.68,69,.61),(1.74,69,.38),
                    (2.48,69,0)],470),52.346,-15.33)
    place(body,bow([(0,81,.11),(1.27,81,.55),(1.97,81,0)],818),53.996,-18.43)
    place(keys,felt(50,455),54.395,-21.09,-.095)
    place(keys,felt(69,457),54.453,-26.3,.24)

def ring(x,wet,tail,lo,hi,pre,seed):
    return x+gain(wet)*room(x,tail,pre,seed,hi,lo)[:len(x)]
def score():
    drums=empty();kit=empty();sub=empty();body=empty();keys=empty();players=empty()
    r=dsp.rng(174)
    # Time leaking through the gaps. The notes first heard here return as
    # the melody outside the gallery and on the title.
    for t,n,vol in [(.06,74,-30),(3.174,75,-30.4),(6.161,69,-29),(9.339,62,-29.6),(10.74,38,-18),(11.75,50,-26),
                    (14,74,-19),(14.747,75,-23),(15.496,69,-23),(16,62,-18.4),(16.744,57,-24),
                    (23.5,74,-20.3),(24.217,75,-23.7),(24.935,69,-22),(25.489,62,-21),
                    (30.011,62,-21),(30.84,63,-25),(31.53,57,-24),(32.511,50,-23.5),
                    (36,74,-23),(36.748,75,-24.2),(37.505,69,-24),
                    (40.475,74,-17),(41.25,75,-21.5),(42,81,-21.7),(42.5,86,-18.3),
                    (43.496,84,-22),(44.04,81,-21),(44.501,77,-23),(45.,74,-21),(46.,69,-21.5),
                    (49.531,69,-24.41)]:
        seed=int(r.integers(1,5))
        a=struck(n,seed,n>61)
        place(keys,a,t,vol,r.uniform(-.34,.34))
        place(keys,lp(a,2890),t+.377,vol-9.8,r.choice([-.76,.76]))
        if n>61:place(keys,pitch(a,1.002),t+.754,vol-16.4,-.58)
    # D pedal and D Phrygian colour in the first half. Open sixth and major
    # third above the VI as the car finds the exit. Avoid voices in the sub.
    stringsChart=[
      
      (13.815,2.5,[50,57,65,69],1450,-7.4),(15.94,2.11,[46,53,62,69],2130,-6.4),
      (17.92,3.78,[50,57,65,69],820,-9.4),(21.56,1.89,[48,55,64,67],1390,-7.75),
      (23.34,2.28,[46,53,62,65],2260,-6.9),(25.49,2.54,[48,55,60,64],1820,-7.8),
      (27.88,2.22,[50,57,65,69],1540,-7.6),(29.96,2.19,[46,53,62,69],1780,-6.7),
      (31.94,1.99,[48,55,62,67],1670,-6.3),(33.85,1.59,[45,52,61,64],2250,-4.6),
      (36,2,[50,57,62],880,-12.7),(37.95,2.53,[38,57,62,65],1240,-8.9),
      (40.27,2.29,[46,53,62,69,74],2340,-4.2),(42.37,1.86,[46,53,62,65,77],2910,-4.85),
      (43.96,2.11,[48,55,64,67,76],3360,-4.9),(45.9,2.11,[50,57,65,69,74],2950,-5.6),
      (47.827,1.911,[46,53,62,65,74],2680,-5.4),
      (49.249,1.803,[48,55,62,64,67,76],2570,-5.9)]
    for i,(t,s,notes,bright,lev) in enumerate(stringsChart):
        place(body,strings(notes,s,268+i,bright,.115 if 17.9<t<35 else .05),t,lev)
    for t,n,s,vol in [(13.96,0,2.26,-9),(18,0,2.45,-8.4),(21.49,-2,1.985,-7.7),
        (25.98,0,2.38,-8),(30,-4,2.16,-8.1),(34,-5,1.722,-6.8),(38,0,1.957,-7.5),
        (42.486,-4,1.752,-5.51),(44,-2,1.788,-5.6),(46,0,2.09,-5.75),
        (48,-4,1.72,-5.73),(49.488,-2,1.56,-6.69),(50.884,0,1.654,-8.21)]:
        place(body,horn(38+n,s,int(t*29)),t,vol)
    # Syncopated full and half-time variations over one 120 BPM clock.
    for bar,(start,root,beats,offset) in enumerate([
      (14,38,[0],-6),(16,34,[0,1],-6),(18,38,[0,.74,1.5],-2),(20,38,[0,.5,.75,1.5,1.75],-2),
      (22,36,[0,.75,1.25],-3),(24,34,[0,.75,1.5],-3),(26,38,[0,.5,.75,1.25,1.75],-2),
      (28,38,[0,.375,.75,1,1.5,1.75],-2),(30,34,[0,.75,1.5],-3),
      (32,36,[0,.75,1,1.5,1.75],-2),(34,33,[0,.5,.75,1,1.25],-2),(36,38,[0,1.5],-7),
      (38,38,[0,.75,1,1.5,1.75],-2),(40,38,[0],-8),(42.5,34,[0,.5,1.25],-1),
      (44,36,[0,.375,.75,1.25,1.5],-1),(46,38,[0,.5,.75,1.25,1.5,1.75],-1),
      (48,34,[0,.5,.75,1.25],-1),(49.5,36,[0,.5,1],-2)]):
        for j,b in enumerate(beats):
            t=start+b
            d=.51 if len(beats)<=2 else .289 if b%1==0 else .212
            if t>=49.5:d=.426
            place(sub,reese(root,(bar+j)%6,d),t+.024,offset-2.7-(1 if j else 0))
            amp=-11.05+offset+(0 if not j else -2.58 if b%.5==0 else -5.15)
            k=(bar*2+j)%6
            place(drums,brake_drum([71,88,65,116][(bar+j)%4] if j else 68,k,j%2==1),t,amp,.05 if j==0 else r.uniform(-.44,.44))
            if not j or b==1:
                place(kit,dsp.sub_drop(.95,dsp.rng(30+bar),153,43,.032,.205,.275,.32),t,amp+1.24)
                place(drums,brake_drum(131,k,True),t+.014,amp-8.7,r.choice([-.66,.66]))
    r=dsp.rng(174)
    r.bit_generator.advance(133)
    for j,t in enumerate([18.999,20.995,22.998,25.5,26.499,27.51,28.5,29.49,31,33,34.5,35.237,37.5,39,40,42.997,44.5,45.5,46.5,47.5,48.49,49.5]):
        place(drums,brake_drum(117,j%7),t,-16.75+(1 if t>=42.5 else 0),r.uniform(-.36,.36))
        place(drums,brake_drum(167,j%4,True),t+.021,-20.4,r.uniform(-.68,.68))
    for t,v in [(2,-12.32),(4.875,-15.5),(7.75,-14),(10.75,-18),(14,-13.6),(18,-13.4),(23.5,-15.4),(30,-14),(34,-12.7),(36,-16.5),(38,-12.1),(40.5,-15),(42.5,-10.8),(46,-13.5)]:
        place(sub,dsp.sub_drop(2.37,dsp.rng(at(t)),112,36.7,.103,.464,.45,.16),t,v)
    ascent(body)
    undertow(body,keys,drums,sub)
    pulse(players,drums)
    home_straight(body,keys,sub)
    drums=ring(drums,-7.32,2.089,76,6970,.025,24)
    players=ring(players,-8.4,1.95,134,5930,.018,388)
    keys=ring(keys,-4.75,3.15,147,5290,.031,84)
    body=ring(body,-8.43,2.58,125,4210,.029,9)
    kit=ring(kit,-17.2,.695,500,6520,.023,13)
    y=drums*.84+kit*.73+body*.84+keys*.87+players*.928+sub*.75
    t=dsp.t_of(len(y))
    # Let the long fifth decay under the call. Only the hall and the
    # damped strings are left by the time the driver takes a breath.
    rides=shape(t,(0,1.38),(10,1.),(13.485,.56),(14,0),
        (17.78,-1.23),(18,0),(23.3,-1),(23.5,-.68),(25.47,-1.37),(26,0),
        (34,-.65),(35.5,-.44),(36,-1.45),(37.28,-.71),(37.74,-2.17),(38,-.3),
        (40.14,-1),(40.48,-2.52),(40.75,.19),(42.35,-.75),(42.51,0),
        (47.89,0),(49.42,-.28),(50.36,-.36),(51.1,.49),(51.52,1.81),
        (51.762,1.65),(51.924,.32),(52.105,-1.37),(52.313,-3.35),
        (52.769,-4.55),(53.16,-4.87),(53.92,-4.93),(54.42,-3.47),
        (55.28,-3.88),(55.961,-6.13),(56.43,-10.4),(56.93,-18.8),
        (57.41,-45),(57.52,-96))
    y=hp(y,27)
    y=tone(tone(y,358,-1.9),2400,-1.2)
    y=comp(y,-17,1.92,.075)
    y*=gain(rides)[:,None]
    print_bus('descent',y)
    coda=signature()
    print_bus('signature',coda)
    print_bus('score',y+coda)
if __name__=='__main__':score()

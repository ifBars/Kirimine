"""Edit the two close-miked performances. Preserve a natural speaking voice
on the receiver. No noise floor, crackle, squelch or artificial breaths."""
from studio import *
from captions import subtitles

# Original, dry 24 kHz takes. Lines are in English. The two breaths and
# single-word pickup are from our first recording of the same script.
# Onset in film, source, in/out, playback rate, caption, caption offset.
takes=[
  (.483,'driver',0,1.291,.983,'How far off was I?',-.044),
  (3.084,'spotter',0,1.7,1.008,'Eight hundredths of a second.',-.029),
  (6.175,'driver',1.93,3.11,.993,'Where did I lose it?',.012),
  (9.191,'spotter',2.431,3.774,.967,'The last hairpin.',.066),
  (12.064,'driver',4.04,4.97,.934,'Run it again.',.057),
  (53.167,'spotter',4.766,6.15,.979,'You just broke the record.',.061),
  (56.389,'pickup',7.124,7.895,.936,'Again.',.086),
]
def portion(source,a,b,rate):
    samples,sr=sf.read(Path(__file__).parent/'voices'/(source+'.wav'))
    assert sr==24000 and samples.ndim==1 and 0<=a<b<=len(samples)/sr
    raw=samples[round(a*sr):round(b*sr)]
    return fade(pitch(ss.resample_poly(raw,SR//sr,1),rate),.007,.021)

def voice(x,spotter):
    # Leave room for the fundamental through the comms speaker. Blend the
    # full bandwidth signal back in for the release of quiet consonants.
    x=hp(x,73)
    if spotter:
        u=band(x,188,5760,3)
        u=tone(tone(tone(u,727,1.55,1.94),1650,-2.1,1.5),2680,1.1)
        y=lp(np.tanh(avg(u,-13.85)*1.49)+avg(x,-30),6950)
    else:
        y=tone(tone(tone(x,172,1.35),581,-.87),2790,1.13)
    dry=comp(avg(y,-19),-20,2.32,.039)
    # Consistent projection across unequal-length pauses.
    target=-18.25 if spotter else -18.6
    dry*=gain(target+1.45-db(np.percentile(hold(dry,.075),73)))
    low=lp(dry,3030)
    v=center(dry)
    v[:,0]+=.11*echo(low,.0052)-.038*echo(dry,.0078)
    v[:,1]+=.09*echo(low,.0037)-.062*echo(dry,.0097)
    return fade(v,.005,.017)
def render():
    dialogue=empty()
    meta=[]
    for i,(t,source,a,b,rate,line,offset) in enumerate(takes):
        x=portion(source,a,b,rate)
        end=t+len(x)/SR
        spotter=source=='spotter'
        role='spotter' if spotter else 'driver'
        v=voice(x,spotter)
        # The opening and the moment back in the parked car echo each other.
        if i in (0,6):
            air=portion('pickup',.027,.461,.962) if not i else portion('pickup',6.744,7.170,.966)
            breath=lp(voice(air,False),7160)
            place(dialogue,breath,t-len(breath)/SR,-13.25 if i==0 else -11.25)
        place(dialogue,v,t,-.54 if spotter else -.68,.027 if spotter else 0)
        place(dialogue,room(v,.32,.009,222+i,4260),t,-18.75 if spotter else -16.77)
        print(role,round(t,3),round(end,3),line,round(float(db(peak(v))),1),round(float(db(rms(v))),1))
        assert not meta or meta[-1]['end']+.06<t+offset
        meta.append(dict(id=i+1,start=t+offset,end=end,role=role,line=line))
    (MIX/'lines.json').write_text(json.dumps(meta,indent=2),encoding='utf-8')
    (MIX/'One-More.srt').write_text(subtitles(meta),encoding='utf-8')
    print_bus('voice',dialogue)
if __name__=='__main__':render()

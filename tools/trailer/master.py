"""Stereo print master. Keep the dialogue in front of the race and orchestra,
use linked lookahead limiting after the stem rides, never normalize per cut."""
from studio import *
def limit(y,ceiling):
    # Linked, 4x true-peak approximation. Hold the first 5 ms at full gain
    # reduction, then recover slowly enough to avoid AM on the sub.
    hi=ss.resample_poly(y,4,1,axis=0)
    contour=np.max(np.abs(hi).reshape(-1,8),axis=1)
    del hi
    holdmax=maximum_filter1d(contour,at(.012))
    wanted=np.minimum(1.,gain(ceiling)/np.maximum(.00001,holdmax))
    fast=uniform_filter1d(wanted,at(.0068))
    slow=uniform_filter1d(maximum_filter1d(1.-fast,at(.065),origin=at(.025)),at(.062))
    ride=np.minimum(fast,1.-.65*slow)
    print('GR dB',np.round(np.percentile(db(ride),[0,.1,1,10,50]),2))
    return y*ride[:,None]
def mix():
    vox=load('voice')
    score=load('score');action=load('cars')
    t=dsp.t_of(LEN)
    e=maximum_filter1d(hold(vox),at(.198))
    c=uniform_filter1d(np.clip((db(e)+43)/17,0,1),at(.138))
    # Give the music the crest and opening vista, the cars the close cuts.
    # Keep the run through the tunnel and the hairpin on the same fader.
    engine_level=shape(t,(0,-2.75),(3,-2.75),(4.71,-1.32),(5.33,-2.6),(6,-3.5),
        (7.68,-1.62),(8.51,-1.72),(9.16,-2.9),(10.73,-2.),(11.25,1.08),
        (13.88,1.22),(14,-3.4),(17,-3.4),(18.21,-3.61),(19.91,-4.95),(20.12,-3.9),
        (21.45,-3.71),(22.54,-2.01),(23.61,-4.48),(25.5,-3.77),(29.,-3.37),
        (31.,-2.3),(32.46,-1.81),(33.87,-3.1),(35.4,-2.86),(37.55,-2.72),
        (38,-2.62),(39.59,-4.68),(40.16,-5.89),(40.71,-6.53),(42.35,-5.4),(42.68,-3.11),
        (43.95,-3.5),(45,-3.),(46.5,-3.7),(48.12,-4.67),(49.7,-4.87),
        (50.71,-5.29),(51.38,-6.65),(51.81,-6.3),(52.24,-6.91),
        (52.62,-6.81),(53.14,-5.56),(53.82,-6.61),(54.28,-7.14),
        (54.48,-6.98),(54.8,.1),(55.6,-.43),(56.35,-2.16),
        (57.18,-5.23),(57.383,-8.41),(57.487,.7),(57.913,.88),(58.49,.15),(58.73,-4.))
    comm=shape(t,(0,0),(52.88,0),(53.24,1),(54.13,1),(54.47,0))
    vox*=gain(-.84*comm)[:,None]
    action*=gain(engine_level-c*(5.25-1.95*comm))[:,None]
    # Let the overhead mic recede into the tunnel. Open up for the rain on
    # the parked car. Keep its uneven exhaust under the breath and answer.
    distance=shape(t,(0,0),(51.69,0),(52.006,.46),(52.35,.68),
                   (53.22,.75),(54.24,.89),(54.58,.56),(54.85,.23),
                   (56.84,.35),(57.44,0))
    action+=distance[:,None]*(lp(action,1440)-action)
    # Extend the width of the hall without moving the soloist or bass.
    # The added side signal cancels in mono.
    sides=hp((score[:,0]-score[:,1])*.5,169)
    score[:,0]+=.36*sides
    score[:,1]-=.36*sides
    # Only a modest dip in the band where speech carries. Held notes remain
    # audible under the opening questions and through the timing beam.
    duck=tone(tone(score,1220,-2.33,.67),2940,-1.62,.95)
    score+=c[:,None]*(duck-score)
    # Make a little space for the quiet exhaust between the two last lines.
    # Let the chord bloom with the title as the flyby leaves frame.
    ending=shape(t,(0,0),(51.89,0),(52.36,-.42),(53.24,.93),(54.41,-.22),
                 (56.48,-2.17),(57.18,-1.54),(58.46,.91),(61.87,.57),(64,0))
    score*=gain(.02-2.09*c+ending)[:,None]
    y=vox+action+score
    # Broad, gentle linked bus processing. Preserve mono on low-end energy.
    y=hp(y,25)
    side=lp(y[:,0]-y[:,1],89)*.5
    y[:,0]-=side;y[:,1]+=side
    y=tone(y,285,-.86,.84)
    y=tone(y,3820,.6,.61)
    y=comp(y,-16,1.55,.069)
    y=limit(fade(y,.024,.374)*gain(3.20),-1.53)
    print_bus('print',y)
    sf.write(MIX/'One-More.wav',y,SR,subtype='PCM_24')
    (MIX/'cues.json').write_text(json.dumps({'fps':24,'events':[dict(f=q['at'],kind='cut',id=q['id']) for q in EDIT if q['at']>0]}))
if __name__=='__main__':mix()

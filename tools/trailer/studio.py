"""Small 48 kHz stereo stage for the trailer. Run in the Earshot environment."""
from pathlib import Path
import json
import numpy as np
import scipy.signal as ss
from scipy.ndimage import uniform_filter1d, maximum_filter1d
import soundfile as sf
from earshot.forge import dsp

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'.qa/trailer'
MIX=WORK/'mix'
MIX.mkdir(exist_ok=True)
EDIT=json.loads((WORK/'edit.json').read_text())
SR=dsp.SR
assert SR==48_000
at=lambda t: round(t*SR)
LEN=sum(i['n'] for i in EDIT)*2000
F=LEN/SR
def time(s): return dsp.t_of(at(s))
def empty(): return np.zeros((LEN,2),np.float32)
def gain(d): return 10.**(np.asarray(d)/20.)
def db(x): return 20.*np.log10(np.maximum(x,1e-9))
def rms(x):return np.sqrt(np.mean(x*x)+1e-16)
def peak(x):return np.max(abs(x))
def hp(x,f,order=2): return dsp.butter(x,'high',f,order)
def lp(x,f,order=2): return dsp.butter(x,'low',f,order)
def band(x,a,b,o=2):return dsp.butter(x,'band',(a,b),o)
def tone(x,f,d,q=.88):
    if x.ndim==2:return np.stack([dsp.peq(v,f,d,q) for v in x.T],axis=1)
    return dsp.peq(x,f,d,q)
def shape(t,*points):
    return np.interp(t,*np.array(points).T)
def envelope(x,a=.002,r=.035):
    return dsp.fade(x,min(a,.49*len(x)/SR),min(r,.49*len(x)/SR))
def fade(x,a,b):
    t=dsp.t_of(len(x))
    k=np.sin(np.pi*.5*np.clip(np.minimum(t/max(a,1e-6),(t[-1]-t)/max(b,1e-6)),0,1))
    return x*(k[:,None] if x.ndim==2 else k)
def pitch(x,f):
    n=round(len(x)/f)
    return ss.resample(x,n,axis=0)
def center(x):return np.column_stack((x,x)) if x.ndim==1 else x
def place(dst,x,t,level=0,pan=0):
    i=at(t)
    lo,hi=max(i,0),min(i+len(x),len(dst))
    if hi<=lo:return
    piece=center(x[lo-i:hi-i])
    p=np.array([np.sqrt(1-pan),np.sqrt(1+pan)])*gain(level)
    dst[lo:hi]+=piece*p
def norm(x,d=0):return x*gain(d)/max(peak(x),1e-7)
def avg(x,d=-20):return x*gain(d)/max(rms(x),1e-7)
def hold(x,ms=.022):
    y=x*x
    if y.ndim>1:y=y.mean(1)
    return np.sqrt(np.maximum(1e-15,uniform_filter1d(y,max(1,at(ms)))))
def comp(x,thresh=-18,ratio=3,window=.025,knee=6):
    # Soft knee, equal gain in both channels, look ahead on close-mic peaks.
    z=db(hold(x,window))-thresh
    d=np.where(z<-knee/2,0,np.where(z>knee/2,z,(z+knee*.5)**2/(2*knee)))
    amt=gain(uniform_filter1d(d*(1/ratio-1),at(.012)))
    return x*(amt if x.ndim==1 else amt[:,None])
def air(s,seed,c=1000,low=7,high=5,flutter=.43,rate=6):
    return dsp.air(s,dsp.rng(seed),center=c,lo_db=low,hi_db=high,flutter=flutter,rate=rate)
def echo(x,dt):
    return np.pad(x,((at(dt),0),)+((0,0),)*(x.ndim-1))[:len(x)]
def room(x,tail=1.7,pre=.027,seed=809,body=8200,lo=150):
    dry=band(x,lo,body)
    r=dsp.rng(seed)
    y=[]
    for i in range(2):
        ir=dsp.room_ir(r,tail,.94,.91,seconds=tail)
        ir[:at(.002)]=0
        ir/=np.sqrt(ir@ir+1e-6)
        src=dry if dry.ndim==1 else dry[:,i]*.83+dry[:,1-i]*.17
        y.append(ss.oaconvolve(src,ir))
    return echo(np.stack(y,axis=1),pre)
def print_bus(name,x):
    sf.write(MIX/(name+'.wav'),x,SR,subtype='FLOAT')
    print(name,round(len(x)/SR,3),'s | rms',round(float(db(rms(x))),1),'| peak',round(float(db(peak(x))),1))
def load(name):
    return sf.read(MIX/(name+'.wav'),dtype='float32')[0]
def impact(seed,f=65,weight=1):
    r=dsp.rng(seed)
    a=dsp.sub_drop(.68,r,f0=240,f1=f*.65,drop=.026,decay=.114,harm=.42,click=.24)
    x=dsp.modal([f,1.53*f,2.16*f,3.412*f,6.059*f,9*f,17.4*f],[.102,.119,.07,.061,.038,.025,.009],[.8,.79,.53,.45,.23,.14,.075],.68,r,glide=.17)
    resp=dsp.modal_cloud(135,7000,39,.05,.004,.68,r,tilt=1)
    y=band(r.standard_normal(len(x)),105,9000)*np.exp(-time(.68)*64)
    return norm(envelope(np.tanh((norm(x)*.95+norm(resp)*.55+a+norm(y)*.51)*weight),.0003,.16))
def bell(seed,f,decay=1.6):
    return dsp.bell(f,4.2,dsp.rng(seed),partials=([1,2.009,2.996,4.112,5.53,7.87,11.21],[1,.43,.15,.09,.16,.041,.025]),decay=decay,beat=1.15,strike=.28)

"""ONE MORE • optical title.
The horizontal red exposure is taken from the last actual pair of rear lamps.
The pearl letters, stamp and counterforms come from the game's own wordmark.
Title masks and the pass rules stay in the same subpixel camera move.
"""
import os, math
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
import numpy as np
import cv2
cv2.setNumThreads(3)
BASE=Path(__file__).resolve().parent
WORK=BASE.parents[1]/'.qa/trailer'

def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0.,1.)
    return u*u*(3-2*u)

def fg(text,size,track,face):
    font=ImageFont.truetype(os.environ.get('TITLING','C:/Windows/Fonts/bahnschrift.ttf'),size)
    font.set_variation_by_name(face)
    width=round(sum(font.getlength(c) for c in text)+track*(len(text)-1))
    line=Image.new('L',(width+size,2*size))
    pen=ImageDraw.Draw(line);x=size//2
    for i,c in enumerate(text):
        if c!=' ': pen.text((round(x),size+size//2),c,font=font,anchor='ls',fill=255)
        x+=font.getlength(c)+track
    return np.array(line.crop(line.getbbox()))

@lru_cache(None)
def brand():
    rgba=Image.open(BASE/'logo.png').convert('RGBA')
    src=np.array(rgba.crop(rgba.getbbox()))
    a=src[:,:,3].astype('f')/255.
    white=src[:,:,1].astype('f')
    # Separate colour planes, preserving the antialiasing of the seal.
    light=np.minimum(1.,np.maximum(0.,(white-75)/180.))
    return cv2.resize(np.dstack((a*light,a*(1.-light))),(3600,586),interpolation=cv2.INTER_AREA)

@lru_cache(None)
def word(kind):
    if kind=='name':return fg('KIRIMINE PASS',160,92,'SemiBold')
    return fg('PLAY IN YOUR BROWSER',156,34,'SemiBold')

def project(src,cx,cy,width,drift=0,pad=4):
    """Output an antialiased local stamp with a floating-point optical centre."""
    ratio=width/src.shape[1]
    height=src.shape[0]*ratio
    x=int(cx-width*.5)-pad
    y=int(cy-height*.5)-4
    matrix=np.array([[ratio,0,cx-x-width*.5+drift],[0,ratio,cy-y-height*.5]])
    # Integrate over the pixel footprint on smaller prints.
    if ratio<.9:
        src=cv2.GaussianBlur(src,(0,0),.396/ratio)
    out=cv2.warpAffine(src,matrix,(int(width)+2*pad+2,int(height)+10),flags=cv2.INTER_CUBIC)
    return y,x,out

def comp(frame,x,y,a):
    h,w=a.shape[:2];H,W=frame.shape[:2]
    sx=max(-x,0);sy=max(-y,0)
    dx=max(0,x);dy=max(0,y)
    return frame[dy:min(y+h,H),dx:min(x+w,W)],a[sy:sy+min(y+h,H)-dy,sx:sx+min(x+w,W)-dx]

def smalltext(frame,role,cx,cy,width,opacity,color,blur=0):
    if opacity<=.003:return
    y,x,a=project(word(role),cx,cy,width)
    if blur>.25:a=cv2.GaussianBlur(a,(0,0),blur)
    area,mask=comp(frame,x,y,a)
    s=(mask.astype('f')*(opacity/255.))[:,:,None]
    area+=(np.float32(color)-area)*s

def lettering(frame,cx,cy,width,seconds=2,opening=False):
    t=seconds;hi=math.exp(-max(0.,t)*6.) if opening else 0
    # The carriage of the last car exits to camera left. Contract the
    # trailing light quickly while the printing plate settles more slowly.
    drift=hi**2.9*.064*width
    smear=round(hi**2.16*.165*width)
    y,x,masks=project(brand(),cx,cy,width,drift,smear+round(drift)+5)
    if smear>0:
        masks=cv2.blur(masks,(smear+1,1))
        masks=cv2.blur(masks,(smear//2+1,1))
    patch,m=comp(frame,x,y,masks)
    light=np.clip(m[:,:,0],0,1)
    seal=np.clip(m[:,:,1],0,1)
    rows,cols=light.shape
    u=np.linspace(-.045,1.045,cols,dtype='f')[None,:]
    v=np.linspace(-.01,1.01,rows,dtype='f')[:,None]
    sweep=(u+v*.076-(-.22+.572*t))
    bright=34*np.exp(-33*sweep*sweep)+9*np.exp(-256*sweep*sweep) if opening else 19.
    tint=1-1.75*v
    pearl=222.+tint*12.+bright+18*hi+5.8*np.cos(11*u+.85*t)+3*np.sin(6*u+7*v)
    # A sharp upper rim reflected in an otherwise satin-finish letter face.
    rim=cv2.Sobel(light,cv2.CV_32F,0,1,ksize=3)*6.8
    rim-=cv2.Sobel(light,cv2.CV_32F,1,0,ksize=3)*2
    pearl=np.minimum(255.,pearl+rim)
    if opening:
        scatter=np.maximum(light*.72,seal)
        halo=cv2.GaussianBlur(cv2.resize(scatter,(cols//4,rows//4)),(0,0),max(.7,width*.0038))
        h=cv2.resize(halo,(cols,rows))*hi*21
        patch+=h[:,:,None]
    for i,c in enumerate((38,63,249)):
        face=pearl+(8,3,2)[i]-(3,0,-2)[i]*tint
        face=face*(1-.085*hi*(2-i))
        red=c+(1.1-v)*[11.,12.,6.][i]+hi*[52.,33.,8.][i]
        p=patch[:,:,i]
        p+=light*(face-p)+seal*(red-p)
    return width*.16275

def subtitle(frame,cx,cy,width,reveal=1,flat=False):
    a=float(smooth(.0,.7,reveal))
    if a<.002:return
    ww=width*.53
    smalltext(frame,'name',cx,cy,ww,a,(243,237,231),3*(1.-a))
    # Narrow rules taper toward the outer edges of the emblem.
    hh=max(1.,width*.00145)
    H,W=frame.shape[:2]
    dist=np.abs(np.arange(W,dtype='f')+.5-cx)/width
    r=5+int(hh);top=round(cy)-r
    line=np.clip(.5+.5*hh-np.abs(np.arange(top,top+2*r+1,dtype='f')+.5-cy),0,1)
    level=smooth(.294,.297,dist)*smooth(.298+.18*reveal,.296+.18*reveal,dist)
    level*=1 if flat else np.clip(1.16-3.*(dist-.31),.18,1)
    mask=(line[:,None]*level[None,:]*a)[:,:,None]
    patch=frame[top:top+2*r+1]
    patch+=mask*(np.float32([195.,186.,175.] if not flat else [238.,238.,235.])-patch)

class Optical:
    def __init__(self,w,h):
        self.w=w;self.h=h
        r=np.random.default_rng(605)
        self.a,self.b=math.ceil(w/4),math.ceil(h/4)
        self.x,self.y=np.meshgrid(np.linspace(-1,1,self.a,dtype='f'),np.linspace(-1,1,self.b,dtype='f'))
        self.fields=[cv2.resize(r.standard_normal((int(n*.613),n),dtype='f'),(self.a,self.b),interpolation=cv2.INTER_CUBIC)
                     for n in (6,12,24,48,96,192,384)]
        self.dirty=r.standard_normal((h+172,w+163),dtype='f')
        self.dust=r.uniform(0,1,(156,7))
        self.afterimage=None
        f=WORK/'master/again/0023.jpg'
        if f.is_file():
            a=cv2.resize(cv2.imread(str(f),cv2.IMREAD_REDUCED_COLOR_2),(self.a,self.b)).astype('f')
            rear=np.maximum(0,a[:,:,2]-.91*a[:,:,1]-24.)
            self.afterimage=cv2.GaussianBlur(rear,(0,0),max(.56,w*.0017))
    def background(self,t):
        x,y=self.x,self.y
        h,w=self.h,self.w
        mx=((x+1)*.5*(self.a-1)).astype('f')
        my=((y+1)*.5*(self.b-1)).astype('f')
        turbulence=np.zeros_like(x)
        for i,field in enumerate(self.fields):
            a=(.82/(i+1)**1.37)
            ox=(.0051+.0129/(i+1))*t+.034*turbulence/(i+.9)
            oy=.0098*t+.081*turbulence/(i+1)
            turbulence+=a*cv2.remap(field,mx+self.a*ox,my+self.b*oy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT_101)
        mist=np.maximum(.06,1.+.52*turbulence)
        teal=np.exp(-1.54*(x+.16+.017*t)**2-2.74*(y+.248)**2)*mist
        deep=np.exp(-4*(x-.522+.004*t)**2-5.08*(y+.206)**2)*mist
        glow=math.exp(-3.8*t)
        sky=np.dstack((3.7+teal*18+deep*1.7,2.6+teal*11+deep*2.3,2.1+teal*6.8+deep*(11+16*glow)))
        if self.afterimage is not None and t<1.8:
            # Real tail lamps, their reflection and the last droplets of spray.
            streak=max(3,int(self.a*(.177+t*.69)))
            edge=cv2.blur(self.afterimage,(streak,1))
            light=cv2.blur(edge,(streak//3,1))
            h0=self.afterimage*math.exp(-22*t)+light*1.32
            sky+=h0[:,:,None]*np.float32([.14,.28,1.8])*math.exp(-3.9*t)
        # Off-axis glow of the seal, rolling away on the horizontal flare.
        a=.501+math.exp(-t*8)*.238
        leak=np.exp(-4.6*(x-a)**2-4650*(y+.158)**2)
        rim=np.exp(-8.1*(x-a)**2-34*(y+.158)**2)
        sky+=((leak*(3+55*glow)+rim*(12.95+74.*glow))*mist)[:,:,None]*np.float32([.28,.41,1.])
        pic=cv2.resize(sky,(w,h),interpolation=cv2.INTER_CUBIC)
        # Suspended mist picks up only the brighter areas of the negative.
        specks=np.zeros((h,w),dtype='f')
        for x0,y0,d,th,s,f,z in self.dust:
            X=x0-.018*(.3+z)*t-.043*(1-glow)*d
            Y=y0-.042*s*t+.0038*math.sin(t*2+th*6)
            if X<0 or Y<0:continue
            opacity=max(0,1.-(X-.5)**2*4.-(Y-.45)**2*3.)*(8+37*s**3)*(1+glow)
            opacity*=.66+.34*math.cos((t+f)*2.1+z*7.)
            if opacity<2:continue
            delta=w*(.00028+.0012*d+.0065*glow)
            cv2.line(specks,(int(X*w*8),int(Y*h*8)),(int((X*w+delta)*8),int((Y*h+delta*.51)*8)),opacity,max(1,round(w/1800*(.4+d))),cv2.LINE_AA,3)
        pic+=cv2.GaussianBlur(specks,(0,0),max(.57,w*.00043))[:,:,None]*np.float32([.94,.99,1.])
        return pic
    def frame(self,j,n):
        t=(j+.5)/24
        w,h=self.w,self.h
        p=self.background(t)
        s=math.exp(-t*10)
        # Hit, settle, and a very slow dolly-in until the cut to black.
        width=w*(.505+.128*s+.0049*t)
        cy=h*(.424-.0073*t+.019*s)
        mh=lettering(p,w*.5,cy,width,t,True)
        subtitle(p,w*.5,cy+mh*.844,width,float(smooth(.145,.824,t)))
        alpha=float(smooth(1.67,2.417,t))
        smalltext(p,'cta',w*.5,h*(.80+.009*(1.-alpha)),w*(.301+.0021*t),alpha,(247,244,241),max(0,1.-alpha)*3.)
        sy,sx=j*97%172,j*73%163
        p+=self.dirty[sy:sy+h,sx:sx+w,None]*.99
        f=float(smooth(n-3,n-21,j))
        return cv2.convertScaleAbs(np.maximum(0,p),alpha=f)

if __name__=='__main__':
    m=Optical(1280,536)
    for j in [0,3,15,34,63,120,147]:
        cv2.imwrite(str(WORK/f'mark-{j}.png'),m.frame(j,156))

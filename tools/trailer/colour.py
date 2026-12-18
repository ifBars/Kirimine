"""Print timing, a mild lens glow on practical lights, and grain, in BGR.
The shutter, defocus, light meter and scene optics have already been integrated
in linear light in the renderer. The input is the game's display-referred RGB.
"""
import cv2
import numpy as np
from numba import njit,prange,set_num_threads
from scipy.interpolate import PchipInterpolator

cv2.setNumThreads(2)
set_num_threads(4)
def box(y,k):
    return cv2.blur(y,(max(1,int(round(k))),1),borderType=cv2.BORDER_REFLECT_101)
def glow(img,kind):
    h,w=img.shape[:2]
    x=cv2.resize(img,(w//4,h//4),interpolation=cv2.INTER_AREA).astype('f')*(1./255)
    l=cv2.cvtColor(x,cv2.COLOR_BGR2GRAY)
    # Resolve highlights at their actual positions. High-frequency detail in
    # the body colour must never turn into a horizontal wash over the grille.
    p=np.maximum(x[:,:,2]*.87,l)
    selector=np.maximum(0.,(p-.734)*3.77)
    bright=x*(selector*selector)[:,:,None]
    if kind==1:
        # In darkness, isolate saturated tail lamps, not blue sky or asphalt.
        m=np.maximum(0.,np.minimum(1.,(x[:,:,2]-x[:,:,1]-.465)*3))
        bright[:,:,2]+=m*.21
    halo=cv2.GaussianBlur(bright,(0,0),max(.6,w/1190))
    soft=cv2.resize(halo,(w//16,h//16),interpolation=cv2.INTER_AREA)
    soft=cv2.GaussianBlur(soft,(0,0),w/1460.)
    scale=.16 if kind==1 else .044
    lamp=halo*scale+cv2.resize(soft,halo.shape[1::-1],interpolation=cv2.INTER_LINEAR)*scale*.77
    if kind!=2:
        # Two horizontal internal reflections through an oval rear element.
        line=cv2.GaussianBlur(bright,(1,3),.74)
        radius=w//19
        a=box(box(line,radius*.38),radius*.32)
        b=box(box(line,radius*1.37),radius*1.13)
        c=(.387*a+.201*b)*(1. if kind==1 else .285)
        c*=np.float32([1.053,.963,.82])
        lamp+=c
    luma=cv2.resize(l,(w//12,h//12),interpolation=cv2.INTER_AREA)
    luma=cv2.GaussianBlur(luma,(0,0),w/1290.)
    return cv2.resize(lamp,(w,h)),cv2.resize(luma,(w,h))
def curve(y):
    points=[0,.03,.068,.118,.21,.327,.51,.718,.844,.934,1.]
    return np.float32(PchipInterpolator(points,y)(np.arange(4097)/4096.))
curves=[
    curve([.007,.018,.046,.081,.17,.313,.536,.779,.894,.96,.995]),
    curve([.004,.014,.042,.092,.209,.356,.551,.77,.887,.953,.997]),
    curve([.008,.023,.045,.077,.164,.292,.515,.766,.901,.96,.993]),
]
# Exposure trims in stops. Leave interior dials and wiper silhouettes legible.
exposure={'needle':.12,'spray':.12,'noise':.26,'ember':-.035,'ridge':-.04,'whistle':.14,
          'lids':.02,'fog':.12,'wipers':.24,'ruby':.06,'flick':.08,'commit':.05,
          'hold':.016,'arc':.037,'idle':.18,'glove':.14,'spear':.09,'beside':.058,
          'chase':.19,'valley':.215,'redline':.1,'exit':.03,'gain':.084}
@njit(fastmath=True,cache=True,parallel=True)
def dye(im,haze,veiling,grain,response,expo,night,vista):
    h,w=im.shape[:2]
    out=np.empty_like(im)
    for j in prange(h):
        for i in range(w):
            b,g,r=im[j,i,0]/255.,im[j,i,1]/255.,im[j,i,2]/255.
            ux=(i+.5)*2/w-1
            uy=(j+.5)*2/h-1
            radius=(ux*ux+.69*uy*uy)
            lens=1.-(.068*radius+.018*radius*radius)
            y=.2126*r+.7152*g+.0722*b
            yt=min(4095.99,y*4096.)
            k=int(yt)
            den=response[k]+(response[k+1]-response[k])*(yt-k)
            a=den*expo
            # Local contrast and a restrained roll-off near the white point.
            a+=min(.026,max(-.026,(y-veiling[j,i])*(.139 if vista else .068)))
            a*=lens+(1.-lens)*.62*y
            if a>.885:a=.885+(a-.885)/(1.+2.27*(a-.885))
            diff=min(.99,max(0.,(.46-y)*2.13))
            hi=min(1.,max(0.,(y-.31)*1.74))
            # Luminance-dependent split tone. Warm ochres and scarlet paint,
            # cool shadows, neutral specular white. Keep green detail in shade.
            shadows=diff*min(1.,y*7.)
            chroma=(1.058 if not night else 1.043)*(.972-.144*diff+.055*y)*lens
            emerald=max(0.,g-max(b*.95,r))
            r=a+chroma*(r-y)-.018*shadows+.039*hi*(1.-hi*.78)+.063*emerald
            g=a+chroma*(g-y)+.009*shadows+.014*hi*(1.-hi*.58)-.121*emerald
            b=a+chroma*(b-y)+(.031 if night else .022)*shadows-.031*hi+.12*emerald
            filmgrain=grain[j,i]*(.00141+.0036*min(1.,y*4.)*(1.-y))
            for c in range(3):
                val=(b if c==0 else g if c==1 else r)
                val+=haze[j,i,c]*(1.-max(0.,val)*.61)+filmgrain
                if val>.972:val=.972+(val-.972)/(1.+27.*(val-.972))
                if val<.02:val=.02/(1.+(.02-val)*61)
                out[j,i,c]=min(255,max(0,int(val*255.+.5)))
    return out
class Timing:
    def __init__(self,w,h):
        self.w=w;self.h=h
        r=np.random.default_rng(424)
        self.noise=r.standard_normal((h+281,w+347),dtype='f')
        self.noise-=cv2.GaussianBlur(self.noise,(5,5),1.05)*.48
    def grade(self,im,q,idx):
        if im.shape[:2]!=(self.h,self.w):
            im=cv2.resize(im,(self.w,self.h),interpolation=cv2.INTER_AREA)
        night=q.get('night',False)
        vista=q['id'] in ('ridge','valley','hold','whistle')
        kind=1 if night else (2 if vista else 0)
        x=idx*127%347
        y=idx*59%281
        grain=self.noise[y:y+self.h,x:x+self.w]
        haze,veil=glow(im,kind)
        e=exposure.get(q['id'],0.)
        if q['id']=='gallery':haze*=.42
        return dye(im,haze,veil,grain,curves[kind],2**(e/2.2),night,vista)

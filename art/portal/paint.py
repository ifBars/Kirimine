"""Seeded masonry and the lettering for 山場隧道. No fonts or photography."""
from pathlib import Path
import math
import random
from PIL import Image, ImageDraw
import numpy as np

OUT=Path(__file__).resolve().parent/'.qa'
OUT.mkdir(exist_ok=True)
rng=np.random.default_rng(1928)
random.seed(245)
n=1024
v,u=np.mgrid[:n,:n].astype('f')/n


def noise(nx,ny=None):
    ny=ny or nx
    data=rng.normal(size=(ny,nx))
    def axis(k,scale):
        a=k*scale
        i=np.floor(a).astype('i')
        t=a-i
        return i%scale,(i+1)%scale,t*t*(3-2*t)
    x,X,p=axis(u,nx)
    y,Y,q=axis(v,ny)
    return ((1-p)*data[y,x]+p*data[y,X])*(1-q)+((1-p)*data[Y,x]+p*data[Y,X])*q


def repeat(f):
    return np.minimum(f%1,1-f%1)


def masonry():
    # This face was cast against rough timber forms. Mineral deposits collect
    # at the mortar joints. Oxidation gathers down the sides of the old pier.
    def sat(x):return np.clip(x,0,1)
    grain=rng.normal(size=(n,n))
    broad=noise(7)*.58+noise(12)*.29+noise(31)*.192+noise(55)*.19
    coarse=noise(128)*.51+noise(216)*.41+noise(478)*.356
    forest=noise(11,4)*.49+noise(25,6)*.3+noise(52)*.148
    streak=noise(179,5)*.246+noise(54,4)*.412+noise(17,4)*.51
    pits=sat((-grain*.51-coarse-.88)*1.18)
    patches=sat((noise(51)-.88+coarse*.37)*1.61)
    x=u+.0019*noise(57)+.0011*coarse
    y=v+.0013*noise(56)+.001*coarse
    row=np.floor(y*9).astype('i')%9
    offset=rng.random(9)[row]
    width=rng.integers(4,7,9)[row]
    col=np.floor(x*width+offset).astype('i')%width
    tone=rng.normal(size=(9,7))[row,col]
    edge=np.minimum(repeat(x*width+offset)/width,repeat(y*9)/9)
    cut=sat((.0046-edge)*258)
    bevel=sat(1.-np.abs(.0066-edge)*214)
    base=185+grain*7.1+coarse*18-pits*26+patches*7+tone*11.1+broad*22
    base+=bevel*13-cut*69
    drip=sat((streak+coarse*.094+broad*.15-.355)*1.4)
    moss=sat((forest+coarse*.088+cut*.164-.333)*1.65)
    grey=base-47*drip
    channels=[grey-moss*57+9,grey-moss*41,grey-moss*80-4]
    Image.fromarray(np.clip(np.stack(channels,axis=-1),1,252).astype('uint8')).save(OUT/'blocks.jpg',quality=88,subsampling=0)
    # The lining and the raised arch are formed concrete from separate pours.
    lined=202+grain*6.7+coarse*13-pits*26+broad*21-drip*47
    lined-=sat((.003-repeat(v*10)/10)*350)*13.
    lined-=sat((.00271-repeat(u*2)/2)*350)*22.
    d=np.sqrt((repeat(v*5+.5)/5)**2+(repeat(u*5+.5)/5)**2)
    lined-=sat((.006-d)*635)*58.
    rust=sat((streak*1.07+coarse*.19-.98)*2.)
    channels=[lined+6-rust*26,lined-rust*55,lined-4-rust*74]
    Image.fromarray(np.clip(np.stack(channels,axis=-1),1,252).astype('uint8')).save(OUT/'lining.jpg',quality=86)


def heading():
    paths=[
    '2,6 2,18 18,18 18,6 / 10,1 10,18',
    '1,7 6,7 / 4,2 4,14 / 1,16 6,13 / 9,1 18,1 18,7 9,7 9,1 / 9,4 18,4 / 7,10 20,10 / 11,10 9,13 6,15 / 9,13 19,13 18,19 16,19 / 13,13 11,16 8,18 / 16,13 14,17 12,19',
    '1,19 1,2 5,2 3,8 5,12 5,14 3,15 / 6,2 8,5 / 6,8 8,8 8,16 12,18 20,18 / 5,19 8,16 / 11,1 13,4 / 17,1 15,4 / 9,4 19,4 / 14,4 12,6 10,7 / 12,6 15,9 15,15 13,16 / 13,7 10,10 / 14,10 10,14 / 19,7 15,10 / 15,10 19,15',
    '2,1 5,4 / 1,9 5,9 5,16 9,18 19,18 / 5,16 1,19 / 9,1 11,4 / 16,1 14,4 / 6,4 20,4 / 13,4 11,7 / 8,7 18,7 18,15 8,15 8,7 / 8,9.7 18,9.7 / 8,12.3 18,12.3',
    ]
    plaque=Image.new('RGB',(2560,512),'#263733')
    g=ImageDraw.Draw(plaque)
    g.rounded_rectangle((20,18,2540,494),30,outline='#b3a873',width=9)
    for layer,colour in [(8,'#0d1616'),(-3,'#a99262'),(0,'#f9e3a7')]:
        for i,char in enumerate(paths):
            for shape in char.split(' / '):
                coords=[(175+620*i+17.22*float(a)+layer,78+17.65*float(b)+layer) for a,b in (p.split(',') for p in shape.split())]
                for a,b in zip(coords,coords[1:]):
                    count=round(math.dist(a,b))
                    for j in range(count+1):
                        t=j/count
                        p=(1-t)*a[0]+t*b[0]
                        q=(1-t)*a[1]+t*b[1]
                        w=9.55*(.87+math.sin(t*math.pi)*.18)+random.random()
                        g.ellipse((p-w,q-w*.977,p+w,q+w*.977),fill=colour)
    for i in range(1385):
        a,b=random.randint(1,2550),random.randint(1,507)
        g.line((a,b,a+random.randint(1,5),b+1),fill='#6c715d',width=random.randint(1,3))
    plaque.resize((1280,256),Image.Resampling.LANCZOS).save(OUT/'heading.jpg',quality=92,subsampling=0)


if __name__=='__main__':
    masonry()
    heading()

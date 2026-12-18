"""Board-formed concrete and original enamel sign art. Run before gallery.py."""
from pathlib import Path
import random
import math
import numpy as np
from PIL import Image,ImageDraw

OUT=Path(__file__).resolve().parent/'.qa'
OUT.mkdir(exist_ok=True)
random.seed(8376)
rng=np.random.default_rng(62151)
n=1024
y,x=np.mgrid[:n,:n].astype(np.float32)/n


def field(w,h=None):
    h=h or w
    cells=rng.normal(size=(h,w)).astype(np.float32)
    def coordinate(p,n):
        i=np.floor(p*n).astype('i')
        f=p*n-i
        return i%n,(i+1)%n,f*f*(3.-2*f)
    a,b,u=coordinate(x,w)
    c,d,v=coordinate(y,h)
    return ((cells[c,a]*(1-u)+cells[c,b]*u)*(1-v)+
            (cells[d,a]*(1-u)+cells[d,b]*u)*v)


def worn():
    def sat(a): return np.clip(a,0.,1.)
    def joint(t,width):
        d=t-np.floor(t)
        return sat(1.-np.minimum(d,1-d)*width)
    coarse=.46*field(4)+.3*field(9)+.17*field(23)+.13*field(61)
    fine=rng.normal(size=x.shape)
    aggregate=field(306)*9+fine*8+field(118)*5.4
    casting=joint(x*2,140)*27+joint(y*4,72)*15+joint(y*16,44)*6
    pores=sat((field(360)*.84+fine*.36-1.39)*2.4)
    # Tie holes through the shuttering, with small crescent-shaped shadows.
    dx=((x*5) % 1-.5)/5
    dy=((y*8) % 1-.5)/8
    d=np.sqrt(dx*dx+dy*dy)
    plugs=(sat((.0058-d)*887)*45+sat((.0042-d)*737)*29-
           sat((.0027-np.sqrt(dx*dx+(dy+.0018)**2))*1300)*46)
    runoff=field(137,5)*.33+field(398,4)*.13+field(27,5)*.31+field(15,3)*.56
    wash=sat((runoff+coarse*.18+fine*.041-.24)*1.75)
    limestone=sat((-runoff-.65+fine*.033)*1.33)
    leak=sat((field(67,4)+field(9,5)*.54+field(11,3)*.35+wash*.69+fine*.13-2.24)*1.1)
    grey=196+aggregate+coarse*18-casting-pores*43-plugs-wash*42+limestone*16
    rgb=np.stack([grey+3-leak*23,grey-leak*53,grey-6-leak*78],axis=-1)
    tex=Image.fromarray(np.clip(rgb,5,255).astype('uint8'))
    pixels=tex.load()
    # Hairline shrinkage cracks breaking off at form joints, with hair-fine
    # pale mineral deposits on one side. None crosses the image boundary.
    for i in range(17):
        u=random.randrange(61,965)
        v=random.randrange(42,972)
        a=random.uniform(-math.pi,math.pi)
        for j in range(random.randrange(25,133)):
            a+=random.uniform(-.38,.38)
            u+=math.cos(a)*1.11
            v+=math.sin(a)*1.11
            if not (3<u<1020 and 3<v<1020):break
            px,py=round(u),round(v)
            pixels[px,py]=tuple(round(c*.65) for c in pixels[px,py])
            pixels[px+1,py]=tuple(min(255,c+12) for c in pixels[px+1,py])
    tex.save(OUT/'forms.jpg',quality=84,subsampling=0)


# Monoline brush strokes for the four cast-metal characters 霧峰覆道.
# Each item is drawn from a list of pressure-independent pen lifts.
letters=[
'3,1 17,1 / 1,6 1,3 19,3 19,6 / 10,1 10,8 / 4,5 7,5 / 4,7 7,7 / 13,5 16,5 / 13,7 16,7 / 1,9 8,9 5,12 / 3,10 5,12 / 1,12 9,12 7,15 / 5,12 5,19 3,19 / 4,13 1,17 / 12,8 10,11 / 12,9 18,9 15,12 10,14 / 12,10 15,12 20,14 / 10,15 18,15 17,19 15,19 / 14,13.5 13,17 10,19',
'1,5 1,16 6,15 6,5 / 3.5,2 3.5,15 / 12,1 8,5 / 11,2 18,2 15,5 8,8 / 10,4 14,6 20,8 / 9,10 18,10 / 9,13 18,13 / 7,16 20,16 / 13.5,8 13.5,20',
'1,1 19,1 19,5 1,5 1,1 / 7,1 7,5 / 13,1 13,5 / 6,6 4,8 1,10 / 6,10 4,13 1,15 / 4,13 4,20 / 10,6 8,9 / 10,7 20,7 / 9,9 18,9 18,13 9,13 9,9 / 9,11 18,11 / 12,13 10,15 7,17 / 11,15 18,15 16,17 11,19 7,20 / 10,16 13,18 20,20',
'2,1 5,4 / 1,9 5,9 5,16 9,18 19,18 / 5,16 1,19 / 9,1 11,4 / 16,1 14,4 / 6,4 20,4 / 13,4 11,7 / 8,7 18,7 18,15 8,15 8,7 / 8,9.7 18,9.7 / 8,12.3 18,12.3',
]


def sign():
    image=Image.new('RGB',(2048,1024),'#1f3536')
    g=ImageDraw.Draw(image)
    for offset,ink in [(4,'#0e2728'),(0,'#e6deb5')]:
        g.rounded_rectangle((17+offset,15+offset,2029+offset,392+offset),18,outline=ink,width=6)
        for i,glyph in enumerate(letters):
            for path in glyph.split(' / '):
                g.line([(165+i*471+float(u)*14+offset,54+float(v)*14+offset)
                        for u,v in (q.split(',') for q in path.split(' '))],
                        fill=ink,width=14,joint='curve')
    # Chevrons, a maintenance ID and a series of amber reflector strips.
    for k in (0,1):
        base=340*k
        g.rectangle((base,430,base+312,1024),fill='#e3b647')
        for i in range(-1,6):
            y0=430+i*139
            for j in range(313):
                start=y0+int((j-156)*.41)*(2*k-1)
                if start>1016 or start+61<430:continue
                g.line((base+j,max(430,start),base+j,min(1024,start+61)),fill='#282728')
    g.rectangle((687,430,2015,696),fill='#dfd9c2')
    g.rectangle((701,445,1999,681),outline='#303738',width=8)
    def number(t,x0,y0,scale,ink):
        for i,d in enumerate(t):
            segs=(((0,0),(1,0)),((1,0),(1,1)),((1,1),(1,2)),((0,2),(1,2)),((0,1),(0,2)),((0,0),(0,1)),((0,1),(1,1)))
            for k in ['012345','12','01643','01623','5612','05623','056432','012','0123456','012356'][int(d)]:
                g.line([(x0+scale*(u+i*1.46),y0+scale*v) for u,v in segs[int(k)]],fill=ink,width=round(scale*.18))
    number('38',769,477,86,'#1b536f')
    number('1997',1100,477,86,'#2a3436')
    g.line((1651,458,1651,672),fill='#2f4140',width=6)
    number('48',1700,485,80,'#2a3436')
    g.line([(1913,644),(1913,568),(1944,601),(1974,568),(1974,644)],fill='#2a3436',width=12)
    data=np.asarray(image).astype('f')
    wear=rng.normal(size=data.shape[:2])*5.75
    grain=rng.normal(size=(1,2048))*1.25
    Image.fromarray(np.clip(data+(wear+grain)[:,:,None],0,255).astype('uint8')).resize(
        (1024,512),Image.Resampling.LANCZOS).save(OUT/'plaques.jpg',quality=92,subsampling=0)


if __name__=='__main__':
    worn()
    sign()

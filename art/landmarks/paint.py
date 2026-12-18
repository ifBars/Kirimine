"""Original surface fields and hand-drawn shop, transit and drink packaging graphics.

Run with a Python interpreter that has NumPy and Pillow. Nothing is read from
disk other than this source. The resulting images are packed into Blender.
"""
from pathlib import Path
import json
import math
import random

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / ".qa" / "landmarks"
OUT.mkdir(parents=True, exist_ok=True)
random.seed(38)
rng = np.random.default_rng(380415)


def fields():
    # Periodic value noise evaluated at a range of physical aspect ratios.
    size = 640
    y, x = np.mgrid[:size, :size].astype('f') / size
    def noise(nx, ny=None, X=x, Y=y):
        ny = ny or nx
        arr = rng.normal(0., 1., (ny, nx)).astype('f')
        def coord(t, n):
            t = t * n
            a = np.floor(t).astype('i')
            w = t-a
            return a % n, (a+1) % n, w*w*(3.-2.*w)
        i, j, a = coord(X, nx)
        k, l, b = coord(Y, ny)
        return ((1.-b)*((1.-a)*arr[k,i]+a*arr[k,j])+b*((1.-a)*arr[l,i]+a*arr[l,j]))
    def save(name, rgb):
        out = np.clip(np.stack(rgb,axis=-1), 0.,255.).astype('uint8')
        Image.fromarray(out).save(OUT/(name+'.jpg'), quality=88, subsampling=0)
    def periodic(x): return np.minimum(np.abs(x), 1.-np.abs(x))
    def sat(f): return np.clip(f,0.,1.)

    base = noise(5)*.38+noise(17)*.25+noise(63)*.24+noise(141)*.17
    grain = rng.normal(size=(size,size))*7.
    streak = 3.*noise(78,5)+2.*noise(299,22)+2.*noise(49,2)
    worn = 217+base*19+grain*.64+streak*.62
    oxide = sat((noise(9)+.56*noise(128,6)+noise(54)*.31+grain*.066-1.73)*.76)
    save('wash', (worn-oxide*39,worn-oxide*58,worn-oxide*74))

    # Long, sinuous growth lines, occasional pin knots and edge checks.
    warped = x + .005*noise(9,3)+.008*noise(3,2)
    knots = 0.
    for nx,ny,r in ((.11,.23,.052),(.56,.7,.041),(.78,.41,.025),(.32,.93,.041)):
        radial = np.sqrt((periodic(x-nx)/r)**2+(periodic(y-ny)/r*.62)**2)
        warped += (x-nx)*np.exp(-radial**2*1.28)*1.42
        knots += 75*np.exp(-radial**2*7.) + 14*np.exp(-radial**2*.72)*np.cos(radial*31.)
    fibre = noise(268,10,warped,y)*14+noise(43,4,warped,y)*14
    rings = np.sin(2*np.pi*(warped*73+.48*noise(28,3)))**7
    cracks = sat((-noise(390,10,warped,y)-1.69)*1.3)
    wood = 210+fibre+grain*.93+rings*9+base*16-knots-62*cracks
    save('grain', (wood+3.,wood-4.,wood-8.))

    stone = 208+base*32+noise(31)*6+noise(235)*13+grain*1.4
    lichen = sat((base*1.28+noise(12)*.52+noise(148)*.29+grain*.035-.65)*1.8)
    veins = np.abs(noise(4)+noise(15)*.22+noise(106)*.086)
    stone -= 22.*np.exp(-veins*15.)
    save('masonry',(stone-lichen*65,stone-lichen*42,stone-lichen*103))

    # A cool dark painted metal interrupted by chalk, rust blooms and run-off.
    metal = 213+base*21+streak*1.49+grain*.88
    rust = sat((noise(7)+.62*noise(161,7)+noise(44)*.35+grain*.069-1.54)*1.48)
    patch = sat((noise(21)*.46+noise(3,5)+grain*.049-1.1)*2.)
    save('sheet',(metal+rust*21+patch*8, metal-rust*79-patch*12, metal-rust*117-patch*28))


# Brush paths in a 20 by 20 cell with y down. These are deliberately painted
# letterforms rather than imported glyphs. Only the inscriptions in our scene
# are defined. Variable pressure gives the tea stop its brushed appearance.
GLYPHS={
  '峠': '1,6 1,16 7,15 7,5 / 4,2 4,15 / 12,1 12,9 / 12,4 18,4 / 8,10 20,9 / 13,10 13,19 / 14,12 19,15',
  'の': '10,4 9,9 7,13 5,15 3,14 2,11 3,8 6,5 10,4 13,4 16,6 18,9 18,12 16,15 13,17 10,18',
  '茶': '1,5 19,4 / 6,1 7,7 / 14,1 13,7 / 10,6 6,10 1,12 / 10,6 14,9 19,11 / 4,13 16,12 / 10,10 10,19 8,18 / 7,15 3,18 / 13,15 17,18',
  '屋': '3,1 18,1 18,5 3,5 / 3,1 3,9 2,15 0,19 / 5,8 19,8 / 10,8 6,12 16,11 / 14,9 18,13 / 11,12 11,18 / 6,15 16,15 / 3,19 19,18',
  '山': '2,7 2,17 18,17 18,7 / 10,2 10,17',
  '場': '1,7 6,7 / 4,2 4,14 / 1,16 6,13 / 9,1 18,1 18,7 9,7 9,1 / 9,4 18,4 / 7,10 20,10 / 11,10 9,13 6,15 / 9,13 19,13 18,19 16,19 / 13,13 11,16 8,18 / 16,13 14,17 12,19',
  '前': '5,1 7,4 / 14,1 12,4 / 1,5 19,5 / 3,19 3,8 10,8 10,19 8,19 / 3,11 10,11 / 3,15 10,15 / 13,8 13,15 / 17,7 17,19 15,19',
  '水': '2,7 7,7 5,12 1,16 / 10,1 10,19 7,18 / 17,4 12,9 / 10,5 13,10 16,14 20,16',
  '川': '4,2 4,10 3,15 1,19 / 10,3 10,16 / 17,1 17,19',
  '口': '3,3 17,3 17,17 3,17 3,3',
  '円': '2,19 2,2 18,2 18,19 15,19 / 10,2 10,10 / 2,10 18,10',
  '千': '17,1 3,4 / 1,9 19,9 / 10,3 10,19',
  '札': '1,6 9,6 / 5,1 5,19 / 5,6 1,14 / 5,7 9,11 / 12,1 12,17 13,18 18,18 19,14',
  '取': '1,2 11,2 / 3,2 3,16 / 3,6 9,6 / 3,10 9,10 / 9,2 9,19 / 1,16 10,14 / 11,4 18,4 17,10 14,15 10,18 / 12,5 14,12 19,18',
  '出': '3,3 3,9 17,9 17,3 / 10,1 10,18 / 2,12 2,18 18,18 18,12',
  '日': '4,1 16,1 16,19 4,19 4,1 / 4,10 16,10',
  '休': '6,1 4,6 1,10 / 4,6 4,19 / 7,7 19,7 / 13,1 13,19 / 12,8 10,13 7,16 / 14,8 16,12 20,16',
  '本': '1,6 19,6 / 10,1 10,19 / 9,6 6,11 1,15 / 11,6 14,11 19,15 / 5,15 15,15',
  '業': '2,1 4,4 / 7,1 7,5 / 12,1 12,5 / 18,1 16,4 / 1,5 19,5 / 6,6 8,9 / 14,6 12,9 / 3,9 17,9 / 4,12 16,12 / 1,15 19,15 / 10,9 10,20 / 9,15 2,19 / 11,15 19,19',
  'そ': '5,3 14,2 4,10 17,8 / 12,9 9,11 8,14 9,16 12,18 15,18',
  'ば': '4,2 2,8 2,14 3,17 5,13 / 7,8 16,7 / 12,3 13,15 12,17 9,18 7,17 7,15 9,14 12,14 17,17 / 15,2 17,5 / 18,1 20,4',
  '峰': '1,5 1,16 6,15 6,5 / 3.5,2 3.5,15 / 12,1 8,5 / 11,2 18,2 15,5 8,8 / 10,4 14,6 20,8 / 9,10 18,10 / 9,13 18,13 / 7,16 20,16 / 13.5,8 13.5,20',
  '霧': '3,1 17,1 / 1,6 1,3 19,3 19,6 / 10,1 10,8 / 4,5 7,5 / 4,7 7,7 / 13,5 16,5 / 13,7 16,7 / 1,9 8,9 5,12 / 3,10 5,12 / 1,12 9,12 7,15 / 5,12 5,19 3,19 / 4,13 1,17 / 12,8 10,11 / 12,9 18,9 15,12 10,14 / 12,10 15,12 20,14 / 10,15 18,15 17,19 15,19 / 14,13.5 13,17 10,19',
  '時': '1,3 6,3 6,17 1,17 1,3 / 1,10 6,10 / 9,4 17,4 / 13,1 13,8 / 7,8 19,8 / 8,12 19,12 / 16,9 16,19 13,19 / 9,14 11,17',
  '刻': '5,1 7,3 / 1,4 13,4 / 7,5 3,9 8,12 / 11,7 7,12 1,15 / 12,12 8,16 2,19 / 9,15 13,19 / 15,4 15,14 / 19,1 19,19 16,19',
  '表': '3,3 17,3 / 4,6 16,6 / 1,9 19,9 / 10,1 10,9 / 9,9 5,13 1,15 / 6,13 6,19 11,17 / 11,10 14,15 19,19 / 17,11 14,14',
}
NUMBERS={
    "0":"123456", "1":"23", "2":"12754", "3":"12734", "4":"6723",
    "5":"16734", "6":"165437", "7":"123", "8":"1234567", "9":"126734",
}
for n,parts in NUMBERS.items():
    segments=['4,2 16,2','16,2 16,10','16,10 16,18','16,18 4,18','4,18 4,10','4,10 4,2','4,10 16,10']
    GLYPHS[n]=' / '.join(segments[int(i)-1] for i in parts)


def text(g, s, x, y, size, fill, weight=1.55, step=1.1, vertical=False, brush=False):
    scale=size/20
    for ch in s:
        for stroke in GLYPHS[ch].split(" / "):
            pts=[(x+float(i)*scale,y+float(j)*scale) for i,j in (p.split(",") for p in stroke.split())]
            w=weight*scale
            if brush:
                travel=0.
                length=sum(math.dist(a,b) for a,b in zip(pts,pts[1:]))
                for a,b in zip(pts,pts[1:]):
                    d=math.dist(a,b)
                    for i in range(max(2,math.ceil(d))):
                        t=i/max(1,math.ceil(d)-1)
                        X=a[0]*(1.-t)+b[0]*t
                        Y=a[1]*(1.-t)+b[1]*t
                        u=(travel+d*t)/length
                        r=w*(.36+.19*math.sin(u*math.pi))*(.9+.17*random.random())
                        g.ellipse((X-r,Y-r*.87,X+r,Y+r*.87),fill=fill)
                    travel+=d
            else:
                g.line(pts,fill,width=max(1,round(w)),joint="curve")
        if vertical: y+=size*step
        else: x+=size*step


def crest(g,x,y,r,c,bg):
    g.ellipse((x-r,y-r,x+r,y+r),fill=c)
    g.polygon([(x-r*.82,y+r*.35),(x-r*.23,y-r*.51),(x+r*.16,y-r*.02),
               (x+r*.39,y-r*.38),(x+r*.85,y+r*.35)],fill=bg)
    g.polygon([(x-r*.55,y+r*.35),(x-r*.25,y-r*.055),(x+r*.06,y+r*.35)],fill=c)


def graphics():
    labels={}
    atlas=Image.new("RGB",(2048,1536),'#544432')
    def put(name,x,y,im,scale=1):
        if scale!=1:
            im=im.resize((im.width//scale,im.height//scale),Image.Resampling.LANCZOS)
        labels[name]=(x,y,*im.size)
        padded=Image.fromarray(np.pad(np.asarray(im),((5,5),(5,5),(0,0)),mode='edge'))
        atlas.paste(padded,(x-5,y-5))

    fg="#f7e7b8"; indigo="#142a39"
    titles=[]
    for style in [0,1]:
        face=Image.new('RGB',(3040,480),'#533424')
        g=ImageDraw.Draw(face)
        for row in range(480):
            l=random.randrange(-12,10)
            g.line((0,row,3040,row),fill=(83+l,51+l,35+l))
        if style==0:
            crest(g,229,240,151,fg,"#583822")
            text(g,'峠の茶屋',562,74,334,fg,2.2,1.68,brush=True)
            text(g,'霧峰',2738,82,154,'#e3c28b',1.45,1.12,True)
        else:
            text(g,'峠の茶屋',204,46,376,fg,2.4,1.94,brush=True)
        for _ in range(2350):
            xx=random.randrange(3040);yy=random.randrange(480)
            g.line((xx,yy,xx+random.randrange(2,12),yy),fill="#7e5b3c",width=random.randrange(1,4))
        titles.append(face)
    trial=Image.new("RGB",(760,320),'#443d32')
    for i,im in enumerate(titles):
        trial.paste(im.resize((760,120),Image.Resampling.LANCZOS),(0,160*i))
        trial.paste(im.resize((156,25),Image.Resampling.LANCZOS),(298,160*i+127))
    trial.save(OUT/'shop-trial.png')
    put('shop',12,12,titles[0],2)
    # Gate plaque and indigo noren, restaurant close notice, small paper lamps.
    def vertical(key,x,y,w,h,s,fg,bg,weight=1.8,brush=True):
        im=Image.new('RGB',(w*2,h*2),bg)
        k=min(w*.79,h/(1.19*len(s)))
        text(ImageDraw.Draw(im),s,w-k,h-(1.1*len(s)-.1)*k,k*2,fg,weight,1.1,True,brush)
        put(key,x,y,im,2)
    vertical('shrine',1548,12,192,420,'霧峰','#f8d883','#101f24',1.34)
    vertical('closed',1756,12,124,460,'本日休業','#f5e4bc','#aa3626',1.64)
    vertical('soba',1896,12,138,292,'そば','#241b17','#fce5bf',2.39)
    vertical('tea',12,270,260,270,'茶','#ece3c0','#193e46',2.55)
    mark=Image.new("RGB",(512,540),'#193e46')
    crest(ImageDraw.Draw(mark),256,270,177,'#ece3c0','#193e46')
    put('curtain',288,270,mark,2)

    # The approach disk deliberately prioritises the bus symbol over the stop name.
    dial=Image.new('RGB',(896,896),'#f3e7cb')
    g=ImageDraw.Draw(dial)
    g.ellipse((8,8,888,888),outline='#a23829',width=33)
    g.rounded_rectangle((282,119,614,436),40,fill=indigo)
    g.rounded_rectangle((306,176,590,320),15,fill=fg)
    g.line((448,176,448,321),indigo,width=12)
    g.rectangle((395,139,500,157),fill=fg)
    for x in [342,554]:
        g.ellipse((x-25,341,x+25,391),fill=fg)
        g.rounded_rectangle((x-32,410,x+32,478),18,fill=indigo)
    text(g,'峠茶屋前',137,501,138,indigo,1.71,1.172)
    g.line((219,677,677,677),fill='#aa3221',width=5)
    text(g,'38',354,693,92,'#a23829',2.8)
    put('bus',560,269,dial,2)

    table=Image.new('RGB',(940,1400),'#eee6ca')
    g=ImageDraw.Draw(table)
    g.rectangle((0,0,940,257),fill=indigo)
    text(g,'時刻表',60,57,143,fg,1.56)
    text(g,'38',647,54,155,fg,2.4, .86)
    text(g,'山場',85,292,91,indigo,1.5)
    text(g,'峠茶屋前',498,292,91,indigo,1.5)
    for i in range(11):
        y=408+i*80
        if not i%2:g.rectangle((39,y,901,y+80),fill='#d1d1c3')
        for x,st in [(95,str(7+i).zfill(2)),(246,'20'),(542,str(7+i).zfill(2)),(693,'45')]:
            text(g,st,x,y+7,67,indigo,2.24,.8)
        for x in [225,672]:
            for v in [28,52]:g.ellipse((x,y+v,x+8,y+v+8),fill=indigo)
    g.rectangle((36,1300,904,1365),fill='#9e3925')
    put('table',1024,272,table,2)
    for k,x,bg in [('water',1510,'#27648e'),('teaBrand',1782,'#ab2722')]:
        logo=Image.new('RGB',(500,864),bg)
        g=ImageDraw.Draw(logo)
        crest(g,250,193,145,fg,bg)
        text(g,'山水' if k=='water' else '峠茶',131,381,214,fg,2.1,1.05,True,True)
        put(k,x,492,logo,2)

    # Packaging strips are unwrapped around the can, centered on the front.
    palette=['bd3022','f7cc53','ded7b5','4b844f','194e74','2e2926','758d3d','deb247','98c6cc','6e2824','e8e1c2','b84623']
    for i,base in enumerate(palette):
        bg='#'+base
        fg2=fg if i not in [1,2,7,8,10] else indigo
        label=Image.new('RGB',(592,320),bg)
        g=ImageDraw.Draw(label)
        g.rectangle((0,22,592,32),fill=fg2)
        g.rectangle((0,284,592,294),fill=fg2)
        if i%3==0:
            crest(g,296,109,57,fg2,bg)
            text(g,'山水' if i<6 else '山茶',201,173,88,fg2,2.1,brush=True)
        elif i%3==1:
            g.polygon([(0,200),(0,246),(592,116),(592,70)],fill=fg2)
            g.ellipse((214,74,378,238),fill=fg2,outline=bg,width=10)
            text(g,'茶',236,97,117,bg,2.1,brush=True)
        else:
            text(g,'峠' if i<6 else '水',214,63,158,fg2,2.25,brush=True)
            for j in range(3):
                g.line((131+j*8,238+j*10,468-j*8,238+j*10),fill=fg2,width=4)
        for j in range(19):
            g.line((63+j*4,165,63+j*4,256),fill=fg2,width=1+(j%3))
        put('can'+str(i),12+(i%3)*315,735+(i//3)*186,label,2)
    for i in range(2):
        price=Image.new('RGB',(420,144),'#245b91' if not i else '#ad3026')
        text(ImageDraw.Draw(price),'120' if not i else '140',56,8,129,fg,2.73,.85)
        put('cost'+str(i),1024+i*228,998,price,2)

    # A roadside cycling and walking map with a stylised summit contour.
    poster=Image.new('RGB',(820,806),'#d6cdb4')
    g=ImageDraw.Draw(poster)
    g.ellipse((435,54,689,308),fill='#c05034')
    for i,col in enumerate(['#abb8ab','#6f8b82','#33565c','#193b44']):
        g.polygon([(0,255+i*51),(91,142+i*48),(221,231+i*52),(382,115+i*51),
                   (515,251+i*72),(739,151+i*77),(820,184+i*61),(820,806),(0,806)],fill=col)
    text(g,'霧峰峠',70,519,196,'#f7eaca',1.32,1.19,brush=True)
    put('travel',1026,1096,poster,2)

    # Window graphic used as a recessed machine display surround.
    for i,bg in enumerate(['#245477','#aa311f']):
        im=Image.new('RGB',(510,288),bg)
        g=ImageDraw.Draw(im)
        crest(g,87,144,59,fg,bg)
        text(g,'山水' if i==0 else '峠茶',169,72,138,fg,2.1,1.09,False,True)
        put('brand'+str(i),1492+i*278,995,im,2)

    # A separate set of coin, bill and contactless instructions lives below
    # the drink marquees. Artwork is packed once for both machine variants.
    ink='#26313a'
    linen='#e9e5d2'
    im=Image.new('RGB',(318,95),'#101c21')
    g=ImageDraw.Draw(im)
    text(g,'888',6,10,75,'#203433',2.6,.77)
    text(g,'0',177,10,75,'#ff684c',2.7)
    text(g,'円',255,35,46,'#f5bd86',1.8)
    g.rectangle((17,78,140,83),fill='#397562')
    put('credit',1488,1157,im)
    im=Image.new('RGB',(192,95),ink)
    g=ImageDraw.Draw(im)
    text(g,'千円札',54,25,43,linen,1.8,1.04)
    g.polygon([(23,13),(41,43),(31,43),(31,72),(15,72),(15,43),(6,43)],fill='#9dd268')
    put('cash',1821,1157,im)

    im=Image.new('RGB',(144,144),'#22678b')
    g=ImageDraw.Draw(im)
    g.rounded_rectangle((15,61,130,129),radius=9,outline=linen,width=7)
    g.rectangle((18,81,129,92),fill=linen)
    for i in (0,19):
        g.arc((31-i,20-i*.56,113+i,101+i),217,323,fill=linen,width=7)
    put('card',1488,1269,im)
    im=Image.new('RGB',(376,144),linen)
    g=ImageDraw.Draw(im)
    g.rectangle((0,0,376,38),fill='#b84026')
    text(g,'38',54,4,29,linen,2.6,.9)
    g.rectangle((102,15,362,21),fill=linen)
    crest(g,25,19,14,linen,'#b84026')
    for i in range(67):
        x=16+i*5.15
        g.line((x,50,x,91),ink,width=random.randint(1,4))
    text(g,'28341401537082',17,101,33,ink,2.5,.755)
    put('serial',1649,1269,im)
    im=Image.new('RGB',(361,90),ink)
    g=ImageDraw.Draw(im)
    text(g,'取出口',73,13,62,linen,1.55,1.23)
    for x in [42,317]:
        g.polygon([(x-17,33),(x+17,33),(x,57)],fill='#eaaf53')
    put('pickup',1488,1432,im)
    im=Image.new('RGB',(161,90),'#2e6455')
    g=ImageDraw.Draw(im)
    g.rounded_rectangle((26,23,59,77),radius=4,fill=linen)
    g.line((25,17,60,17),fill=linen,width=4)
    g.polygon([(76,76),(76,34),(87,23),(87,10),(100,10),(100,23),(111,34),(111,76)],fill=linen)
    g.polygon([(119,47),(132,47),(132,22),(141,22),(141,47),(153,47),(136,67)],fill=linen)
    put('recycle',1869,1432,im)

    # Irregular ink wear, including browning at the edges of vintage prints.
    data=np.asarray(atlas).astype('f')
    data+=rng.normal(0.,2.35,data.shape[:2])[:,:,None]
    atlas=Image.fromarray(np.clip(data,0,255).astype('uint8'))
    atlas.save(OUT/'artwork.jpg',quality=88,subsampling=0)
    (OUT/'atlas.json').write_text(json.dumps(labels,indent=2),encoding='utf-8')


if __name__=='__main__':
    fields()
    graphics()

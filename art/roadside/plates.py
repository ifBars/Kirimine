"""Original painted graphics for the Kirimine roadside set.

Run directly with Python, Pillow and numpy. No fonts, photos, or downloads.
The resulting atlas is packed into the native model and its GLB export.
"""
from pathlib import Path
from math import sin, cos, pi
from random import Random
from PIL import Image, ImageDraw
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
QA = ROOT / ".qa" / "roadside"
QA.mkdir(parents=True, exist_ok=True)
S = 4
BLUE = "#124897"
MILK = "#f5f4e8"
INK = "#1a2021"
AMBER = "#f9bc13"
RUBY = "#cb251b"

# A small monoline alphabet. Height to the baseline is 100. A few glyphs have
# overshoots and descenders. Each pair of coordinates follows a pen movement.
latin = {
    "K": (68, [[0,0,0,100],[66,0,3,59],[24,40,68,100]]),
    "P": (63, [[0,100,0,0,37,0,53,5,62,17,62,36,53,50,37,55,0,55]]),
    "Y": (70, [[0,0,35,52,70,0],[35,52,35,100]]),
    "a": (51, [[4,38,13,31,35,31,46,37,50,48,50,100],[49,52,13,61,2,69,0,78,3,92,15,100,29,100,48,88]]),
    "b": (52, [[0,0,0,100],[0,44,14,33,30,31,44,38,52,53,52,77,45,94,28,100,15,98,0,87]]),
    "e": (52, [[0,63,52,63,52,52,45,39,32,31,17,31,5,41,0,55,0,76,6,91,19,99,34,99,49,91]]),
    "i": (4, [[2,33,2,100],[2,0,2,3]]),
    "m": (83, [[0,32,0,100],[0,44,16,31,30,31,39,37,42,49,42,100],[42,44,58,31,72,31,80,37,83,49,83,100]]),
    "n": (47, [[0,32,0,100],[0,44,16,31,30,31,43,38,47,49,47,100]]),
    "r": (34, [[0,32,0,100],[0,52,10,40,23,32,34,32]]),
    "s": (48, [[45,38,32,31,15,31,4,38,2,46,5,55,17,61,36,67,45,73,48,82,45,92,32,100,14,99,0,92]]),
    "0": (61, [[0,28,6,11,17,2,31,0,44,2,55,11,61,28,61,72,55,89,44,98,31,100,17,98,6,89,0,72,0,28]]),
    "3": (58, [[2,13,12,4,26,0,40,2,51,10,55,23,52,36,42,45,28,49,17,49],[29,49,43,52,54,61,58,75,54,89,42,98,25,100,11,97,0,87]]),
    "8": (61, [[31,48,13,41,6,32,5,19,9,10,18,3,31,0,44,3,53,10,57,19,56,32,49,41,31,48,11,57,2,68,0,80,5,91,15,98,31,100,46,98,56,91,61,80,59,68,50,57,31,48]]),
    " ": (20, [])
}

kanji = {
    "霧":[[14,5,86,5],[6,31,6,15,94,15,94,30],[50,5,50,37],
          [16,23,38,23],[16,32,38,32],[61,23,83,23],[61,32,83,32],
          [7,43,42,43,28,56],[17,48,29,56],[4,57,43,57,37,70],
          [23,57,23,94,14,93],[22,60,14,74,4,83],
          [60,39,50,51,43,56],[55,46,95,46],[85,47,78,55,65,63,45,68],
          [55,49,66,57,78,63,96,67],[47,75,88,75,84,94,72,94],[65,68,61,80,52,89,39,96]],
    "峰":[[5,23,5,81,31,81,31,23],[18,6,18,80],
          [56,4,47,16,37,22],[52,11,85,11,78,22,60,33,36,41],[46,18,62,29,78,36,96,39],
          [43,47,88,47],[41,62,89,62],[36,78,94,78],[65,37,65,96]],
    "峠":[[6,24,6,80,34,80,34,24],[20,6,20,80],
          [41,46,96,46],[62,4,62,46],[62,22,90,22],[62,46,62,96],[64,60,90,77]],
    "山":[[11,26,11,90],[11,83,89,83],[89,26,89,90],[50,6,50,83]],
    "場":[[5,35,34,35],[20,7,20,76],[4,82,34,70],
          [43,8,85,8,85,38,43,38,43,8],[43,23,85,23],[32,48,96,48],
          [52,49,42,61,28,71],[44,61,93,61,88,91,85,95,76,95],
          [61,62,52,75,36,85],[78,62,69,81,54,95]],
    "注":[[10,8,26,22],[5,35,23,46],[7,89,25,61],[49,4,69,19],
          [36,28,90,28],[63,29,63,90],[40,58,87,58],[31,90,96,90]],
    "意":[[49,3,52,12],[13,13,88,13],[31,14,38,27],[70,14,63,27],
          [5,27,96,27],[21,38,80,38,80,66,21,66,21,38],[22,52,79,52],
          [19,74,12,86,6,92],[33,74,33,88,37,93,65,93,72,87,73,82],
          [48,72,58,81],[80,73,95,88]],
    "県":[[31,8,80,8,80,52,31,52,31,8],[32,22,79,22],[32,37,79,37],
          [13,15,13,64,95,64],[54,64,54,95],[34,74,15,91],[72,74,92,91]],
    "道":[[8,7,25,24],[5,44,22,44,22,79,6,93],[22,79,36,88,52,92,94,92],
          [42,5,51,17],[78,5,70,17],[30,17,95,17],[62,18,55,31],
          [40,31,86,31,86,78,40,78,40,31],[41,47,86,47],[41,62,86,62]],
}


def path(d,coords,tint,w):
    points=[(round(x),round(y)) for x,y in coords]
    lw=max(1,round(w))
    d.line(points,tint,lw,joint="curve")
    r=lw*.47
    for x,y in (points[0],points[-1]):
        d.ellipse((x-r,y-r,x+r,y+r),tint)


def word(d,chars,cx,cy,h,tint,thick=None,spacing=None):
    jp=chars[0] in kanji
    if thick is None: thick=6.7 if jp else 13.
    if spacing is None: spacing=15 if jp else 30
    layout=[(100,kanji[c]) if c in kanji else latin[c] for c in chars]
    total=sum(width for width,_ in layout)+spacing*(len(layout)-1)
    size=h/100
    x=cx-total*size*.5
    y=cy-h*.5
    for width,strokes in layout:
        for stroke in strokes:
            path(d,[(x+a*size,y+b*size) for a,b in zip(stroke[::2],stroke[1::2])],tint,thick*size)
        x+=size*(width+spacing)
    return (total+thick)*size


def shield(d,cx,cy,w,simple=False):
    # Wide, flat-topped prefectural hexagon with clipped corners.
    for scale,c in [(1,MILK),(.934,BLUE)]:
        pts=[(cx+cos(i*pi/3)*w*.5*scale,cy+sin(i*pi/3)*w*.5*scale) for i in range(6)]
        d.polygon(pts,c)
    word(d,"38",cx,cy,w*(.33 if not simple else .398),MILK,15.5)
    if not simple:
        for y,text in [(-.294,"県道"),(.293,"霧峰")]:
            word(d,text,cx,cy+y*w,w*.122,MILK,6.4,18)


def guide(sz,kirimine=True,option=1):
    w,h=sz
    img=Image.new("RGB",sz,BLUE)
    d=ImageDraw.Draw(img)
    b=w*.019
    d.rounded_rectangle((b,b,w-b,h-b),radius=w*.022,outline=MILK,width=round(w*.009))
    # Permanent route identity and straight-ahead indication.
    mx=w*.165
    d.polygon([(mx,h*.113),(mx+w*.082,h*.385),(mx+w*.022,h*.329),
               (mx+w*.022,h*.568),(mx-w*.022,h*.568),(mx-w*.022,h*.329),(mx-w*.082,h*.385)],MILK)
    shield(d,mx,h*.68,w*.19,True)
    caption="Kirimine Pass" if kirimine else "Yamaba"
    jp="霧峰峠" if kirimine else "山場"
    x=w*.609
    k=[.40,.38,.367][option]
    l=[.106,.145,.175][option]
    if not kirimine: l*=1.26
    word(d,jp,x,h*(.381 if option==0 else .357),h*k,MILK,6.65,20 if kirimine else 48)
    word(d,caption,x,h*(.764 if option==0 else .754),h*l,MILK,[12.2,14.25,15][option],28)
    return img


def wind(sz,which):
    w,h=sz
    img=Image.new("RGB",sz,AMBER)
    d=ImageDraw.Draw(img)
    def p(x,y):return (w*x/100,h*y/100)
    path(d,[p(50,5),p(95,50),p(50,95),p(5,50),p(50,5)],INK,.020*w)
    if which=="bend":
        track=[p(57,72),p(57,52),p(56,47),p(52,43),p(47,41),p(38,41)]
        tip=[p(43,29),p(25,41),p(43,53)]
    elif which=="double":
        track=[p(49,76),p(54,70),p(58,65),p(59,60),p(56,55),p(44,47),
               p(39,42),p(39,37),p(42,34),p(48,31),p(50,31)]
        tip=[p(49,21),p(66,31),p(49,41)]
    elif which=="pin":
        track=[p(62,67),p(62,43)]+[p(50+12*cos(i*pi/16),43-12*sin(i*pi/16)) for i in range(1,17)]+[p(38,54)]
        tip=[p(27,50),p(38,67),p(49,50)]
    path(d,track,INK,.084*w)
    d.polygon(tip,INK)
    return img


def art(w,h,kind):
    if kind=="Kirimine":return guide((w,h))
    if kind=="Yamaba":return guide((w,h),False)
    if kind in ("bend","double","pin"):return wind((w,h),kind)
    img=Image.new("RGB",(w,h),MILK)
    d=ImageDraw.Draw(img)
    if kind=="limit":
        d.ellipse((0,0,w,h),RUBY)
        r=w*.096
        d.ellipse((r,r,w-r,h-r),MILK)
        word(d,"30",w*.5,h*.50,h*.394,"#1e397b",16,31)
    if kind=="route":shield(d,w/2,h/2,w*.99)
    if kind=="caution":
        d.polygon([(w*.5,h*.04),(w*.833,h*.299),(w*.593,h*.255),(w*.593,h*.405),
                   (w*.406,h*.405),(w*.406,h*.255),(w*.167,h*.299)],RUBY)
        word(d,"注",w*.5,h*.578,w*.705,INK,9)
        word(d,"意",w*.5,h*.837,w*.705,INK,7.5)
    if kind=="chevron":
        d.rectangle((w*.032,w*.032,w*.968,h-w*.032),fill=RUBY)
        d.polygon([(w*.514,h*.057),(w*.097,h*.057),(w*.511,h*.5),(w*.097,h*.943),
                   (w*.514,h*.943),(w*.928,h*.5)],MILK)
    if kind=="tab":
        d.rectangle((0,0,w,h*.235),fill=BLUE)
        word(d,"県道",w*.5,h*.124,w*.27,MILK,7.8)
        word(d,"38",w*.5,h*.406,w*.407,INK,13)
        d.rectangle((w*.08,h*.568,w*.92,h*.576),fill=BLUE)
        word(d,"霧峰",w*.5,h*.709,w*.375,INK,6)
        for j in range(5):
            x=(.1+.17*j)*w
            d.rectangle((x,.867*h,x+.124*w,.939*h),fill=INK)
    if kind=="bands":
        d.rectangle((0,0,w,h),fill="#2e3030")
        for i in range(-6,13):
            u=i*h*.256
            d.polygon([(0,u),(w,u-w*1.1),(w,u-w*1.1+h*.135),(0,u+h*.135)],"#db9f17")
    return img


def aged(img,seed):
    """Light mottling of screen ink, oxidised edge, and hairline vertical rain streaks."""
    w,h=img.size
    rng=np.random.default_rng(seed)
    field=np.float32(img)
    grain=rng.normal(size=(h,w)).astype("f")
    def scale(a,b):
        return np.float32(Image.fromarray(rng.normal(0,1,(b,a)).astype("f")).resize((w,h),Image.Resampling.BICUBIC))
    film=.976+.022*scale(34,16)+.014*grain+.011*scale(w//2,5)
    field*=film[...,None]
    field[:,:,0]+=np.maximum(0,grain*2)
    field[:,:,2]-=7*np.maximum(0,scale(36,30))
    out=Image.fromarray(np.clip(field,0,255).astype('uint8'))
    d=ImageDraw.Draw(out,'RGBA')
    random=Random(seed)
    for _ in range(w*h//275):
        x,y=random.randrange(w),random.randrange(h)
        d.line((x,y,x+random.uniform(-1,1),y+random.uniform(.6,3.5)),(52,39,20,random.randrange(12,90)))
    return out


def main():
    # Compare legibility at full size and a modest on-approach projection.
    review=Image.new("RGB",(1230,1470),"#1a201a")
    for opt in range(3):
        im=guide((1024*S,472*S),True,opt)
        review.paste(im.resize((1024,472),Image.Resampling.LANCZOS),(0,opt*490))
        review.paste(im.resize((180,83),Image.Resampling.LANCZOS),(1036,opt*490+150))
    review.save(QA/'layouts.png')
    atlas=Image.new("RGB",(2048,1536),"#807c64")
    from layout import BOXES
    for idx,(key,(x,y,w,h)) in enumerate(BOXES.items()):
        plate=art(w*S,h*S,key).resize((w,h),Image.Resampling.LANCZOS)
        result=aged(plate,747+idx)
        atlas.paste(result,(x,y))
        for u in (0,w-1):
            atlas.paste(result.crop((u,0,u+1,h)).resize((6,h)),(x+(w if u else -6),y))
        for v in (0,h-1):
            atlas.paste(result.crop((0,v,w,v+1)).resize((w,6)),(x,y+(h if v else -6)))
    atlas.save(QA/'plates.jpg',quality=87,subsampling=0,optimize=True)
    atlas.resize((1228,921),Image.Resampling.LANCZOS).save(QA/'flat.png')


if __name__=="__main__":
    main()

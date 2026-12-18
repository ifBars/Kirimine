"""Render companion art from a separate open-matte exposure on the pass."""
from pathlib import Path
import json,sys
import numpy as np
import cv2
from titles import WORK, BASE, lettering, subtitle, smooth
from colour import Timing
from finish import DEST

def poster(path,width):
    h=width*9//16
    q=json.loads((path/'shot.json').read_text())['settings']
    raw=cv2.imread(str(path/'0000.jpg'))
    assert raw.shape[:2]==(2160,3840)
    t=Timing(width,h)
    frame=t.grade(raw,q,8).astype('f')
    y=np.linspace(0,1,h,dtype='f')[:,None]
    x=np.linspace(0,1,width,dtype='f')[None,:]
    # Keep a convincing low-angle view of the cars, and burn the top in
    # a little further to let the title read even at 320px in a feed.
    night=q.get('night')
    toplight=np.exp(-((x-.5)**2*6.725+(y-.225)**2*16.7))
    low=1-smooth(0,.535,y)
    if night:
        frame*=((1.126-.51*low)*(1-.23*toplight))[:,:,None]
    else:
        frame*=((1.035-.48*low)*(1-.41*toplight))[:,:,None]
    frame*=(1-.112*smooth(.8,1,y))[:,:,None]
    frame+=low[:,:,None]*np.float32([7.4,2.6,.69])
    mw=width*.532
    cy=h*.211
    mh=lettering(frame,width*.5,cy,mw)
    subtitle(frame,width*.5,cy+mh*.854,mw,1,True)
    return np.clip(frame+.5,0,255).astype('uint8')
if __name__=='__main__':
    if len(sys.argv)>1:
        pics=[poster(WORK/'master'/n,640) for n in sys.argv[1:]]
        canvas=np.vstack([np.hstack(pics[k:k+2]) for k in range(0,len(pics),2)])
        cv2.imwrite(str(WORK/'roughcovers.jpg'),canvas,[cv2.IMWRITE_JPEG_QUALITY,94])
    else:
        DEST.mkdir(parents=True,exist_ok=True)
        frame=poster(WORK/'master/keyart',3840)
        cv2.imwrite(str(DEST/'One-More.png'),frame,[cv2.IMWRITE_PNG_COMPRESSION,5])
        small=cv2.resize(frame,(1920,1080),interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(DEST/'One-More.jpg'),small,[cv2.IMWRITE_JPEG_QUALITY,94])

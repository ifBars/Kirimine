"""Decode the deliverables, verify the frame clock and sound alignment, and
make editorial contact sheets. Does not need the game or any model weights.
"""
import json, re, subprocess as sp, sys, wave
from pathlib import Path
import cv2
import numpy as np
from finish import DEST, WORK, EDIT, COUNT, PRINTS
from captions import subtitles

QC=WORK/'review'
QC.mkdir(parents=True,exist_ok=True)
FR=24
W,H=480,202
def check(command):
    return sp.check_output(command).decode('utf8')

def textlines(subs):
    return [s.strip() for s in subs.splitlines() if s.strip() and not s.strip().isdigit() and '-->' not in s]
def measure(name,w,h):
    file=DEST/(name+'.mp4')
    info=json.loads(check(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(file)]))
    v,a,s=info['streams']
    assert v['codec_name']=='h264' and v['pix_fmt']=='yuv420p'
    assert v['width']==w and v['height']==h and v['r_frame_rate']=='24/1'
    assert all(v[k]=='bt709' for k in ('color_space','color_transfer','color_primaries'))
    assert int(v['nb_frames'])==COUNT and v['color_range']=='tv'
    assert a['codec_name']=='aac' and a['sample_rate']=='48000' and a['channels']==2
    assert s['codec_name']=='mov_text' and s['disposition']['default']==0 and s['tags']['language']=='eng'
    for data in (v,a,info['format']):assert abs(float(data['duration'])-COUNT/FR)<.001
    packets=json.loads(check(['ffprobe','-v','error','-select_streams','v:0','-show_entries',
                              'packet=pts_time,flags','-of','json',str(file)]))['packets']
    assert len(packets)==COUNT
    pts=sorted(float(q['pts_time']) for q in packets)
    assert max(abs(t-i/FR) for i,t in enumerate(pts))<.000005
    keyframes={round(float(q['pts_time'])*FR) for q in packets if 'K' in q['flags']}
    assert all(q['at'] in keyframes for q in EDIT)
    with open(file,'rb') as f:
        head=f.read(1024*512)
        assert 0<head.index(b'moov')<head.index(b'mdat')
    base=['ffmpeg','-hide_banner','-nostats','-xerror','-nostdin','-i',str(file)]
    subs=check(base+['-loglevel','error','-map','0:s:0','-f','srt','pipe:1'])
    assert textlines(subs)==textlines((DEST/'One-More.en.srt').read_text('utf8'))
    # Check all decoded samples against the approved mix in consecutive windows.
    target=QC/(name+'.wav')
    loud=sp.run(base+['-map','0:a:0','-y','-ar','48000','-ac','2','-c:a','pcm_s24le',str(target),
                     '-map','0:a:0','-af','ebur128=peak=true:framelog=verbose','-f','null','-'],
                check=True,stderr=sp.PIPE).stderr.decode('utf8',errors='replace')
    lufs,spread,peak=[float(re.findall(k+r':\s+(-?[0-9.]+)',loud)[-1]) for k in ('I','LRA','Peak')]
    assert -16<lufs<-12 and peak<-.3
    import soundfile as sf
    y,sr=sf.read(target,dtype='float32')
    ref,_=sf.read(WORK/'mix/One-More.wav',dtype='float32')
    assert len(ref)<=len(y)<len(ref)+1024
    y=y[:len(ref)]
    def corr(u,v):return float(np.sum(u*v)/np.sqrt(np.sum(u*u)*np.sum(v*v)))
    alignment=[corr(y[i:i+sr],ref[i:i+sr]) for i in range(0,len(ref),sr) if np.max(abs(ref[i:i+sr]))>.002]
    assert min(alignment)>.94
    rms=lambda x:float(20*np.log10(max(1.e-7,np.sqrt(np.mean(x*x)))))
    # Check both the music alone and the decoded mix. A voice can conceal
    # a missing bed in a measurement of the combined signal.
    score,clock=sf.read(WORK/'mix/score.wav',dtype='float32')
    assert clock==sr and score.shape==y.shape
    def section(x,a,b):
        return x[round(a*sr):round(b*sr)]
    def quietest(x,start,end,hz=10):
        i=sr//hz
        return min(rms(x[j:j+i]) for j in range(round(start*sr),round(end*sr)-i+1,i))
    floor=quietest(y,0,58.5)
    bed=quietest(score,0,55.9)
    assert floor>-48 and bed>-49,(floor,bed)
    # Keep the engine return, rain and idle alive all the way into the pass.
    cars,rate=sf.read(WORK/'mix/cars.wav',dtype='float32')
    assert rate==sr and cars.shape==y.shape
    bridge=quietest(y,52.25,57.5,20)
    assert bridge>-46 and quietest(cars,52.25,57.5,20)>-43,bridge
    # The score holds through the beam at 51.69 and is still ringing when
    # the picture cuts. Catch either a hole or an extra hit on that beat.
    beam=[rms(section(score,t,t+.125)) for t in np.arange(51.,52.,.125)]
    assert max(beam)-min(beam)<4 and min(beam)>-25,beam
    releases=[rms(section(score,t,t+.125)) for t in np.arange(52.,52.875,.125)]
    assert all(0<a-b<6 for a,b in zip(releases,releases[1:])),releases
    assert -42<releases[-1]<-30 and quietest(score,52.875,54.575)>-42,releases
    tail={}
    for key,a,b,lo,hi in [
        ('runout',52.27,52.39,-29,-18), ('braking',52.51,52.63,-33,-20),
        ('portal',52.866,53.12,-37,-21), ('record',53.16,54.22,-24,-11),
        ('idle',54.67,55.95,-42,-25), ('answer',56.47,57.02,-29,-9),
        ('lift',57.287,57.444,-44,-26), ('pass',57.526,58.454,-21,-7),
        ('title',58.501,59.747,-21,-7)]:
        level=rms(section(y,a,b))
        assert lo<level<hi,(key,level)
        tail[key]=round(level,2)
    assert rms(section(score,56.5,57.465))<-57
    assert tail['pass']-tail['lift']>17 and tail['pass']-tail['idle']>13,tail
    assert rms(y[-round(.085*sr):])<-61
    return dict(file=file.name,bytes=file.stat().st_size,frames=len(pts),keyframes=len(keyframes),
                floor_100ms=round(floor,2),music_floor_100ms=round(bed,2),
                finish_floor_50ms=round(bridge,2),ending_dbfs=tail,
                stereo_correlation=round(corr(y[:,0],y[:,1]),3),lufs=lufs,range_lu=spread,dbtp=peak,
                worst_second_correlation=round(min(alignment),5),captions=textlines(subs))
def check_excerpt(name):
    """The short cut must contain the same pictures and land on the same beats."""
    import soundfile as sf
    path=DEST/(name+'.mp4')
    ending=name=='One-More-Finish'
    marks={q['id']:q['at'] for q in EDIT}
    first=marks['hold' if ending else 'ruby']
    streams=json.loads(check(['ffprobe','-v','error','-show_streams','-of','json',str(path)]))['streams']
    v,a=streams[:2]
    assert (v['width'],v['height'],v['r_frame_rate'])==(1920,804,'24/1')
    last=first+int(v['nb_frames'])
    if ending:
        assert last==COUNT and len(streams)==3
        s=streams[2]
        assert s['disposition']['default']==0 and s['tags']['language']=='eng'
        subs=check(['ffmpeg','-v','error','-i',str(path),'-map','0:s:0','-f','srt','pipe:1'])
        lines=json.loads((WORK/'mix/lines.json').read_text('utf8'))
        expected=subtitles(lines,first/FR,last/FR)
        assert subs.split()==expected.split() and len(textlines(subs))==2
    else:
        assert 17<=last-marks['runout']<=21 and len(streams)==2
    assert all(abs(float(s['duration'])-(last-first)/FR)<.001 and float(s['start_time'])==0 for s in streams[:2])
    assert a['codec_name']=='aac' and int(a['sample_rate'])==48000 and a['channels']==2
    def digest(file,*args):
        return check(['ffmpeg','-v','error','-xerror','-threads','4','-i',str(file),'-map','0:v:0',
                      *args,'-fps_mode','passthrough','-f','hash','-hash','sha256','-']).strip()
    tag=digest(path)
    assert tag==digest(DEST/'One-More-HD.mp4','-vf',f'trim=start_frame={first}:end_frame={last},setpts=PTS-STARTPTS')
    pcm=sp.check_output(['ffmpeg','-v','error','-xerror','-i',str(path),'-map','0:a:0','-f','f32le','-'])
    decoded=np.frombuffer(pcm,'<f4').reshape(-1,2)
    sr=48000
    target,rate=sf.read(WORK/'mix/One-More.wav',start=first*sr//FR,stop=last*sr//FR,dtype='float32')
    assert rate==sr and len(target)<=len(decoded)<len(target)+1024
    # The short mix uses linear entry and exit fades where it leaves the main edit.
    k=np.arange(len(target))
    release=.08 if ending else .36
    target*=np.minimum(1,np.minimum(k/(sr*.1),(len(k)-k)/(sr*release)))[:,None]
    y=decoded[:len(target)]
    corr=float(np.sum(y*target)/np.sqrt(np.sum(y*y)*np.sum(target*target)))
    assert corr>.995,corr
    return dict(file=path.name,frames=last-first,pixels=tag,correlation=round(corr,6))

def plates(name):
    file=DEST/(name+'.mp4')
    cmd=['ffmpeg','-v','error','-threads','5','-xerror','-nostdin','-i',str(file),'-map','0:v:0',
         '-vf',f'scale={W}:{H}:flags=area:in_color_matrix=bt709,format=bgr24','-f','rawvideo','pipe:1']
    prev=None;res=[];pairs=[];ending=[];shots=[];peaks=[]
    def stamp(im,t):
        a=cv2.copyMakeBorder(im,21,0,0,0,cv2.BORDER_CONSTANT,value=(18,16,15))
        cv2.putText(a,t,(5,15),cv2.FONT_HERSHEY_SIMPLEX,.43,(210,219,230),1,cv2.LINE_AA)
        return a
    with sp.Popen(cmd,stdout=sp.PIPE) as video:
        for q in EDIT:
            label=q['id'];maximum=0.;mads=[]
            for k in range(q['n']):
                f=q['at']+k
                buf=video.stdout.read(W*H*3)
                im=np.frombuffer(buf,'u1').reshape(H,W,3)
                luma=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
                if 14*FR<=f<58.5*FR:
                    assert q['type']=='plate' and float(luma.mean())>4,(name,label,k)
                if q['type']=='black':assert float(luma.mean())<2.1,(name,label,k)
                if q['type']=='plate':
                    assert float(luma.std())>2.5,(name,label,k)
                    if k>0:
                        diff=float(cv2.absdiff(im,prev).mean())
                        maximum=max(diff,maximum)
                        mads.append(diff)
                        assert diff>0,(name,label,k)
                        if diff>40:peaks.append((label,k,round(diff,2)))
                if not k and prev is not None:
                    pair=np.hstack([stamp(prev,f'{previous}   {f-1}'),stamp(im,f'{label}   {f/24:.3f}s')])
                    pairs.append(pair)
                if k==q['n']//2 and q['type']!='black':shots.append(stamp(im,label))
                if (f>=51*24 and f<57.5*24 and (f%8==0 or f==1253)) or 1380<=f<=1415 and f%2==0 or f in (1424,1436,1450,1466,1499,1548,1559):
                    ending.append(stamp(im,f'{label}   {f/24:.3f}s'))
                prev=im.copy()
            previous=label
            if mads:res.append(dict(shot=label,min=round(min(mads),3),max=round(maximum,3)))
        assert not video.stdout.read(1) and video.wait()==0
    def sheets(pics,basename,cols,rows=6):
        for j in range(0,len(pics),rows*cols):
            v=pics[j:j+rows*cols]
            while len(v)%cols:v.append(np.zeros_like(v[0]))
            board=np.vstack([np.hstack(v[k:k+cols]) for k in range(0,len(v),cols)])
            cv2.imwrite(str(QC/(basename+'-'+str(j//(rows*cols))+'.jpg')),board,[cv2.IMWRITE_JPEG_QUALITY,94])
    if name==PRINTS[0][0]:
        sheets(pairs,'cuts',2,7)
        sheets(ending,'ending',4,6)
        sheets(shots,'print',3)
    return dict(motion=res,largest_changes=peaks)
if __name__=='__main__':
    for name,w,h,*_ in PRINTS:
        if len(sys.argv)>1 and sys.argv[1]!=name:continue
        r=measure(name,w,h)
        print(r,flush=True)
        r.update(plates(name))
        (QC/(name+'.json')).write_text(json.dumps(r,indent=2))
        print('Decode verified',name,'| Fast exposure changes',r['largest_changes'],flush=True)
    for name in ('One-More-Hairpin','One-More-Finish'):
        if len(sys.argv)>1 and sys.argv[1]!=name:continue
        r=check_excerpt(name)
        (QC/(name+'.json')).write_text(json.dumps(r,indent=2))
        print('Excerpt verified',r,flush=True)

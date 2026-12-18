"""Grade and encode both scope releases from the same 4K negative.
Run in project root. 'print' makes pictures, 'mux' replaces audio and captions
without a generation change. 'check' only checks the source negative.
"""
from pathlib import Path
import argparse, json, subprocess as sp, time, wave, shutil
import cv2
import numpy as np
from colour import Timing
from captions import subtitles
from titles import WORK,Optical

ROOT=WORK.parents[1]
DEST=ROOT/'art/trailer'
BASE=WORK/'delivery'
EDIT=json.loads((WORK/'edit.json').read_text())
COUNT=sum(q['n'] for q in EDIT)
MASTER=(3840,1608)
PRINTS=[('One-More',*MASTER,'5.1',14.75,'slow',7),('One-More-HD',1920,804,'4.1',17.85,'slow',4)]
LOGLEVEL=['-loglevel','error','-hide_banner','-nostdin','-y']
def check():
    at=0
    assert len(set(q['id'] for q in EDIT))==len(EDIT)
    for q in EDIT:
        assert q['at']==at and q['n']>0
        at+=q['n']
        if q['type']!='plate':continue
        name=q['id']
        root=WORK/'master'/name
        report=json.loads((root/'shot.json').read_text())
        assert report['gl']==0 and report['peak']==0 and report['gap']>1.,name
        assert {**report['settings'],'at':q['at']}==q,name
        assert (report['width'],report['height'])==MASTER
        assert len(report['records'])==q['n']
        for i,z in enumerate(report['records']):
            assert z['frame']==i and (root/f'{i:04}.jpg').is_file()
            if i:assert z['source']>report['records'][i-1]['source']
    assert COUNT==at
    print(sum(q['type']=='plate' for q in EDIT),'shots,',COUNT,'frames,',COUNT/24,'s')
    with wave.open(str(WORK/'mix/One-More.wav'),'rb') as f:
        assert (f.getframerate(),f.getnchannels(),f.getnframes())==(48000,2,COUNT*2000)
    assert (WORK/'mix/One-More.srt').read_text('utf8').count('-->')==7

def stream():
    w,h=MASTER
    black=np.zeros((h,w,3),np.uint8)
    timer=Timing(w,h)
    t0=time.monotonic()
    for q in EDIT:
        name=q['id']
        root=WORK/'master'/name
        if q['type']=='mark':title=Optical(w,h)
        for k in range(q['n']):
            frame=q['at']+k
            if q['type']=='plate':
                im=cv2.imread(str(root/f'{k:04}.jpg'))
                assert im.shape==black.shape
                small=im[::32,::32]
                if small.std()<3:raise RuntimeError(f'Flat negative at {name} frame {k}')
                # Per-frame in-camera effects have already been exposed in WebGL.
                pic=timer.grade(im,q,frame)
            elif q['type']=='mark':pic=title.frame(k,q['n'])
            elif q['type']=='black':pic=black
            else:raise ValueError(q)
            assert pic.shape==black.shape and pic.dtype==np.uint8
            yield pic
        now=time.monotonic()-t0
        print(f'{frame+1:4}/{COUNT} {name:<15} {now:6.1f}s | {(frame+1)/now:.2f} fps',flush=True)

def encode():
    BASE.mkdir(exist_ok=True)
    command=['ffmpeg',*LOGLEVEL,'-f','rawvideo','-pixel_format','bgr24','-video_size','3840x1608','-framerate','24','-i','pipe:0']
    graph=['[0:v]split=2[scope0][scope1]']
    args=[]
    force=','.join(f"{q['at']/24:.8f}" for q in EDIT)
    for i,(name,w,h,level,quality,preset,threads) in enumerate(PRINTS):
        scale=f'scale={w}:{h}:in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int'
        graph.append(f'[scope{i}]{scale},format=yuv420p,setsar=1[p{i}]')
        args.extend(['-map',f'[p{i}]','-c:v','libx264','-preset',preset,'-crf',str(quality),
                     '-pix_fmt','yuv420p','-profile:v','high','-level:v',level,'-threads:v',str(threads),
                     '-tune','film','-x264-params','aq-mode=3:aq-strength=.83:ref=4:rc-lookahead=40:colorprim=bt709:transfer=bt709:colormatrix=bt709',
                     '-g','48','-keyint_min','1','-force_key_frames',force,
                     '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
                     '-an',str(BASE/(name+'.silent.mp4'))])
    command+=['-filter_complex_threads','3','-filter_complex',';'.join(graph),*args]
    with sp.Popen(command,stdin=sp.PIPE) as proc:
        try:
            for im in stream():proc.stdin.write(memoryview(im))
            proc.stdin.close()
            if proc.wait():raise RuntimeError('ffmpeg failed while encoding picture')
        except BaseException:
            proc.terminate()
            raise

def optional_dialogue(path):
    # Some versions of the MOV muxer enable the first track of every type,
    # even with -disposition:s:0 0. Keep alternate selection available and
    # clear only the enabled bit of this mux's single timed text track.
    def children(f,start,end):
        while start+8<=end:
            f.seek(start)
            size=int.from_bytes(f.read(4),'big')
            kind=f.read(4)
            if not 8<=size<=end-start:raise ValueError(f'Invalid box at {start}')
            yield kind,start+8,start+size
            start+=size
    def child(f,box,kind):
        return next(q for q in children(f,*box[1:]) if q[0]==kind)
    with path.open('r+b') as f:
        moov=child(f,(None,0,path.stat().st_size),b'moov')
        found=0
        for track in children(f,*moov[1:]):
            if track[0]!=b'trak':continue
            h=child(f,child(f,track,b'mdia'),b'hdlr')
            f.seek(h[1]+8)
            if f.read(4)!=b'sbtl':continue
            flags=child(f,track,b'tkhd')[1]+3
            f.seek(flags)
            b=f.read(1)[0]
            f.seek(flags)
            f.write(bytes((b&~1,)))
            found+=1
        assert found==1

def excerpt(ending=False):
    by_name={q['id']:q for q in EDIT}
    first=by_name['hold' if ending else 'ruby']['at']
    source=BASE/'One-More-HD.silent.mp4'
    lines=json.loads((WORK/'mix/lines.json').read_text('utf8'))
    last=COUNT
    if not ending:
        # Follow both cars to the tunnel. Leave two frames before the
        # radio opens and end on a complete group of reference pictures.
        limit=int(lines[-2]['start']*24)-2
        packets=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0',
            '-show_entries','packet=pts_time','-of','json',str(source)]))['packets']
        order=[round(float(p['pts_time'])*24) for p in packets]
        last=max(n for n in range(by_name['runout']['at']+1,limit+1) if max(order[:n])==n-1)
    count=last-first
    start=first/24
    seconds=count/24
    name='Finish' if ending else 'Hairpin'
    title='From the pass to the title' if ending else 'The last hairpin'
    picture=BASE/(name+'.silent.mp4')
    out=BASE/(name+'.mux.mp4')
    captions=subtitles(lines,start,last/24)
    release=.08 if ending else .36
    caption_file=BASE/(name+'.srt')
    caption_args=[]
    if captions:
        caption_file.write_text(captions,encoding='utf8')
        caption_args=['-map','2:s:0','-c:s','mov_text','-disposition:s:0','0',
                      '-metadata:s:s:0','language=eng','-metadata:s:s:0','handler_name=English dialogue']
    sp.run(['ffmpeg',*LOGLEVEL,'-ss',str(start),'-i',str(source),
            '-map','0:v:0','-frames:v',str(count),'-c:v','copy',str(picture)],check=True)
    sp.run(['ffmpeg',*LOGLEVEL,'-i',str(picture),'-ss',str(start),'-t',str(seconds),
            '-i',str(WORK/'mix/One-More.wav'),*(['-i',str(caption_file)] if captions else []),
            '-map','0:v:0','-map','1:a:0',*caption_args,'-c:v','copy',
            '-af',f'afade=t=in:d=0.10,afade=t=out:st={seconds-release}:d={release}','-c:a','aac','-b:a','256k',
            '-metadata:s:a:0','language=eng','-metadata','title=One More  |  '+title,
            '-movflags','+faststart+write_colr',str(out)],check=True)
    if captions:optional_dialogue(out)
    streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
    assert len(streams)==2+bool(captions) and int(streams[0]['nb_frames'])==count
    assert all(abs(float(s['duration'])-seconds)<.001 and float(s['start_time'])==0 for s in streams[:2])
    out.replace(DEST/('One-More-'+name+'.mp4'))
    print(name,count,'frames,',seconds,'s')

def mux():
    DEST.mkdir(exist_ok=True,parents=True)
    captions=WORK/'mix/One-More.srt'
    audio=WORK/'mix/One-More.wav'
    for i,(name,*_) in enumerate(PRINTS):
        path=DEST/(name+'.mp4')
        tmp=BASE/(name+'.mux.mp4')
        command=['ffmpeg',*LOGLEVEL,'-i',str(BASE/(name+'.silent.mp4')),'-i',str(audio),'-i',str(captions),
                 '-map','0:v:0','-map','1:a:0','-map','2:s:0','-c:v','copy',
                 '-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
                 '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv',
                 '-c:a','aac','-b:a','320k' if i==0 else '256k','-ar','48000','-ac','2',
                 '-c:s','mov_text','-disposition:s:0','0',
                 '-metadata:s:s:0','language=eng','-metadata:s:s:0','handler_name=English dialogue',
                 '-metadata:s:a:0','language=eng','-metadata:s:a:0','handler_name=Stereo',
                 '-metadata','title=One More  |  Tōge · Kirimine Pass',
                 '-metadata','comment=Original in-engine trailer. English dialogue with optional subtitles.',
                 '-movflags','+faststart+write_colr',str(tmp)]
        sp.run(command,check=True)
        optional_dialogue(tmp)
        tmp.replace(path)
        print(path.name,round(path.stat().st_size/1e6,1),'MB',flush=True)
    shutil.copyfile(captions,DEST/'One-More.en.srt')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('stage',choices=['check','print','mux','hairpin','ending','all'],nargs='?',default='all')
    opts=p.parse_args()
    check()
    if opts.stage in ('print','all'):encode()
    if opts.stage in ('mux','all'):mux()
    if opts.stage in ('hairpin','mux','all'):excerpt()
    if opts.stage in ('ending','mux','all'):excerpt(ending=True)

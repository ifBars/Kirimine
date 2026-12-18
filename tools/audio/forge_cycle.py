"""Build two original Earshot Forge exhaust instruments.

A kit is a set of one-cylinder acoustic events, not a recording at a fixed RPM.
The browser schedules them by crank angle. Pipe resonances, lash and the
reflections off the asphalt stay at their physical frequencies when the
driver changes speed. No reference audio is read or used as source material.
"""
from pathlib import Path
import struct
import numpy as np
from earshot.forge import dsp

SR = dsp.SR
N = 3072
SEC = N / SR
TARGET = Path(__file__).resolve().parents[2] / 'public' / 'audio' / 'ignition.kit'


def normal(x):
    return x / np.sqrt(x @ x + 1.e-12)


def bell(x, f, db, q):
    return dsp.peq(x, f, db, q)


def delay(x, t):
    a = np.arange(len(x))
    return np.interp(a - t * SR, a, x, left=0.)


def tail(x):
    return dsp.fade(x[:N], 0.00007, 0.012)


def inline_six(order, hard):
    # Firing order, runner lengths and the two scrolls give each exhaust
    # event its own delay, with a common downpipe and two silencing volumes.
    pos = (0, 4, 2, 5, 1, 3)[order]
    r = dsp.rng(7538 + order)
    primary = [.42, .34, .48, .53, .39, .46][pos]
    phase = .00015 + (primary - .32) / 501. + .00038 * (order % 2)
    t = dsp.t_of(N)
    open_time = r.uniform(.000063, .000079)
    pulse = (1 - np.exp(-t / open_time)) * np.exp(-t / (.0007 + .000033 * pos))
    source = dsp.butter(pulse - .32 * delay(pulse, .0017), 'high', 64, 1)
    source = dsp.butter(source, 'low', r.uniform(2100, 3800))
    out = source.copy()
    # Signed junction reflections and progressive high frequency losses.
    for j in range(1, 6):
        out += (-.61)**j * delay(source, 2 * j * primary / 537)
    for length, gain, loss in [(.24,.202,.82), (.492,-.39,.96), (1.87,-.324,.84), (3.28,.32,.74)]:
        echo = out.copy()
        for j in range(1, 5):
            echo = dsp.butter(echo, 'low', 1954 * loss**j)
            out += gain**j * delay(echo, 2*j*length / 461)
    for f, db, q in [(185,5.,2.2), (318,-1.3,3.3), (500,1.,1.57), (720,5.5,3.3), (1111,-4,1.62), (1560,-2,2.3)]:
        out = bell(out, f * r.uniform(.95,1.05), db, q)
    # The block radiates a separate, shorter pressure front at ignition.
    modes = dsp.modal([81,137,174,212,270,326,449,524,671,750,896,1111,1523,1642],
                      [.033,.027,.019,.018,.015,.012,.011,.013,.009,.009,.008,.006,.004,.003],
                      [.22,.39,.67,.88,.7,.54,.39,.37,.43,.57,.38,.32,.28,.21],SEC,r,jitter=.063)
    block = dsp.excite(modes, dsp.contact(.001,r,.88))[:N]
    out = normal(delay(out,phase)) + 1.1 * normal(block)
    if not hard:
        out = dsp.butter(out, 'low', 1195)
        out = bell(out, 166, 2., 1.6)
    return normal(tail(out)) * [1.12,.78,.96,.99,.83,1.03][order]


def inline_four(order, hard):
    # Short single-scroll exhaust and unequal length primaries.
    r = dsp.rng(4227)
    t = dsp.t_of(N)
    rise = .000078 if hard else .00020
    tau = .00077 if hard else .0016
    pressure = (1-np.exp(-t/rise))*np.exp(-t/tau)
    blow = dsp.butter(pressure, 'high', 88 if hard else 74, order=1)
    blow = dsp.butter(blow, 'low', 2560 if hard else 1190)
    pipe = blow - delay(blow, .00042) * (.30 if hard else .25)
    pipe = bell(pipe, 185, 3.1 if hard else -.65, 1.37)
    pipe = bell(pipe, 772, .75 if hard else 1.68, 1.72)
    pipe = bell(pipe, 1050, -1.3, 2.4)
    freq = np.array([78,128,165,242,308,377,487,678,751,842,1310,1680], float)*.92
    q = np.array([2.6,3.0,3.4,4.7,5.3,5.7,6.8,7.3,8.,8.,9.,13.])
    amp = [.19,.44,.46,.68,.77,.65,.37,.59,.69,.55,.34,.18]
    modes = dsp.modal(freq,q/(np.pi*freq),amp,SEC,r,jitter=.006)
    shell = dsp.excite(modes, dsp.contact(.00053, r, .85))[:N]
    source = normal(pipe) + normal(shell)*(.367 if hard else .37)
    index = (0,2,3,1)[order]
    r = dsp.rng(3000+index)
    header = [.5,.33,.384,.57][index]
    transit = .00018 + (header-.31)/515.
    near = source + .16*delay(source, 2*header/525.) - .14*delay(source,.00165+transit*.45)
    near = bell(near, 642+340*r.random(), float(r.uniform(-2.2,2.2)), 2.3)
    near = bell(near, 280+112*r.random(), float(r.uniform(-1.9,1.9)), 2.15)
    body = near.copy()
    for secs,gain in [(.00337,-.26),(.00684,.18),(.00966,.13),(.01596,-.26),(.03192,.088)]:
        echo = dsp.butter(near, 'low', 1210 if secs<.01 else 786)
        body += delay(echo,secs*.916+.12*transit)*gain
    body = dsp.butter(body, 'high', 52, order=2)
    return normal(tail(delay(body, transit))) * [1.09,.91,.86,1.11][order]


def induction(six):
    r = dsp.rng(401 if six else 410)
    fr = np.array([177,305,421,563,747,925,1430,1975],float)*(1 if six else 1.1)
    modes = dsp.modal(fr,[.009,.006,.006,.004,.0038,.0035,.0019,.0013],
                      [.2,.71,.76,.84,.68,.55,.45,.39],SEC,r,jitter=.013)
    airbox = dsp.excite(modes,dsp.contact(.00085,r,.86))[:N]
    breath = dsp.butter(dsp.contact(.00146,r,.45),'high',257)
    airbox = normal(airbox)
    airbox[:len(breath)] += .46*normal(breath)
    return normal(tail(airbox))


def turbulence(r):
    # Broad and narrow plumes mix at the tailpipe. They get a different
    # phase and amplitude on every cylinder event in the runtime player.
    hiss = dsp.butter(dsp.noise(SEC,r,'pink'),'band',(220,3650))
    chuff = dsp.butter(dsp.noise(SEC,r),'band',(72,870),order=2)
    deflect = dsp.butter(dsp.noise(SEC,r),'band',(1060,5600))
    y = normal(chuff)+.55*normal(hiss)+.16*normal(deflect)
    tau = r.uniform(.0021,.0051)
    y *= dsp.env_exp(SEC,tau,r.uniform(.00015,.00055))
    return normal(tail(y))


def hardware(r):
    # Valve train, rocker and clutch housing. Short off-beat broadband
    # strikes keep the motor present at low crank speeds.
    metal = dsp.modal_cloud(570,5600,48,.0065,.0011,SEC,r,tilt=-3.)
    body = dsp.modal([298,447,665,1089,1315],[.014,.012,.007,.006,.003],[.5,1,.75,.31,.25],SEC,r)
    x = normal(dsp.excite(metal,dsp.contact(.00043,r,.92))[:N])
    x += normal(dsp.excite(body,dsp.contact(.00079,r,.55))[:N])*.52
    return normal(tail(x))


def build(path=TARGET):
    # Serialize fixed-length mono grains as signed, little-endian PCM.
    # Layout is shared by the worklet and the audio QA renderer.
    r = dsp.rng(826913)
    grains=[]
    for firing, cylinders in [(inline_six, 6), (inline_four, 4)]:
        for order in range(cylinders):
            for hard in [False, True]:
                grains.append(firing(order,hard))
    grains.extend([induction(True),induction(False)])
    grains.extend(turbulence(r) for _ in range(32))
    grains.extend(hardware(r) for _ in range(12))
    samples=np.stack(grains)
    assert samples.shape==(66,N) and np.max(np.abs(samples))<1.
    Path(path).parent.mkdir(parents=True,exist_ok=True)
    Path(path).write_bytes(struct.pack('<4sIII',b'KIR2',SR,N,len(grains))+np.rint(samples*32767).astype('<i2').tobytes())
    print('Earshot / pressure, intake, gas and valve grains',samples.shape,Path(path))


if __name__=='__main__':
    build()

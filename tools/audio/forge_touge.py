"""Touge sound bank: every sample is computed with earshot.forge (dsp + fx). No recordings, samples or references.

Run with earshot's own Python (it carries numpy, scipy, numba and earshot):

    & "$env:APPDATA\\uv\\tools\\earshot\\Scripts\\python.exe" tools/audio/forge_touge.py
    ... forge_touge.py --only engine --preview <scratch dir>     # one group, plus tiled WAV previews for listening

Writes public/audio/*.mp3, tools/audio/bank.json and src/audio/bank.ts (generated, do not edit by hand).
The same seeds render the same bank (numba/scipy float differences aside).

Loops are built as exact periods (circular synthesis: event spectra, circular filters, periodic controls), then
padded on both sides with their own wrapped content before encoding. The runtime loops a window of exactly one period
inside the padding, so an MP3 encoder delay or padding shifts the window but never puts a seam in it.

Engine pulses and resonances are built in forge_cycle.py for the ignition worklet.
Other sounds
  * tyres: stick-slip squeal voices (band-limited saw/sine through tread and carcass resonances, wandering pitch,
    roughness and chatter), scrub (granular tread-block patter), rolling (cavity mode + road rumble);
  * wind, rain, guardrail impacts (steel W-beam modes + body thud + crunch + scrape), shift clunks,
    blow-off valve, afterfire pops, and four quiet UI sounds made of small physical strikes and air.
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from forge_cycle import build as forge_cycle
from scipy import signal
from scipy.io import wavfile

from earshot.forge import dsp, fx

SR = dsp.SR
ROOT = Path(__file__).resolve().parents[2]
PUB = ROOT / 'public' / 'audio'
BANK_JSON = ROOT / 'tools' / 'audio' / 'bank.json'
BANK_TS = ROOT / 'src' / 'audio' / 'bank.ts'
PAD = 0.12          # s of wrapped content on each side of a loop (covers any MP3 encoder delay)




# ------------------------------------------------------------------------------------------------ helpers
def db(x):
    return 10 ** (x / 20)


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-20))


def freqs(n):
    return np.fft.rfftfreq(n, 1 / SR)


def peq_ba(f0, gain_db, q):
    """the coefficients of dsp.peq, so the same bell can be applied as a circular response"""
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * min(f0, SR / 2 * 0.95) / SR
    al = np.sin(w0) / (2 * q)
    c = np.cos(w0)
    b = np.array([1 + al * A, -2 * c, 1 - al * A])
    a = np.array([1 + al / A, -2 * c, 1 - al / A])
    return b / a[0], a / a[0]


def response(F, spec):
    """complex response at F of ('low'|'high'|'band', f, order) or ('peq', f0, gain_db, q)"""
    if spec[0] == 'peq':
        b, a = peq_ba(*spec[1:])
        _, h = signal.freqz(b, a, worN=F, fs=SR)
        return h
    kind, fc, order = spec
    fc = np.clip(fc, 10, SR / 2 * 0.95)
    sos = signal.butter(order, fc, {'low': 'lowpass', 'high': 'highpass', 'band': 'bandpass'}[kind], fs=SR,
                        output='sos')
    _, h = signal.sosfreqz(sos, worN=F, fs=SR)
    return h


def cfilt(x, *specs):
    """circular filtering: x is one period, the result is the periodic steady state (exact while the filter's
    impulse response is shorter than the period)"""
    X = np.fft.rfft(x, axis=0)
    F = freqs(len(x))
    for s in specs:
        h = s if isinstance(s, np.ndarray) else response(F, s)
        X = X * (h[:, None] if X.ndim == 2 else h)
    return np.fft.irfft(X, len(x), axis=0)


def tiled(fn, x, reps=3):
    """apply a causal (or short non-causal) process to a periodic signal: run it over three periods, keep the middle"""
    n = len(x)
    return np.asarray(fn(np.concatenate([x] * reps, axis=0)))[n:2 * n]


def pnoise(n, r, lo=None, hi=None, tilt=0.0, order=2):
    """periodic noise of n samples, tilt dB per octave around 1 kHz, optional band edges; unit RMS"""
    X = np.fft.rfft(r.standard_normal(n))
    F = np.maximum(freqs(n), 1.0)
    X *= (F / 1000.0) ** (tilt / 6.0206)
    X[0] = 0
    y = np.fft.irfft(X, n)
    sp = ([('high', lo, order)] if lo else []) + ([('low', hi, order)] if hi else [])
    if sp:
        y = cfilt(y, *sp)
    return y / rms(y)


def loopify(y, k, power=True):
    """y holds n + k samples of a non-periodic texture: crossfade its last k samples into its head -> an n-sample
    loop whose wrap is continuous (equal-power for noise, linear for control signals)"""
    y = np.asarray(y, np.float64)
    n = len(y) - k
    out = y[:n].copy()
    u = np.arange(k) / k
    fi, fo = (np.sin(u * np.pi / 2), np.cos(u * np.pi / 2)) if power else (u, 1 - u)
    if y.ndim == 2:
        fi, fo = fi[:, None], fo[:, None]
    out[:k] = y[:k] * fi + y[n:n + k] * fo
    return out


def pwander(n, r, rate, xf=0.5):
    """a periodic smooth random control of n samples (dsp.wander made into a loop), unit std, mean 0"""
    k = dsp.n_of(xf)
    w = dsp.wander((n + k) / SR + 0.01, r, rate)[:n + k]
    w = loopify(w, k, power=False)
    return (w - w.mean()) / (w.std() + 1e-12)


def events_spectrum(n, times, amps):
    """the DFT of a periodic train of weighted impulses at exact (fractional) times: circular by construction"""
    F = freqs(n)
    E = np.zeros(len(F), complex)
    times = np.asarray(times, float)
    amps = np.asarray(amps, float)
    for i in range(0, len(times), 32):
        E += np.exp(-2j * np.pi * F[:, None] * times[None, i:i + 32]) @ amps[i:i + 32]
    return E


def kernel_spectrum(k, n):
    return np.fft.rfft(np.asarray(k, float), n)


def modes_response(n, modes, r, seconds=0.4):
    """a resonant body (dsp.modal) as the frequency response of an n-sample period, normalised to a median gain of 1
    over 40 Hz - 2 kHz. modes: [(freq_hz, q, amp)]; decay time constant = q / (pi f)"""
    fr = [m[0] for m in modes]
    de = [m[1] / (np.pi * m[0]) for m in modes]
    am = [m[2] for m in modes]
    ir = dsp.modal(fr, de, am, seconds, r, jitter=0.004)
    H = np.fft.rfft(ir, n)
    F = freqs(n)
    band = (F > 40) & (F < 2000)
    return H / (np.median(np.abs(H[band])) + 1e-12)


def fit_level(x, rms_db=-20.0, peak_db=-1.5):
    g = min(db(rms_db) / rms(x), db(peak_db) / (np.abs(x).max() + 1e-12))
    return x * g


def pulse(seconds_len, rise, decay):
    t = dsp.t_of(dsp.n_of(seconds_len))
    k = (1 - np.exp(-t / max(rise, 1e-5))) * np.exp(-t / max(decay, 1e-5))
    return k / (k.max() + 1e-12)


# ------------------------------------------------------------------------------------------------ the engine
def _exhaust_H(n):
    """the shared exhaust system (fixed seed: every loop goes through the same pipes)"""
    r = dsp.rng(1001)
    base = 57.0                                                    # c / 2L of a ~3.6 m system at ~410 m/s
    modes = [(base * m * (1 + 0.015 * r.standard_normal()), 4.5 if m == 1 else 3.6, 1.0 / m ** 0.5)
             for m in range(1, 18)]
    modes += [(36.0, 3.0, 0.9), (112.0, 6.0, 0.8), (405.0, 5.0, 0.35), (1350.0, 4.0, 0.2)]   # muffler, drone, shells
    Hm = modes_response(n, modes, r)
    return Hm + 0.7                                                # plus the direct path through the perforated core





def turbo_loop(seed=31, L=3.8):
    """Soft, wide compressor rush. Vary the turbulent air around a moving
    resonance, with no fixed-frequency tone or piercing blade-pass whistle."""
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    k = dsp.n_of(0.48)
    size = (n+k)/SR
    gas = dsp.noise(size,r,'pink')
    f = 1510*np.exp(.155*dsp.wander(size,r,3.7))
    body = dsp.svf(gas, f, 1.04, 'bandn')
    hiss = dsp.butter(gas,'band',(1850,5450),order=2)
    y = (body/rms(body)+.37*hiss/rms(hiss))*np.maximum(.4,1+.11*dsp.wander(size,r,5))
    y = loopify(y,k)
    return fit_level(cfilt(y,('high',720,2),('low',4500,2)),-23)


# ------------------------------------------------------------------------------------------------ tyres + road
def squeal_voice(n, r, fc, wob, harm, rough, chatter=0.0):
    """one tyre's stick-slip squeal: a wandering fundamental (integer cycles per loop), saw-rich when hard"""
    f = fc * 2 ** (wob * pwander(n, r, 1.1) + 0.35 * wob * pwander(n, r, 4.0) + 0.02 * pwander(n, r, 13.0))
    cyc = f.sum() / SR
    f *= round(cyc) / cyc
    v = harm * dsp.osc(f, 'saw') + (1 - harm) * dsp.osc(f, 'sine')
    am = 1 + rough * pnoise(n, r, None, 140) * 0.5
    if chatter:                                                   # irregular tread-block grab, not a motor buzz
        am *= np.exp(chatter * pwander(n, r, 9.0))
    am *= np.exp(0.35 * pwander(n, r, 0.8))
    return v * np.maximum(am, 0.0)


def tyre_loop(kind, seed, L=3.0):
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    if kind == 'scrub':
        noise = pnoise(n, r, 220, 3200, tilt=-1.5)
        grain = 1 + 0.8 * pnoise(n, r, 30, 160)
        bt = np.sort(r.uniform(0, L, int(L * 320)))
        blocks = np.fft.irfft(events_spectrum(n, bt, r.uniform(0.3, 1.0, len(bt))) * np.fft.rfft(
            dsp.excite(dsp.modal_cloud(800, 2800, 10, 0.004, 0.0015, 0.02, r), dsp.contact(0.0004, r)), n), n)
        tone = squeal_voice(n, r, 760, 0.12, 0.1, 0.5, 0.3)
        y = noise * np.maximum(grain, 0) + 0.35 * blocks / rms(blocks) + 0.45 * tone / rms(tone)
        y = cfilt(y, ('peq', 900, 3.0, 0.8), ('low', 5500, 2), ('high', 150, 2))
        return fit_level(y, -20.0)
    spec = {
        'light': dict(voices=[(820, 0.10), (1060, 0.09)], harm=0.12, rough=0.3, noise=0.4, chatter=0.15, drive=1.0),
        'mid': dict(voices=[(940, 0.12), (1180, 0.11), (1450, 0.10)], harm=0.2, rough=0.35, noise=0.3,
                    chatter=0.25, drive=2.0),
        'hard': dict(voices=[(900, 0.14), (1120, 0.13), (1390, 0.12), (1720, 0.11)], harm=0.3, rough=0.45,
                     noise=0.38, chatter=0.35, drive=3.5),
    }[kind]
    y = np.zeros(n)
    for i, (fc, wob) in enumerate(spec['voices']):
        v = squeal_voice(n, r, fc, wob, spec['harm'], spec['rough'], spec['chatter'])
        y += (0.85 ** i) * v / rms(v)
    if kind == 'hard':
        howl = squeal_voice(n, r, 610, 0.12, 0.15, 0.5, 0.3)
        y += 0.3 * howl / rms(howl)
    scrub = pnoise(n, r, 400, 6000, tilt=-1.0) * np.maximum(1 + 0.7 * pnoise(n, r, 25, 120), 0)
    y = y / rms(y) + spec['noise'] * scrub / rms(scrub)
    y = cfilt(y, ('peq', 1000, 4.0, 1.4), ('peq', 2500, 3.0, 1.5), ('peq', 4200, -4.0, 0.8),
              ('low', 7500, 2), ('high', 280, 2))
    y = tiled(lambda x: fx.saturate(x, drive_db=spec['drive'], mode='tanh'), y)
    y = tiled(lambda x: fx.reverb(x, dsp.rng(1006), rt60=0.3, size=0.3, damp=0.6, wet=0.08, ir_seed=8), y)
    return fit_level(y, -20.0)


def rolling_loop(seed=41, L=4.0):
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    cavity = cfilt(pnoise(n, r, tilt=-3.0), ('peq', 206, 7.0, 2.1), ('peq', 436, 3.0, 2.0), ('band', (80, 1400), 2))
    rumble = pnoise(n, r, 25, 160, tilt=-6.0) * np.exp(0.3 * pwander(n, r, 2.0))
    tread = pnoise(n, r, 600, 3500, tilt=-2.0) * np.maximum(1 + 0.4 * pnoise(n, r, 20, 90), 0)
    y = cavity / rms(cavity) + 0.9 * rumble + 0.35 * tread
    return fit_level(cfilt(y, ('high', 22, 2)), -22.0)


def wind_loop(seed=51, L=6.0):
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    k = dsp.n_of(1.0)
    ch = []
    shared = dsp.air(L + 1.01, r, center=440, flutter=0.19, rate=.84, bright=0.39, whistle=0)[:n + k]
    for _ in range(2):
        own = dsp.air(L + 1.01, r, center=625, flutter=0.26, rate=1.35, bright=0.44, whistle=0)[:n + k]
        ch.append(0.6 * shared + 0.8 * own)
    y = loopify(np.stack(ch, axis=1), k)
    y = cfilt(y, ('high', 60, 2), ('low', 9000, 2))
    return fit_level(y, -22.0)


def rain_loop(seed=61, L=11.0):
    """Spatial fall on aggregate asphalt and scattered impacts on the car roof.
    Keep the roof sound short and broad. There is no dry-weather bed."""
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    k = dsp.n_of(1.0)
    m = n + k
    sec = m / SR + 0.01
    gust = np.exp(.12 * dsp.wander(sec, r, .43)[:m])
    shared = dsp.butter(dsp.noise(sec, r)[:m], 'band', (380, 3400))
    channels = []
    for channel in range(2):
        distant = dsp.butter(dsp.noise(sec, r)[:m], 'band', (530, 4600))
        airborne = (distant + .5 * shared) * gust
        wet = np.zeros(m)
        for i in range(10):
            # Surface impact, air entrained by the drop, then the splash.
            count = int((19 + i * 15) * sec)
            pulses = np.zeros(m)
            amp = np.power(r.random(count), 3.7)
            pulses[r.integers(0, m, count)] = amp
            span = r.uniform(.004, .023)
            t = np.arange(dsp.n_of(.072)) / SR
            grain = dsp.butter(dsp.noise(.08, r)[:len(t)], 'band', (r.uniform(300,1200), r.uniform(2800,6900)))
            peak = r.uniform(630, 2860)
            water = .14 * np.sin(6.283 * peak * t * (1. + 6.1 * t))
            grain = (grain + water) * np.exp(-t / span) * np.minimum(1., t / .00055)
            wet += signal.fftconvolve(pulses, grain)[:m] / (1.0 + .24 * i)
        channels.append(.63 * airborne / rms(airborne) + .77 * wet / rms(wet))
    y = loopify(np.stack(channels, axis=1), k)
    return fit_level(cfilt(y, ('high', 155, 2), ('low', 6100, 2)), -23.0)


def scrape_loop(seed=71, L=2.0):
    """metal and plastic dragged along a steel rail: grinding noise, sparse stick-slip catches, a dull rail ring"""
    r = dsp.rng(seed)
    n = dsp.n_of(L)
    grind = pnoise(n, r, 700, 9000, tilt=-1.0) * np.maximum(1 + 0.9 * pnoise(n, r, 15, 200), 0)
    ct = np.sort(r.uniform(0, L, int(L * 45)))
    rail = dsp.modal([180 * q for q in (1, 2.756, 5.404, 8.933)] + [1210, 2630, 3950],
                     [0.15, 0.1, 0.07, 0.05, 0.04, 0.03, 0.02], [1, .6, .4, .3, .3, .2, .15], 0.4, dsp.rng(1007))
    catches = np.fft.irfft(events_spectrum(n, ct, r.uniform(0.2, 1.0, len(ct))) * np.fft.rfft(rail, n), n)
    y = grind + 0.7 * catches / rms(catches)
    y = cfilt(y, ('peq', 2600, 5.0, 2.0), ('high', 200, 2))
    return fit_level(y, -20.0)


# ------------------------------------------------------------------------------------------------ one-shots
def finish_shot(y, fin=0.0005, fout=0.03, peak=-1.0, floor=True, r=None):
    y = np.asarray(y, np.float64)
    y = dsp.trim_tail(y, -62.0, 0.02)
    y = dsp.fade(y, fin, fout)
    if floor:
        y = dsp.mic(y, r or dsp.rng(0), low_cut=30.0, air_db=-1.0, floor_db=-80.0)
    return dsp.normalize(y, peak)


def guardrail_hit(power, seed):
    """a car corner into a steel W-beam rail: body thud, the rail's beam modes ringing, bumper crunch, a scrape tail;
    power 0..1"""
    r = dsp.rng(seed)
    L = 1.4 + 1.0 * power
    thud = dsp.excite(dsp.modal([58, 92, 141, 215, 330], [0.09, 0.07, 0.05, 0.035, 0.02], [1, .8, .55, .35, .2], L, r),
                      dsp.contact(0.007 - 0.003 * power, r, 0.3))
    f0 = r.uniform(150, 195)
    beam = [1.0, 2.756, 5.404, 8.933, 13.34, 19.93]
    fr, de, am = [], [], []
    for i, q in enumerate(beam):
        for dt in (0.0, 0.006):                                   # doublets: the beam and its twin across the post
            fr.append(f0 * q * (1 + dt) * (1 + 0.01 * r.standard_normal()))
            de.append((0.16 / (1 + 0.3 * i)) * (0.6 + 0.5 * power))
            am.append((0.5 / (1 + 0.4 * i)) * (1.0 if dt == 0 else 0.7))
    ring = dsp.modal(fr, de, am, L, r) + 1.0 * dsp.modal_cloud(600, 9000, 60, 0.12 * (0.6 + power), 0.02, L, r)
    ring = dsp.excite(ring, dsp.contact(0.0018, r, 0.9))
    crunch = np.zeros(dsp.n_of(L))
    body = dsp.modal_cloud(500, 6000, 26, 0.02, 0.004, 0.08, r)
    for _ in range(int(30 + 90 * power)):
        t = 0.3 * r.random() ** 1.6 * (0.5 + power)
        dsp.place(crunch, dsp.excite(body, dsp.contact(r.uniform(0.0002, 0.0012), r, 1.0)), t, r.uniform(0.2, 1.0))
    bl = 0.08 + 0.12 * power                                      # the crash itself: a burst of broadband noise
    burst = dsp.butter(dsp.noise(bl * 3, r, 'pink'), 'band', (250, 7000)) * dsp.env_exp(bl * 3, bl * 0.5, 0.002)
    y = dsp.stack([(thud, 0, 0), (ring, 0.002, -8 + 3 * power), (crunch, 0.0, -3 + 2 * power),
                   (burst, 0.0, -5 + 3 * power)])
    if power > 0.3:                                               # the car drags on along the rail
        sl = 0.35 + 0.6 * power
        sc = dsp.butter(dsp.noise(sl, r), 'band', (900, 7000)) * np.maximum(1 + 0.9 * dsp.wander(sl, r, 40), 0)
        sc *= dsp.env_curve([(0, 0), (0.03, 1), (sl * 0.6, 0.5), (sl, 0)], sl)
        y = dsp.stack([(y, 0, 0), (sc, 0.04, -14 + 4 * power)])
    if power > 0.65:                                              # lamp glass and trim debris
        for _ in range(7):
            tink = dsp.excite(dsp.modal_cloud(3000, 11000, 8, 0.03, 0.01, 0.12, r), dsp.contact(0.0002, r, 1.0))
            y = dsp.stack([(y, 0, 0), (tink, r.uniform(0.05, 0.5), r.uniform(-30, -22))])
    y = fx.saturate(y, drive_db=3 + 6 * power, mode='tanh')
    y = fx.reverb(y, dsp.rng(1008), rt60=1.1, size=0.85, damp=0.6, wet=0.14, predelay=0.02, ir_seed=9)
    return finish_shot(y, r=r)


def shift_clunk(seed):
    r = dsp.rng(seed)
    L = 0.4
    tick = dsp.excite(dsp.modal_cloud(1800, 7000, 12, 0.006, 0.002, 0.05, r), dsp.contact(0.0005, r, 0.9))
    clunk = dsp.excite(dsp.modal([105, 172, 265, 410, 690], [0.035, 0.028, 0.02, 0.014, 0.008], [1, .7, .5, .35, .2],
                                 L, r), dsp.contact(0.003, r, 0.4))
    sync = dsp.excite(dsp.modal_cloud(1500, 6500, 22, 0.012, 0.003, 0.08, r), dsp.contact(0.0008, r, 1.0))
    y = dsp.stack([(tick, 0, -10), (sync, r.uniform(0.035, 0.05), -8), (clunk, r.uniform(0.055, 0.075), 0)])
    y = fx.reverb(y, dsp.rng(1009), rt60=0.25, size=0.2, damp=0.7, wet=0.12, ir_seed=10)
    return finish_shot(y, r=r)


def blowoff(seed, flutter):
    """The bypass valve releasing compressed air. Flutter adds compressor surge chatter."""
    r = dsp.rng(seed)
    L = 0.75 if not flutter else 0.9
    n = dsp.n_of(L)
    t = dsp.t_of(n)
    gas = dsp.air(L, r, center=r.uniform(1500, 2100), flutter=0.3, rate=16, bright=0.58, whistle=0)
    env = np.minimum(t / 0.01, 1) * np.exp(-t / (0.16 if not flutter else 0.12))
    y = dsp.svf(gas, dsp.sweep(4350, 860, L, 'exp'), .75, 'low') * env
    if flutter:                                                   # 'stu-tu-tu': surge pulses slowing 24 -> 11 Hz
        rate = 24 * (11 / 24) ** (t / L)
        ph = np.cumsum(rate) / SR
        surge = (0.5 + 0.5 * np.cos(2 * np.pi * ph)) ** 3
        chat = dsp.butter(dsp.noise(L, r), 'band', (300, 2500)) * surge * np.exp(-t / 0.3)
        y = y * (0.55 + 0.45 * surge) + 0.8 * chat * rms(y) / rms(chat)
    y = dsp.butter(y, 'high', 350)
    y = fx.reverb(y, dsp.rng(1010), rt60=0.3, size=0.3, damp=0.6, wet=0.1, ir_seed=11)
    return finish_shot(y, r=r)


def afterfire_pop(seed):
    """an unburnt-fuel pop in the exhaust on the overrun: a sharp pressure step through the pipe modes, a short
    afterburn puff, slightly driven"""
    r = dsp.rng(seed)
    L = 0.35
    n = dsp.n_of(L)
    F = freqs(n)
    crack = np.zeros(n)
    for k in range(r.integers(1, 3)):
        dsp.place(crack, pulse(0.01, 0.00006, r.uniform(0.0004, 0.0012)), 0.004 + k * r.uniform(0.012, 0.03),
                  r.uniform(0.5, 1.0) if k else 1.0)
    bang = np.fft.irfft(np.fft.rfft(crack) * _exhaust_H(n) * response(F, ('low', r.uniform(3500, 7000), 2)), n)
    t = dsp.t_of(n)
    puff = dsp.butter(dsp.noise(L, r, 'pink'), 'band', (90, 1500)) * np.minimum(t / 0.004, 1) * np.exp(-t / 0.045)
    y = bang / rms(bang) + 0.5 * puff / rms(puff)
    y = fx.saturate(y, drive_db=r.uniform(6, 11), mode='tanh')
    y = fx.reverb(y, dsp.rng(1011), rt60=0.5, size=0.5, damp=0.6, wet=0.12, ir_seed=12)
    return finish_shot(y, r=r)


def ui_sound(kind, seed):
    r = dsp.rng(seed)
    if kind == 'select':                                          # a small firm plastic key, dry
        y = dsp.excite(dsp.modal([1850, 3320, 5150, 7300], [0.012, 0.008, 0.005, 0.003], [1, .45, .25, .1], 0.12, r),
                       dsp.contact(0.0008, r, 0.6))
        y += 0.5 * dsp.excite(dsp.modal([420, 690], [0.02, 0.012], [1, .5], 0.12, r), dsp.contact(0.002, r, 0.2))
    elif kind == 'go':                                            # a low padded thunk with a breath of air after it
        th = dsp.excite(dsp.modal([92, 148, 236, 380], [0.09, 0.06, 0.04, 0.02], [1, .6, .35, .2], 0.7, r),
                        dsp.contact(0.004, r, 0.3))
        a = dsp.air(0.5, r, center=1100, flutter=0.3) * dsp.env_curve([(0, 0), (0.05, 1), (0.5, 0)], 0.5)
        y = dsp.stack([(th, 0, 0), (a, 0.01, -16)])
    elif kind == 'finish':                                        # two wooden strikes, the second deeper, an air tail
        k1 = dsp.excite(dsp.modal([310, 720, 1260], [0.05, 0.03, 0.015], [1, .5, .25], 0.5, r), dsp.contact(0.002, r))
        k2 = dsp.excite(dsp.modal([205, 470, 830], [0.08, 0.04, 0.02], [1, .5, .25], 0.8, r), dsp.contact(0.003, r))
        a = dsp.air(0.9, r, center=700, flutter=0.4) * dsp.env_curve([(0, 0), (0.12, 1), (0.9, 0)], 0.9)
        y = dsp.stack([(k1, 0, -3), (k2, 0.13, 0), (a, 0.1, -18)])
    else:                                                         # reset: a soft air sweep down
        L = 0.45
        y = dsp.svf(dsp.noise(L, r, 'pink'), dsp.sweep(2600, 500, L, 'exp'), 2.5, 'bandn')
        y *= dsp.env_curve([(0, 0), (0.08, 1), (L, 0)], L)
    y = fx.reverb(y, dsp.rng(1012), rt60=0.35, size=0.3, damp=0.6, wet=0.12, ir_seed=13)
    return finish_shot(y, peak=-3.0, r=r)


# ------------------------------------------------------------------------------------------------ encode + bank
def write_wav(path, y):
    y = np.clip(np.asarray(y, np.float64), -1, 1)
    wavfile.write(str(path), SR, (y * 32767).astype(np.int16))


def encode(y, name, tmp, kbps):
    wav = Path(tmp) / (name + '.wav')
    write_wav(wav, y)
    out = PUB / (name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-c:a', 'libmp3lame', '-b:a', f'{kbps}k',
                    str(out)], check=True)
    return out.name


def put_loop(y, name, tmp, preview, kbps=96, **extra):
    n = len(y)
    p = dsp.n_of(PAD)
    full = np.concatenate([y[-p:], y, y[:p]], axis=0)
    file = encode(full, name, tmp, kbps)
    if preview:
        reps = max(2, int(np.ceil(6.0 / (n / SR))))
        write_wav(Path(preview) / (name + '.wav'), np.concatenate([y] * reps, axis=0))
    entry = {'file': file, 'loopStart': round(p / SR, 6), 'loopEnd': round((p + n) / SR, 6)}
    entry.update(extra)
    return entry


def put_shot(y, name, tmp, preview, kbps=96):
    file = encode(y, name, tmp, kbps)
    if preview:
        write_wav(Path(preview) / (name + '.wav'), y)
    return {'file': file, 'dur': round(len(y) / SR, 4)}


def build(groups, tmp, preview):
    bank = json.loads(BANK_JSON.read_text()) if BANK_JSON.exists() else {}
    bank.setdefault('engine', {})
    bank.setdefault('loops', {})
    bank.setdefault('shots', {})
    if 'engine' in groups:
        print('engine ...', flush=True)
        forge_cycle()
        bank['engine'] = {'file':'ignition.kit'}
        bank['loops']['turbo'] = put_loop(turbo_loop(), 'turbo_whistle', tmp, preview)
    if 'tyres' in groups:
        print('tyres ...', flush=True)
        for i, k in enumerate(['scrub', 'light', 'mid', 'hard']):
            bank['loops'][f'tyre_{k}'] = put_loop(tyre_loop(k, 400 + i), f'tyre_{k}', tmp, preview)
        bank['loops']['rolling'] = put_loop(rolling_loop(), 'rolling', tmp, preview)
    if 'air' in groups:
        print('wind + rain ...', flush=True)
        bank['loops']['wind'] = put_loop(wind_loop(), 'wind', tmp, preview, kbps=112)
        bank['loops'].pop('forest', None)
        bank['loops']['rain'] = put_loop(rain_loop(), 'rain', tmp, preview, kbps=112)
    if 'impacts' in groups:
        print('impacts ...', flush=True)
        bank['loops']['scrape'] = put_loop(scrape_loop(), 'scrape', tmp, preview)
        for name, power, seeds in [('hit_light', 0.15, (501, 502)), ('hit_medium', 0.5, (511, 512)),
                                   ('hit_heavy', 0.9, (521, 522))]:
            bank['shots'][name] = [put_shot(guardrail_hit(power, s), f'{name}_{j}', tmp, preview)
                                   for j, s in enumerate(seeds)]
    if 'drivetrain' in groups:
        print('drivetrain ...', flush=True)
        bank['shots']['shift'] = [put_shot(shift_clunk(600 + j), f'shift_{j}', tmp, preview) for j in range(3)]
        bank['shots']['bov'] = [put_shot(blowoff(610 + j, j == 2), f'bov_{j}', tmp, preview) for j in range(3)]
        bank['shots']['pop'] = [put_shot(afterfire_pop(620 + j), f'pop_{j}', tmp, preview) for j in range(5)]
    if 'ui' in groups:
        print('ui ...', flush=True)
        for j, k in enumerate(['select', 'go', 'finish', 'reset']):
            bank['shots'][f'ui_{k}'] = [put_shot(ui_sound(k, 700 + j), f'ui_{k}', tmp, preview)]
    BANK_TS.parent.mkdir(parents=True, exist_ok=True)
    bank["version"] = 2
    bank['sampleRate'] = SR
    BANK_JSON.write_text(json.dumps(bank, indent=1))
    BANK_TS.write_text(
        '// Generated by tools/audio/forge_touge.py from tools/audio/bank.json. Do not edit by hand.\n'
        '// Every file in public/audio was computed with earshot.forge (no recordings or samples).\n'
        'import type { Bank } from \'./types\'\n\n'
        f'export const BANK: Bank = {json.dumps(bank, indent=2)}\n')
    return bank


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', nargs='*', default=['engine', 'tyres', 'air', 'impacts', 'drivetrain', 'ui'])
    ap.add_argument('--preview', default=None, help='also write tiled WAV previews here (outside the repo)')
    ap.add_argument('--tmp', default=None, help='scratch folder for intermediate WAVs')
    a = ap.parse_args()
    PUB.mkdir(parents=True, exist_ok=True)
    import tempfile
    tmp = a.tmp or tempfile.mkdtemp(prefix='touge_audio_')
    if a.preview:
        Path(a.preview).mkdir(parents=True, exist_ok=True)
    build(set(a.only), tmp, a.preview)
    total = sum(p.stat().st_size for p in PUB.glob('*.mp3'))
    print(f'done: {len(list(PUB.glob("*.mp3")))} files, {total / 1024:.0f} KiB in {PUB}')


if __name__ == '__main__':
    main()

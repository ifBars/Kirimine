"""Render the automation and raw crank output from tools/audio/drive-sim.ts.
Check source levels and seams before camera EQ and environment reflections.

    & "$env:APPDATA\\uv\\tools\\earshot\\Scripts\\python.exe" tools/audio/offline_mix.py <automation.json> <out.wav>

Write the output outside the repo. Rates and gains are linear-interpolated between frames (the browser smooths
them with 30 ms time constants), and the master limiter is earshot.forge.fx.limit in place of the browser's
DynamicsCompressorNode, so levels match closely but not sample for sample.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from earshot.forge import dsp, fx

SR = 48000
ROOT = Path(__file__).resolve().parents[2]
PUB = ROOT / 'public' / 'audio'
BANK = json.loads((ROOT / 'tools' / 'audio' / 'bank.json').read_text())
_cache = {}


def decode(file):
    if file not in _cache:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(PUB / file), '-f', 'f32le', '-ac', '2', '-ar', str(SR),
                              '-'], check=True, capture_output=True).stdout
        _cache[file] = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    return _cache[file]


def per_sample(times, values, n):
    return np.interp(np.arange(n) / SR, times, values)


def render_loop(asset, gains, rates, times, n, phase):
    buf = decode(asset['file'])
    ls, le = asset['loopStart'] * SR, min(asset['loopEnd'] * SR, len(buf) - 1)
    g = per_sample(times, gains, n)
    if g.max() < 1e-5:
        return np.zeros((n, 2))
    r = per_sample(times, rates, n)
    pos = ls + phase * (le - ls) + np.concatenate([[0.0], np.cumsum(r[:-1])])
    pos = ls + np.mod(pos - ls, le - ls)
    i0 = np.floor(pos).astype(int)
    fr = (pos - i0)[:, None]
    i1 = np.where(i0 + 1 >= le, int(ls) + (i0 + 1 - int(le)), i0 + 1)
    y = buf[i0] * (1 - fr) + buf[np.clip(i1, 0, len(buf) - 1)] * fr
    return y * g[:, None]


def pan(y, p):
    """Web Audio StereoPanner on a (mono-content) stereo signal: equal-power from the mid"""
    x = (np.clip(p, -1, 1) + 1) / 2
    m = y.mean(axis=1)
    return np.stack([m * np.cos(x * np.pi / 2), m * np.sin(x * np.pi / 2)], axis=1) * np.sqrt(2)


def main(auto_path, out_path):
    auto = json.loads(Path(auto_path).read_text())
    frames = [f for f in auto['frames'] if 'motor' in f]
    events = [(f['t'], s) for f in auto['frames'] for s in (f.get('shots') or [])]
    events += [(f['t'], f['cue']) for f in auto['frames'] if 'cue' in f]
    times = np.array([f['t'] for f in frames])
    n = int((times[-1] + 1.0) * SR)
    rng = np.random.default_rng(3)
    bus = {k: per_sample(times, [f['bus'][k] for f in frames], n)[:, None] for k in ('engine', 'tyres', 'world', 'ambience')}
    eng = np.zeros((n, 2))
    motor = np.fromfile(str(auto_path)+'.f32',dtype='<f4').reshape(-1,2)
    eng[:len(motor)] = motor
    L = lambda k: render_loop(BANK['loops'][k], [f['loops'][k][0] for f in frames], [f['loops'][k][1] for f in frames],
                              times, n, rng.random())
    eng += L('turbo')
    tyres = sum(L(k) for k in ('tyre_scrub', 'tyre_light', 'tyre_mid', 'tyre_hard'))
    tyres = pan(tyres, per_sample(times, [f['tyrePan'] for f in frames], n))
    wind = L('wind')
    cut = per_sample(times, [f['windCutoff'] for f in frames], n)
    wind = np.stack([dsp.svf(wind[:, c], cut, 0.5, 'low') for c in range(2)], axis=1)
    levels = auto['levels']
    road = L('rolling') + wind
    world = L('scrape')
    amb = L('rain')
    shot_bus = {'engine': np.zeros((n, 2)), 'world': np.zeros((n, 2)), 'ui': np.zeros((n, 2))}
    for t, s in events:
        buf = decode(BANK['shots'][s['id']][s['take']]['file'])
        if s['rate'] != 1:
            idx = np.arange(0, len(buf) - 1, s['rate'])
            buf = np.stack([np.interp(idx, np.arange(len(buf)), buf[:, c]) for c in range(2)], axis=1)
        if s.get('pan'):
            buf = pan(buf, np.full(len(buf), s['pan']))
        dsp.place(shot_bus[s['bus']], buf * s['gain'], t)
    mix = ((eng + shot_bus['engine']) * bus['engine'] * levels['engine']
           + tyres * bus['tyres'] * levels['tyres']
           + ((world + shot_bus['world']) * levels['impacts'] + road * levels['road']) * bus['world']
           + amb * bus['ambience'] * levels['weather'] + shot_bus['ui'] * levels['ui'])
    pre_peak = 20 * np.log10(np.abs(mix).max() + 1e-12)
    mix = fx.limit(mix, ceiling_db=-1.0, release=0.15)
    wavfile.write(out_path, SR, (np.clip(mix, -1, 1) * 32767).astype(np.int16))
    print(f'wrote {out_path}: {n / SR:.1f} s, {len(events)} one-shots, peak before limiter {pre_peak:+.1f} dBFS')
    seams()


def seams():
    """the loop wrap in each decoded MP3 against the sample-to-sample steps inside the loop"""
    rows = []
    loops = BANK['loops'].values()
    for a in loops:
        x = decode(a['file']).mean(axis=1)
        s, e = int(round(a['loopStart'] * SR)), int(round(a['loopEnd'] * SR))
        body = np.abs(np.diff(x[s:e]))
        jump = abs(x[s] - x[e - 1])
        rows.append((a['file'], jump / (np.percentile(body, 99) + 1e-12)))
    worst = max(rows, key=lambda r: r[1])
    print(f'loop seams ({len(rows)} loops): wrap step / 99th-percentile step inside the loop: worst {worst[1]:.2f} '
          f'({worst[0]}), median {np.median([r[1] for r in rows]):.2f}  (<= 1 means the wrap is like any other sample)')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])

# Synthesises the film soundtrack: 109 bpm, A minor. No samples.
import numpy as np, sys
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 44100; D = 48.1; N = int(SR * D) + 1; rng = np.random.default_rng(7); f = lambda m: 440 * 2 ** ((m - 69) / 12)
BUS = {k: np.zeros((N, 2)) for k in ('duck', 'dry', 'wet')}; KICKS = []
def flt(x, fc, kind='low', o=2): return sosfilt(butter(o, np.asarray(fc) / (SR / 2), kind, output='sos'), x)
def put(x, t, g=1, pan=0, wet=0, bus='dry'):
    i = int(t * SR); x = x[:max(0, N - i)] * g; st = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1); BUS[bus][i:i + len(x)] += st
    if wet: BUS['wet'][i:i + len(x)] += st * wet
tt = lambda d: np.arange(int(d * SR)) / SR
def env(n, a, r): e = np.ones(n); A = max(1, int(a * SR)); Q = min(n, max(1, int(r * SR))); e[:A] = np.linspace(0, 1, A)[:n]; e[-Q:] *= np.linspace(1, 0, Q) ** 1.5; return e
def saw(fr, d, det=0.0, ph=0.0): t = tt(d); return sum(np.sin(2 * np.pi * fr * (1 + det) * k * t + k * ph) / k for k in range(1, 24) if fr * k < 12000)
def kick(t, g=.95): q = tt(.36); x = np.sin(2 * np.pi * (48 * q + 150 / 38 * (1 - np.exp(-38 * q)))) * np.exp(-q * 8.5); x[:90] += rng.standard_normal(90) * np.linspace(.5, 0, 90); put(np.tanh(x * 1.7), t, g * .62); KICKS.append((t, g))
def clap(t, g=.3):
    q = tt(.26); n = rng.standard_normal(len(q)); e = sum(np.where(q >= d, np.exp(-(q - d) * w), 0) for d, w in ((0, 160), (.011, 160), (.022, 26))); put(flt(n, [1100, 7200], 'band') * e, t, g, 0, .35)
    put(np.sin(2 * np.pi * 190 * q) * np.exp(-q * 34), t, g * .55)
def hat(t, g=.09, op=False): q = tt(.24 if op else .05); put(flt(rng.standard_normal(len(q)), 8200, 'high', 3) * np.exp(-q * (15 if op else 95)), t, g, rng.uniform(-.35, .35), .05)
def bass(m, t, d, g=.34, fc=900): x = saw(f(m), d) + .6 * np.sin(2 * np.pi * f(m) * tt(d)); q = tt(d); k = np.exp(-q * 14)[:, None][:, 0]; x = flt(x, 260) * (1 - k * .5) + flt(x, fc) * k; put(np.tanh(x * 1.1) * env(len(x), .004, .03), t, g, bus='duck')
def stab(ns, t, d=.2, g=.075, fc=4200):
    for m in ns:
        for s in (-1, 1): x = flt(saw(f(m), d, s * .0035, s), fc); put(x * env(len(x), .003, d * .7), t, g, s * .75, .45, 'duck')
def pad(ns, t, d, g=.035, fc=1500):
    for m in ns:
        for s in (-1, 1): x = flt(saw(f(m), d + .25, s * .0028, s * 2), fc); put(x * env(len(x), .05, .3), t, g, s * .8, .4, 'duck')
def pluck(m, t, g=.1, pan=0, d=.5, bus='duck'): q = tt(d); x = (np.sin(2 * np.pi * f(m) * q) + .5 * np.sin(4 * np.pi * f(m) * q) * np.exp(-q * 12) + .3 * np.sin(6 * np.pi * f(m) * q) * np.exp(-q * 22)) * np.exp(-q * 9); put(x * env(len(x), .002, .05), t, g, pan, .5, bus)
def lead(m, t, d, g=.075): x = flt(saw(f(m), d, .002) + saw(f(m), d, -.002, 1), 5200); v = 1 + .003 * np.sin(2 * np.pi * 5.5 * tt(d)); put(x * env(len(x), .006, .08) * v, t, g, .1, .5, 'duck')
def boom(t, g=.8): q = tt(2.2); put(np.sin(2 * np.pi * (36 * q + 70 / 11 * (1 - np.exp(-11 * q)))) * np.exp(-q * 2.2), t, g, 0, .15); put(flt(rng.standard_normal(len(q)), 5200) * np.exp(-q * 7), t, g * .22, 0, .8)
def riser(t, d, g=.16): q = tt(d); u = q / d; x = rng.standard_normal(len(q)); put((flt(x, [400, 2200], 'band') * (1 - u) + flt(x, [2600, 11000], 'band') * u) * u ** 2, t, g, 0, .4); put(np.sin(2 * np.pi * np.cumsum(220 * 2 ** (u * 2)) / SR) * u ** 2 * .35, t, g, 0, .5)
def roll(t, d, n): # snare roll that doubles in speed
    p = np.concatenate([np.linspace(0, .5, n // 3, endpoint=False), np.linspace(.5, 1, n - n // 3, endpoint=False)])
    for i, u in enumerate(p): clap(t + u * d, .07 + .2 * u)
B = .55; S = B / 4; BAR = 4 * B
CH = {'Am': [57, 64, 69, 72], 'F': [57, 60, 65, 72], 'C': [55, 60, 64, 72], 'G': [55, 59, 62, 71]}; RT = {'Am': 33, 'F': 29, 'C': 36, 'G': 31}; SEQ = ['Am', 'F', 'C', 'G']
ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 1, 2, 3, 2, 1, 3]; HOOK = {'Am': [(0, 76, 3), (3, 76, 3), (6, 74, 2), (8, 72, 4), (12, 74, 2), (14, 76, 2)], 'F': [(0, 77, 3), (3, 76, 3), (6, 72, 2), (8, 69, 6)], 'C': [(0, 79, 3), (3, 79, 3), (6, 76, 2), (8, 72, 4), (12, 76, 2), (14, 79, 2)], 'G': [(0, 74, 3), (3, 74, 3), (6, 71, 2), (8, 74, 6), (14, 71, 2)]}
def bar(t, c, lvl, beats=4):
    n = beats * 4
    for b in range(beats): kick(t + b * B, .7 if lvl < 2 else 1)
    if lvl >= 2:
        if beats == 4: kick(t + 10 * S, .55)
        for b in range(1, beats, 2): clap(t + b * B, .3)
        for i in range(2, n, 4): hat(t + i * S, .085, True)
    for i in range(n): hat(t + i * S, (.05, .022, .035, .026)[i % 4] * (.7 if lvl < 2 else 1))
    pat = (0, 3, 6, 8, 11, 14) if lvl >= 2 else (0, 6, 8, 14)
    for i in pat:
        if i < n: bass(RT[c] + (12 if i in (6, 14) else 0), t + i * S, S * 1.7, .3 if lvl >= 2 else .22, 600 + 500 * lvl)
    pad(CH[c], t, beats * B, .012 + .007 * lvl, 700 + 900 * lvl)
    if lvl >= 2:
        for i in (0, 3, 6, 10, 13):
            if i < n: stab(CH[c], t + i * S, .17, .05 if lvl == 2 else .062, 3600 + 900 * lvl)
        for i in range(n): pluck(CH[c][ARP[i % 16]] + 12, t + i * S, .05, (-1) ** i * .6, .28)
    if lvl >= 3:
        for i, m, l in HOOK[c]:
            if i < n: lead(m, t + i * S, l * S * .95)
# opening: a pulse that closes in
for i in range(28): pluck([57, 64, 69, 64][i % 4], .3 + i * S, .03 + .0022 * i, (-1) ** i * .4, .25)
boom(.25, .45); riser(2.0, 2.2, .1)
# light groove while the drawing is read; ticks exactly when the beam passes a symbol
for k, t in enumerate((4.2, 6.4, 8.6)): bar(t, SEQ[k], 1)
X = [120, 350, 740, 960, 1180, 180, 515, 795, 1060, 1060, 1420, 180, 800, 520, 470, 750, 1060, 1130, 1220, 650, 830]
for i, x in enumerate(sorted(X)): pluck([81, 84, 88, 91, 93][i % 5], 4 + (x + 40) / 1600 / 1.05 * 6.4, .1, np.sin(i) * .7, .35, 'dry')
bar(10.8, 'G', 1, 2); roll(11.9, 1.1, 14); riser(10.8, 2.2, .2)
# the plant stands up
boom(13.0, .7)
for k, t in enumerate((13.0, 15.2)): bar(t, SEQ[k], 2)
riser(15.2, 2.2, .12); boom(17.4, .6)
for k, t in enumerate((17.4, 19.6, 21.8)): bar(t, SEQ[(k + 2) % 4], 3)
# the part fails: everything stops on the beat, only a clock is left
boom(24.0, 1.0); q = tt(.7); put(np.sin(2 * np.pi * np.cumsum(300 * 2 ** (-q * 4)) / SR) * np.exp(-q * 4), 24.0, .3, 0, .5)
for i in range(16):
    t = 24.55 + i * B / 2; hat(t, .07 if i % 2 else .11)
    if t < 28.4: pluck(45 if i % 4 else 57, t, .15, 0, .22, 'dry')
for t in (26.2, 27.3, 28.4): kick(t, .75); kick(t + 3 * S, .5)
for t in (26.75, 27.0, 28.5): stab([57, 60, 63], t, .16, .06, 2200)
# the fix: starts small, takes off
stab([57, 64, 69, 76], 30.05, .3, .075, 5200)
for i in range(26): pluck([57, 60, 64, 69, 72, 76, 81, 84][i % 8] + (12 if i > 15 else 0), 29.5 + i * S, .035 + .0026 * i, (-1) ** i * .5, .3)
for i in range(5): kick(30.05 + i * B, .6 + .06 * i)
roll(31.7, 1.1, 14); riser(30.0, 2.8, .22)
boom(32.8, .9)
for k, t in enumerate((32.8, 35.0, 37.2, 39.4, 41.6)): bar(t, SEQ[k % 4], 3)
bar(43.8, 'G', 3, 2)
for t in (35.0, 38.3, 41.6): boom(t, .45); riser(t - 1.1, 1.1, .1)
for t in (36.8, 40.1, 43.4): q = tt(.35); put(np.sin(2 * np.pi * np.cumsum(700 * 2 ** (-q * 7)) / SR) * np.exp(-q * 9), t, .2, 0, .4)
E = 44.9; boom(E, 1.0); stab([45, 52, 57, 64, 69, 72, 76], E, 1.9, .06, 5200); bass(33, E, 1.6, .34); clap(E, .3)
for i, m in enumerate((69, 72, 76, 81, 88)): pluck(m, E + .75 + i * S, .12, i / 2.5 - 1, .9, 'dry')
# mix: everything tonal ducks under the kick
g = np.ones(N); T = np.arange(int(.32 * SR)) / SR; shape = np.exp(-T / .085) * (1 - np.exp(-T / .004))
for t, a in KICKS:
    i = int(t * SR); n = min(len(T), N - i); g[i:i + n] = np.minimum(g[i:i + n], 1 - .78 * a * shape[:n])
m = BUS['dry'] + BUS['duck'] * g[:, None]; ir = tt(1.5); irs = np.stack([flt(rng.standard_normal(len(ir)) * np.exp(-ir * 4.2), [300, 7000], 'band') for _ in 'lr'], 1)
m += np.stack([fftconvolve(BUS['wet'][:, c], irs[:, c])[:N] for c in (0, 1)], 1) * .05 * (.35 + .65 * g[:, None]); m = np.stack([flt(m[:, c], 30, 'high') for c in (0, 1)], 1)
m = np.tanh(m / np.percentile(np.abs(m), 99.6) * 1.05) * .9; fo = int(.7 * SR); m[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5
wavfile.write(sys.argv[1], SR, (m * 32767).astype(np.int16)); print('level per 2 s', [round(float(np.sqrt((m[int(i * SR):int((i + 2) * SR)] ** 2).mean())), 2) for i in range(0, 48, 2)])

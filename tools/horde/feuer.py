"""Rechnet Explosion, Flamme und Rauch als Strömungssimulation und legt sie als Bildfolgen (8 x 8) ab.

Aufruf: python feuer.py <Ziel.png> <explosion|flamme|rauch> [Startwert]
Farbkanäle: R = Glut (Temperatur), G = Rauchdichte, B = Licht von oben links, damit das Spiel selbst einfärben kann.
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

target, kind = sys.argv[1:3]
seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
rng = np.random.default_rng(seed)
N, CELL, FRAMES = 224, 128, 64
Y, X = np.mgrid[0:N, 0:N].astype(float)
k = np.fft.fftfreq(N)[:, None] ** 2 + np.fft.fftfreq(N)[None] ** 2
k[0, 0] = 1
kx, ky = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N))

def project(u, v):
    fu, fv = np.fft.fft2(u), np.fft.fft2(v)
    div = (kx * fu + ky * fv) / k
    return np.fft.ifft2(fu - kx * div).real, np.fft.ifft2(fv - ky * div).real

def advect(field, u, v, dt, order=1):
    return map_coordinates(field, [Y - v * dt, X - u * dt], order=order, mode='constant')

def swirl(u, v, power):
    w = np.gradient(v, axis=1) - np.gradient(u, axis=0)
    gy, gx = np.gradient(np.abs(w))
    m = np.hypot(gx, gy) + 1e-5
    return u + power * gy / m * w, v - power * gx / m * w

def noise(sigma):
    n = gaussian_filter(rng.standard_normal((N, N)), sigma, mode='wrap')
    return n / n.std()

u, v = np.zeros((N, N)), np.zeros((N, N))
heat, dust = np.zeros((N, N)), np.zeros((N, N))
sheet = np.zeros((CELL * 8, CELL * 8, 3))
c = N / 2
frames = []

def light(d):
    """Dicke von oben links her aufsummiert: helle Kanten, dunkle Unterseiten."""
    shade = np.zeros_like(d)
    acc = np.zeros_like(d)
    for _ in range(26):
        acc = np.roll(np.roll(acc, 2, 0), 1, 1) * 0.94 + np.roll(np.roll(d, 2, 0), 1, 1)
    shade = np.exp(-acc * 0.16)
    gy, gx = np.gradient(gaussian_filter(d, 1.6))
    return np.clip(shade * 0.75 + 0.25 + np.clip((gy + gx * 0.6) * 2.4, -0.3, 0.4), 0, 1)

if kind == 'explosion':
    angle = np.arctan2(Y - c * 1.12, X - c)
    r = np.hypot(Y - c * 1.12, X - c)
    lobes = 1 + 0.35 * np.interp(angle, np.linspace(-np.pi, np.pi, 24), np.append(rng.standard_normal(23), 0)) * 0.7
    ball = np.clip(1.3 - r / (17 * lobes), 0, 1) * (1 + 0.3 * noise(3))
    heat = np.clip(ball * 2.4, 0, 3)
    dust = np.clip(ball * 1.6, 0, 2)
    n1, n2 = noise(5), noise(5)
    for i in range(FRAMES):
        for _ in range(3):
            t = i / FRAMES
            burst = 6.4 * np.exp(-t * 15)
            ring = np.exp(-(r / (30 + 60 * t)) ** 2)
            ux, uy = np.cos(angle), np.sin(angle)
            u, v = project(u, v)
            push = burst * ring * (1 + 0.5 * n1) * np.clip(r / 9, 0, 1)
            fu, fv = u + push * ux, v + push * uy - push * 0.12
            fu, fv = swirl(fu, fv, 1.1)
            u, v = advect(fu, fu, fv, 0.5) * 0.985, advect(fv, fu, fv, 0.5) * 0.985
            v -= heat * 0.055 + 0.004 * dust
            u += 0.05 * n2 * (dust > 0.05)
            heat = advect(heat, fu, fv, 0.5) * (0.988 - 0.045 * t)
            heat = np.maximum(0, heat - 0.004 - 0.012 * t)
            dust = advect(dust, fu, fv, 0.5) * (0.997 - 0.012 * t) + 0.012 * np.clip(heat, 0, 1)
        fade = np.clip((1 - i / (FRAMES - 1)) * 3.2, 0, 1)
        frames.append((heat.copy(), dust * fade))
    window = (10, N - 10)
elif kind == 'flamme':
    # Endlosschleife: zwei Durchläufe werden überblendet
    store = []
    for i in range(FRAMES + 40 + 24):
        for _ in range(3):
            base = np.exp(-((X - c) / 25) ** 4) * np.exp(-((Y - N * 0.86) / 7) ** 2)
            flick = np.clip(1 + 0.75 * noise(5), 0, 2.4)
            heat = np.clip(heat + base * flick * 0.34, 0, 2.2)
            dust = np.clip(dust + base * 0.05, 0, 1.2)
            u, v = project(u, v)
            u, v = swirl(u, v, 0.75)
            u += -(X - c) * 0.0016 * np.clip(heat, 0, 1) + noise(9) * 0.03
            v -= heat * 0.15
            fu, fv = u.copy(), v.copy()
            u, v = advect(fu, fu, fv, 0.6) * 0.982, advect(fv, fu, fv, 0.6) * 0.982
            damp = np.clip((N * 0.93 - Y) / 6, 0, 1)
            u, v = u * damp, v * damp
            heat = advect(heat, fu, fv, 0.6) * 0.978 - 0.0075
            heat = np.maximum(0, heat)
            dust = advect(dust, fu, fv, 0.6) * 0.985
        if i >= 40:
            store.append((heat.copy(), dust.copy()))
    for i in range(FRAMES):
        w = np.clip((i - (FRAMES - 24)) / 24, 0, 1)
        a, b = store[i + 24 if i < FRAMES else i], store[max(0, i - (FRAMES - 24))]
        frames.append(tuple(x * (1 - w) + y * w for x, y in zip(a, b)))
    window = (14, N - 14)
else:
    r = np.hypot(Y - c, X - c)
    for _ in range(9):
        a, d = rng.random() * 6.3, rng.random() * 20
        dust += np.exp(-(((X - c - np.cos(a) * d) ** 2 + (Y - c - np.sin(a) * d) ** 2) / (15 + rng.random() * 9) ** 2)) * 0.5
    dust = np.clip(dust * (1 + 0.25 * noise(3)), 0, 1.4)
    angle = np.arctan2(Y - c, X - c)
    for i in range(FRAMES):
        for _ in range(2):
            t = i / FRAMES
            push = 1.5 * np.exp(-t * 3.5) * np.exp(-(r / 62) ** 2) * np.clip(r / 14, 0, 1)
            u, v = project(u, v)
            fu, fv = swirl(u + push * np.cos(angle), v + push * np.sin(angle), 1.0)
            u, v = advect(fu, fu, fv, 0.6) * 0.98 + noise(8) * 0.035, advect(fv, fu, fv, 0.6) * 0.98 + noise(8) * 0.035
            dust = advect(dust, fu, fv, 0.6) * 0.9975
        frames.append((np.zeros((N, N)), dust * np.clip((1 - i / (FRAMES - 1)) * 2.2, 0, 1)))
    window = (8, N - 8)

lo, hi = window
edge = np.clip((np.minimum(np.minimum(X - lo, hi - X), np.minimum(Y - lo, hi - Y))) / 14, 0, 1)
if kind == 'flamme':
    edge = np.clip((np.minimum(np.minimum(X - lo, hi - X), Y - lo)) / 14, 0, 1)
for i, (h, d) in enumerate(frames):
    h, d = h * edge, d * edge
    body = gaussian_filter(np.clip(d, 0, 3), 0.7)
    img = np.stack([np.clip(h / 2.0, 0, 1), np.clip(1 - np.exp(-body * 1.9), 0, 1), light(body)], -1)
    img = np.clip(img, 0, 1)[lo:hi, lo:hi]
    small = np.asarray(Image.fromarray((img * 255).astype('u1')).resize((CELL, CELL), Image.LANCZOS)) / 255
    y, x = divmod(i, 8)
    sheet[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] = small
Image.fromarray((sheet * 255).astype('u1')).save(target)

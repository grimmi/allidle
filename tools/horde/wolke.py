"""Rechnet Feuerball und Rauchwolke als räumliches Volumen mit Licht und legt sie als Bildfolge (8 x 8) ab.

Aufruf: python wolke.py <Ziel.png> <explosion|rauch> [Startwert]
Farbkanäle: R = Glut, G = Deckung, B = Helligkeit durch Licht von oben links.
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

target, kind = sys.argv[1:3]
rng = np.random.default_rng(int(sys.argv[3]) if len(sys.argv) > 3 else 1)
N, CELL, FRAMES, T = 96, 128, 64, 128

def fbm():
    total = np.zeros((T, T, T), np.float32)
    for i, s in enumerate((9, 4.5, 2.2, 1.1)):
        n = gaussian_filter(rng.standard_normal((T, T, T)).astype(np.float32), s, mode='wrap')
        total += np.abs(n / n.std()) * 0.55 ** i  # Betrag gibt die typischen Blumenkohl-Ballen
    return total / total.mean()
A, B = fbm(), fbm()
z, y, x = (g.astype(np.float32) for g in np.mgrid[-1:1:N * 1j, -1:1:N * 1j, -1:1:N * 1j])

def look(volume, px, py, pz):
    return map_coordinates(volume, [(pz % 1) * T, (py % 1) * T, (px % 1) * T], order=1, mode='wrap')

sheet = np.zeros((CELL * 8, CELL * 8, 3))
puffs = [(rng.normal(0, 0.2), rng.normal(0, 0.12), rng.normal(0, 0.2), rng.uniform(0.62, 1.05)) for _ in range(9)]
for i in range(FRAMES):
    t = i / (FRAMES - 1)
    boom = kind == 'explosion'
    grow = (1 - np.exp(-t * (13 if boom else 3.2))) * (0.62 if boom else 0.5) + 0.12 + t * (0.1 if boom else 0.2)
    rise = t * (0.34 if boom else 0.12)
    # Kugelballen, die auseinanderstreben
    shape = np.full_like(x, -9)
    for px, py, pz, size in puffs:
        cx, cy, cz = px * (0.5 + grow * 1.9), py * (0.5 + grow * 1.7) - rise + 0.12, pz * (0.5 + grow * 1.9)
        d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2)
        shape = np.maximum(shape, 1 - d / (grow * size * 0.78))
    s = 0.30 / (0.35 + grow)
    flow = t * 0.35
    n = look(A, x * s, y * s + flow, z * s + t * 0.1) * 0.62 + look(B, x * s * 2.3 + 0.3, y * s * 2.3 + flow * 1.6, z * s * 2.3) * 0.38
    puffy = shape + (0.95 - n) * (0.5 + 0.35 * t)
    density = np.clip(puffy * (7 if boom else 4), 0, 1) * (1 - t * (0.5 if boom else 0.35))
    density *= np.clip((1 - t) * (2.6 if boom else 1.7), 0, 1)
    edge = np.clip((1 - np.maximum(np.maximum(np.abs(x), np.abs(y)), np.abs(z))) * 9, 0, 1)
    density *= edge
    heat = np.clip(1.5 * np.exp(-t * 5.2) + puffy * 1.0 * np.exp(-t * 3) - n * (0.2 + t * 2.7), 0, 1.4) * (density > 0.01) if boom else np.zeros_like(x)
    # Licht von oben links vorn, schräg aufsummiert
    shadow = np.zeros_like(density)
    for row in range(1, N):
        prev = shadow[:, row - 1] + density[:, row - 1]
        shadow[:, row] = 0.93 * np.roll(np.roll(prev, 1, 1), 1, 0)
    lit = np.exp(-shadow * 0.2) * 0.86 + 0.14 * np.exp(-shadow * 0.03)
    step = 0.17 if boom else 0.085
    clear = np.exp(-np.cumsum(density, 0) * step)
    absorbed = np.concatenate([np.ones((1, N, N), np.float32), clear[:-1]]) - clear
    cover = absorbed.sum(0)
    glow = (absorbed * heat).sum(0) / 1.15
    shade = (absorbed * lit).sum(0) / np.maximum(cover, 1e-3)
    img = np.clip(np.stack([glow, cover, shade], -1), 0, 1)
    small = np.asarray(Image.fromarray((img * 255).astype('u1')).resize((CELL, CELL), Image.BICUBIC)) / 255
    r, c = divmod(i, 8)
    sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = small
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype('u1')).save(target)

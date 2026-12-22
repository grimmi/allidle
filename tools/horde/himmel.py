"""Himmel und Umgebungslicht je Akt: python himmel.py <Ordner Poly Haven> <Arbeitsordner>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import hdr
from PIL import Image
from scipy.ndimage import gaussian_filter
Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1:3]
SKIES = [('abend', 'the_sky_is_on_fire', '2k'), ('nacht', 'kloppenheim_07_puresky', '1k'), ('blut', 'belfast_sunset_puresky', '1k')]
lum = lambda a: (a * [0.25, 0.6, 0.15]).sum(-1, keepdims=True)

def grade(c, act):
    """c linear, Weiß bei etwa 1"""
    l = lum(c)
    if act == 'nacht':
        return (l * 0.8 + c * 0.2) ** 1.9 * [0.34, 0.5, 0.88] * 0.75
    if act == 'blut':
        return (l * 0.6 + c * 0.4) ** 2.5 * [1.0, 0.2, 0.085] * 0.95
    return (c ** 1.35) * [1.0, 0.74, 0.62] * 0.8

def make(entry):
    act, src, res = entry
    h = hdr.read(f'{SRC}/{src}/{res}.hdr'); H, W = h.shape[:2]
    soft = gaussian_filter(lum(h)[: H // 2, :, 0], 6); sy, sx = np.unravel_index(soft.argmax(), soft.shape)
    ref = np.percentile(h[: H // 2], 90)
    # Hintergrund: Ausschnitt um die Sonne, 80 Grad breit, von -6 bis 44 Grad Höhe
    big = Image.open(f'{SRC}/{src}/ton.jpg'); bw, bh = big.size
    center = (sx / W - (0.12 if act == 'blut' else 0.05)) * bw
    y0, y1 = (90 - 44) / 180 * bh, (90 + 6) / 180 * bh
    half = 40 / 360 * bw
    wide = Image.new('RGB', (bw * 2, int(y1) - int(y0)))
    strip = big.convert('RGB').crop((0, int(y0), bw, int(y1))); wide.paste(strip, (0, 0)); wide.paste(strip, (bw, 0))
    left = (center - half) % bw
    c = np.asarray(wide.crop((int(left), 0, int(left + 2 * half), wide.height)).resize((1280, 800), Image.LANCZOS)).astype(float) / 255
    c = grade(np.clip(c, 0, 1) ** 2.2, act)
    Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype('u1')).save(f'{OUT}/himmel-{act}.png')
    # Umgebungslicht: 128 x 64, Boden dunkel, Sonne liegt fest bei Spalte 96 (hinter der Straße)
    e = np.clip(h / ref, 0, 30); e[H // 2:] = e[H // 2 - 4: H // 2].mean((0, 1)) * 0.25
    e = grade(np.roll(e, int(W * 0.25) - sx, 1), act)
    e = np.clip(e, 0, 8)
    e = e.reshape(64, H // 64, 128, W // 128, 3).mean((1, 3))
    return act, (sx, sy), e.astype('<f2')

if __name__ == '__main__':
    with ProcessPoolExecutor(3) as ex:
        res = list(ex.map(make, SKIES))
    open(f'{OUT}/umgebung.bin', 'wb').write(b''.join(np.concatenate([e, np.ones((64, 128, 1), '<f2')], -1).astype('<f2').tobytes() for _, _, e in res))
    for a, s, e in res: print(a, s, e.mean((0, 1)), e.max())

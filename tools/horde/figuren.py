"""Baut die Figuren von „Sperrzone“ aus den CC0-Daten von MakeHuman (npm-Paket ara3d-data).

Aufruf: python figuren.py <Ordner ara3d-data/package/assets> <Arbeitsordner>
Ergebnis: je Figur Rohdaten für vereinfachen.mjs und eine Bildkarte (links Kleidung, rechts Haut).
"""
import gzip, json, struct, sys, os
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

def pack(name):
    d = gzip.open(f'{SRC}/{name}').read()
    n = struct.unpack('<I', d[4:8])[0]
    head = json.loads(d[8:8 + n])
    start = (8 + n + 3) // 4 * 4
    kind = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2'}
    return head['meta'], {a['name']: np.frombuffer(d, kind[a['type']], a['length'], start + a['offset']) for a in head['arrays']}

META, BASE = pack('base.pack')
TMETA, TARGET = pack('targets.pack')
REST = BASE['positions'].reshape(-1, 3).astype(float)

def morph(parts):
    v = REST.copy()
    for name, amount in parts.items():
        start, count, scale = TMETA['targets'][name]
        s = slice(start, start + count)
        i = np.cumsum(TARGET['idx'][s].astype(np.int64))  # als Abstände gespeichert
        for axis, key in enumerate('xyz'):
            raw = TARGET[key + 'lo'][s].astype(np.uint16) | (TARGET[key + 'hi'][s].astype(np.uint16) << 8)
            np.add.at(v[:, axis], i, np.cumsum(raw, dtype=np.uint16).astype(np.int16) * scale * amount)
    return v

# --- 16 Gelenke statt 163: jeder Knochen zählt zum nächsten übergeordneten aus dieser Liste ---
BONES = ['root', 'spine', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']
MAP = {'root': 'root', 'spine03': 'spine', 'spine01': 'chest', 'neck02': 'head'}
for s in 'LR':
    MAP.update({f'upperarm01.{s}': 'arm' + s, f'lowerarm01.{s}': 'fore' + s, f'wrist.{s}': 'hand' + s, f'upperleg01.{s}': 'leg' + s, f'lowerleg01.{s}': 'shin' + s, f'foot.{s}': 'foot' + s})
bones = {b['name']: b for b in META['bones']}
def owner(name):
    while name not in MAP:
        name = bones[name]['parent']
        if not name:
            return 'root'
    return MAP[name]
SLOT = np.array([BONES.index(owner(b['name'])) for b in META['bones']])
WEIGHT = np.zeros((len(REST), 16))
rows = np.repeat(np.arange(len(REST)), np.diff(BASE['wOff']))
np.add.at(WEIGHT, (rows, SLOT[BASE['wBone']]), BASE['wVal'])
JOINT = {v: k for k, v in MAP.items()}

def triangles(sizes, verts, uvs):
    f = verts.reshape(-1, 4)
    t = uvs.reshape(-1, 4)
    out, tex = [], []
    for n, a, b in zip(sizes, f, t):
        out.append(a[[0, 1, 2]]); tex.append(b[[0, 1, 2]])
        if n == 4:
            out.append(a[[0, 2, 3]]); tex.append(b[[0, 2, 3]])
    return np.array(out), np.array(tex)

def fit(name, body):
    meta, a = pack(f'proxies/{name}.pack')
    refs, w, off = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3), a['offsets'].reshape(-1, 3)
    scale = np.array([abs(body[p, i] - body[q, i]) / d for i, (p, q, d) in enumerate(meta['scale'])])
    pos = np.einsum('nk,nkd->nd', w, body[refs]) + off * scale
    f, t = triangles(a['faceSizes'], a['faceVerts'], a['faceUVs'])
    return {'pos': pos, 'weight': np.einsum('nk,nkb->nb', w, WEIGHT[refs]), 'face': f, 'uvface': t, 'uv': a['uvs'].reshape(-1, 2), 'refs': refs, 'hide': a['deleteVerts'], 'meta': meta}

def noise(size, cells, seed):
    rng = np.random.default_rng(seed)
    total = np.zeros((size, size))
    for i in range(5):
        n = cells * 2 ** i
        total += np.asarray(Image.fromarray(rng.random((n, n)).astype(np.float32)).resize((size, size), Image.BICUBIC)) / 2 ** i
    return (total - total.min()) / np.ptp(total)

SIZE = 512
def image(path, size=SIZE, mode='RGB'):
    return np.asarray(Image.open(f'{SRC}/textures/{path}').convert(mode).resize((size, size), Image.LANCZOS)).astype(float) / 255

def grey(c):
    return (c * [0.3, 0.59, 0.11]).sum(-1, keepdims=True)

def dead_skin(c, seed, tint, bruise=0.8):
    """Leichenblass, fleckig, mit dunklen Augenhöhlen. Kein Blut, nur Schmutz und Fäulnis."""
    lum = grey(c)
    c = (lum * 0.72 + c * 0.28) * np.array(tint)
    spots = np.clip(noise(SIZE, 5, seed)[..., None] * 2.6 - 1.25, 0, 1)
    c = c * (1 - spots * bruise * np.array([0.62, 0.55, 0.45]))
    veins = np.clip(1 - np.abs(noise(SIZE, 7, seed + 1) - 0.5) * 26, 0, 1)[..., None]
    c = c * (1 - veins * 0.22 * np.array([1, 0.7, 0.55]))
    # Augen und Mund liegen im Kopffeld rechts
    y, x = np.mgrid[0:SIZE, 0:SIZE] / SIZE
    for ex, ey, r, k in [(0.878, 0.417, 0.02, 0.82), (0.878, 0.583, 0.02, 0.82)]:
        d = np.hypot(x - ex, y - ey) / r
        c = c * (1 - k * np.exp(-d ** 2 * 0.5))[..., None]
    return np.clip(c, 0, 1)

def filthy(c, seed, dirt=(0.16, 0.13, 0.1), amount=0.75):
    n = noise(SIZE, 4, seed)[..., None]
    k = np.clip(n * 2.4 - 0.95, 0, 1) * amount
    c = c * (1 - k) + np.array(dirt) * k * (0.6 + 0.8 * noise(SIZE, 24, seed + 3)[..., None])
    dark = np.clip(noise(SIZE, 9, seed + 7)[..., None] * 3.2 - 2.1, 0, 1)
    return np.clip(c * (1 - dark * 0.7), 0, 1)

def camo(c, seed):
    lum = grey(c)
    shade = 0.55 + 0.9 * (lum / max(1e-3, np.percentile(lum[lum > 0.02], 70)))
    tones = np.array([[0.30, 0.31, 0.19], [0.19, 0.21, 0.12], [0.36, 0.31, 0.21], [0.11, 0.115, 0.08]])
    a, b = noise(SIZE, 14, seed), noise(SIZE, 17, seed + 5)
    pick = np.where(a > 0.58, 1, np.where(b > 0.6, 2, np.where(a < 0.3, 3, 0)))
    pattern = np.stack([gaussian_filter(tones[pick][..., i], 0.7) for i in range(3)], -1)
    return np.clip(pattern * np.clip(shade, 0.45, 1.35), 0, 1)

def lowres_fill(c, hole):
    """Füllt schwarze Zwischenräume mit Umgebungsfarbe, sonst säumen die Verkleinerungen dunkel."""
    m = 1 - hole
    for r in (3, 8, 24, 80):
        num = np.stack([gaussian_filter(c[..., i] * m, r) for i in range(3)], -1)
        den = gaussian_filter(m, r)[..., None]
        fill = num / np.maximum(den, 1e-4)
        c = np.where((hole > 0.5)[..., None] & (den > 0.02), fill, c)
        hole = np.where(den[..., 0] > 0.02, 0, hole)
        m = 1 - hole
    return c

# Kleine Felder in der von Kleidung verdeckten Rumpfhaut: Haare, Schuhe, Ausrüstung
HAIR, SHOE = (0.21, 0.30, 0.34), (0.21, 0.66, 0.2)

def body_parts(age, sex, muscle, weight, height=0.0, race='caucasian', extra=None):
    build = f'{sex}-{age}-{muscle}muscle-{weight}weight'
    parts = {f'macrodetails/{race}-{sex}-{age}': 1, f'macrodetails/universal-{build}': 1}
    if height:
        parts[f'macrodetails/height/{build}-{"max" if height > 0 else "min"}height'] = abs(height)
    parts.update(extra or {})
    return {k: v for k, v in parts.items() if k in TMETA['targets']}

FIGURES = [
    dict(id='mann', body=body_parts('young', 'male', 'average', 'average'), outfit='outfit_male_casualsuit01', shoes='shoes_shoes02', hair=None, skin='skin_young_caucasian_male', tint=(0.78, 0.86, 0.68), seed=3),
    dict(id='frau', body=body_parts('young', 'female', 'average', 'average'), outfit='outfit_female_casualsuit02', shoes='shoes_shoes03', hair='hair_ponytail01', skin='skin_young_caucasian_female', tint=(0.8, 0.86, 0.74), seed=11, shirt=(0.42, 0.13, 0.12)),
    dict(id='arbeiter', body=body_parts('old', 'male', 'average', 'average', race='african'), outfit='outfit_male_worksuit01', shoes='shoes_shoes02', hair=None, skin='skin_old_caucasian_male', tint=(0.72, 0.8, 0.66), seed=23),
    dict(id='kapuze', body=body_parts('young', 'male', 'min', 'min'), outfit='outfit_male_casualsuit05', shoes='shoes_shoes03', hair='hair_short02', skin='skin_middleage_asian_male', tint=(0.82, 0.86, 0.7), seed=31),
    dict(id='sport', body=body_parts('young', 'female', 'average', 'min'), outfit='outfit_female_sportsuit01', shoes='shoes_shoes03', hair='hair_bob01', skin='skin_old_caucasian_female', tint=(0.8, 0.84, 0.72), seed=43, shirt=(0.44, 0.40, 0.30)),
    dict(id='speier', body=body_parts('old', 'male', 'min', 'max', extra={'stomach/stomach-pregnant-incr': 1}), outfit='outfit_male_casualsuit06', shoes='shoes_shoes02', hair=None, skin='skin_old_caucasian_male', tint=(0.70, 0.80, 0.56), seed=57),
    dict(id='polizei', body=body_parts('young', 'male', 'max', 'average'), outfit='outfit_male_casualsuit03', shoes='shoes_shoes04', hair=None, skin='skin_young_caucasian_male', tint=(0.72, 0.8, 0.66), seed=61, dye=(0.12, 0.14, 0.18)),
    dict(id='brocken', body=body_parts('old', 'male', 'max', 'max'), outfit='outfit_male_casualsuit04', shoes='shoes_shoes02', hair=None, skin='skin_middleage_caucasian_male', tint=(0.76, 0.8, 0.66), seed=71, shirt=(0.30, 0.31, 0.27)),
    dict(id='koloss', body=body_parts('old', 'male', 'max', 'max', height=0.7, extra={f'armslegs/{s}-{p}-incr': 1 for s in 'lr' for p in ('upperarm-muscle', 'lowerarm-muscle', 'upperarm-shoulder-muscle', 'upperleg-muscle')}), outfit='outfit_male_casualsuit02', shoes=None, hair=None, skin='skin_middleage_caucasian_male', tint=(0.62, 0.66, 0.54), seed=83, topless=True),
    dict(id='soldat', body=body_parts('young', 'male', 'max', 'average'), outfit='outfit_male_casualsuit03', shoes='shoes_shoes04', hair=None, skin='skin_young_caucasian_male', tint=None, seed=97, camo=True),
]

def place(uv, rect):
    """rect im Hautfeld: x, y von oben, Größe"""
    x, y, s = rect
    return np.stack([0.5 + 0.5 * (x + uv[:, 0] * s), 1 - (y + (1 - uv[:, 1]) * s)], 1)

for fig in FIGURES:
    body = morph(fig['body'])
    outfit = fit(fig['outfit'], body)
    pieces = []
    # Haut: volle Grundform ohne verdeckte Teile
    sizes = np.full(len(BASE['faceVerts']) // 4, 4)
    f, t = triangles(sizes, BASE['faceVerts'], BASE['faceUVs'])
    region_ok = (f < 13380).all(1)  # dahinter liegen Hilfsflächen
    hidden = np.zeros(len(REST), bool)
    if fig.get('topless'):
        mid = body[META['joints'][bones['spine05']['head']]].mean(0)[1] + 0.9
        keep = (outfit['pos'][outfit['face']][:, :, 1] < mid).all(1)
        outfit['face'], outfit['uvface'] = outfit['face'][keep], outfit['uvface'][keep]
        hide = outfit['hide'][body[outfit['hide'], 1] < mid - 0.35]
    else:
        hide = outfit['hide']
    hidden[hide] = True
    extra = []
    if fig['shoes']:
        shoe = fit(fig['shoes'], body)
        hidden[shoe['hide']] = True
        extra.append((shoe, SHOE, 1))
    if fig['hair']:
        extra.append((fit(fig['hair'], body), HAIR, 2))
    keep = region_ok & ~hidden[f].any(1)
    uv = BASE['uvs'].reshape(-1, 2)
    pieces.append((body, WEIGHT, f[keep], t[keep], np.stack([0.5 + uv[:, 0] * 0.5, uv[:, 1]], 1), 0))
    uv = outfit['uv']
    pieces.append((outfit['pos'], outfit['weight'], outfit['face'], outfit['uvface'], np.stack([uv[:, 0] * 0.5, uv[:, 1]], 1), 1))
    for part, rect, kind in extra:
        pieces.append((part['pos'], part['weight'], part['face'], part['uvface'], place(part['uv'], rect), kind))

    # Ecken zusammenführen: gleiche Lage und gleiches Bildkoordinatenpaar
    pos, wgt, tex, idx, kinds, n = [], [], [], [], [], 0
    for p, w, f, t, uv, kind in pieces:
        pairs, inverse = np.unique(np.stack([f.ravel(), t.ravel()], 1), axis=0, return_inverse=True)
        pos.append(p[pairs[:, 0]]); wgt.append(w[pairs[:, 0]]); tex.append(uv[pairs[:, 1]])
        idx.append(inverse.reshape(-1, 3) + n); kinds.append(np.full(len(f), kind)); n += len(pairs)
    pos, wgt, tex, idx, kinds = map(np.concatenate, (pos, wgt, tex, idx, kinds))
    # Weiche Normalen über Bildkanten hinweg
    key = np.unique(np.round(pos, 3), axis=0, return_inverse=True)[1].ravel()
    a, b, c = pos[idx[:, 0]], pos[idx[:, 1]], pos[idx[:, 2]]
    fn = np.cross(b - a, c - a)
    acc = np.zeros((key.max() + 1, 3))
    for i in range(3):
        np.add.at(acc, key[idx[:, i]], fn)
    nor = acc[key]
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)

    joints = np.array([body[META['joints'][bones[JOINT[b]]['head']]].mean(0) for b in BONES])
    tips = np.array([body[META['joints'][bones[JOINT[b]]['tail']]].mean(0) for b in BONES])
    low, high = pos[:, 1].min(), pos[:, 1].max()
    scale = 1.0 / 16.6  # einheitlich, damit Große groß bleiben
    move = lambda p: (p - [0, low, 0]) * scale
    order = np.argsort(-wgt, 1)[:, :2]
    top = np.take_along_axis(wgt, order, 1)
    top /= np.maximum(top.sum(1, keepdims=True), 1e-9)
    head = dict(id=fig['id'], vertices=len(pos), triangles=len(idx), height=float((high - low) * scale), joints=move(joints).round(5).tolist(), tips=move(tips).round(5).tolist())
    with open(f"{OUT}/{fig['id']}.json", 'w') as fh:
        json.dump(head, fh)
    with open(f"{OUT}/{fig['id']}.raw", 'wb') as fh:
        for arr, typ in [(move(pos), '<f4'), (nor, '<f4'), (tex * [1, -1] + [0, 1], '<f4'), (order, '<f4'), (top, '<f4'), (idx, '<u4'), (kinds, '<u4')]:
            fh.write(arr.astype(typ).tobytes())

    # --- Bildkarte ---
    stem = fig['outfit']
    cloth = image(f'{stem}.jpg')
    if fig['id'] == 'arbeiter':
        cloth = cloth * [0.62, 0.6, 0.62]
    if fig.get('shirt'):  # das kräftige Blau der Vorlage umfärben
        blue = np.clip((cloth[..., 2] - cloth[..., 0] - 0.3) * 8, 0, 1)[..., None]
        logo = np.clip((cloth[..., 0] - cloth[..., 2] - 0.2) * 6, 0, 1)[..., None]
        shirt = np.array(fig['shirt']) * (0.4 + 0.6 * grey(cloth) / 0.33)
        cloth = cloth * (1 - np.maximum(blue, logo)) + shirt * blue + np.array(fig['shirt']) * 0.8 * logo
    hole = (gaussian_filter(cloth.max(-1), 1) < 0.03).astype(float)
    cloth = lowres_fill(cloth, hole)
    nor_path = f'{SRC}/textures/{stem}_normal.jpg'
    normal = image(f'{stem}_normal.jpg') if os.path.exists(nor_path) else np.full((SIZE, SIZE, 3), [0.5, 0.5, 1.0])
    normal = np.where((normal.max(-1, keepdims=True) < 0.2), [0.5, 0.5, 1.0], normal)
    if fig.get('camo'):
        cloth = camo(cloth, fig['seed'])
    elif fig.get('dye'):
        cloth = np.clip(np.array(fig['dye']) * (0.5 + 1.1 * grey(cloth) / max(1e-3, grey(cloth).mean())), 0, 1)
    if not fig.get('camo'):
        cloth = filthy(cloth * 0.86, fig['seed'], amount=0.85)
    else:
        cloth = filthy(cloth, fig['seed'], amount=0.3)
    skin = image(f"{fig['skin']}.jpg")
    skin = dead_skin(skin, fig['seed'], fig['tint']) if fig['tint'] else skin * [0.82, 0.76, 0.72]
    full = np.zeros((SIZE, SIZE * 2, 4)); full[..., 3] = 1
    full[:, :SIZE, :3] = cloth
    full[:, SIZE:, :3] = skin
    def paste(rect, img):
        x, y, s = [int(round(v * SIZE)) for v in rect]
        small = np.asarray(Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((s, s), Image.LANCZOS)).astype(float) / 255
        full[y:y + s, SIZE + x:SIZE + x + s] = small
    if fig['shoes']:
        shoe = image(f"outfit_{fig['shoes'].split('_')[1]}.jpg") * (0.5 if not fig.get('camo') else 0.42)
        paste(SHOE, np.concatenate([shoe, np.ones((SIZE, SIZE, 1))], -1))
    if fig['hair']:
        hair = image(f"{fig['hair']}.png", mode='RGBA')
        hair[..., :3] = np.clip(hair[..., :3] * [0.55, 0.5, 0.45], 0, 1)
        paste(HAIR, hair)
    Image.fromarray((np.clip(full, 0, 1) * 255).astype(np.uint8), 'RGBA').save(f"{OUT}/{fig['id']}.png")
    Image.fromarray((np.clip(normal, 0, 1) * 255).astype(np.uint8)).save(f"{OUT}/{fig['id']}-n.png")
    print(fig['id'], head['vertices'], head['triangles'], round(head['height'], 3))

"""Bereitet Oberflächen, Requisiten, Himmel und Umgebungslicht von Poly Haven (CC0) für „Sperrzone“ auf.

Aufruf: python kulisse.py <Ordner mit den geladenen Dateien> <Arbeitsordner>
"""
import json, sys, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
S = 512

# Name, Quelle, Art (t = Kacheltextur, sonst Dateikürzel einer Requisite)
LAYERS = [
    ('asphalt', 'asphalt_02', 't'), ('beton', 'concrete_wall_008', 't'), ('betonrau', 'concrete_floor_damaged_01', 't'), ('putz', 'damaged_plaster', 't'),
    ('ziegel', 'mixed_brick_wall', 't'), ('rost', 'rusty_metal_02', 't'), ('lack', 'green_metal_rust', 't'), ('blech', 'corrugated_iron_02', 't'),
    ('stoff', 'rough_linen', 't'), ('holz', 'old_wood_floor', 't'), ('schutt', 'concrete_debris', 't'), ('erde', 'burned_ground_01', 't'),
    ('auto', 'covered_car', 'covered_car'), ('laterne', 'street_lamp_02', 'street_lamp_02'), ('sperre', 'concrete_road_barrier_02', 'concrete_road_barrier_02'),
    ('fass', 'Barrel_01', 'Barrel_01_explosive'), ('kiste', 'old_military_crate', 'old_military_crate'), ('gewehr', 'bolt_action_rifle_7_62', 'bolt_action_rifle_7_62'),
    ('zubehoer', 'bolt_action_rifle_7_62', 'bolt_action_rifle_7_62_accesories'), ('muell', 'trashbag', 'trashbag'), ('generator', 'portable_generator', 'portable_generator'),
    ('strahler', 'security_light', 'security_light'), ('munition', 'ammo_box', 'ammo_box'), ('reifen', 'old_tyre', 'old_tyre'),
    ('fenster', 'modular_urban_apartments_facade', 'modular_urban_apartments_facade_objects'), ('sims', 'modular_urban_apartments_facade', 'modular_urban_apartments_facade_trim_01'),
    ('fassade', 'modular_urban_apartments_facade', 'modular_urban_apartments_facade_plaster'), ('sims2', 'modular_urban_apartments_facade', 'modular_urban_apartments_facade_trim_02'),
]
INDEX = {n: i for i, (n, _, _) in enumerate(LAYERS)}

def load(path):
    return np.asarray(Image.open(path).convert('RGB').resize((S, S), Image.LANCZOS)).astype(float) / 255
def layer(entry):
    name, src, kind = entry
    if kind == 't':
        c, n, r = (load(f'{SRC}/{src}/{k}.jpg') for k in ('diff', 'nor', 'rough'))
        ao = load(f'{SRC}/{src}/ao.jpg')[..., :1] if os.path.exists(f'{SRC}/{src}/ao.jpg') else 1
        r = r[..., :1]
    else:
        d = f'{SRC}/{src}/textures/{kind}'
        c, n, arm = load(f'{d}_diff_1k.jpg'), load(f'{d}_nor_gl_1k.jpg'), load(f'{d}_arm_1k.jpg')
        ao, r = arm[..., :1], arm[..., 1:2]
    if name == 'fass':
        c = c * [0.62, 0.62, 0.62]
    if name in ('sperre',):
        g = c.mean(-1, keepdims=True); c = (g * 0.75 + c * 0.25) * [0.86, 0.86, 0.84]
    if name == 'gewehr':
        g = c.mean(-1, keepdims=True); c = g * 0.8 * [0.75, 0.72, 0.62] + c * 0.1
    c = c * (1 - (1 - ao) * 0.7)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c, np.concatenate([n[..., :2], r], -1), lin.mean((0, 1)).round(4).tolist()

with ThreadPoolExecutor(8) as ex:
    done = list(ex.map(layer, LAYERS))
save = lambda a, name, **k: Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(f'{OUT}/{name}', **k)
save(np.concatenate([d[0] for d in done]), 'stoffe.png')
save(np.concatenate([d[1] for d in done]), 'stoffe-relief.png')

# --- Requisiten: Rohdreiecke mit Ebene je Ecke ---
KIND = {'POSITION': 3, 'NORMAL': 3, 'TEXCOORD_0': 2}
def gltf(name):
    g = json.load(open(f'{SRC}/{name}/{name}.gltf'))
    bins = [open(f"{SRC}/{name}/{b['uri']}", 'rb').read() for b in g['buffers']]
    def read(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
        t = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0); size = np.dtype(t).itemsize * n; stride = v.get('byteStride', size)
        raw = np.frombuffer(bins[v['buffer']], 'u1', stride * (a['count'] - 1) + size, at)
        rows = np.lib.stride_tricks.as_strided(raw, (a['count'], size), (stride, 1))
        return np.ascontiguousarray(rows).view(t).reshape(a['count'], n)
    return g, read
def rotate(p, q):
    if not q: return p
    x, y, z, w = q; u = np.array([x, y, z]); return p + 2 * np.cross(u, np.cross(u, p) + w * p)

PROPS = [  # Name, Datei, Knotenauswahl, Ebene, Dreiecke, Verschiebung aufheben
    ('auto', 'covered_car', None, 2600), ('laterne', 'street_lamp_02', None, 700), ('sperre', 'concrete_road_barrier_02', None, 420), ('fass', 'Barrel_01', None, 420),
    ('kiste', 'old_military_crate', ['lid_a', 'latch_a', 'crate_a', 'loop_a'], 800), ('gewehr', 'bolt_action_rifle_7_62', None, 1300), ('muell', 'trashbag', None, 420),
    ('generator', 'portable_generator', None, 1200), ('strahler', 'security_light', None, 700), ('munition', 'ammo_box', None, 520), ('reifen', 'old_tyre', None, 420),
] + [(n, 'modular_urban_apartments_facade', [n], b) for n, b in [
    ('wall_window_centered_large_02', 70), ('wall_window_centered_double_02', 70), ('wall_window_centered_small_02', 70), ('wall_door_centered_large_01', 70), ('wall_standard_standard_01', 16),
    ('window_centered_large_02', 230), ('window_centered_double_02', 260), ('window_centered_small_02', 170), ('door_centered_large_01', 300), ('cornice_standard_standard_01', 18), ('crown_standard_standard_01', 160), ('dado_standard_standard_01', 8)]]
heads = []
for name, src, pick, budget in PROPS:
    g, read = gltf(src)
    pos, nor, uv, lay, idx, n = [], [], [], [], [], 0
    for node in g['nodes']:
        if 'mesh' not in node or (pick and not any(node['name'] == p or node['name'].endswith(p) for p in pick)): continue
        for p in g['meshes'][node['mesh']]['primitives']:
            m = g['materials'][p['material']]; tex = g['images'][g['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['uri']
            stem = os.path.basename(tex).replace('_diff_1k.jpg', ''); index = next(i for i, l in enumerate(LAYERS) if l[2] == stem)
            P, N, T = (read(p['attributes'][k]) for k in KIND)
            scale = np.array(node.get('scale', [1, 1, 1])); q = node.get('rotation'); move = np.array(node.get('translation', [0, 0, 0])) if not name.startswith(('wall', 'window', 'door', 'corn', 'crown', 'dado')) else 0
            pos.append(rotate(P * scale, q) + move); nor.append(rotate(N, q)); uv.append(T)
            lay.append(np.full(len(P), index + (100 if 'glass' in m['name'] else 0))); idx.append(read(p['indices']).ravel() + n); n += len(P)
    pos, nor, uv, lay, idx = map(np.concatenate, (pos, nor, uv, lay, idx))
    if name in ('kiste',): pos = pos - [(pos[:, 0].max() + pos[:, 0].min()) / 2, 0, 0]
    with open(f'{OUT}/{name}.raw', 'wb') as f:
        for a, t in ((pos, '<f4'), (nor, '<f4'), (uv, '<f4'), (lay, '<f4'), (idx, '<u4')): f.write(a.astype(t).tobytes())
    heads.append({'id': name, 'vertices': len(pos), 'triangles': len(idx) // 3, 'budget': budget})
    print(name, len(idx) // 3, pos.min(0).round(2), pos.max(0).round(2), 'uv', uv.min(0).round(1), uv.max(0).round(1))
json.dump({'props': heads, 'layers': [n for n, _, _ in LAYERS], 'means': [d[2] for d in done]}, open(f'{OUT}/kulisse.json', 'w'))

// Baut Festung, Waffen, Häuser und Geräte. Oberfläche (Beton, Rost, Stoff …), Tönung und Leuchtkraft stecken in den
// Eckpunkten, dadurch reicht ein Material für alles. Häuser und Kleinteile nutzen gescannte Vorlagen aus assets.js.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry,
  mergeGeometries, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3,
} from '../vendor/three.js';

export const UP = new Vector3(0, 1, 0);
let assets = null;
/** Muss vor dem ersten Bauteil aufgerufen werden. */
export const useAssets = (loaded) => { assets = loaded; };

// --- Baukasten ---

const GREEN = '#4c5239';
const GREEN2 = '#3b4130';
const STEEL = '#5b6066';
const DARK = '#24262a';
const SAND = '#8d7c5a';
const SAND2 = '#7c6d4f';
const CONCRETE = '#7d7a73';
const CONCRETE2 = '#64615b';
const WOOD = '#6e5638';
export const ORANGE = '#ff8a2a';

// Oberfläche: Kantenlänge eines Musters in Welteinheiten, Rauheit, Metall
const SURFACES = {
  asphalt: [2.2, 1, 0], beton: [1.5, 1, 0], betonrau: [1.7, 1, 0], putz: [1.8, 1, 0], ziegel: [1.25, 1, 0], rost: [0.8, 1, 0.35], lack: [0.9, 0.85, 0.3], blech: [1.1, 0.8, 0.7],
  stoff: [0.3, 1.15, 0], holz: [1.0, 1, 0], schutt: [1.3, 1, 0], erde: [1.8, 1, 0], glas: [1, 0.12, 0],
};
const BY_COLOR = { [SAND]: 'stoff', [SAND2]: 'stoff', [CONCRETE]: 'beton', [CONCRETE2]: 'betonrau', [WOOD]: 'holz' };
const linear = new Color();

/** Glättet Rundungen und lässt Kanten scharf. crease: Kosinus des Grenzwinkels */
function soften(g, crease) {
  const p = g.attributes.position;
  const n = p.count;
  const faces = new Float32Array(n);
  const corners = new Map();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c).toArray(faces, i);
    for (let k = i; k < i + 3; k += 1) {
      const key = `${Math.round(p.getX(k) * 2000)},${Math.round(p.getY(k) * 2000)},${Math.round(p.getZ(k) * 2000)}`;
      if (corners.has(key)) corners.get(key).push(i); else corners.set(key, [i]);
    }
  }
  const out = new Float32Array(n * 3);
  const face = (i, v) => v.set(faces[i], faces[i + 1], faces[i + 2]);
  for (let k = 0; k < n; k += 1) {
    const own = face(k - (k % 3), a);
    const size = own.length() || 1;
    c.set(0, 0, 0);
    const key = `${Math.round(p.getX(k) * 2000)},${Math.round(p.getY(k) * 2000)},${Math.round(p.getZ(k) * 2000)}`;
    for (const i of corners.get(key)) { face(i, b); if (b.dot(own) >= crease * size * b.length()) c.add(b); }
    c.normalize().toArray(out, k * 3);
  }
  g.setAttribute('normal', new BufferAttribute(out, 3));
}

/**
 * Färbt und platziert einen Körper. stoff: Oberfläche aus SURFACES (sonst nach Farbe), color: mittlere Farbe,
 * glow: Leuchtkraft, jitter: Unregelmäßigkeit, rough und metal überschreiben die Vorgabe.
 */
export function part(geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, glow = 0, jitter = 0, shade = 0.12, seed = 1, stoff = BY_COLOR[color] ?? (color === STEEL || color === DARK ? 'blech' : 'lack'), rough, metal, tile } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  g.scale(...s);
  const p = g.attributes.position;
  if (jitter) {
    for (let i = 0; i < p.count; i += 1) {
      // Gleiche Ecke, gleiche Verschiebung: sonst reißen die Flächen auf
      const k = Math.round(p.getX(i) * 977) * 13 + Math.round(p.getY(i) * 977) * 57 + Math.round(p.getZ(i) * 977) * 101 + seed * 31;
      const r = (n) => { const v = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453; return (v - Math.floor(v) - 0.5) * jitter; };
      p.setXYZ(i, p.getX(i) + r(1), p.getY(i) + r(2), p.getZ(i) + r(3));
    }
  }
  soften(g, geometry.type === 'BoxGeometry' || geometry.type === 'DodecahedronGeometry' ? 0.9 : 0.5);
  // Bildkoordinaten je Dreieck auf seine Hauptrichtung gelegt, noch vor der Drehung
  const [period, baseRough, baseMetal] = SURFACES[stoff];
  const unit = tile ?? period;
  const uv = new Float32Array(p.count * 2);
  const va = new Vector3();
  const vb = new Vector3();
  const vc = new Vector3();
  const shift = (seed * 0.377) % 1;
  for (let i = 0; i < p.count; i += 3) {
    va.fromBufferAttribute(p, i);
    vb.fromBufferAttribute(p, i + 1).sub(va);
    vc.fromBufferAttribute(p, i + 2).sub(va);
    vb.cross(vc);
    const [x, y, z] = [Math.abs(vb.x), Math.abs(vb.y), Math.abs(vb.z)];
    for (let k = i; k < i + 3; k += 1) {
      const u = x > y && x > z ? p.getZ(k) : p.getX(k);
      const v = y >= x && y >= z ? p.getZ(k) : p.getY(k);
      uv.set([u / unit + shift, -v / unit + shift * 1.7], k * 2);
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.rotateX(turn[0]);
  g.rotateY(turn[1]);
  g.rotateZ(turn[2]);
  g.translate(...at);
  const layer = stoff === 'glas' ? assets.layers.lack : assets.layers[stoff];
  const mean = assets.means[layer];
  const v = Math.sin(seed * 127.1 + at[0] * 31.7 + at[2] * 17.3) * 43758.5453;
  linear.set(color).multiplyScalar(1 + (v - Math.floor(v) - 0.5) * shade);
  const tint = [linear.r / mean[0], linear.g / mean[1], linear.b / mean[2]].map((x) => Math.min(9, x));
  // Leuchtende Teile zeigen ihre Farbe unverfälscht
  const show = glow ? linear.toArray() : tint;
  const colors = new Float32Array(p.count * 3);
  const mats = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i += 1) { colors.set(show, i * 3); mats.set([layer, glow, rough ?? baseRough, metal ?? baseMetal], i * 4); }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('mat', new BufferAttribute(mats, 4));
  g.setIndex(Array.from({ length: p.count }, (_, i) => i));
  return g;
}

/** Gescannte Vorlage in Weltgröße (1 m = 0,6). layer: andere Oberfläche statt der eigenen, tile: deren Wiederholung */
const METER = 0.6;
export function prop(id, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, tint = [1, 1, 1], layer = null, tile = 1, glow = 0, metal = 0.12, rough = 1 } = {}) {
  const source = assets.props[id];
  const n = source.layer.length;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(source.position.slice(), 3));
  g.setAttribute('normal', new BufferAttribute(source.normal.slice(), 3));
  g.setAttribute('uv', new BufferAttribute(tile === 1 ? source.uv.slice() : source.uv.map((x) => x * tile), 2));
  const colors = new Float32Array(n * 3);
  const mats = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const glass = source.layer[i] >= 100;
    const own = source.layer[i] % 100;
    if (glass) { colors.set(glow ? [1, 0.55, 0.2] : [0.12, 0.13, 0.15], i * 3); mats.set([assets.layers.lack, glow, 0.14, 0], i * 4); }
    else { colors.set(tint, i * 3); mats.set([layer ? assets.layers[layer] : own, 0, rough, metal], i * 4); }
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('mat', new BufferAttribute(mats, 4));
  g.setIndex(Array.from(source.index));
  g.scale(scale * METER, scale * METER, scale * METER);
  g.rotateX(turn[0]);
  g.rotateY(turn[1]);
  g.rotateZ(turn[2]);
  g.translate(...at);
  return g;
}

const join = (...parts) => mergeGeometries(parts.flat(Infinity));
/** Quader mit gebrochenen Kanten, damit Licht darauf spielt. */
function box(w, h, d) {
  const b = Math.min(0.022, Math.min(w, h, d) * 0.16);
  if (Math.min(w, h, d) < 0.05) return new BoxGeometry(w, h, d);
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const points = [];
  const quad = (p, q, r, s) => {
    const n = new Vector3().subVectors(new Vector3(...q), new Vector3(...p)).cross(new Vector3().subVectors(new Vector3(...r), new Vector3(...p)));
    const out = n.dot(new Vector3(...p).add(new Vector3(...r))) > 0;
    points.push(...(out ? [...p, ...q, ...r, ...p, ...r, ...s] : [...p, ...r, ...q, ...p, ...s, ...r]));
  };
  for (const k of [-1, 1]) {
    quad([k * x, y - b, z - b], [k * x, -y + b, z - b], [k * x, -y + b, -z + b], [k * x, y - b, -z + b]);
    quad([x - b, k * y, z - b], [-x + b, k * y, z - b], [-x + b, k * y, -z + b], [x - b, k * y, -z + b]);
    quad([x - b, y - b, k * z], [-x + b, y - b, k * z], [-x + b, -y + b, k * z], [x - b, -y + b, k * z]);
    for (const j of [-1, 1]) {
      quad([k * x, j * (y - b), z - b], [k * x, j * (y - b), -z + b], [k * (x - b), j * y, -z + b], [k * (x - b), j * y, z - b]);
      quad([k * x, y - b, j * (z - b)], [k * x, -y + b, j * (z - b)], [k * (x - b), -y + b, j * z], [k * (x - b), y - b, j * z]);
      quad([x - b, k * y, j * (z - b)], [-x + b, k * y, j * (z - b)], [-x + b, k * (y - b), j * z], [x - b, k * (y - b), j * z]);
      for (const i of [-1, 1]) { const c = [[k * x, j * (y - b), i * (z - b)], [k * (x - b), j * y, i * (z - b)], [k * (x - b), j * (y - b), i * z]]; quad(c[0], c[1], c[2], c[2]); }
    }
  }
  const g = new BufferGeometry();
  // Die doppelten Eckdreiecke haben keine Fläche und fallen weg
  const clean = [];
  for (let i = 0; i < points.length; i += 9) { const t = points.slice(i, i + 9); if (!(t[3] === t[6] && t[4] === t[7] && t[5] === t[8]) && !(t[0] === t[3] && t[1] === t[4] && t[2] === t[5])) clean.push(...t); }
  g.setAttribute('position', new BufferAttribute(new Float32Array(clean), 3));
  g.type = 'BoxGeometry';
  return g;
}
const tube = (top, bottom, h, n = 12) => new CylinderGeometry(top, bottom, h, n);
const cone = (r, h, n = 8) => new ConeGeometry(r, h, n);
const ball = (r, n = 10) => new SphereGeometry(r, n, Math.max(5, n - 3));
const rock = (r) => new DodecahedronGeometry(r);
const pill = (r, h) => new CapsuleGeometry(r, h, 3, 9);
const list = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const crate = (x, y, z, s = 0.26, turn = 0) => prop('kiste', { at: [x, y, z], scale: s * 2.7, turn: [0, turn + Math.PI / 2, 0], tint: [0.9, 0.88, 0.8] });

// --- Ausrüstung der Figuren, hängt an Gelenken ---

function hang(bone, ...parts) {
  const g = join(parts);
  const n = g.attributes.position.count;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) data.set([bone, bone, 255, 0], i * 4);
  g.setAttribute('bone', new BufferAttribute(data, 4));
  return g;
}
/** Weste aus der Körperform selbst: Rumpfdreiecke, etwas nach außen gerückt. */
function vest(figure, color, low, high, wide, thick, stoff = 'stoff') {
  const source = figure.geometry[0];
  const { position, normal, bone, index } = { ...source.attributes, index: source.index };
  const picked = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((k) => index.getX(i + k));
    if (t.every((v) => position.getY(v) > low && position.getY(v) < high && Math.abs(position.getX(v)) < wide && [0, 1, 2].includes(bone.getX(v)))) picked.push(...t);
  }
  const points = new Float32Array(picked.length * 3);
  const bones = new Uint8Array(picked.length * 4);
  picked.forEach((v, i) => {
    points.set([position.getX(v) + normal.getX(v) * thick, position.getY(v) + normal.getY(v) * thick * 0.5, position.getZ(v) + normal.getZ(v) * thick], i * 3);
    bones.set([bone.getX(v), bone.getY(v), bone.getZ(v), 0], i * 4);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(points, 3));
  const done = part(g, color, { stoff, tile: 0.22 });
  done.setAttribute('bone', new BufferAttribute(bones, 4));
  return done;
}
const barrel2 = (r, z0, z1, x, y, color = DARK) => part(tube(r, r, z1 - z0, 8), color, { at: [x, y, (z0 + z1) / 2], turn: [Math.PI / 2, 0, 0], metal: 0.8, rough: 0.6 });
const assault = (x, y, z) => [
  part(box(0.032, 0.05, 0.17), DARK, { at: [x, y, z + 0.13], rough: 0.7 }), part(box(0.03, 0.034, 0.12), '#3a3c36', { at: [x, y + 0.004, z + 0.27] }), barrel2(0.0085, z + 0.3, z + 0.46, x, y + 0.008), barrel2(0.013, z + 0.44, z + 0.48, x, y + 0.008),
  part(box(0.026, 0.055, 0.11), DARK, { at: [x, y - 0.012, z - 0.01] }), part(box(0.022, 0.1, 0.04), '#2c2d2a', { at: [x, y - 0.07, z + 0.155], turn: [0.22, 0, 0] }), part(box(0.02, 0.05, 0.026), DARK, { at: [x, y - 0.045, z + 0.065], turn: [-0.3, 0, 0] }),
  part(box(0.024, 0.032, 0.06), DARK, { at: [x, y + 0.045, z + 0.14] }), part(ball(0.009, 6), '#ff5a3a', { at: [x, y + 0.046, z + 0.108], glow: 1.4 }),
];
const helmet = (figure, color, stoff) => {
  const y = figure.height - 0.075;
  return [
    part(new SphereGeometry(0.083, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), color, { at: [0, y - 0.004, 0.018], scale: [0.95, 1.02, 1.14], stoff }),
    part(box(0.05, 0.016, 0.026), DARK, { at: [0, y + 0.028, 0.112] }), part(box(0.022, 0.03, 0.02), DARK, { at: [0, y + 0.032, 0.118] }),
    [-1, 1].map((s) => part(box(0.014, 0.06, 0.045), color, { at: [s * 0.075, y - 0.02, 0.012], stoff })),
  ];
};
/** muzzle: Mündung im Ruhezustand, am Brustkorb befestigt */
export const RIFLE_AT = (figure) => { const y = figure.joints[4][1]; return { x: -0.052, y: y + 0.042, z: 0.02 }; };
export function gearFor(figure, kind) {
  const shoulder = figure.joints[4][1];
  const hip = figure.joints[0][1];
  const top = figure.height;
  if (kind.startsWith('soldat')) {
    const r = RIFLE_AT(figure);
    const dark = '#33382a';
    const gun = kind === 'soldat-scharf' ? [prop('gewehr', { at: [r.x, r.y - 0.012, r.z + 0.27], turn: [0, -Math.PI / 2, 0], scale: 1.0, metal: 0.4 })] : kind === 'soldat-gewehr' ? assault(r.x, r.y - 0.01, r.z + 0.03) : null;
    return join(
      hang(3, helmet(figure, kind === 'soldat-bau' ? '#b8861e' : GREEN2, kind === 'soldat-bau' ? 'lack' : 'stoff')),
      vest(figure, kind === 'soldat-bau' ? '#b4541c' : dark, hip + 0.08, shoulder + 0.035, 0.115, 0.017),
      kind === 'soldat-bau' ? [] : hang(2, list(3, (i) => part(box(0.045, 0.055, 0.03), dark, { at: [(i - 1) * 0.054, shoulder - 0.135, 0.118], stoff: 'stoff', tile: 0.15 })), part(box(0.15, 0.18, 0.07), '#3a3e2e', { at: [0, shoulder - 0.06, -0.115], stoff: 'stoff', tile: 0.2, jitter: 0.012 }), part(tube(0.006, 0.006, 0.18, 5), DARK, { at: [0.06, shoulder + 0.09, -0.13] })),
      kind === 'soldat-flammen' ? hang(2, [-1, 1].map((s) => part(pill(0.045, 0.19), '#7c2f1c', { at: [s * 0.05, shoulder - 0.03, -0.17], stoff: 'rost' }))) : [],
      [11, 14].map((b) => hang(b, part(box(0.05, 0.06, 0.026), dark, { at: [figure.joints[b][0], figure.joints[b][1] + 0.005, 0.068], stoff: 'stoff', tile: 0.15 }))),
      gun ? hang(2, gun) : [],
    );
  }
  if (kind === 'panzer') {
    return join(
      hang(3, helmet(figure, '#1c222a', 'lack'), part(new CylinderGeometry(0.088, 0.088, 0.09, 12, 1, true, -0.9, 1.8), '#1a2126', { at: [0, top - 0.095, 0.03], stoff: 'glas', rough: 0.15, metal: 0.4 })),
      vest(figure, '#20262d', hip + 0.02, shoulder + 0.04, 0.13, 0.024),
      hang(2, part(box(0.17, 0.15, 0.03), '#262c33', { at: [0, shoulder - 0.09, 0.12], jitter: 0.008, stoff: 'blech' })),
      [4, 7].map((b, i) => hang(b, part(ball(0.062), '#262c33', { at: [(i ? -1 : 1) * 0.135, shoulder + 0.0, 0.01], scale: [1, 0.9, 1.05], stoff: 'lack' }))),
      [11, 14].map((b) => hang(b, part(box(0.075, 0.2, 0.035), '#20262d', { at: [figure.joints[b][0], figure.joints[b][1] - 0.09, 0.062], jitter: 0.008, stoff: 'lack' }))),
    );
  }
  const boil = (bone, x, y, z, r, color, glow) => hang(bone, part(ball(r, 8), color, { at: [x, y, z], glow, jitter: r * 0.25 }));
  if (kind === 'speier') return join([[0.05, 0.69, 0.17, 0.034], [-0.06, 0.66, 0.165, 0.045], [0.0, 0.76, 0.15, 0.028], [0.09, 0.74, 0.12, 0.03], [-0.1, 0.75, 0.11, 0.024], [0.015, 0.62, 0.17, 0.026]].map(([x, y, z, r]) => boil(1, x, y, z, r, '#a8c83a', 0.55)), boil(3, 0.02, top - 0.15, 0.075, 0.034, '#a4c640', 0.4));
  if (kind === 'boss') {
    return join(
      list(7, (i) => hang(i < 4 ? 2 : 1, part(cone(0.03, 0.2 - Math.abs(i - 2) * 0.02, 7), '#8d8672', { at: [(i % 2 ? 1 : -1) * 0.035, shoulder + 0.06 - i * 0.055, -0.12 - (i < 4 ? 0.03 : 0)], turn: [-1.15 - i * 0.1, 0, 0], stoff: 'betonrau', jitter: 0.012 }))),
      [[2, 0.08, 1.12, 0.135, 0.032], [2, -0.1, 1.05, 0.13, 0.04], [2, 0.03, 0.98, 0.125, 0.026], [1, -0.03, 0.86, 0.12, 0.03], [2, 0.16, 1.2, 0.05, 0.036], [2, -0.17, 1.19, 0.05, 0.03]].map(([b, x, y, z, r]) => boil(b, x, y, z, r, '#ff4a14', 1.5)),
      [6, 9].map((b, i) => hang(b, list(3, (k) => part(new TorusGeometry(0.05, 0.012, 5, 10), '#3d3a36', { at: [figure.joints[b][0] + (i ? 0.02 : -0.02) * k, figure.joints[b][1] + 0.02 * k, figure.joints[b][2] - 0.02 * k], turn: [0.9, 0.4, k * 0.5], stoff: 'rost' })), part(rock(0.085), '#6d675e', { at: [figure.joints[b][0] + (i ? -0.02 : 0.02), figure.joints[b][1] - 0.1, figure.joints[b][2] + 0.06], jitter: 0.03, stoff: 'betonrau' }))),
    );
  }
  return null;
}

// --- Waffen: zeigen nach +x ---

/**
 * Jede Waffe: base steht fest, gun neigt sich um pivot zum Ziel, muzzles sind die Mündungen am Geschütz.
 * crew: Soldaten mit Haltung; Schützen (shoots) tragen die Waffe selbst.
 * Koordinaten in der Etage: x von -2.4 (hinten) bis 0 (Brüstung), y = 0 Boden.
 */
const man = (x, z, clip, gear = 'soldat', more = {}) => ({ x, z, clip, gear, y: 0, turn: 0, ...more });
const ammo = (x, y, z, turn = 0) => prop('munition', { at: [x, y, z], scale: 1.5, turn: [0, turn, 0], metal: 0.4 });
const WEAPON_MODELS = {
  gewehr: (l) => ({
    base: join(crate(-1.95, 0, -0.75), ammo(-1.5, 0, 1.0, 0.4), l > 1 ? [crate(-1.95, 0.16, -0.72, 0.22, 0.3), ammo(-1.35, 0, 1.05, -0.3)] : [], l > 2 ? [crate(-2.05, 0, 0.1), prop('generator', { at: [-2.05, 0, 0.75], scale: 0.9 })] : []),
    crew: [[-0.62, 0.42], [-0.6, -0.5], [-1.2, 0.02]].slice(0, l).map(([x, z], i) => man(x, z, i === 2 ? 'zielen' : i ? 'zielen' : 'zielen', 'soldat-gewehr', { shoots: true, y: i === 2 ? 0.12 : 0 })),
    pivot: [0, 0.72, 0], muzzles: [[0, 0, 0]],
  }),
  mg: (l) => ({
    base: join(
      list(3, (i) => part(tube(0.016, 0.02, 0.62, 7), DARK, { at: [-0.45 + (i - 1) * 0.13, 0.27, 0.1 + (i - 1) * 0.17], turn: [(i - 1) * -0.5, 0, (i - 1) * 0.35] })),
      part(tube(0.04, 0.05, 0.08, 10), DARK, { at: [-0.45, 0.53, 0.1] }), ammo(-0.62, 0, 0.62, 0.3), ammo(-0.5, 0, 0.8, 1.2), l > 1 ? crate(-2.0, 0, -0.6, 0.32) : [], l > 2 ? ammo(-0.75, 0, 0.9) : [],
    ),
    gun: join(
      (l > 2 ? [-0.075, 0.075] : [0]).map((o) => [
        part(box(0.44, 0.1, 0.075), DARK, { at: [-0.45, 0.03, 0.1 + o], rough: 0.7 }), part(tube(0.03, 0.03, 0.42, 10), '#33363a', { at: [-0.03, 0.035, 0.1 + o], turn: [0, 0, Math.PI / 2], metal: 0.8 }),
        list(5, (i) => part(tube(0.034, 0.034, 0.018, 10), DARK, { at: [-0.18 + i * 0.075, 0.035, 0.1 + o], turn: [0, 0, Math.PI / 2] })),
        part(tube(0.014, 0.014, 0.26, 8), STEEL, { at: [0.28, 0.035, 0.1 + o], turn: [0, 0, Math.PI / 2], metal: 0.9 }), part(tube(0.022, 0.022, 0.07, 8), DARK, { at: [0.4, 0.035, 0.1 + o], turn: [0, 0, Math.PI / 2] }),
      ]),
      [-1, 1].map((s) => part(box(0.022, 0.32 + l * 0.05, 0.2 + l * 0.03), GREEN2, { at: [-0.17, 0.05, 0.1 + s * (0.2 + l * 0.015)], turn: [0, s * 0.25, 0], jitter: 0.008 })),
      part(box(0.15, 0.12, 0.13), '#5e5a34', { at: [-0.46, -0.03, 0.23] }), list(5, (i) => part(tube(0.008, 0.008, 0.07, 6), '#b08a3a', { at: [-0.4 + i * 0.004, 0.02 + i * 0.012, 0.155 + i * 0.012], turn: [0, 0, Math.PI / 2], metal: 0.9, rough: 0.5 })),
      [-1, 1].map((s) => part(box(0.05, 0.02, 0.02), DARK, { at: [-0.7, 0.03, 0.1 + s * 0.06] })),
    ),
    crew: [man(-1.0, 0.1, 'lafette', 'soldat', { mans: true }), ...(l > 1 ? [man(-1.55, 0.75, 'arbeiten', 'soldat', { turn: 0.6 })] : [])],
    pivot: [-0.45, 0.58, 0], muzzles: l > 2 ? [[0.45, 0.035, 0.025], [0.45, 0.035, 0.175]] : [[0.45, 0.035, 0.1]],
  }),
  flammen: (l) => ({
    base: join(l > 1 ? list(l, (i) => prop('fass', { at: [-1.85, 0, -0.75 + i * 0.42], turn: [0, i * 1.3, 0], scale: 1.05 })) : [], crate(-2.05, 0, 0.85)),
    gun: join(
      part(tube(0.022 + l * 0.006, 0.028 + l * 0.006, 0.5, 10), DARK, { at: [-0.32, 0, 0.1], turn: [0, 0, -Math.PI / 2] }), part(tube(0.05 + l * 0.012, 0.028, 0.12, 12), STEEL, { at: [-0.04, 0, 0.1], turn: [0, 0, -Math.PI / 2] }),
      part(box(0.2, 0.05, 0.04), GREEN2, { at: [-0.45, -0.02, 0.1] }), part(new TorusGeometry(0.14, 0.014, 6, 12, 2.6), DARK, { at: [-0.62, -0.09, 0.1], turn: [0, 0, 1.6] }), part(ball(0.022, 6), '#ffb347', { at: [0.05, -0.05, 0.1], glow: 3 }),
    ),
    crew: [man(-0.86, 0.12, 'zielen', 'soldat-flammen', { mans: true })],
    pivot: [0, 0.76, 0], muzzles: [[0.08, 0, 0.1]],
  }),
  moerser: (l) => ({
    base: join(
      part(tube(0.28, 0.31, 0.05, 16), STEEL, { at: [-0.75, 0.025, 0], stoff: 'rost' }),
      list(2 + l * 2, (i) => { const [x, z] = [-1.95 + (i % 4) * 0.15, 0.9 - Math.floor(i / 4) * 0.2]; return [part(tube(0.045, 0.045, 0.2, 10), '#4d5834', { at: [x, 0.11, z] }), part(cone(0.045, 0.1, 10), '#8a7a3a', { at: [x, 0.26, z] })]; }), crate(-2.05, 0, -0.75),
    ),
    gun: join(
      (l > 2 ? [-0.14, 0.14] : [0]).map((o) => [
        part(tube(0.075 + l * 0.01, 0.085 + l * 0.01, 0.95, 16), GREEN2, { at: [0.3, 0.32, o], turn: [0, 0, -0.75], rough: 0.7 }), part(new TorusGeometry(0.085 + l * 0.01, 0.018, 7, 16), DARK, { at: [0.6, 0.64, o], turn: [Math.PI / 2, 0, -0.75] }),
        part(tube(0.066 + l * 0.01, 0.066 + l * 0.01, 0.01, 14), '#0a0a0a', { at: [0.625, 0.665, o], turn: [0, 0, -0.75] }), part(new TorusGeometry(0.09 + l * 0.01, 0.014, 6, 14), DARK, { at: [0.34, 0.36, o], turn: [Math.PI / 2, 0, -0.75] }),
      ]),
      [-1, 1].map((s) => part(tube(0.014, 0.014, 0.6, 7), DARK, { at: [0.42, 0.18, s * 0.12], turn: [s * -0.2, 0, 0.3] })),
    ),
    crew: [man(-1.05, 0.55, 'arbeiten', 'soldat', { turn: 0.7 }), ...(l > 1 ? [man(-1.6, -0.35, 'arbeiten', 'soldat', { turn: -0.3 })] : [])],
    pivot: [-0.8, 0.07, 0], fixed: true, muzzles: [[0.66, 0.7, 0]],
  }),
  scharf: (l) => ({
    base: join(crate(-2.0, 0, -0.6), part(box(0.7, 0.03, 0.5), WOOD, { at: [-0.7, 0.05, 0.15] }), l > 1 ? [ammo(-0.4, 0, 0.7), crate(-2.0, 0.17, -0.6, 0.22)] : [], l > 2 ? [part(box(0.03, 0.4, 0.55), DARK, { at: [-2.2, 0.75, 0.6] }), part(box(0.02, 0.34, 0.48), '#3fae78', { at: [-2.18, 0.75, 0.6], glow: 0.8 })] : []),
    crew: [man(-0.55, 0.15, 'zielen', 'soldat-scharf', { shoots: true, long: true }), ...(l > 1 ? [man(-1.1, -0.65, 'stehen', 'soldat')] : [])],
    pivot: [0, 0.54, 0], muzzles: [[0, 0, 0]],
  }),
  rakete: (l) => {
    const rows = l > 2 ? 3 : 2;
    const cols = l > 1 ? 3 : 2;
    const cell = (i) => [0.12 + (Math.floor(i / cols) - (rows - 1) / 2) * 0.19, (i % cols - (cols - 1) / 2) * 0.19];
    return {
      base: join(part(tube(0.1, 0.22, 0.4, 14), DARK, { at: [-0.8, 0.2, 0] }), part(tube(0.24, 0.26, 0.05, 14), STEEL, { at: [-0.8, 0.025, 0] }), part(box(0.2, 0.34, 0.3), GREEN2, { at: [-1.9, 0.17, -0.55] }), part(box(0.03, 0.24, 0.34), DARK, { at: [-1.86, 0.47, -0.55], turn: [0, 0, 0.2] }), part(box(0.01, 0.19, 0.28), '#4ad08a', { at: [-1.835, 0.475, -0.55], turn: [0, 0, 0.2], glow: 1.1 }), crate(-2.05, 0, 0.3)),
      gun: join(
        list(rows * cols, (i) => { const [y, z] = cell(i); return [part(tube(0.084, 0.084, 0.85, 12), GREEN, { at: [0, y, z], turn: [0, 0, Math.PI / 2], rough: 0.7 }), part(tube(0.088, 0.088, 0.04, 12), GREEN2, { at: [0.42, y, z], turn: [0, 0, Math.PI / 2] }), part(tube(0.07, 0.07, 0.01, 12), '#0c0c0c', { at: [0.426, y, z], turn: [0, 0, Math.PI / 2] }), part(cone(0.05, 0.12, 10), '#8e3524', { at: [0.44, y, z], turn: [0, 0, -Math.PI / 2] })]; }),
        [-0.25, 0.2].map((x) => part(box(0.05, rows * 0.19 + 0.04, cols * 0.19 + 0.04), GREEN2, { at: [x, 0.12, 0] })), part(box(0.16, 0.08, 0.1), DARK, { at: [-0.05, 0.12 + rows * 0.095 + 0.05, 0] }),
      ),
      crew: [man(-1.55, 0.72, 'stehen', 'soldat')],
      pivot: [-0.8, 0.52, 0], muzzles: [[0.5, 0.12, 0]],
    };
  },
};
const cache = new Map();
export function weaponModel(kind, level) {
  const key = kind + level;
  if (!cache.has(key)) cache.set(key, { gun: null, crew: [], ...WEAPON_MODELS[kind](level) });
  return cache.get(key);
}

// --- Festung ---

export const GROUND_FLOOR = 1.15; // Höhe des Erdgeschosses mit der Werkstatt
export const FLOOR = 1.62; // Höhe einer Etage
export const TOWER_WIDTH = 2.6;
const HALF = 1.35; // halbe Tiefe

const bags = (x0, y0, z0, z1, rows, along = 'z') => list(rows, (row) => {
  const count = Math.round((z1 - z0) / 0.36);
  return list(count, (i) => {
    const p = z0 + (i + 0.5 + (row % 2) * 0.35) * ((z1 - z0) / count);
    return part(pill(0.085, 0.2), (row + i) % 3 ? SAND : SAND2, { at: along === 'z' ? [x0, y0 + row * 0.15, p] : [p, y0 + row * 0.15, x0], turn: along === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], scale: along === 'z' ? [1.45, 1.05, 0.95] : [0.95, 1.05, 1.45], jitter: 0.022, seed: i + row * 3 });
  });
});

/** Tragwerk über alle Etagen, zur Kamera hin offen. */
export const tower = (floors) => {
  const top = GROUND_FLOOR + floors * FLOOR;
  return join(
    // Erdgeschoss
    part(box(TOWER_WIDTH + 0.35, 0.14, HALF * 2 + 0.3), CONCRETE2, { at: [-TOWER_WIDTH / 2, 0.02, 0], jitter: 0.03 }),
    part(box(TOWER_WIDTH, GROUND_FLOOR, 0.16), CONCRETE2, { at: [-TOWER_WIDTH / 2, GROUND_FLOOR / 2, -HALF], jitter: 0.03 }),
    part(box(0.22, GROUND_FLOOR, HALF * 2), CONCRETE, { at: [-0.12, GROUND_FLOOR / 2, 0], jitter: 0.04, shade: 0.25 }),
    // Eckpfeiler
    [[-TOWER_WIDTH + 0.1, -HALF], [-TOWER_WIDTH + 0.1, HALF], [-0.1, -HALF], [-0.1, HALF]].map(([x, z], i) => part(box(0.17, top, 0.17), CONCRETE, { at: [x, top / 2, z], jitter: 0.03, seed: i })),
    list(floors + 1, (i) => {
      const y = GROUND_FLOOR + i * FLOOR;
      return [
        part(box(TOWER_WIDTH + 0.12, 0.13, HALF * 2 + 0.18), CONCRETE, { at: [-TOWER_WIDTH / 2, y - 0.065, 0], jitter: 0.025, seed: i }),
        part(box(TOWER_WIDTH + 0.16, 0.04, 0.04), i % 2 ? '#8a6a2c' : '#6b6862', { at: [-TOWER_WIDTH / 2, y - 0.04, HALF + 0.1] }),
      ];
    }),
    // Dach: Funkmast, Wassertank, Antennenschüssel
    part(tube(0.03, 0.05, 1.7, 5), STEEL, { at: [-2.2, top + 0.85, -0.7] }),
    list(3, (i) => part(box(0.5 - i * 0.12, 0.025, 0.025), STEEL, { at: [-2.2, top + 0.7 + i * 0.38, -0.7] })),
    part(ball(0.05, 6), '#ff3a2a', { at: [-2.2, top + 1.74, -0.7], glow: 3 }),
    part(tube(0.34, 0.34, 0.5, 10), '#6b5a48', { stoff: 'holz', at: [-1.45, top + 0.38, -0.8], shade: 0.3 }),
    part(cone(0.38, 0.18, 10), '#57493a', { stoff: 'rost', at: [-1.45, top + 0.72, -0.8] }),
    bags(-0.12, top + 0.08, -HALF, HALF, 2),
  );
};

/** Eine besetzte Etage: Rückwand, Brüstung, Lampe, Kleinkram. */
export const room = (level) => join(
  part(box(TOWER_WIDTH - 0.2, FLOOR - 0.15, 0.1), level > 2 ? '#4f5b63' : level > 1 ? '#66695f' : '#6e675a', { stoff: level > 2 ? 'blech' : level > 1 ? 'beton' : 'ziegel', at: [-TOWER_WIDTH / 2, (FLOOR - 0.15) / 2, -HALF + 0.05], jitter: 0.03, shade: 0.2 }),
  part(box(0.1, FLOOR - 0.15, HALF * 2 - 0.2), '#565349', { stoff: 'betonrau', at: [-TOWER_WIDTH + 0.12, (FLOOR - 0.15) / 2, 0], jitter: 0.03 }),
  // Brüstung: Sandsäcke, dann Beton, dann Stahl
  level === 1 ? bags(-0.06, 0.09, -HALF, HALF, 3)
    : [part(box(0.18, 0.46, HALF * 2), level > 2 ? STEEL : CONCRETE, { at: [-0.05, 0.23, 0], jitter: 0.03 }), level > 2 ? list(6, (i) => part(ball(0.03, 4), '#a9b3bd', { at: [0.05, 0.23 + (i % 2) * 0.12 - 0.06, -1.1 + i * 0.44] })) : bags(-0.06, 0.52, -HALF, HALF, 1)],
  part(box(0.02, 0.18, 0.02), DARK, { at: [-1.3, FLOOR - 0.25, 0.1] }),
  part(cone(0.13, 0.1, 14), DARK, { at: [-1.3, FLOOR - 0.36, 0.1] }),
  part(ball(0.04, 8), '#ffc070', { at: [-1.3, FLOOR - 0.42, 0.1], glow: 5 }),
  part(box(0.5, 0.36, 0.015), '#a59a7c', { at: [-1.6, 0.98, -HALF + 0.12], stoff: 'stoff', tile: 3 }), prop('strahler', { at: [-0.5, 1.3, -HALF + 0.12], scale: 0.8 }), level > 1 ? prop('munition', { at: [-2.2, 0, -1.0], scale: 1.6 }) : [],
);
/** Leere Etage: Gerüst. */
export const scaffold = () => join(
  list(2, (i) => part(tube(0.028, 0.028, FLOOR, 5), '#8b8274', { stoff: 'rost', at: [-0.75 - i * 1.1, FLOOR / 2 - 0.06, HALF - 0.12] })),
  part(tube(0.022, 0.022, 1.75, 5), '#8b8274', { stoff: 'rost', at: [-1.3, FLOOR / 2 - 0.06, HALF - 0.1], turn: [0, 0, 0.8] }),
  part(box(1.7, 0.05, 0.4), WOOD, { at: [-1.35, 0.42, -0.9], jitter: 0.03 }),
  part(box(0.05, 0.05, HALF * 2), WOOD, { at: [-0.06, 0.5, 0] }),
);

// Hochkant ist die Festung eine breite Bastion statt eines Turms.
export const WALL_TOP = 1.5;
export const WALL_HALF = 3.6;
export const NEST_GAP = 1.4;
export const NEST_SCALE = 0.74;
export const bastion = () => join(
  part(box(1.7, WALL_TOP - 0.1, WALL_HALF * 2), CONCRETE2, { at: [-0.95, (WALL_TOP - 0.1) / 2, 0], jitter: 0.05, shade: 0.2 }),
  list(6, (i) => part(box(0.24, WALL_TOP + 0.04, 0.24), CONCRETE, { at: [-1.75, (WALL_TOP + 0.04) / 2, -3.5 + i * 1.4], jitter: 0.03, seed: i })),
  list(5, (i) => part(box(1.86, 0.12, 1.36), CONCRETE, { at: [-0.95, WALL_TOP - 0.06, -2.8 + i * 1.4], jitter: 0.03, shade: 0.2, seed: i })),
  part(box(0.05, 0.05, WALL_HALF * 2), '#8a6a2c', { at: [-1.9, WALL_TOP - 0.02, 0] }),
  // Zwei Ecktürme mit Lampenmast, Treppe und Kisten im Hof
  [-1, 1].map((s) => [
    part(box(1.1, WALL_TOP + 0.75, 0.7), CONCRETE, { at: [-0.75, (WALL_TOP + 0.75) / 2, s * (WALL_HALF + 0.3)], jitter: 0.05, shade: 0.2 }),
    part(box(1.25, 0.12, 0.85), CONCRETE2, { at: [-0.75, WALL_TOP + 0.78, s * (WALL_HALF + 0.3)], jitter: 0.03 }),
    part(tube(0.04, 0.05, 0.8, 6), STEEL, { at: [-0.45, WALL_TOP + 1.2, s * (WALL_HALF + 0.3)] }),
  ]),
  part(ball(0.05, 6), '#ff3a2a', { at: [-0.45, WALL_TOP + 1.65, -WALL_HALF - 0.3], glow: 3 }),
  list(5, (i) => part(box(0.26, 0.28 * (5 - i), 0.8), CONCRETE, { at: [-2.0 - i * 0.26, 0.14 * (5 - i), -2.1], jitter: 0.02, seed: i })),
  crate(-2.2, 0, 0.1, 0.42), crate(-2.35, 0, 0.8, 0.36, 0.4), crate(-2.2, 0.27, 0.12, 0.3, 0.2), prop('fass', { at: [-2.25, 0, 1.5] }), prop('fass', { at: [-2.45, 0, 1.85], turn: [0, 2, 0] }), prop('generator', { at: [-2.3, 0, -1.0], turn: [0, 1.2, 0] }),
);
/** Stellung auf der Bastion; Stufe 0 ist noch leer. */
export const nest = (level) => join(
  level === 0 ? [bags(-0.06, 0.09, -0.92, 0.92, 1), part(box(1.1, 0.05, 1.1), WOOD, { at: [-1.1, 0.03, 0], jitter: 0.03 })]
    : level === 1 ? bags(-0.06, 0.09, -0.92, 0.92, 3)
      : [part(box(0.18, 0.46, 1.84), level > 2 ? STEEL : CONCRETE, { at: [-0.05, 0.23, 0], jitter: 0.03 }), level > 2 ? list(4, (i) => part(ball(0.03, 4), '#a9b3bd', { at: [-0.15, 0.32, -0.66 + i * 0.44] })) : bags(-0.06, 0.52, -0.92, 0.92, 1)],
  level > 0 ? [-1, 1].map((s) => part(box(1.0, 0.3 + level * 0.06, 0.08), level > 2 ? STEEL : WOOD, { at: [-0.6, 0.15 + level * 0.03, s * 0.9], jitter: 0.03 })) : [],
);

/** Panzerung am Fuß der Festung, je Ausbaustufe schwerer. half: halbe Breite */
export const armor = (level, half = 1.7) => {
  const row = (gap, make) => { const n = Math.round((half * 2) / gap); return list(n, (i) => make(-half + (i + 0.5) * ((half * 2) / n), i)); };
  return join(
    level < 2 ? bags(0.08, 0.09, -half - 0.2, half + 0.2, 3 + level) : [],
    level === 1 ? row(0.6, (z, i) => part(box(0.08, 1.15, 0.34), WOOD, { at: [0.02, 0.6, z], turn: [0, 0, 0.05], jitter: 0.05, seed: i })) : [],
    level >= 2 ? row(0.85, (z, i) => part(box(0.3, level > 2 ? 1.25 : 0.85, 0.82), CONCRETE, { at: [0.1, level > 2 ? 0.62 : 0.42, z], jitter: 0.05, shade: 0.25, seed: i })) : [],
    level >= 3 ? row(0.85, (z, i) => part(box(0.07, 1.0, 0.72), '#6a5c50', { at: [0.3, 0.62, z], turn: [0, 0, 0.06], jitter: 0.03, shade: 0.3, seed: i, stoff: 'rost' })) : [],
    level >= 4 ? row(0.42, (z, i) => part(cone(0.06, 0.55, 5), '#7d7468', { stoff: 'rost', at: [0.5, 0.5 + (i % 2) * 0.45, z], turn: [0, 0, -1.3] })) : [],
    level >= 5 ? [
      part(box(0.16, 0.5, half * 2 + 0.1), '#3f464e', { stoff: 'blech', at: [0.12, 1.45, 0], jitter: 0.04, shade: 0.25 }),
      row(0.45, (z, i) => part(box(0.02, 0.2, 0.26), i % 2 ? '#e09a22' : '#20222a', { at: [0.22, 1.5, z] })),
    ] : [],
  );
};

/** Stacheldrahtrollen vor der Festung. */
export const wire = (level) => join(list(level, (row) => list(10, (i) => {
  const x = 0.75 + row * 0.55;
  return [
    part(new TorusGeometry(0.19, 0.012, 3, 9), '#8b8780', { at: [x + (i % 2) * 0.05, 0.19, -2.3 + i * 0.5], turn: [0.35, (i % 2 ? 1 : -1) * 0.5, 0] }),
    part(new TorusGeometry(0.19, 0.012, 3, 9), '#75716a', { at: [x, 0.19, -2.05 + i * 0.5], turn: [-0.3, (i % 2 ? -1 : 1) * 0.6, 0] }),
    i % 3 === 0 ? part(box(0.05, 0.42, 0.05), WOOD, { at: [x, 0.2, -2.3 + i * 0.5], turn: [0, 0, 0.1] }) : [],
  ];
})));

/** Werkstatt im Erdgeschoss. */
export const workshop = (level) => join(
  part(box(0.9, 0.06, 0.4), WOOD, { at: [-1.7, 0.5, -0.8] }), part(box(0.08, 0.45, 0.35), WOOD, { at: [-2.05, 0.25, -0.8] }), part(box(0.08, 0.45, 0.35), WOOD, { at: [-1.35, 0.25, -0.8] }),
  level > 1 ? [prop('generator', { at: [-0.7, 0.05, 0.55], scale: 1.35 }), prop('munition', { at: [-1.55, 0.53, -0.8], scale: 1.2, turn: [0, 1, 0] })] : [],
  level > 2 ? [crate(-0.75, 0.05, -0.7, 0.4), prop('reifen', { at: [-2.2, 0.25, 0.9], turn: [0.3, 0.4, 0] })] : [],
);

export const lamp = () => join(
  part(tube(0.17, 0.11, 0.24, 18), DARK, { turn: [0, 0, -Math.PI / 2] }),
  part(tube(0.145, 0.145, 0.03, 18), '#fff3cf', { at: [0.13, 0, 0], turn: [0, 0, -Math.PI / 2], glow: 4 }),
);
/** Arbeiter der Werkstatt */
export const workers = (level) => [man(-1.55, -0.3, 'arbeiten', 'soldat-bau', { turn: 1.7, y: 0.08 }), man(-1.9, 0.55, 'arbeiten', 'soldat-bau', { turn: -0.2, y: 0.08 })].slice(0, level > 2 ? 2 : level > 0 ? 1 : 0);
export const mine = () => join(part(tube(0.1, 0.13, 0.06, 8), '#3a3f33', { at: [0, 0.03, 0] }), part(ball(0.028, 5), '#ff3a2a', { at: [0, 0.075, 0], glow: 3 }));

// --- Straße und Umgebung ---

export const car = (tint, wreck = false) => join(prop('auto', { turn: [0, Math.PI / 2, wreck ? 0.05 : 0], tint, metal: 0.2 }), wreck ? [part(box(0.5, 0.03, 0.4), '#2a2420', { at: [1.6, 0.03, 0.5], turn: [0, 0.6, 0.1], stoff: 'rost' }), prop('reifen', { at: [-1.5, 0.05, 0.7], turn: [Math.PI / 2, 0, 0] })] : []);
export const barrel = () => join(prop('fass', {}), part(tube(0.155, 0.155, 0.02, 14), '#ff5a16', { at: [0, 0.52, 0], glow: 2.2 }));
export const barrier = () => prop('sperre', {});
export const trash = (random) => join(list(4, (i) => prop('muell', { at: [(random() - 0.5) * 0.9, 0, (random() - 0.5) * 0.4], turn: [0, random() * 6, 0], scale: 0.8 + random() * 0.5, rough: 0.6 })), prop('reifen', { at: [0.7, 0.05, 0.2], turn: [Math.PI / 2, 0, 0] }));
export const streetlamp = (lit) => join(
  part(tube(0.028, 0.05, 3.3, 10), '#33363a', { at: [0, 1.65, 0], stoff: 'rost' }), part(tube(0.08, 0.09, 0.3, 10), '#33363a', { at: [0, 0.15, 0], stoff: 'rost' }), part(tube(0.02, 0.024, 0.75, 8), '#33363a', { at: [0.32, 3.34, 0], turn: [0, 0, -1.4], stoff: 'rost' }),
  part(box(0.36, 0.06, 0.15), '#2b2d30', { at: [0.72, 3.42, 0] }), part(box(0.28, 0.02, 0.11), lit ? '#ffb765' : '#22242a', { at: [0.72, 3.385, 0], glow: lit ? 7 : 0, stoff: 'glas' }),
);
export const hedgehog = () => join(list(3, (i) => { const turn = [i === 0 ? 0.8 : i === 1 ? -0.8 : 0, i * 1.1, i === 2 ? 0.9 : 0.5]; return [part(box(0.022, 1.0, 0.1), '#5a4a3f', { at: [0, 0.34, 0], turn, stoff: 'rost' }), part(box(0.1, 1.0, 0.022), '#5a4a3f', { at: [0, 0.34, 0], turn, stoff: 'rost' })]; }));

export const MODULE = 1.8; // Breite und Höhe eines Fassadenfelds
const STYLES = [
  { layer: 'ziegel', tile: 1.5, tint: [0.62, 0.56, 0.54] }, { layer: 'putz', tile: 1, tint: [0.6, 0.6, 0.62] }, { layer: 'fassade', tile: 1, tint: [0.34, 0.6, 0.82] },
  { layer: 'beton', tile: 1.2, tint: [0.72, 0.72, 0.78] }, { layer: 'fassade', tile: 1, tint: [0.4, 0.5, 0.56] }, { layer: 'ziegel', tile: 1.5, tint: [0.85, 0.62, 0.5] },
];
/** Halb zerstörtes Haus, Fassade nach +z, Mitte bei x = 0. Liefert Geometrie und brennende Fenster. */
export function house(columns, floors, random, { style = 0, lit = 0.1, burning = 0, detail = true, depth = 2.6, damage = 1 } = {}) {
  const look = STYLES[style % STYLES.length];
  const parts = [];
  const fires = [];
  const width = columns * MODULE;
  const dark = [0.5, 0.5, 0.5];
  const windows = ['window_centered_large_02', 'window_centered_double_02', 'window_centered_small_02'][Math.floor(random() * 3)];
  const tops = [];
  let top = floors;
  for (let c = 0; c < columns; c += 1) {
    if (damage && random() < 0.42 * damage) top = Math.max(1, Math.min(floors, top + (random() < 0.62 ? -1 : 1)));
    tops.push(top);
  }
  for (let c = 0; c < columns; c += 1) {
    const x = -width / 2 + (c + 1) * MODULE; // die Vorlagen reichen von -3 m bis 0
    for (let f = 0; f < tops[c]; f += 1) {
      const y = f * MODULE;
      const door = f === 0 && c === Math.floor(columns / 2);
      const kind = door ? 'door_centered_large_01' : windows;
      const soot = burning && random() < 0.5 ? 0.35 : 0.85 + random() * 0.25;
      const tint = look.tint.map((v) => v * soot);
      parts.push(prop(`wall_${kind}`, { at: [x, y, 0], layer: look.layer, tile: look.tile, tint, metal: 0 }));
      const hollow = random() < 0.42 * damage && !door;
      const glow = !hollow && random() < lit ? 1.5 : 0;
      if (detail && !hollow) parts.push(prop(kind, { at: [x, y, 0], tint: [0.8, 0.8, 0.8], glow }));
      if (hollow && random() < burning) fires.push([x - MODULE / 2, y + 0.55, 0.1]);
      if (detail) parts.push(prop('cornice_standard_standard_01', { at: [x, y + MODULE - 0.06, 0], tint: dark.map((v) => v * 1.6) }));
    }
    const y = tops[c] * MODULE;
    if (tops[c] === floors) { if (detail) parts.push(prop('crown_standard_standard_01', { at: [x, y, 0], tint: [1.3, 1.3, 1.3] })); }
    else if (detail) {
      // Abgebrochene Mauerkrone
      const n = 5;
      for (let i = 0; i < n; i += 1) { const h = 0.12 + random() * 0.75; parts.push(part(box(MODULE / n + 0.02, h, 0.22), '#6b625a', { at: [x - MODULE + (i + 0.5) * (MODULE / n), y + h / 2 - 0.05, -0.1], jitter: 0.09, stoff: look.layer === 'fassade' ? 'putz' : look.layer, seed: i + c * 7 })); }
      parts.push(part(box(MODULE, 0.14, depth * 0.7), CONCRETE2, { at: [x - MODULE / 2, y - 0.1, -depth * 0.35], turn: [random() * 0.08, 0, (random() - 0.5) * 0.16], jitter: 0.08, seed: c }));
      for (let i = 0; i < 4; i += 1) parts.push(part(tube(0.012, 0.012, 0.35 + random() * 0.4, 5), '#5a4436', { at: [x - random() * MODULE, y + 0.2, -0.3 - random()], turn: [(random() - 0.5) * 1.4, 0, (random() - 0.5) * 1.4], stoff: 'rost' }));
    }
    // Dunkles Inneres, Decken, Rückwand
    parts.push(part(box(MODULE, y, 0.1), '#0d0c0c', { at: [x - MODULE / 2, y / 2, -0.75], stoff: 'betonrau' }));
    parts.push(part(box(MODULE, y, depth - 1), '#3b3835', { at: [x - MODULE / 2, y / 2, -depth / 2 - 0.4], stoff: 'putz' }));
    for (let f = 1; f <= tops[c]; f += 1) parts.push(part(box(MODULE, 0.12, 0.8), CONCRETE2, { at: [x - MODULE / 2, f * MODULE - 0.06, -0.42], seed: f }));
  }
  // Seitenwände
  for (const [s, h] of [[-1, tops[0]], [1, tops[columns - 1]]]) parts.push(part(box(0.16, h * MODULE, depth), '#6a625a', { at: [s * (width / 2 - 0.07), (h * MODULE) / 2, -depth / 2], stoff: look.layer === 'fassade' ? 'putz' : look.layer, shade: 0.2 }));
  if (detail) {
    const n = Math.round(width * 3.2 * damage);
    for (let i = 0; i < n; i += 1) { const r = 0.05 + random() ** 2 * 0.3; parts.push(part(rock(r), ['#6d655c', '#5c5853', '#7a5a4a'][i % 3], { at: [(random() - 0.5) * width, r * 0.3, 0.1 + random() * (0.35 + r * 1.4)], turn: [random() * 3, random() * 3, 0], scale: [1.3, 0.7, 1], jitter: r * 0.35, stoff: ['betonrau', 'schutt', 'ziegel'][i % 3], seed: i })); }
    if (random() < 0.7) parts.push(part(box(1.3, 0.12, 0.8), CONCRETE2, { at: [(random() - 0.5) * width * 0.7, 0.25, 0.4], turn: [0.5, random(), 0.25], jitter: 0.07 }));
  }
  return { geometry: join(parts), fires };
}
/** Ferner Block der Skyline: Umriss mit Fensterbändern und einzelnen Lichtern. */
export function block(width, height, random) {
  const tint = ['#4a4644', '#3d3e44', '#544a42'][Math.floor(random() * 3)];
  const parts = [];
  const tower = (w, from, to, x, depth) => {
    const h = to - from;
    parts.push(part(box(w, h, depth), tint, { at: [x, from + h / 2, 0], stoff: 'putz', tile: 3, seed: Math.floor(random() * 99) }), part(box(w + 0.12, 0.12, depth + 0.12), tint, { at: [x, to, 0] }));
    const columns = Math.max(3, Math.round(w / 0.62));
    for (let r = 0; r < Math.floor(h / 0.72) - 1; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const on = random() < 0.045;
        if (on || random() < 0.9) parts.push(part(new PlaneGeometry(0.34, 0.42), on ? '#ffa85a' : '#0b0c10', { at: [x + (c + 0.5) * (w / columns) - w / 2, from + 0.65 + r * 0.72, depth / 2 + 0.01], glow: on ? 1.3 : 0, stoff: 'glas' }));
      }
    }
  };
  tower(width, 0, height * 0.72, 0, 1.6);
  tower(width * (0.45 + random() * 0.3), height * 0.72, height, (random() - 0.5) * width * 0.3, 1.2);
  // Zerschossene Dachkante und Aufbauten
  for (let i = 0; i < 3; i += 1) parts.push(part(box(width * 0.2, 0.3 + random() * 0.9, 0.7), tint, { at: [(random() - 0.5) * width * 0.8, height * 0.72 + 0.2, 0], jitter: 0.22, seed: i }));
  if (random() < 0.5) parts.push(part(tube(0.02, 0.03, 2, 5), DARK, { at: [(random() - 0.5) * width * 0.3, height + 1, 0] }));
  return join(parts);
}
/** Bordstein und Gehweg, w lang. */
export const sidewalk = (w) => join(part(new BoxGeometry(w, 0.09, 2.2), '#6b6862', { at: [0, 0.02, 0], stoff: 'betonrau', tile: 1.2 }), list(Math.round(w / 0.62), (i) => part(box(0.6, 0.13, 0.11), '#7c7973', { at: [-w / 2 + (i + 0.5) * 0.62, 0.03, 1.12], seed: i, shade: 0.35, jitter: 0.008 })));

// --- Fluggerät und Geschosse ---

const skin = { stoff: 'lack', rough: 0.75, metal: 0.35 };
/** Rumpf aus Ringen: [x, y, Höhe, Breite] von hinten nach vorn. */
function hull(rings, sides = 14) {
  const points = [];
  const ring = ([x, y, h, w]) => list(sides, (i) => { const a = (i / sides) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a); return [x, y + Math.sign(s) * Math.abs(s) ** 0.8 * h, Math.sign(c) * Math.abs(c) ** 0.8 * w]; });
  const all = rings.map(ring);
  for (let r = 0; r < all.length - 1; r += 1) for (let i = 0; i < sides; i += 1) { const j = (i + 1) % sides; const [a, b, c, d] = [all[r][i], all[r][j], all[r + 1][j], all[r + 1][i]]; points.push(...a, ...c, ...b, ...a, ...d, ...c); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return g;
}
export const heli = () => join(
  part(hull([[-0.62, 0.05, 0.02, 0.02], [-0.6, 0.05, 0.14, 0.12], [-0.3, 0.02, 0.27, 0.24], [0.1, 0, 0.32, 0.28], [0.45, -0.02, 0.29, 0.26], [0.72, -0.08, 0.19, 0.19], [0.88, -0.13, 0.08, 0.09], [0.9, -0.13, 0.01, 0.01]]), GREEN2, skin),
  part(hull([[0.36, 0.1, 0.02, 0.02], [0.38, 0.1, 0.16, 0.2], [0.55, 0.06, 0.18, 0.22], [0.74, -0.02, 0.1, 0.14], [0.78, -0.03, 0.01, 0.01]]), '#14191d', { stoff: 'glas', rough: 0.1, metal: 0.5 }),
  part(hull([[-1.95, 0.16, 0.05, 0.03], [-1.2, 0.12, 0.075, 0.06], [-0.5, 0.08, 0.13, 0.11]]), GREEN2, skin), part(box(0.24, 0.5, 0.035), GREEN2, { at: [-1.92, 0.36, 0], turn: [0, 0, 0.35], ...skin }), part(box(0.18, 0.03, 0.6), GREEN2, { at: [-1.72, 0.18, 0], ...skin }),
  part(hull([[-0.5, 0.33, 0.02, 0.02], [-0.45, 0.34, 0.1, 0.13], [0.1, 0.36, 0.11, 0.15], [0.3, 0.34, 0.05, 0.08], [0.32, 0.33, 0.01, 0.01]]), GREEN2, skin), part(tube(0.028, 0.04, 0.22, 8), DARK, { at: [0, 0.5, 0] }),
  [-1, 1].map((s) => [part(tube(0.016, 0.016, 1.15, 7), DARK, { at: [0.12, -0.52, s * 0.3], turn: [0, 0, Math.PI / 2] }), [-0.25, 0.35].map((x) => part(tube(0.012, 0.012, 0.32, 6), DARK, { at: [x, -0.4, s * 0.24], turn: [s * -0.4, 0, 0] })),
    part(box(0.32, 0.035, 0.42), GREEN2, { at: [0, -0.08, s * 0.44], ...skin }), part(tube(0.075, 0.075, 0.42, 12), DARK, { at: [0.05, -0.17, s * 0.58], turn: [0, 0, Math.PI / 2] }), part(tube(0.055, 0.055, 0.01, 10), '#7a2f1f', { at: [0.265, -0.17, s * 0.58], turn: [0, 0, Math.PI / 2] })]),
  part(tube(0.018, 0.018, 0.34, 8), DARK, { at: [0.78, -0.3, 0], turn: [0, 0, Math.PI / 2] }), part(ball(0.06), DARK, { at: [0.62, -0.29, 0] }), part(ball(0.03, 6), '#ff3a2a', { at: [-1.98, 0.62, 0], glow: 4 }),
);
export const rotor = () => join(list(4, (i) => part(box(1.75, 0.014, 0.1), '#1b1d20', { at: [Math.cos((i * Math.PI) / 2) * 0.9, 0.05, -Math.sin((i * Math.PI) / 2) * 0.9], turn: [0, (i * Math.PI) / 2, 0], stoff: 'lack' })), part(tube(0.05, 0.05, 0.05, 10), DARK, { at: [0, 0.05, 0] }));
/** Flügel als flache Platte aus vier Eckpunkten in der xz-Ebene. */
const wing = (corners, y, thick = 0.02) => { const g = new BufferGeometry(); const [a, b, c, d] = corners.map(([x, z]) => [x, z]); const top = ([x, z]) => [x, y + thick, z]; const low = ([x, z]) => [x, y - thick, z]; const p = []; const quad = (q, r, s, t) => p.push(...q, ...r, ...s, ...q, ...s, ...t); quad(top(a), top(b), top(c), top(d)); quad(low(d), low(c), low(b), low(a)); for (const [m, n] of [[a, b], [b, c], [c, d], [d, a]]) quad(top(n), top(m), low(m), low(n)); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); return g; };
export const jet = () => join(
  part(hull([[-1.5, 0, 0.13, 0.15], [-0.9, 0, 0.17, 0.24], [-0.1, 0, 0.18, 0.24], [0.5, 0.02, 0.15, 0.14], [1.1, 0, 0.09, 0.08], [1.6, -0.02, 0.01, 0.01]]), '#565c62', skin), part(hull([[0.2, 0.13, 0.01, 0.01], [0.35, 0.14, 0.09, 0.075], [0.7, 0.1, 0.07, 0.06], [0.95, 0.06, 0.01, 0.01]]), '#121619', { stoff: 'glas', rough: 0.08, metal: 0.5 }),
  part(wing([[0.25, 0.15], [-0.75, 0.15], [-0.95, 1.35], [-0.6, 1.35]], 0), '#565c62', skin), part(wing([[-0.6, -1.35], [-0.95, -1.35], [-0.75, -0.15], [0.25, -0.15]], 0), '#565c62', skin),
  part(wing([[-1.0, 0.1], [-1.5, 0.1], [-1.65, 0.62], [-1.4, 0.62]], 0), '#565c62', skin), part(wing([[-1.4, -0.62], [-1.65, -0.62], [-1.5, -0.1], [-1.0, -0.1]], 0), '#565c62', skin),
  [-1, 1].map((s) => part(box(0.42, 0.5, 0.025), '#4d5359', { at: [-1.25, 0.33, s * 0.17], turn: [s * 0.2, 0, 0.45], ...skin })), [-1, 1].map((s) => [part(pill(0.05, 0.42), GREEN2, { at: [-0.35, -0.1, s * 0.62], turn: [0, 0, Math.PI / 2] }), part(tube(0.075, 0.085, 0.14, 12), DARK, { at: [-1.52, 0, s * 0.08], turn: [0, 0, Math.PI / 2] }), part(tube(0.06, 0.06, 0.02, 12), '#ff9a4a', { at: [-1.58, 0, s * 0.08], turn: [0, 0, Math.PI / 2], glow: 7 })]),
);
export const shell = () => part(new IcosahedronGeometry(1, 1), '#ffffff', { glow: 2 });
export const bomb = () => join(part(hull([[-0.3, 0, 0.03, 0.03], [-0.14, 0, 0.085, 0.085], [0.1, 0, 0.09, 0.09], [0.24, 0, 0.05, 0.05], [0.3, 0, 0.005, 0.005]], 12), '#4a5038', skin), list(4, (i) => part(box(0.13, 0.1, 0.012), DARK, { at: [-0.27, Math.cos(i * 1.571) * 0.07, Math.sin(i * 1.571) * 0.07], turn: [i * 1.571, 0, 0] })), part(tube(0.092, 0.092, 0.025, 12), '#b8942c', { at: [0.13, 0, 0], turn: [0, 0, Math.PI / 2] }));
export const rubble = (stoff = 'betonrau') => part(rock(0.5), '#8a857d', { jitter: 0.32, shade: 0.4, stoff, tile: 0.9 });
export const casing = () => part(tube(0.5, 0.5, 2.6, 6), '#c79a3c', { metal: 0.95, rough: 0.45 });
/** Pluszeichen über einer leeren Etage. */
export const plus = () => join(part(box(0.42, 0.11, 0.05), ORANGE, { glow: 1.6 }), part(box(0.11, 0.42, 0.05), ORANGE, { glow: 1.6 }));
export const plane = (w, d) => part(new BoxGeometry(w, 0.1, d), '#ffffff', { at: [0, -0.05, 0], shade: 0 });

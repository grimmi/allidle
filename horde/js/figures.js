// Figuren mit Skelett: berechnet alle Bewegungen beim Start und legt sie als Bild ab, aus dem die
// Grafikkarte jede Figur selbst bewegt. So laufen Hunderte Körper fast ohne Rechenarbeit.
import {
  DataTexture, DynamicDrawUsage, Euler, FloatType, InstancedBufferAttribute, InstancedMesh, Matrix4, NearestFilter, Quaternion, RGBAFormat, Vector3,
} from '../vendor/three.js';
import { figureMaterial, figureShadow, worldMaterial } from './material.js';
import { gearFor } from './models.js';

export const BONE = { root: 0, spine: 1, chest: 2, head: 3, armL: 4, foreL: 5, handL: 6, armR: 7, foreR: 8, handR: 9, legL: 10, shinL: 11, footL: 12, legR: 13, shinR: 14, footR: 15 };
const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const X = new Vector3(1, 0, 0);

// --- Haltungen: spine, chest, head als Drehung (vor, seit, roll), Arme als Richtung im Brustkorb, Beine als Winkel ---

function shuffle(t, { lean = 0.22, swing = 0.4, drag = 0.45, reach = 0.5, roll = 0.09, side = 1, tilt = 0.25 }) {
  const p = t * TAU;
  const s = Math.sin(p);
  const leg = (phase, stiff) => {
    const a = Math.sin(p + phase) * swing * stiff + 0.04;
    return [a, 0.12 + Math.max(0, Math.cos(p + phase)) * 0.75 * stiff + 0.12 * (1 - stiff), 0.06];
  };
  const sway = Math.sin(p + 0.6) * 0.16;
  const arms = { up: 0.55 + reach * 0.45, low: 0.25 };
  const arm = (k, amount, phase) => [k * (0.22 + 0.05 * Math.sin(p * 2 + phase)), -1 + amount * 1.05, amount * 0.95 + 0.12 + Math.sin(p + phase) * 0.14];
  const [high, low] = [arms.up, arms.low];
  return {
    hips: [0.05, s * 0.12, s * roll * 0.5], spine: [lean * 0.55, -s * 0.1, -s * roll], chest: [lean * 0.6 + Math.abs(s) * 0.04, -s * 0.12 + side * 0.08, -s * roll * 0.6 + side * 0.05],
    head: [-lean * 0.5 + Math.sin(p * 2) * 0.05, side * 0.15 + sway * 0.4, side * tilt + sway * 0.4],
    legL: leg(0, side > 0 ? 1 : drag * 1.4), legR: leg(Math.PI, side > 0 ? drag * 1.4 : 1),
    armL: arm(1, side > 0 ? high : low, 0), foreL: arm(1, (side > 0 ? high : low) + 0.42, 0.5), armR: arm(-1, side > 0 ? low : high, 3), foreR: arm(-1, (side > 0 ? low : high) + 0.42, 3.4),
    shift: [s * 0.018, 0, 0],
  };
}
function sprint(t) {
  const p = t * TAU;
  const s = Math.sin(p);
  const leg = (phase) => [Math.sin(p + phase) * 0.86 + 0.2, 0.3 + Math.max(0, Math.cos(p + phase)) * 1.35, 0.25];
  const arm = (k, phase) => { const w = Math.sin(p + phase); return [[k * 0.35, -0.75 + w * 0.2, 0.5 + w * 0.75], [k * 0.1, 0.05 + w * 0.45, 0.95]]; };
  const [a1, a2] = arm(1, Math.PI);
  const [b1, b2] = arm(-1, 0);
  return { hips: [0.18, s * 0.2, 0], spine: [0.28, -s * 0.18, 0], chest: [0.28, -s * 0.2, s * 0.05], head: [-0.5, s * 0.1, 0.12 + s * 0.06], legL: leg(0), legR: leg(Math.PI), armL: a1, foreL: a2, armR: b1, foreR: b2, lift: Math.abs(Math.cos(p)) * 0.05 };
}
function crawl(t) {
  const p = t * TAU;
  const s = Math.sin(p);
  const arm = (k, phase) => { const w = Math.sin(p + phase); return [[k * 0.55, 0.35 + w * 0.65, 0.32 - w * 0.15], [k * 0.05, 0.75 + w * 0.3, 0.5 + Math.max(0, Math.cos(p + phase)) * -0.3]]; };
  const [a1, a2] = arm(1, 0);
  const [b1, b2] = arm(-1, Math.PI);
  return { hips: [1.42, s * 0.05, s * 0.1], spine: [-0.12, s * 0.12, s * 0.12], chest: [-0.28, s * 0.1, s * 0.1], head: [-0.75, -s * 0.2, 0.15], legL: [0.05 + s * 0.12, 0.2, -0.9], legR: [-0.02, 0.15 + Math.max(0, -s) * 0.35, -0.9], armL: a1, foreL: a2, armR: b1, foreR: b2 };
}
function maul(t) {
  const p = t * TAU;
  const s = Math.sin(p);
  const claw = (k, phase) => { const w = Math.sin(p + phase); return [[k * 0.3, -0.1 + w * 0.55, 0.9], [k * (0.02 - 0.15 * w), 0.05 - w * 0.75, 0.9]]; };
  const [a1, a2] = claw(1, 0);
  const [b1, b2] = claw(-1, 2.6);
  return { hips: [0.1, s * 0.15, 0], spine: [0.2 + s * 0.1, -s * 0.15, 0], chest: [0.22 + Math.cos(p) * 0.12, -s * 0.22, s * 0.08], head: [-0.25 + Math.sin(p * 2) * 0.16, s * 0.2, 0.2 * Math.cos(p)], legL: [0.35, 0.4, 0.1], legR: [-0.3, 0.2, 0.2], armL: a1, foreL: a2, armR: b1, foreR: b2 };
}
function dropBack(t) {
  const down = ease((t - 0.12) / 0.62) ** 1.5;
  const buckle = Math.sin(clamp(t / 0.7, 0, 1) * Math.PI);
  const bounce = Math.sin(clamp((t - 0.72) / 0.28, 0, 1) * Math.PI) * 0.09;
  return {
    hips: [-down * 1.52 + bounce, 0.1 * down, 0], spine: [mix(0.25, 0.02, down) - buckle * 0.12, 0.12 * down, 0], chest: [-buckle * 0.25, 0.1, 0.1 * down], head: [-0.3 * buckle + 0.1 * down, 0.5 * down, 0.1],
    legL: [mix(0.1, 0.35, down) + buckle * 0.5, mix(0.2, 0.75, down) + buckle * 0.6, 0.1], legR: [mix(0, 0.08, down) + buckle * 0.35, 0.15 + buckle * 0.8, 0.1],
    armL: [0.75, mix(-0.4, 0.15, down), mix(0.7, -0.35, down)], foreL: [0.7, mix(0.2, 0.7, down), mix(0.7, -0.15, down)], armR: [-0.8, mix(-0.5, -0.45, down), mix(0.5, -0.3, down)], foreR: [-0.6, mix(0.1, -0.7, down), mix(0.8, -0.05, down)],
    shift: [0, 0, -0.42 * Math.sin(down * 1.5)],
  };
}
function dropFront(t) {
  const kneel = ease(t / 0.4);
  const down = ease((t - 0.35) / 0.45) ** 1.4;
  const bounce = Math.sin(clamp((t - 0.78) / 0.22, 0, 1) * Math.PI) * 0.06;
  return {
    hips: [down * 1.5 - bounce, 0, 0.08 * down], spine: [0.3 * (1 - down), 0.1 * down, 0], chest: [0.3 * (1 - down) - 0.06, -0.1 * down, 0], head: [0.3 * kneel * (1 - down), 0.95 * down, 0.1],
    legL: [mix(0.25, -0.05, down) * kneel, kneel * mix(1.75, 0.12, down), mix(0.5, -0.8, down) * kneel], legR: [mix(0.05, -0.1, down) * kneel, kneel * mix(1.8, 0.5, down), mix(0.5, -0.8, down) * kneel],
    armL: [0.5, mix(-0.85, 0.5, down), mix(0.3, 0.05, down)], foreL: [0.25, mix(-0.75, 0.95, down), mix(0.5, 0.1, down)], armR: [-0.6, mix(-0.8, -0.6, down), mix(0.2, 0.0, down)], foreR: [-0.35, mix(-0.9, -0.9, down), 0.12],
    shift: [0, 0, 0.3 * down],
  };
}
function flail(t) {
  const p = t * TAU;
  const s = Math.sin(p);
  const c = Math.cos(p);
  return { hips: [0, 0, 0], spine: [-0.25 + s * 0.15, 0.2 * c, 0], chest: [-0.2, 0.2 * s, 0.1], head: [-0.4 + c * 0.2, 0.2, 0], legL: [0.5 + s * 0.5, 0.8 + c * 0.4, 0.2], legR: [-0.2 - s * 0.5, 0.7 - c * 0.4, 0.2], armL: [0.9, 0.3 + s * 0.5, c * 0.5], foreL: [0.7, 0.6 + c * 0.4, s * 0.4], armR: [-0.9, 0.2 - s * 0.5, -c * 0.5], foreR: [-0.6, 0.7 - c * 0.3, -s * 0.4], free: true };
}
export const PITCH_LOW = -0.95;
export const PITCH_HIGH = 0.4;
/** Gewehr im Anschlag; t läuft von steil nach unten bis leicht nach oben. */
const aiming = (kneel, grip) => (t) => {
  const lean = -mix(PITCH_LOW, PITCH_HIGH, t);
  return {
    hips: [0, -0.35, 0], spine: [lean * 0.4, 0.12, 0], chest: [lean * 0.6, 0.23, 0], head: [0.06 - lean * 0.12, 0.02, -0.16], grip,
    legL: kneel ? [1.35, 1.5, 0] : [0.3, 0.32, 0], legR: kneel ? [-0.18, 1.5, 0.95] : [-0.24, 0.16, 0],
  };
};
const idle = (work) => (t) => {
  const p = t * TAU;
  const s = Math.sin(p);
  const w = Math.sin(p * 2);
  return {
    hips: [0, 0, s * 0.02], spine: [work ? 0.3 + w * 0.05 : 0.02, s * 0.05, 0], chest: [work ? 0.25 : 0.02, s * (work ? 0.12 : 0.05), 0], head: [work ? 0.3 : 0.02, s * (work ? 0.1 : 0.45), 0], legL: [0.08, 0.1, 0], legR: [-0.06, 0.06, 0],
    armL: work ? [0.25, -0.75, 0.45 + w * 0.1] : [0.3, -0.92, 0.1], foreL: work ? [-0.25, 0.1 + w * 0.25, 0.9] : [-0.28, -0.35, 0.85], armR: work ? [-0.25, -0.75, 0.4 - w * 0.1] : [-0.3, -0.92, 0.12], foreR: work ? [0.2, 0.05 - w * 0.3, 0.95] : [0.3, -0.25, 0.88],
  };
};

const RIFLE_GRIP = { R: [-0.05, 0.005, 0.2], L: [-0.055, 0.02, 0.41] };
const HANDLES = { R: [-0.09, -0.06, 0.36], L: [0.09, -0.06, 0.36] };
const ZOMBIE_CLIPS = {
  gang: [33, (t) => shuffle(t, {})], schleifen: [33, (t) => shuffle(t, { lean: 0.34, swing: 0.34, drag: 0.2, reach: 1, roll: 0.15, side: -1, tilt: 0.38 })], stapfen: [33, (t) => shuffle(t, { lean: 0.16, swing: 0.42, drag: 0.7, reach: 0.15, roll: 0.13, tilt: 0.05 })],
  rennen: [25, sprint], kriechen: [25, crawl], beissen: [25, maul], rueckwaerts: [25, dropBack], vorwaerts: [25, dropFront], wirbeln: [17, flail],
};
const SOLDIER_CLIPS = { zielen: [17, aiming(false, RIFLE_GRIP)], knien: [17, aiming(true, RIFLE_GRIP)], lafette: [17, aiming(true, HANDLES)], stehen: [33, idle(false)], arbeiten: [33, idle(true)] };
export const clipsOf = (id) => (id === 'soldat' ? SOLDIER_CLIPS : ZOMBIE_CLIPS);
const rowTable = (clips) => { let row = 0; return Object.fromEntries(Object.entries(clips).map(([name, [n]]) => { const entry = { start: row, length: n - 1 }; row += n; return [name, entry]; })); };
export const ZOMBIE_ROWS = rowTable(ZOMBIE_CLIPS);
export const SOLDIER_ROWS = rowTable(SOLDIER_CLIPS);

function bake(figure) {
  const J = figure.joints.map((j) => new Vector3(...j));
  const tips = figure.tips.map((j) => new Vector3(...j));
  const clips = clipsOf(figure.id);
  const rows = Object.values(clips).reduce((sum, [n]) => sum + n, 0);
  const data = new Float32Array(48 * rows * 4);
  const R = J.map(() => new Quaternion());
  const P = J.map(() => new Vector3());
  const rest = PARENT.map((_, b) => { const child = { 4: 5, 5: 6, 7: 8, 8: 9, 10: 11, 11: 12, 13: 14, 14: 15 }[b]; return child ? J[child].clone().sub(J[b]) : null; });
  const long = rest.map((v) => v?.length() ?? 0);
  rest.forEach((v) => v?.normalize());
  const thickness = J.map((j, b) => ([12, 15].includes(b) ? j.y : [0, 2].includes(b) ? 0.085 : b === 3 ? 0.06 : 0.03));
  const q = new Quaternion();
  const e = new Euler();
  const dir = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const m = new Matrix4();
  const one = new Vector3(1, 1, 1);
  const turn = (b, [a, y, r]) => { q.setFromEuler(e.set(a, y, r, 'YXZ')); R[b].copy(PARENT[b] < 0 ? q : R[PARENT[b]].clone().multiply(q)); };
  const point = (b, frame, d) => { R[b].copy(R[frame]).multiply(q.setFromUnitVectors(rest[b], dir.set(...d).normalize())); };
  /** Zwei Glieder zum Griff: liefert Richtung von Ober- und Unterarm im Brustkorb. */
  const reach = (upper, target, bend) => {
    v.set(...target).add(J[2]).add(w.set(0, J[4].y - J[2].y, 0)).sub(J[upper]);
    const [a, b] = [long[upper], long[upper + 1]];
    const d = clamp(v.length(), 0.05, (a + b) * 0.995);
    v.setLength(d);
    const along = (a * a - b * b + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    const axis = v.clone().normalize();
    const pole = new Vector3(...bend);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const elbow = axis.multiplyScalar(along).addScaledVector(pole, out);
    return [elbow.toArray(), v.clone().sub(elbow).toArray()];
  };
  let row = 0;
  for (const [n, make] of Object.values(clips)) {
    for (let i = 0; i < n; i += 1) {
      const pose = make(i / (n - 1));
      turn(0, pose.hips);
      turn(1, pose.spine);
      turn(2, pose.chest);
      turn(3, pose.head);
      if (pose.grip) {
        [pose.armR, pose.foreR] = reach(7, pose.grip.R, [-0.75, -0.7, -0.1]);
        [pose.armL, pose.foreL] = reach(4, pose.grip.L, [0.35, -0.95, 0]);
      }
      for (const [arm, side] of [[4, 'L'], [7, 'R']]) {
        point(arm, 2, pose[`arm${side}`]);
        point(arm + 1, 2, pose[`fore${side}`]);
        R[arm + 2].copy(R[arm + 1]);
      }
      for (const [leg, side] of [[10, 'L'], [13, 'R']]) {
        const [a, k, f] = pose[`leg${side}`];
        point(leg, 0, [rest[leg].x * 0.7, -Math.cos(a), Math.sin(a)]);
        point(leg + 1, 0, [rest[leg + 1].x * 0.5, -Math.cos(a - k), Math.sin(a - k)]);
        R[leg + 2].copy(R[0]).multiply(q.setFromAxisAngle(X, f));
      }
      P[0].copy(J[0]);
      for (let b = 1; b < 16; b += 1) P[b].copy(v.subVectors(J[b], J[PARENT[b]]).applyQuaternion(R[PARENT[b]])).add(P[PARENT[b]]);
      // Tiefster Punkt steht auf dem Boden
      let low = 9;
      if (!pose.free) {
        for (let b = 0; b < 16; b += 1) low = Math.min(low, P[b].y - thickness[b]);
        for (const b of [12, 15]) low = Math.min(low, v.subVectors(tips[b], J[b]).applyQuaternion(R[b]).add(P[b]).y - tips[b].y);
      } else low = 0;
      const [sx, sy, sz] = pose.shift ?? [0, 0, 0];
      for (let b = 0; b < 16; b += 1) {
        P[b].x += sx; P[b].y += sy - low + (pose.lift ?? 0); P[b].z += sz;
        m.compose(P[b], R[b], one).multiply(new Matrix4().makeTranslation(-J[b].x, -J[b].y, -J[b].z));
        const s = m.elements;
        data.set([s[0], s[4], s[8], s[12], s[1], s[5], s[9], s[13], s[2], s[6], s[10], s[14]], (row * 48 + b * 3) * 4);
      }
      row += 1;
    }
  }
  const texture = new DataTexture(data, 48, rows, RGBAFormat, FloatType);
  Object.assign(texture, { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, needsUpdate: true });
  return { texture, data };
}

/** Eine Figurenart als Schwarm: begin(), beliebig oft put(...), end(). */
export class Crowd {
  constructor(figure, capacity, { gear = null, glow = 0 } = {}) {
    this.figure = figure;
    const { texture, data } = figure.baked ??= bake(figure);
    this.rows = data;
    this.capacity = capacity;
    const dynamic = (size) => new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    this.anim = dynamic(4);
    this.heat = dynamic(1);
    const materials = figure.materials ??= { body: figureMaterial(figure, texture), shadow: figureShadow(texture), gear: worldMaterial({ bones: texture }) };
    // Geometrien teilen sich die Eckpunkte, tragen aber eigene Werte je Instanz
    this.geometries = figure.geometry.map((g) => g.clone());
    this.meshes = [new InstancedMesh(this.geometries[0], materials.body, capacity)];
    const extra = gear && gearFor(figure, gear);
    if (extra) this.meshes.push(new InstancedMesh(extra, materials.gear, capacity));
    this.matrices = this.meshes[0].instanceMatrix.setUsage(DynamicDrawUsage);
    this.colors = dynamic(3);
    for (const mesh of this.meshes) {
      mesh.instanceMatrix = this.matrices;
      mesh.instanceColor = this.colors;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.customDepthMaterial = materials.shadow;
      mesh.count = 0;
    }
    for (const g of [...this.geometries, ...(extra ? [extra] : [])]) { g.setAttribute('anim', this.anim); g.setAttribute('heat', this.heat); }
    this.glow = glow;
    this.count = 0;
  }

  detail(level) { this.meshes[0].geometry = this.geometries[level]; }

  begin() { this.count = 0; }

  /** row: Zeile der Haltung (mit Nachkommaanteil), other: zweite Haltung, share: deren Anteil */
  put(matrix, tint, row, other = 0, share = 0, hit = 0, heat = 0) {
    const i = this.count;
    if (i >= this.capacity) return;
    matrix.toArray(this.matrices.array, i * 16);
    this.colors.setXYZ(i, tint.r, tint.g, tint.b);
    this.anim.setXYZW(i, row, other, share, hit);
    this.heat.setX(i, heat);
    this.count = i + 1;
  }

  end() {
    for (const mesh of this.meshes) { mesh.count = this.count; mesh.visible = this.count > 0; }
    if (!this.count) return;
    for (const attribute of [this.matrices, this.colors, this.anim, this.heat]) attribute.needsUpdate = true;
  }

  /** Lage eines Punkts am Gelenk in einer Haltung, für Mündungen. */
  pointAt(row, bone, [x, y, z], out) {
    const at = (Math.round(row) * 48 + bone * 3) * 4;
    const d = this.rows;
    return out.set(d[at] * x + d[at + 1] * y + d[at + 2] * z + d[at + 3], d[at + 4] * x + d[at + 5] * y + d[at + 6] * z + d[at + 7], d[at + 8] * x + d[at + 9] * y + d[at + 10] * z + d[at + 11]);
  }
}

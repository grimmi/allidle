// Effekte: Feuerbälle, Rauch, Funken, Brandspuren, Bodenlichter, Leuchtspur, Lebensbalken, Wetter, Himmel, Bildstimmung.
// Alle Sammler arbeiten gleich: begin(), beliebig oft add(...), end().
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute,
  InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, Quaternion, ShaderMaterial, Vector3, Vector4,
} from '../vendor/three.js';
import { shared } from './material.js';
import { UP } from './models.js';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 3.1) * 0.17; }`;
const glowing = (options) => new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, ...options });
/** Farbe ist schon mit der Deckung verrechnet: Rauch deckt ab, Feuer leuchtet, beides in einem Zug. */
const covering = (options) => new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, ...options });
const matrix = new Matrix4();
const quat = new Quaternion();
const position = new Vector3();
const scaling = new Vector3();

/** InstancedMesh mit Farbe und einem Zusatzwert (extra: vec4) je Instanz. */
class Batch {
  constructor(geometry, material, capacity, renderOrder = 0) {
    this.capacity = capacity;
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.tint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.extra = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('tint', this.tint);
    geometry.setAttribute('extra', this.extra);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.count = 0;
  }

  begin() { this.mesh.count = 0; }

  put(color, strength, a = 0, b = 0, c = 0, d = 0) {
    const i = this.mesh.count;
    if (i >= this.capacity) return;
    this.mesh.setMatrixAt(i, matrix);
    this.tint.setXYZ(i, color.r * strength, color.g * strength, color.b * strength);
    this.extra.setXYZW(i, a, b, c, d);
    this.mesh.count = i + 1;
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.extra.needsUpdate = true;
  }
}
const HEAD = 'attribute vec3 tint;\nattribute vec4 extra;\nvarying vec2 vUv;\nvarying vec3 vTint;\nvarying vec4 vExtra;';
const PASS = 'vUv = uv; vTint = tint; vExtra = extra;';
const FHEAD = 'varying vec2 vUv;\nvarying vec3 vTint;\nvarying vec4 vExtra;\nuniform float uTime;';

// --- Lichter und Ringe auf dem Boden ---

export const GLOW = 0;
export const WAVE = 1;

export class Decals extends Batch {
  constructor() {
    const plane = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    super(plane, glowing({
      uniforms: { uTime: shared.uTime },
      vertexShader: `${HEAD}\nvoid main() { ${PASS} gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${FHEAD}
        void main() {
          vec2 p = vUv * 2.0 - 1.0; float d = length(p); float a;
          if (vExtra.x < 0.5) a = pow(max(0.0, 1.0 - d), 2.0);
          else a = smoothstep(0.22, 0.0, abs(d - 0.8)) + max(0.0, 0.8 - d) * 0.35;
          gl_FragColor = vec4(vTint * a, 1.0);
          ${OUT}
        }`,
    }), 160, 1);
  }

  add(kind, x, y, z, radius, color, strength = 1) {
    matrix.makeScale(radius, 1, radius).setPosition(x, y, z);
    this.put(color, strength, kind);
  }
}

// --- Strahlen und Blitze ---

const mid = new Vector3();
const direction = new Vector3();

export class Beams extends Batch {
  constructor() {
    super(new CylinderGeometry(1, 1, 1, 6, 1, true), glowing({
      side: DoubleSide,
      vertexShader: `${HEAD}\nvarying float vFace;\nvoid main() { ${PASS}
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * vec3(normal.x, 0.0, normal.z));
        vFace = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `${FHEAD}\nvarying float vFace;
        void main() { gl_FragColor = vec4(vTint * (pow(vFace, 1.6) + pow(vFace, 9.0) * 1.5), 1.0); ${OUT} }`,
    }), 260, 4);
  }

  line(a, b, width, color, strength) {
    direction.subVectors(b, a);
    const length = direction.length();
    if (length < 1e-4) return;
    quat.setFromUnitVectors(UP, direction.divideScalar(length));
    matrix.compose(mid.addVectors(a, b).multiplyScalar(0.5), quat, scaling.set(width, length, width));
    this.put(color, strength);
  }
}

// --- Feuerbälle, Flammen und Rauch: gerechnete Bildfolgen auf Flächen, die zur Kamera blicken ---

export const BOOM = 0;
export const FLAME = 1;
export const SMOKE = 2;
export const FLASH = 3;
export const smokeLight = { value: new Color('#8a8078') }; // Farbe, in der Rauch vom Himmel beleuchtet wird

export class Sprites {
  constructor(sheets, capacity = 420) {
    this.capacity = capacity;
    this.list = []; // laufende Bildfolgen
    this.now = []; // nur für dieses Bild
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const dynamic = (name) => { const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    [this.place, this.look, this.tint] = ['place', 'look', 'tint'].map(dynamic);
    this.mesh = new Mesh(g, covering({
      uniforms: { uBoom: { value: sheets.explosion }, uFlame: { value: sheets.flame }, uSmoke: { value: sheets.smoke }, uLit: smokeLight, uMist: shared.uMist, uFar: shared.uFar },
      vertexShader: `attribute vec4 place; attribute vec4 look; attribute vec4 tint; varying vec2 vUv; varying vec4 vLook; varying vec4 vTint; varying vec3 vWorld;
        void main() { vUv = vec2(position.x + 0.5, 0.5 - position.y); vLook = look; vTint = tint; vWorld = place.xyz;
          float c = cos(look.w), s = sin(look.w); vec2 p = mat2(c, s, -s, c) * position.xy * place.w; if (look.x == 1.0) p.y *= 1.25;
          vec4 mv = viewMatrix * vec4(place.xyz, 1.0); mv.xy += p; gl_Position = projectionMatrix * mv;
          vec4 near = projectionMatrix * vec4(mv.xy, mv.z + min(place.w * 0.45, -mv.z * 0.5), 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D uBoom, uFlame, uSmoke; uniform vec3 uLit, uMist; uniform vec4 uFar; varying vec2 vUv; varying vec4 vLook; varying vec4 vTint; varying vec3 vWorld;
        vec2 cell(float f) { return (vec2(mod(f, 8.0), floor(f / 8.0)) + clamp(vUv, 0.012, 0.988)) / 8.0; }
        void main() {
          float kind = vLook.x, f = floor(vLook.y), t = fract(vLook.y), g = kind == 1.0 ? mod(f + 1.0, 64.0) : min(f + 1.0, 63.0); vec4 color;
          if (kind == 3.0) {
            vec2 p = vUv * 2.0 - 1.0; float d = length(p), a = atan(p.y, p.x); float star = pow(abs(cos(a * 2.5 + vLook.y)), 6.0) * 0.75 + 0.25;
            float glow = pow(max(0.0, 1.0 - d / max(0.12, star)), 2.0) * 2.4 + pow(max(0.0, 1.0 - d), 3.0) * 0.8;
            color = vec4(vTint.rgb * glow * vLook.z, 0.0);
          } else {
            vec3 s;
            if (kind < 0.5) s = mix(texture2D(uBoom, cell(f)).rgb, texture2D(uBoom, cell(g)).rgb, t);
            else if (kind < 1.5) s = mix(texture2D(uFlame, cell(f)).rgb, texture2D(uFlame, cell(g)).rgb, t);
            else s = mix(texture2D(uSmoke, cell(f)).rgb, texture2D(uSmoke, cell(g)).rgb, t);
            float h = s.r * (kind < 0.5 ? 1.0 : 1.5), cover = s.g * vTint.a * (kind == 1.0 ? 0.35 : 1.0);
            vec3 fire = vec3(smoothstep(kind < 0.5 ? 0.12 : 0.03, 0.62, h) * 1.9, smoothstep(0.12, 1.0, h) * 0.95, smoothstep(0.5, 1.15, h) * 0.42) * vLook.z;
            if (kind < 0.5) fire *= 0.3 + pow(s.b, 1.5) * 1.5; else fire *= 1.35;
            vec3 ash = vTint.rgb * uLit * (0.1 + pow(s.b, 1.7) * 2.6) * (kind < 0.5 ? 1.0 - smoothstep(0.02, 0.3, h) : 1.0);
            float haze = smoothstep(uFar.z, uFar.w, dot(vWorld.xz, uFar.xy)) * 0.8;
            color = vec4(mix(ash, uMist, haze) * cover + fire * (kind < 0.5 ? s.g : 1.0) * vTint.a, cover);
          }
          gl_FragColor = color;
          ${OUT}
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** Bildfolge, die einmal abläuft. grow: Wachstum über die Laufzeit, delay: späterer Start */
  play(kind, x, y, z, size, life, { vx = 0, vy = 0, vz = 0, grow = 0, power = 1, tint = 1, alpha = 1, delay = 0, spin = 0, from = 0, drag = 1.2 } = {}) {
    if (this.list.length > this.capacity * 0.8) this.list.shift();
    this.list.push({ kind, x, y, z, size, life, vx, vy, vz, grow, power, tint, alpha, age: -delay, turn: kind === FLAME ? 0 : Math.random() * 6.3, spin, from, drag });
  }

  /** Dauerflamme, jedes Bild neu anmelden. */
  flame(x, y, z, size, power = 1, seed = 0) {
    this.now.push({ kind: FLAME, x, y: y + size * 0.5, z, size, frame: (shared.uTime.value * 26 + seed * 17.3) % 64, power, tint: 0.4, alpha: 1, turn: 0 });
  }

  begin() { this.now.length = 0; }

  end(dt, camera) {
    const all = this.now;
    let n = 0;
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.list[n] = p;
      n += 1;
      if (p.age < 0) continue;
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow; p.vz *= slow; p.vy *= slow;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.turn += p.spin * dt;
      const t = p.age / p.life;
      all.push({ kind: p.kind, x: p.x, y: p.y, z: p.z, size: p.size * (1 + p.grow * t), frame: p.kind === FLASH ? p.turn * 7 : (p.from + (1 - p.from) * t) * 62.9, power: p.kind === FLASH ? p.power * (1 - t) : p.power, tint: p.tint, alpha: p.kind === BOOM ? p.alpha * Math.min(1, (1 - t) * 1.7) ** 1.3 : p.alpha, turn: p.turn });
    }
    this.list.length = n;
    const e = camera.matrixWorldInverse.elements;
    for (const p of all) p.depth = e[2] * p.x + e[6] * p.y + e[10] * p.z;
    all.sort((a, b) => a.depth - b.depth);
    const count = Math.min(all.length, this.capacity);
    for (let i = 0; i < count; i += 1) {
      const p = all[all.length - count + i];
      this.place.setXYZW(i, p.x, p.y, p.z, p.size);
      this.look.setXYZW(i, p.kind, p.frame, p.power, p.turn);
      if (typeof p.tint === 'number') this.tint.setXYZW(i, p.tint, p.tint, p.tint, p.alpha); else this.tint.setXYZW(i, p.tint.r, p.tint.g, p.tint.b, p.alpha);
    }
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const a of [this.place, this.look, this.tint]) a.needsUpdate = true;
  }
}

// --- Spuren am Boden: Brandflecken, Lachen, weiche Schatten unter Figuren ---

export const SCORCH = 0;
export const OOZE = 1;
export const SHADE = 2;
export class Marks extends Batch {
  constructor() {
    super(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), covering({
      uniforms: { uTime: shared.uTime },
      vertexShader: `${HEAD}\nvoid main() { ${PASS} gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${FHEAD}\n${NOISE}
        void main() {
          vec2 p = vUv * 2.0 - 1.0; float d = length(p), a = atan(p.y, p.x), seed = vExtra.y; vec3 c = vec3(0.0), lit = vec3(0.0); float k;
          if (vExtra.x > 1.5) k = pow(max(0.0, 1.0 - d), 1.4) * 0.62;
          else if (vExtra.x > 0.5) { float n = fbm(p * 2.2 + seed) ; k = smoothstep(0.62, 0.5, d + (n - 0.5) * 0.9) * 0.86; c = vec3(0.045, 0.036, 0.02); lit = vec3(0.10, 0.12, 0.09) * smoothstep(0.55, 0.75, fbm(p * 3.1 + seed * 2.0)) * k * 0.6; }
          else { float n = fbm(p * 3.0 + seed), rays = fbm(vec2(a * 3.2 + seed, 0.7)); k = smoothstep(0.95, 0.15, d + (n - 0.5) * 0.55 - (rays - 0.5) * 0.7 * d); c = vec3(0.012, 0.010, 0.009);
            lit = vec3(1.0, 0.2, 0.03) * smoothstep(0.66, 0.85, fbm(p * 7.0 + seed + uTime * 0.12)) * vExtra.z * k * 2.4; k *= 0.88; }
          k *= vExtra.w; gl_FragColor = vec4(c * k + lit * vExtra.w, k);
          ${OUT}
        }`,
    }), 460, 0);
  }

  add(kind, x, z, radius, alpha = 1, seed = 0, ember = 0, wide = 1) {
    matrix.makeScale(radius * wide, 1, radius).setPosition(x, 0.012 + kind * 0.004 + (seed % 7) * 0.0006, z);
    this.put(WHITE, 1, kind, seed, ember, alpha);
  }
}
const WHITE = new Color('#ffffff');

// --- Lebensbalken ---

export class Bars extends Batch {
  constructor() {
    super(new PlaneGeometry(1, 1), new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `${HEAD}\nvoid main() { ${PASS} gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${FHEAD}
        void main() {
          vec2 q = vec2(min(vUv.x, 1.0 - vUv.x) * vExtra.y, min(vUv.y, 1.0 - vUv.y));
          bool rim = q.x < 0.2 || q.y < 0.2;
          float x = (vUv.x - 0.2 / vExtra.y) / (1.0 - 0.4 / vExtra.y);
          vec3 c = rim ? vec3(0.015, 0.012, 0.035) : x < vExtra.x ? vTint : vec3(0.07, 0.05, 0.12);
          gl_FragColor = vec4(c, rim ? 0.75 : 1.0);
          ${OUT}
        }`,
    }), 90, 10);
  }

  add(x, y, z, width, height, ratio, facing, color) {
    matrix.compose(position.set(x, y, z), facing, scaling.set(width, height, 1));
    this.put(color, 1, ratio, width / height);
  }
}

// --- Funken: ziehen in Flugrichtung Streifen ---

export class Sparks {
  constructor(capacity = 1500) {
    this.capacity = capacity;
    this.list = [];
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const dynamic = (name, size) => { const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.place = dynamic('place', 4);
    this.flight = dynamic('flight', 3);
    this.tint = dynamic('tint', 3);
    this.points = new Mesh(g, glowing({
      vertexShader: `attribute vec4 place; attribute vec3 flight; attribute vec3 tint; varying vec2 vP; varying float vLong; varying vec3 vTint;
        void main() { vTint = tint; vec4 mv = viewMatrix * vec4(place.xyz, 1.0); vec3 trail = mat3(viewMatrix) * flight * 0.03; float r = place.w * 0.5; float l = length(trail.xy);
          vec2 along = l > 0.0001 ? trail.xy / l : vec2(1.0, 0.0); float thin = r / (1.0 + l / r * 0.5); vLong = (l + thin) / thin; vP = vec2(position.x * vLong, position.y);
          mv.xy += along * position.x * (l + thin) + vec2(-along.y, along.x) * position.y * thin; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vP; varying float vLong; varying vec3 vTint;
        void main() { float d = length(vec2(max(0.0, abs(vP.x) - vLong + 1.0), vP.y)); float a = pow(max(0.0, 1.0 - d), 1.8); gl_FragColor = vec4(vTint * a * mix(1.0, 0.4 + 0.6 * smoothstep(-vLong, vLong, vP.x), step(1.5, vLong)), 1.0); ${OUT} }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** life in Sekunden, gravity nach unten positiv */
  add(x, y, z, vx, vy, vz, size, color, strength, life, gravity = 0, bounce = 0) {
    if (this.list.length >= this.capacity) return;
    this.list.push({ x, y, z, vx, vy, vz, size, r: color.r * strength, g: color.g * strength, b: color.b * strength, life, age: 0, gravity, bounce });
  }

  burst(x, y, z, count, speed, size, color, strength, life, gravity = 0, bounce = 0) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 1.6 - 0.35;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.add(x, y, z, Math.cos(a) * v, up * v, Math.sin(a) * v, size * (0.6 + Math.random() * 0.8), color, strength, life * (0.6 + Math.random() * 0.6), gravity, bounce);
    }
  }

  update(dt) {
    let n = 0;
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy -= p.gravity * dt;
      const drag = 1 - Math.min(1, dt * 1.6);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.bounce && p.y < 0.03) { p.y = 0.03; p.vy = Math.abs(p.vy) * p.bounce; }
      const fade = 1 - p.age / p.life;
      this.place.setXYZW(n, p.x, p.y, p.z, p.size * (0.4 + fade * 0.6));
      this.flight.setXYZ(n, p.vx, p.vy, p.vz);
      this.tint.setXYZ(n, p.r * fade, p.g * fade, p.b * fade);
      this.list[n] = p;
      n += 1;
    }
    this.list.length = n;
    this.points.geometry.instanceCount = n;
    this.points.visible = n > 0;
    for (const attribute of [this.place, this.flight, this.tint]) attribute.needsUpdate = true;
  }
}

// --- Wetter: Asche, Regen oder Funken, bewegt allein auf der Grafikkarte ---

export function createWeather(count = 700) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3).map(() => Math.random()), 3));
  const points = new Points(g, glowing({
    uniforms: { uTime: shared.uTime, uHeight: shared.uHeight, uColor: { value: new Color() }, uKind: { value: 0 } },
    vertexShader: `uniform float uTime; uniform float uHeight; uniform float uKind; varying float vA;
      void main() {
        float s = position.x * 31.7 + position.z * 17.3; float t = uTime; vec3 p; float size;
        if (uKind > 0.5 && uKind < 1.5) {
          float y = mod(position.y * 13.0 - t * (13.0 + position.z * 4.0), 13.0);
          p = vec3(position.x * 22.0 - 5.0 + y * 0.12, y, position.z * 12.0 - 6.0); vA = 0.2 + 0.2 * fract(s); size = 0.62;
        } else {
          float rise = uKind < 0.5 ? -0.35 : 0.8;
          p = vec3(position.x * 20.0 - 4.0 + sin(t * 0.6 + s) * 0.7, mod(position.y * 12.0 + t * rise * (0.6 + position.x), 12.0), position.z * 10.0 - 6.0);
          vA = uKind < 0.5 ? 0.35 : 0.7 + 0.3 * sin(t * 7.0 + s * 3.0); size = uKind < 0.5 ? 0.05 : 0.075;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = size * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uKind; varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float a;
      if (uKind > 0.5 && uKind < 1.5) a = smoothstep(0.02, 0.0, abs(q.x + q.y * -0.12)) * smoothstep(0.5, 0.1, abs(q.y));
      else a = pow(max(0.0, 1.0 - length(q) * 2.0), 1.4);
      gl_FragColor = vec4(uColor * vA * a, 1.0); ${OUT} }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 6;
  return points;
}

/** Lichtkegel eines Scheinwerfers, unten breit und verblassend. */
export function createCone() {
  const g = new CylinderGeometry(0.03, 1, 1, 24, 1, true).translate(0, -0.5, 0);
  const mesh = new Mesh(g, glowing({
    side: DoubleSide,
    uniforms: { uColor: shared.uSpotColor, uPower: { value: 0.1 } },
    vertexShader: `varying float vDown; varying float vFace; void main() { vDown = -position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower; varying float vDown; varying float vFace;
      void main() { gl_FragColor = vec4(uColor * uPower * pow(vFace, 1.4) * pow(1.0 - vDown, 1.1), 1.0); ${OUT} }`,
  }));
  mesh.renderOrder = 4;
  return mesh;
}

// --- Himmel: zwei Aufnahmen, die beim Aktwechsel ineinander übergehen ---

export function createSky(first) {
  return new Mesh(new PlaneGeometry(190, 118.75), new ShaderMaterial({
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uA: { value: first }, uB: { value: first }, uMix: { value: 0 }, uPower: { value: 1 }, uFlash: { value: 0 }, uMist: shared.uMist },
    vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uA, uB; uniform float uTime, uMix, uPower, uFlash; uniform vec3 uMist; ${NOISE}
      void main() {
        vec2 p = vUv; float high = 1.0 - p.y; p.x += sin(uTime * 0.011) * 0.02 * high; p += (vec2(fbm(vUv * 5.0 + uTime * 0.012), fbm(vUv * 5.0 + 7.0 - uTime * 0.01)) - 0.5) * 0.022 * smoothstep(0.1, 0.5, high);
        vec3 c = mix(texture2D(uA, clamp(p, 0.002, 0.998)).rgb, texture2D(uB, clamp(p, 0.002, 0.998)).rgb, uMix);
        c = c * uPower + pow(c, vec3(2.2)) * uPower * 1.3;
        float bolt = uFlash * (0.4 + 1.6 * smoothstep(0.35, 0.75, fbm(vUv * vec2(7.0, 5.0) + 3.0)));
        c += vec3(0.5, 0.62, 1.0) * bolt * (0.12 + dot(c, vec3(1.2)));
        c = mix(uMist, c, smoothstep(0.88, 0.76, vUv.y) * 0.9 + 0.1);
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  }));
}

/** Letzter Schritt vor dem Bildschirm: Druckwellen verzerren, Kontrast, Farbstimmung, Randabdunklung, Korn. */
export const GRADE = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 }, uExposure: { value: 1 }, uPunch: { value: 0 },
    uShadow: { value: new Color('#101820') }, uGain: { value: new Color('#ffffff') }, uWaves: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime, uAspect, uExposure, uPunch; uniform vec3 uShadow, uGain; uniform vec4 uWaves[4];
    vec3 aces(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }
    void main() {
      vec2 uv = vUv;
      for (int i = 0; i < 4; i++) { vec4 w = uWaves[i]; if (w.w <= 0.0) continue; vec2 d = (vUv - w.xy) * vec2(uAspect, 1.0); float l = length(d); float ring = (l - w.z) / 0.05; uv -= d / max(l, 0.001) * exp(-ring * ring) * w.w * vec2(1.0 / uAspect, 1.0); }
      vec2 off = (vUv - 0.5) * (0.0004 + uPunch * 0.004);
      vec3 c = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      c = aces(c * uExposure / 0.6);
      float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l), c, 0.92); c = mix(c, c * c * (3.0 - 2.0 * c), 0.3); c = c * uGain + uShadow * (1.0 - l) * (1.0 - l) * 0.12;
      vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.62;
      c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
      float grain = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; c += grain * 0.028 * (1.0 - l * 0.6);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

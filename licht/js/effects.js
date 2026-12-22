// Leuchtende Effekte: Partikel, Bodenlichter, Strahlen, Flammen, Lebensbalken, Himmel, Wolkenmeer.
// Alle Sammler arbeiten gleich: begin(), beliebig oft add(...), end().
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3,
} from '../vendor/three.js';
import { shared, UP } from './models.js';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 3.1) * 0.17; }`;
const glowing = (options) => new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, ...options });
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
export const RANGE = 1;
export const WAVE = 2;
export const TILE = 3;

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
          else if (vExtra.x < 1.5) {
            float dash = 0.6 + 0.4 * smoothstep(0.35, 0.5, abs(fract(atan(p.y, p.x) * 3.8197 + uTime * 0.25) - 0.5));
            a = smoothstep(0.045, 0.0, abs(d - 0.965)) * dash + smoothstep(1.0, 0.2, d) * step(d, 0.965) * 0.06 + smoothstep(0.7, 0.97, d) * step(d, 0.965) * 0.12;
          } else if (vExtra.x < 2.5) a = smoothstep(0.22, 0.0, abs(d - 0.8)) + max(0.0, 0.8 - d) * 0.35;
          else {
            vec2 q = abs(p); float e = max(q.x, q.y);
            a = smoothstep(0.1, 0.0, abs(e - 0.84)) * (0.25 + 0.75 * smoothstep(0.3, 0.55, min(q.x, q.y))) + step(e, 0.84) * 0.14;
          }
          gl_FragColor = vec4(vTint * a, 1.0);
          ${OUT}
        }`,
    }), 220, 1);
  }

  add(kind, x, y, z, radius, color, strength = 1) {
    matrix.makeScale(radius, 1, radius).setPosition(x, y, z);
    this.put(color, strength, kind);
  }
}

// --- Strahlen und Blitze ---

const from = new Vector3();
const to = new Vector3();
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

  bolt(a, b, color, strength) {
    const steps = Math.max(3, Math.ceil(a.distanceTo(b) * 3.5));
    from.copy(a);
    for (let i = 1; i <= steps; i += 1) {
      to.lerpVectors(a, b, i / steps);
      if (i < steps) to.add(mid.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3));
      this.line(from, to, 0.032, color, strength);
      from.copy(to);
    }
  }
}

// --- Flammen: Flächen, die sich zur Kamera drehen ---

export class Flames extends Batch {
  constructor() {
    super(new PlaneGeometry(1, 1).translate(0, 0.42, 0), glowing({
      side: DoubleSide,
      uniforms: { uTime: shared.uTime },
      vertexShader: `${HEAD}\nvoid main() { ${PASS} gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${FHEAD}\n${NOISE}
        void main() {
          vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
          float t = uTime * 1.5 + vExtra.x * 17.0;
          float n = fbm(vec2(p.x * 1.7 + vExtra.x * 9.0, p.y * 2.1 - t));
          p.x += (n - 0.5) * 0.9 * p.y;
          float body = 1.0 - length(vec2(p.x * (1.15 + p.y * 1.5), (p.y - 0.3) * (p.y > 0.3 ? 1.35 : 3.2)));
          float f = smoothstep(0.0, 0.5, body + (n - 0.55) * 0.75 * smoothstep(0.1, 0.8, p.y));
          float core = smoothstep(0.35, 1.0, body + (n - 0.5) * 0.3);
          vec3 c = mix(vTint, vec3(1.0, 0.86, 0.5) * (vTint.r + vTint.g + vTint.b) * 0.75, core);
          gl_FragColor = vec4(c * f * (0.55 + core * 1.5), 1.0);
          ${OUT}
        }`,
    }), 90, 3);
  }

  add(x, y, z, size, facing, color, strength, seed) {
    matrix.compose(position.set(x, y, z), facing, scaling.set(size, size * 1.35, size));
    this.put(color, strength, seed);
  }
}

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

// --- Partikel ---

export class Particles {
  constructor(capacity = 1100) {
    this.capacity = capacity;
    this.count = 0;
    this.list = [];
    const g = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.color = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.size = new BufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('tint', this.color);
    g.setAttribute('size', this.size);
    this.points = new Points(g, glowing({
      uniforms: { uHeight: shared.uHeight },
      vertexShader: `attribute vec3 tint; attribute float size; varying vec3 vTint; uniform float uHeight;
        void main() { vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - d), 1.7); gl_FragColor = vec4(vTint * a, 1.0); ${OUT} }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** life in Sekunden, gravity nach unten positiv */
  add(x, y, z, vx, vy, vz, size, color, strength, life, gravity = 0) {
    if (this.list.length >= this.capacity) return;
    this.list.push({ x, y, z, vx, vy, vz, size, r: color.r * strength, g: color.g * strength, b: color.b * strength, life, age: 0, gravity });
  }

  burst(x, y, z, count, speed, size, color, strength, life, gravity = 0) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 1.6 - 0.35;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.add(x, y, z, Math.cos(a) * v, up * v, Math.sin(a) * v, size * (0.6 + Math.random() * 0.8), color, strength, life * (0.6 + Math.random() * 0.6), gravity);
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
      const fade = 1 - p.age / p.life;
      this.position.setXYZ(n, p.x, p.y, p.z);
      this.color.setXYZ(n, p.r * fade, p.g * fade, p.b * fade);
      this.size.setX(n, p.size * (0.4 + fade * 0.6));
      this.list[n] = p;
      n += 1;
    }
    this.list.length = n;
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
    for (const attribute of [this.position, this.color, this.size]) attribute.needsUpdate = true;
  }
}

// --- Schwebeteilchen: Glühwürmchen, Schnee oder Funken, bewegt allein auf der Grafikkarte ---

export function createMotes(count = 170) {
  const g = new BufferGeometry();
  const seeds = new Float32Array(count * 3).map(() => Math.random());
  g.setAttribute('position', new BufferAttribute(seeds, 3));
  const material = glowing({
    uniforms: { uTime: shared.uTime, uHeight: shared.uHeight, uColor: { value: new Color() }, uKind: { value: 0 } },
    vertexShader: `uniform float uTime; uniform float uHeight; uniform float uKind; varying float vA;
      void main() {
        float s = position.x * 31.7 + position.z * 17.3; vec3 p; float size; float t = uTime;
        if (uKind < 0.5) {
          p = vec3(position.x * 12.0 - 6.0 + sin(t * 0.4 + s) * 0.8, 0.25 + position.y * 1.7 + sin(t * 0.7 + s * 2.0) * 0.25, position.z * 16.0 - 8.0 + cos(t * 0.35 + s * 1.3) * 0.8);
          vA = pow(max(0.0, sin(t * 1.4 + s * 5.0)), 3.0); size = 0.13;
        } else if (uKind < 1.5) {
          p = vec3(position.x * 20.0 - 10.0 + sin(t * 0.5 + s) * 0.6, 6.0 - mod(position.y * 10.0 + t * (0.5 + position.x * 0.4), 10.0), position.z * 24.0 - 12.0 + t * 0.0);
          vA = 0.55; size = 0.075;
        } else {
          p = vec3(position.x * 16.0 - 8.0 + sin(t * 0.8 + s) * 0.5, mod(position.y * 9.0 + t * (0.5 + position.z * 0.5), 9.0) - 4.0, position.z * 20.0 - 10.0);
          vA = 0.6 + 0.4 * sin(t * 6.0 + s * 3.0); size = 0.085;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = size * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(uColor * vA * (pow(max(0.0, 1.0 - d), 2.0) + smoothstep(0.35, 0.1, d)), 1.0); ${OUT} }`,
  });
  const points = new Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  return points;
}

// --- Himmel mit Mond, Sternen und Polarlicht ---

export function createSky(moonDirection) {
  return new Mesh(new SphereGeometry(150, 32, 20), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uTop: { value: new Color() }, uMiddle: { value: new Color() }, uLow: { value: new Color() }, uAurora: { value: new Color() }, uMoon: { value: new Color() }, uMoonDir: { value: moonDirection } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform float uTime; uniform vec3 uTop, uMiddle, uLow, uAurora, uMoon, uMoonDir; ${NOISE}
      void main() {
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(uLow, uMiddle, smoothstep(-0.08, 0.2, h)); c = mix(c, uTop, smoothstep(0.12, 0.75, h));
        vec2 g = vec2(atan(d.z, d.x) * 34.0, h * 62.0); vec2 cell = floor(g); float r = hash(cell);
        float star = smoothstep(0.12, 0.0, length(fract(g) - 0.5 - (vec2(hash(cell + 3.0), hash(cell + 7.0)) - 0.5) * 0.6));
        c += star * step(0.86, r) * smoothstep(0.02, 0.3, h) * (0.6 + 0.4 * sin(uTime * 2.0 + r * 90.0)) * 1.4;
        float az = atan(d.z, d.x);
        float band = 0.27 + 0.09 * sin(az * 2.3 + uTime * 0.05) + 0.05 * sin(az * 5.1 - uTime * 0.08);
        float veil = smoothstep(band - 0.02, band + 0.015, h) * exp(-(h - band) * 7.0) * step(0.0, h);
        c += uAurora * veil * (0.25 + 0.75 * noise(vec2(az * 16.0, uTime * 0.25))) * 0.75;
        float m = dot(d, uMoonDir); float disc = smoothstep(0.9968, 0.9972, m);
        float crater = fbm((d.xy - uMoonDir.xy) * 34.0 + 4.0);
        c = mix(c, uMoon * (0.75 + crater * 0.55), disc);
        c += uMoon * (pow(max(0.0, m), 420.0) * 0.28 + pow(max(0.0, m), 30.0) * 0.07);
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  }));
}

/** Wolkenmeer tief unter den Inseln. */
export function createClouds() {
  const mesh = new Mesh(new CircleGeometry(140, 48).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uDeep: shared.uMist, uCloud: { value: new Color() }, uFar: { value: new Color() }, uMoon: { value: new Color() } },
    vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uTime; uniform vec3 uDeep, uCloud, uFar, uMoon; ${NOISE}
      void main() {
        vec2 p = vP.xz * 0.15; float t = uTime * 0.025;
        float warp = fbm(p * 0.6 + t); float n = fbm(p + warp * 1.6 + vec2(t, -t * 0.6));
        float lit = fbm(p + warp * 1.6 + vec2(t, -t * 0.6) + vec2(0.16, 0.12));
        vec3 c = mix(uDeep * 0.5, uCloud, smoothstep(0.3, 0.78, n) * 0.8);
        c += uMoon * clamp((n - lit) * 2.2, 0.0, 1.0) * smoothstep(0.4, 0.7, n) * 0.3;
        c = mix(c, uFar, smoothstep(24.0, 110.0, length(vP.xz)));
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  }));
  mesh.position.y = -9;
  return mesh;
}

/** Wirbelnde Fläche im Portal. */
export const createVortex = () => new Mesh(new CircleGeometry(0.52, 32), glowing({
  side: DoubleSide,
  uniforms: { uTime: shared.uTime },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE}
    void main() { float d = length(vUv); float a = atan(vUv.y, vUv.x) + (1.0 - d) * 5.0 - uTime * 1.6;
      float n = fbm(vec2(cos(a), sin(a)) * 1.7 + d * 3.0 + uTime * 0.3);
      vec3 c = mix(vec3(0.2, 0.05, 0.7), vec3(1.5, 0.5, 2.2), smoothstep(0.35, 0.8, n));
      gl_FragColor = vec4(c * smoothstep(1.0, 0.75, d) * (0.35 + n), 1.0); ${OUT} }`,
}));

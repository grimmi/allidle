// Effekte: Funken, Rauch, Bodenlichter, Leuchtspur, Flammen, Lebensbalken, Wetter, Himmel.
// Alle Sammler arbeiten gleich: begin(), beliebig oft add(...), end().
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Points, Quaternion, ShaderMaterial, Vector3,
} from '../../licht/vendor/three.js';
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
  /** smoke: deckt ab statt zu leuchten, wächst beim Aufsteigen */
  constructor(capacity = 1100, smoke = false) {
    this.smoke = smoke;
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
    this.points = new Points(g, new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...(smoke ? {} : { blending: AdditiveBlending }),
      uniforms: { uHeight: shared.uHeight },
      vertexShader: `attribute vec3 tint; attribute float size; varying vec3 vTint; uniform float uHeight;
        void main() { vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
        ${smoke ? 'float a = pow(max(0.0, 1.0 - d), 1.3); gl_FragColor = vec4(vTint.rgb * 0.16 + 0.02, a * vTint.r);' : 'float a = pow(max(0.0, 1.0 - d), 1.7); gl_FragColor = vec4(vTint * a, 1.0);'} ${OUT} }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = smoke ? 2 : 5;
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
      this.size.setX(n, p.size * (this.smoke ? 1.7 - fade : 0.4 + fade * 0.6));
      this.list[n] = p;
      n += 1;
    }
    this.list.length = n;
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
    for (const attribute of [this.position, this.color, this.size]) attribute.needsUpdate = true;
  }
}

// --- Wetter: Asche, Regen oder Funken, bewegt allein auf der Grafikkarte ---

export function createWeather(count = 420) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3).map(() => Math.random()), 3));
  const points = new Points(g, glowing({
    uniforms: { uTime: shared.uTime, uHeight: shared.uHeight, uColor: { value: new Color() }, uKind: { value: 0 } },
    vertexShader: `uniform float uTime; uniform float uHeight; uniform float uKind; varying float vA;
      void main() {
        float s = position.x * 31.7 + position.z * 17.3; float t = uTime; vec3 p; float size;
        if (uKind > 0.5 && uKind < 1.5) {
          float y = mod(position.y * 13.0 - t * (13.0 + position.z * 4.0), 13.0);
          p = vec3(position.x * 22.0 - 5.0 + y * 0.12, y, position.z * 12.0 - 6.0); vA = 0.34; size = 0.5;
        } else {
          float rise = uKind < 0.5 ? -0.35 : 0.8;
          p = vec3(position.x * 20.0 - 4.0 + sin(t * 0.6 + s) * 0.7, mod(position.y * 12.0 + t * rise * (0.6 + position.x), 12.0), position.z * 10.0 - 6.0);
          vA = uKind < 0.5 ? 0.35 : 0.7 + 0.3 * sin(t * 7.0 + s * 3.0); size = uKind < 0.5 ? 0.05 : 0.075;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = size * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uKind; varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float a;
      if (uKind > 0.5 && uKind < 1.5) a = smoothstep(0.035, 0.0, abs(q.x + q.y * -0.12)) * smoothstep(0.5, 0.1, abs(q.y));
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

// --- Himmel: Verlauf, Wolken, Sterne und Sonne oder Mond ---

export function createSky() {
  return new Mesh(new PlaneGeometry(190, 120), new ShaderMaterial({
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uTop: { value: new Color() }, uMiddle: { value: new Color() }, uLow: { value: new Color() }, uDisc: { value: new Color() }, uCloud: { value: new Color() }, uStars: { value: 0 }, uFlash: { value: 0 }, uDiscAt: { value: new Vector3(18, 15, 4.6) } },
    vertexShader: 'varying vec3 vP; void main() { vP = position + vec3(12.0, 42.0, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uTime, uStars, uFlash; uniform vec3 uTop, uMiddle, uLow, uDisc, uCloud, uDiscAt; ${NOISE}
      void main() {
        float h = vP.y / 45.0;
        vec3 c = mix(uLow, uMiddle, smoothstep(-0.02, 0.3, h)); c = mix(c, uTop, smoothstep(0.22, 0.95, h));
        vec2 g = vP.xy * 0.9; vec2 cell = floor(g); float r = hash(cell);
        c += smoothstep(0.1, 0.0, length(fract(g) - 0.5)) * step(0.93, r) * uStars * smoothstep(0.15, 0.6, h) * (0.6 + 0.4 * sin(uTime * 2.0 + r * 90.0));
        float m = length(vP.xy - uDiscAt.xy); float disc = smoothstep(uDiscAt.z, uDiscAt.z - 0.12, m);
        c = mix(c, uDisc * (0.75 + fbm(vP.xy * 0.45) * 0.5), disc);
        c += uDisc * (exp(-max(0.0, m - uDiscAt.z) * 0.28) * 0.3 + exp(-m * 0.07) * 0.16);
        float n = fbm(vec2(vP.x * 0.045 + uTime * 0.012, vP.y * 0.13)) * 0.6 + fbm(vec2(vP.x * 0.1 - uTime * 0.008, vP.y * 0.3 + 5.0)) * 0.4;
        float cloud = smoothstep(0.42, 0.72, n) * smoothstep(0.02, 0.3, h);
        c = mix(c, uCloud * (0.6 + n * 0.8) + uDisc * exp(-m * 0.12) * 0.35, cloud * 0.75);
        c += vec3(0.65, 0.72, 1.0) * uFlash * (0.25 + cloud);
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  }));
}

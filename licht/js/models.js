// Baut alle 3D-Modelle aus einfachen Körpern. Jedes Modell ist eine einzige Geometrie mit
// Farbe und Leuchtkraft je Eckpunkt, dadurch reicht ein Material für alles.
import {
  BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry,
  LatheGeometry, Matrix4, mergeGeometries, MeshStandardMaterial, OctahedronGeometry, Quaternion, SphereGeometry,
  TetrahedronGeometry, TorusGeometry, Vector2, Vector3,
} from '../vendor/three.js';

// --- Material ---

/** Gemeinsame Werte aller Materialien, je Insel anders. */
export const shared = {
  uTime: { value: 0 },
  uHeight: { value: 1 }, // Höhe des Bildes in Pixeln, für die Größe von Lichtpunkten
  uMist: { value: new Color('#16213f') }, // Farbe, in der die Inselunterseite verschwindet
  uRim: { value: new Color('#7f9cff') }, // Mondlicht an den Kanten
};

export function paintedMaterial({ rim = 0.35, sway = false, ...options } = {}) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05, flatShading: true, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uRimPower: { value: rim } });
    shader.vertexShader = `attribute float glow;\nvarying float vGlow;\nvarying vec3 vWorld;\nuniform float uTime;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = glow;
        vec4 paintedWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          paintedWorld = instanceMatrix * paintedWorld;
        #endif
        paintedWorld = modelMatrix * paintedWorld;
        vWorld = paintedWorld.xyz;
        ${sway ? 'transformed.x += sin(uTime * 1.3 + vWorld.x * 2.0 + vWorld.z) * 0.035 * max(0.0, position.y);' : ''}`);
    shader.fragmentShader = `varying float vGlow;\nvarying vec3 vWorld;\nuniform vec3 uMist;\nuniform vec3 uRim;\nuniform float uRimPower;\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow;
        float paintedRim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += uRim * paintedRim * uRimPower;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, smoothstep(-0.7, -4.2, vWorld.y) * 0.96);`);
  };
  material.customProgramCacheKey = () => `painted-${rim}-${sway}`;
  return material;
}

// --- Baukasten ---

const UP = new Vector3(0, 1, 0);

/** Färbt und platziert einen Körper. jitter verschiebt Ecken für handgemachte Formen. */
function part(geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, glow = 0, jitter = 0, shade = 0, seed = 1 } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  g.deleteAttribute('uv');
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
  g.rotateX(turn[0]);
  g.rotateY(turn[1]);
  g.rotateZ(turn[2]);
  g.translate(...at);
  g.computeVertexNormals();

  const base = new Color(color);
  const colors = new Float32Array(p.count * 3);
  const glows = new Float32Array(p.count).fill(glow);
  const c = new Color();
  for (let i = 0; i < p.count; i += 1) {
    // Jede Fläche bekommt einen leicht eigenen Ton
    const face = Math.floor(i / 3);
    const v = Math.sin((face + seed * 7) * 127.1) * 43758.5453;
    c.copy(base).multiplyScalar(1 + (v - Math.floor(v) - 0.5) * shade);
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('glow', new BufferAttribute(glows, 1));
  return g;
}
const join = (...parts) => mergeGeometries(parts.flat(Infinity));

const box = (w, h, d) => new BoxGeometry(w, h, d);
const cone = (r, h, n = 6) => new ConeGeometry(r, h, n);
const tube = (top, bottom, h, n = 8) => new CylinderGeometry(top, bottom, h, n);
const gem = (r) => new OctahedronGeometry(r);
const rock = (r) => new DodecahedronGeometry(r);
const ring = (r, t, n = 20) => new TorusGeometry(r, t, 6, n);
const around = (n, make) => Array.from({ length: n }, (_, i) => make((i / n) * Math.PI * 2, i));

/** Spitzer Kristall, der aus dem Boden wächst. */
function crystal(color, { at = [0, 0, 0], height = 0.4, width = 0.09, lean = 0, dir = 0, glow = 0.7 }) {
  const shaft = tube(width * 0.8, width, height * 0.7, 6);
  shaft.translate(0, height * 0.35, 0);
  const tip = cone(width * 0.8, height * 0.3, 6);
  tip.translate(0, height * 0.85, 0);
  const place = new Matrix4().compose(
    new Vector3(...at),
    new Quaternion().setFromAxisAngle(new Vector3(Math.cos(dir), 0, Math.sin(dir)), lean),
    new Vector3(1, 1, 1),
  );
  return [part(shaft, color, { glow: glow * 0.7, shade: 0.35 }), part(tip, color, { glow, shade: 0.35 })].map((g) => g.applyMatrix4(place));
}

// --- Landschaft ---

export const THEMES = {
  wald: {
    grass: '#3f7358', grass2: '#2f5f50', soil: '#5b4a4a', rock: '#4a4a63', path: '#a39a92', tree: '#2c6a58', tree2: '#3d8a68', trunk: '#54403a',
    crystal: '#58e0c8', mist: '#14234a', cloud: '#3b5a9a', sky: ['#040818', '#0e1b48', '#2a4688'], aurora: '#46f0b0', moon: '#cfdcff', ground: '#22304f', mote: '#c9ff7a', beacon: 19,
  },
  eis: {
    grass: '#8fb0d6', grass2: '#7497c6', soil: '#6d86ad', rock: '#4d638f', path: '#7d90b4', tree: '#7ec4ee', tree2: '#b4e6ff', trunk: '#6a7ea6',
    crystal: '#7ab8ff', mist: '#182c58', cloud: '#6b8fce', sky: ['#040a20', '#13306a', '#4a7cc0'], aurora: '#7c8cff', moon: '#e4f0ff', ground: '#33456f', mote: '#ffffff', beacon: 11,
  },
  glut: {
    grass: '#5a4350', grass2: '#4a3646', soil: '#3f2c36', rock: '#33263a', path: '#8f7a78', tree: '#3a2a38', tree2: '#ff6a2a', trunk: '#2c2030',
    crystal: '#ff8a4a', mist: '#3a1526', cloud: '#c2482e', sky: ['#0a0512', '#2e0f28', '#80302c'], aurora: '#ff5a4a', moon: '#ffd2b0', ground: '#4a2534', mote: '#ff8a3a', beacon: 17,
  },
};

/** Oberseite eines Feldes. Die Farbe kommt je Feld über die Instanz. */
export const tileTop = () => join(
  part(box(1.0, 0.3, 1.0), '#ffffff', { at: [0, -0.15, 0], jitter: 0.05, shade: 0.12 }),
);
export const tileRock = () => join(
  part(new CylinderGeometry(0.74, 0.1, 1, 7, 3), '#ffffff', { at: [0, -0.5, 0], jitter: 0.24, shade: 0.35 }),
);
export const pathStones = () => join(
  part(box(0.98, 0.2, 0.98), '#8d8590', { at: [0, -0.18, 0] }),
  [[-0.26, -0.27, 0.42, 0.4], [0.22, -0.29, 0.44, 0.34], [-0.24, 0.18, 0.4, 0.46], [0.24, 0.16, 0.42, 0.5]].map(([x, z, w, d], i) => (
    part(box(w, 0.12, d), '#ffffff', { at: [x, -0.06 - (i % 2) * 0.015, z], turn: [0, (i - 1.5) * 0.05, 0], jitter: 0.05, shade: 0.25, seed: i })
  )),
);
export const hill = (t) => join(
  part(tube(0.4, 0.52, 0.34, 7), t.rock, { at: [0, 0.14, 0], jitter: 0.08, shade: 0.4 }),
  part(tube(0.36, 0.42, 0.08, 7), t.grass2, { at: [0, 0.34, 0], jitter: 0.03, shade: 0.2 }),
);
export const HILL_HEIGHT = 0.37;
export const vein = (t) => join(
  crystal(t.crystal, { at: [-0.36, 0, -0.34], height: 0.42, lean: 0.35, dir: 2.2, glow: 1.5 }),
  crystal(t.crystal, { at: [-0.4, 0, -0.18], height: 0.24, width: 0.06, lean: 0.5, dir: 1.6, glow: 1.5 }),
  crystal(t.crystal, { at: [0.38, 0, 0.34], height: 0.3, width: 0.08, lean: 0.4, dir: -1, glow: 1.5 }),
  crystal(t.crystal, { at: [0.38, 0, -0.36], height: 0.2, width: 0.06, lean: 0.4, dir: 0.4, glow: 1.5 }),
  crystal(t.crystal, { at: [-0.36, 0, 0.36], height: 0.17, width: 0.05, lean: 0.4, dir: 3.8, glow: 1.5 }),
);

/** Kleine Büschel: Gras, Eisnadeln oder verkohlte Halme mit Glut. */
export function tuft(id) {
  const blade = (x, z, h, lean, dir, glow = 0) => part(cone(0.022, h, 3), '#ffffff', { at: [x, h / 2, z], turn: [Math.cos(dir) * lean, 0, Math.sin(dir) * lean], glow });
  if (id === 'eis') return join(blade(0, 0, 0.12, 0.1, 0, 0.1), blade(0.04, 0.02, 0.08, 0.4, 2, 0.1), blade(-0.03, 0.03, 0.07, 0.4, 4, 0.1));
  return join(blade(0, 0, 0.16, 0.1, 0), blade(0.04, 0.02, 0.12, 0.35, 1), blade(-0.04, 0.01, 0.13, 0.35, 3), blade(0.01, -0.04, 0.1, 0.4, 5));
}

export function trees(id) {
  const t = THEMES[id];
  if (id === 'wald') {
    const fir = (size, colorA, colorB, x = 0, z = 0) => [
      part(tube(0.05, 0.08, 0.3, 6), t.trunk, { at: [x, 0.15 * size, z], scale: size }),
      ...[0, 1, 2].map((i) => part(cone(0.36 - i * 0.09, 0.44, 7), i === 2 ? colorB : colorA, { at: [x, (0.42 + i * 0.25) * size, z], scale: size, jitter: 0.06, shade: 0.35, seed: i + 1 })),
    ];
    const shroom = (x, z, s) => [
      part(tube(0.025, 0.035, 0.12, 5), '#d9e6d8', { at: [x, 0.06 * s, z], scale: s }),
      part(new SphereGeometry(0.08, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#5ff2d0', { at: [x, 0.1 * s, z], scale: s, glow: 1.6 }),
    ];
    return [
      join(fir(1.1, t.tree, t.tree2), shroom(0.36, 0.3, 1)),
      join(fir(0.85, t.tree, t.tree2, -0.18, -0.12), fir(0.62, t.tree2, t.tree2, 0.24, 0.2), shroom(-0.26, 0.34, 1.1)),
      join(part(rock(0.27), t.rock, { at: [-0.05, 0.14, 0], jitter: 0.12, shade: 0.4 }), part(rock(0.15), t.rock, { at: [0.26, 0.08, 0.2], jitter: 0.06, shade: 0.4 }), shroom(0.2, -0.26, 1.4), shroom(0.32, -0.12, 0.9)),
    ];
  }
  if (id === 'eis') {
    const spikes = (list) => join(list.map(([x, z, h, w, lean, dir]) => crystal(t.tree2, { at: [x, -0.02, z], height: h, width: w, lean, dir, glow: 0.22 })));
    return [
      spikes([[0, 0, 0.95, 0.17, 0.08, 1], [0.2, 0.12, 0.6, 0.12, 0.35, 5], [-0.18, 0.12, 0.5, 0.11, 0.4, 3.4], [0, -0.22, 0.44, 0.1, 0.4, 0]]),
      spikes([[-0.1, 0, 0.62, 0.15, 0.2, 2.4], [0.2, 0.05, 0.42, 0.12, 0.4, 5.2], [0, 0.28, 0.24, 0.08, 0.3, 4]]),
      join(part(rock(0.3), '#e8f3ff', { at: [0, 0.1, 0], scale: [1.1, 0.7, 1], jitter: 0.1, shade: 0.15 }), part(rock(0.17), '#cfe2f6', { at: [0.28, 0.07, 0.2], jitter: 0.06, shade: 0.15 })),
    ];
  }
  const spire = (h, x, z, lean, s) => [
    part(cone(0.22, h, 6), t.tree, { at: [x, h / 2 - 0.03, z], turn: [lean, s, 0], jitter: 0.09, shade: 0.5, seed: s }),
    part(cone(0.1, h * 0.5, 5), t.tree2, { at: [x + 0.09, h * 0.22, z + 0.09], turn: [lean, s, 0.1], glow: 1.4, seed: s }),
  ];
  return [
    join(spire(0.95, 0, 0, 0.1, 1), spire(0.5, 0.24, -0.16, -0.2, 2)),
    join(spire(0.6, -0.14, 0.1, -0.12, 3), spire(0.4, 0.2, 0.12, 0.2, 4)),
    join(part(rock(0.3), t.tree, { at: [0, 0.14, 0], jitter: 0.12, shade: 0.5 }), part(rock(0.19), t.tree2, { at: [0.02, 0.1, 0.17], jitter: 0.06, glow: 1.2 }), part(rock(0.13), t.tree, { at: [-0.28, 0.07, 0.22], jitter: 0.05, shade: 0.5 })),
  ];
}

export const beacon = () => join(
  part(tube(0.62, 0.72, 0.14, 8), '#7d7a92', { at: [0, 0.05, 0], jitter: 0.03, shade: 0.25 }),
  part(tube(0.46, 0.54, 0.16, 8), '#8f8ba4', { at: [0, 0.19, 0], jitter: 0.03, shade: 0.25 }),
  part(tube(0.2, 0.34, 0.95, 8), '#a19cb4', { at: [0, 0.72, 0], jitter: 0.03, shade: 0.3 }),
  part(ring(0.27, 0.035, 16), '#ffc062', { at: [0, 0.62, 0], turn: [Math.PI / 2, 0, 0], glow: 1.4 }),
  part(ring(0.225, 0.03, 16), '#ffc062', { at: [0, 0.95, 0], turn: [Math.PI / 2, 0, 0], glow: 1.4 }),
  part(new LatheGeometry([[0.12, 0], [0.3, 0.08], [0.42, 0.26], [0.36, 0.25], [0.2, 0.12], [0, 0.1]].map(([x, y]) => new Vector2(x, y)), 10), '#c08a4a', { at: [0, 1.18, 0], shade: 0.3 }),
  around(5, (a) => part(cone(0.05, 0.3, 4), '#c08a4a', { at: [Math.cos(a) * 0.39, 1.52, Math.sin(a) * 0.39], turn: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], shade: 0.3 })),
  around(4, (a) => part(gem(0.08), '#ffd27a', { at: [Math.cos(a + 0.78) * 0.6, 0.24, Math.sin(a + 0.78) * 0.6], scale: [1, 1.6, 1], glow: 1.5 })),
);

export const portal = () => join(
  around(9, (a, i) => part(rock(0.15), '#2c2440', { at: [Math.cos(a) * 0.52, 0.6 + Math.sin(a) * 0.58, 0], jitter: 0.09, shade: 0.5, seed: i })),
  around(6, (a, i) => part(cone(0.05, 0.3, 4), '#b26bff', { at: [Math.cos(a + 0.3) * 0.6, 0.6 + Math.sin(a + 0.3) * 0.66, 0], turn: [0, 0, a + 0.3 - Math.PI / 2], glow: 1.5, seed: i })),
);

// --- Türme: base steht fest, head bewegt sich ---

const STONE = '#8b88a0';
const STONE2 = '#6f6c86';
const GOLD = '#d9a24e';
const foot = (level, accent) => [
  part(tube(0.36, 0.42, 0.12, 8), STONE2, { at: [0, 0.06, 0], jitter: 0.025, shade: 0.3 }),
  part(tube(0.3, 0.34, 0.08, 8), STONE, { at: [0, 0.15, 0], jitter: 0.02, shade: 0.25 }),
  // Je Stufe ein leuchtender Edelstein mehr am Sockel
  Array.from({ length: level }, (_, i) => {
    const a = Math.PI / 2 + (i - (level - 1) / 2) * 0.62;
    return part(gem(0.055), accent, { at: [Math.cos(a) * 0.37, 0.16, Math.sin(a) * 0.37], glow: 2 });
  }).flat(),
].flat();

export const TOWER_COLOR = { funke: '#ffd65e', flamme: '#ff7a34', frost: '#7fd8ff', linse: '#fff0b8', donner: '#9d8bff', moerser: '#c9d6ff' };

const TOWER_MODELS = {
  funke: (l) => {
    const h = 0.5 + l * 0.1;
    return {
      base: join(
        foot(l, TOWER_COLOR.funke),
        part(tube(0.11, 0.18, h, 6), STONE, { at: [0, 0.19 + h / 2, 0], jitter: 0.02, shade: 0.3 }),
        part(tube(0.2, 0.12, 0.09, 6), GOLD, { at: [0, 0.21 + h, 0], shade: 0.3 }),
        around(4, (a) => part(cone(0.035, 0.2, 4), GOLD, { at: [Math.cos(a) * 0.17, 0.34 + h, Math.sin(a) * 0.17], turn: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] })),
      ),
      head: join(
        part(gem(0.12 + l * 0.02), TOWER_COLOR.funke, { scale: [1, 1.35, 1], glow: 1.9 }),
        l > 1 ? around(l + 1, (a) => part(gem(0.035), TOWER_COLOR.funke, { at: [Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27], glow: 1.9 })) : [],
      ),
      headAt: 0.46 + h,
      muzzle: 0.46 + h,
      spin: 1.6,
    };
  },
  flamme: (l) => {
    const r = 0.27 + l * 0.03;
    return {
      base: join(
        foot(l, TOWER_COLOR.flamme),
        part(tube(0.1, 0.17, 0.28, 6), '#4c3b46', { at: [0, 0.32, 0], shade: 0.4 }),
        part(new LatheGeometry([[0.08, 0], [r * 0.8, 0.06], [r, 0.2], [r * 0.86, 0.19], [r * 0.5, 0.1], [0, 0.09]].map(([x, y]) => new Vector2(x, y)), 9), '#5d4650', { at: [0, 0.44, 0], shade: 0.35 }),
        part(ring(r, 0.026, 18), GOLD, { at: [0, 0.64, 0], turn: [Math.PI / 2, 0, 0] }),
        around(3 + l, (a) => part(cone(0.04, 0.2, 4), '#3a2c36', { at: [Math.cos(a) * r * 1.05, 0.68, Math.sin(a) * r * 1.05], turn: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] })),
        part(rock(r * 0.55), '#ff7a26', { at: [0, 0.54, 0], scale: [1, 0.5, 1], jitter: 0.05, glow: 1.6, shade: 0.7 }),
      ),
      headAt: 0.6,
      muzzle: 0.62,
    };
  },
  frost: (l) => ({
    base: join(
      foot(l, TOWER_COLOR.frost),
      crystal('#9fe4ff', { at: [0, 0.15, 0], height: 0.72 + l * 0.12, width: 0.13, glow: 0.55 }),
      around(3 + l, (a, i) => crystal('#6cc4f5', { at: [Math.cos(a) * 0.15, 0.15, Math.sin(a) * 0.15], height: 0.34 + (i % 2) * 0.12, width: 0.075, lean: 0.45, dir: a - Math.PI / 2, glow: 0.45 })),
    ),
    head: join(around(3 + l, (a, i) => part(gem(0.05), '#c4f1ff', { at: [Math.cos(a) * 0.38, (i % 2) * 0.12, Math.sin(a) * 0.38], scale: [0.8, 1.6, 0.8], glow: 1.1 }))),
    headAt: 0.62,
    muzzle: 0.8,
    spin: 0.7,
  }),
  linse: (l) => {
    const h = 0.42 + l * 0.08;
    return {
      base: join(
        foot(l, TOWER_COLOR.linse),
        part(tube(0.12, 0.2, h, 8), STONE, { at: [0, 0.19 + h / 2, 0], jitter: 0.02, shade: 0.3 }),
        part(tube(0.17, 0.13, 0.07, 8), GOLD, { at: [0, 0.2 + h, 0], shade: 0.3 }),
      ),
      head: join(
        part(ring(0.24, 0.035, 22), GOLD, { at: [0, 0.22, 0], shade: 0.3 }),
        part(new SphereGeometry(0.19, 12, 8), '#fff3c4', { at: [0, 0.22, 0], scale: [1, 1, 0.3], glow: 1.25 }),
        l > 1 ? around(l * 3, (a) => part(cone(0.03, 0.12, 4), '#ffd98a', { at: [Math.cos(a) * 0.32, 0.22 + Math.sin(a) * 0.32, 0], turn: [0, 0, a - Math.PI / 2], glow: 0.7 })) : [],
        part(box(0.05, 0.12, 0.05), GOLD, { at: [0, -0.02, 0] }),
      ),
      headAt: 0.26 + h,
      muzzle: 0.48 + h,
      aim: true,
    };
  },
  donner: (l) => {
    const h = 0.46 + l * 0.09;
    return {
      base: join(
        foot(l, TOWER_COLOR.donner),
        part(tube(0.07, 0.12, h, 7), '#4b4766', { at: [0, 0.19 + h / 2, 0], shade: 0.3 }),
        Array.from({ length: 2 + l }, (_, i) => part(ring(0.21 - i * 0.022, 0.034, 16), '#c77b4c', { at: [0, 0.3 + i * (h / (2.6 + l)), 0], turn: [Math.PI / 2, 0, 0], shade: 0.35 })),
      ),
      head: join(
        part(new IcosahedronGeometry(0.13 + l * 0.015, 1), '#b9a8ff', { glow: 1.6 }),
        around(3, (a) => part(cone(0.03, 0.16, 4), '#c77b4c', { at: [Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18], turn: [0, -a, -Math.PI / 2] })),
      ),
      headAt: 0.3 + h,
      muzzle: 0.3 + h,
      spin: 2.4,
    };
  },
  moerser: (l) => ({
    base: join(
      foot(l, TOWER_COLOR.moerser),
      part(tube(0.24, 0.29, 0.14, 8), '#5a5f80', { at: [0, 0.26, 0], shade: 0.3 }),
    ),
    head: join(
      part(new SphereGeometry(0.2, 9, 6), '#6a7098', { shade: 0.35 }),
      part(tube(0.15 + l * 0.012, 0.18, 0.46, 9), '#7d84ad', { at: [0, 0.2, 0.17], turn: [0.7, 0, 0], shade: 0.3 }),
      part(ring(0.155 + l * 0.012, 0.036, 16), GOLD, { at: [0, 0.38, 0.32], turn: [0.7 - Math.PI / 2, 0, 0] }),
      part(tube(0.12, 0.12, 0.02, 9), '#dfe8ff', { at: [0, 0.37, 0.31], turn: [0.7, 0, 0], glow: 1.8 }),
      l > 1 ? part(ring(0.19, 0.028, 16), GOLD, { at: [0, 0.14, 0.12], turn: [0.7 - Math.PI / 2, 0, 0] }) : [],
      l > 2 ? around(2, (a) => part(gem(0.07), '#dfe8ff', { at: [Math.cos(a) * 0.23, 0.02, 0], glow: 1.8 })) : [],
    ),
    headAt: 0.42,
    muzzle: 0.75,
    aim: true,
  }),
};
const towerCache = new Map();
export function towerModel(kind, level) {
  const key = kind + level;
  if (!towerCache.has(key)) towerCache.set(key, TOWER_MODELS[kind](level));
  return towerCache.get(key);
}

// --- Schatten: blicken nach +z ---

const DARK = '#241a3d';
const DARK2 = '#35265a';
const eyes = (x, y, z, r, color = '#ff5a86') => [-1, 1].map((side) => part(new SphereGeometry(r, 6, 5), color, { at: [side * x, y, z], scale: [1, 1.25, 0.7], glow: 3.2 }));

export const ENEMY_MODELS = {
  schatten: () => join(
    part(new IcosahedronGeometry(0.21, 1), DARK, { at: [0, 0.27, 0], scale: [1, 1.15, 1], jitter: 0.05, shade: 0.5 }),
    around(5, (a) => part(cone(0.075, 0.24, 5), DARK, { at: [Math.cos(a) * 0.13, 0.09, Math.sin(a) * 0.13], turn: [Math.PI, 0, 0], shade: 0.4 })),
    [-1, 1].map((s) => part(cone(0.05, 0.2, 4), DARK2, { at: [s * 0.12, 0.53, 0], turn: [0, 0, -s * 0.35] })),
    eyes(0.08, 0.31, 0.18, 0.036),
  ),
  huscher: () => join(
    part(new IcosahedronGeometry(0.15, 1), DARK, { at: [0, 0.2, 0], scale: [0.85, 0.85, 1.7], jitter: 0.04, shade: 0.5 }),
    part(cone(0.1, 0.36, 5), DARK2, { at: [0, 0.24, -0.34], turn: [-1.8, 0, 0], shade: 0.4 }),
    [-1, 1].map((s) => part(cone(0.045, 0.28, 4), DARK2, { at: [s * 0.08, 0.36, 0.02], turn: [-0.9, 0, -s * 0.2] })),
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => part(cone(0.04, 0.2, 4), DARK, { at: [x * 0.1, 0.08, z * 0.14], turn: [Math.PI, 0, 0] })),
    eyes(0.06, 0.24, 0.22, 0.03, '#ffb03a'),
  ),
  schwarm: () => join(
    part(new IcosahedronGeometry(0.085, 0), DARK, { at: [0, 0.5, 0], shade: 0.4 }),
    [-1, 1].map((s) => part(new TetrahedronGeometry(0.17), DARK2, { at: [s * 0.15, 0.52, -0.03], scale: [1.1, 0.22, 0.8], turn: [0, s * 0.5, s * 0.35], shade: 0.4 })),
    eyes(0.035, 0.52, 0.07, 0.02, '#ff6ad0'),
  ),
  brocken: () => join(
    part(rock(0.3), '#3a3350', { at: [0, 0.36, 0], scale: [1.05, 0.95, 0.9], jitter: 0.1, shade: 0.5 }),
    [-1, 1].map((s) => part(rock(0.14), '#4a4266', { at: [s * 0.32, 0.42, 0.02], jitter: 0.06, shade: 0.5, seed: s + 2 })),
    [-1, 1].map((s) => part(rock(0.11), '#4a4266', { at: [s * 0.15, 0.09, 0.02], jitter: 0.04, shade: 0.5, seed: s + 5 })),
    [[-0.1, 0.55, 0.16], [0.14, 0.3, 0.22]].map(([x, y, z]) => part(gem(0.055), '#ff4f6e', { at: [x, y, z], glow: 1.6 })),
    eyes(0.09, 0.43, 0.25, 0.034),
  ),
  geist: () => join(
    part(new LatheGeometry([[0, 0.72], [0.12, 0.66], [0.18, 0.5], [0.17, 0.3], [0.24, 0.1], [0.16, 0.16], [0, 0.18]].map(([x, y]) => new Vector2(x, y)), 9), '#5a7fb0', { at: [0, 0.06, 0], glow: 0.3, jitter: 0.05, shade: 0.4 }),
    [-1, 1].map((s) => part(cone(0.05, 0.26, 5), '#5a7fb0', { at: [s * 0.22, 0.44, 0.08], turn: [1.2, 0, s * 0.5], glow: 0.3 })),
    eyes(0.07, 0.6, 0.14, 0.034, '#aef6ff'),
  ),
  boss: () => join(
    part(new IcosahedronGeometry(0.42, 1), '#1f1436', { at: [0, 0.68, 0], scale: [1, 1.1, 0.9], jitter: 0.11, shade: 0.6 }),
    part(new IcosahedronGeometry(0.24, 1), '#2c1d4c', { at: [0, 1.14, 0.14], jitter: 0.06, shade: 0.5 }),
    [-1, 1].map((s) => [
      part(cone(0.075, 0.42, 5), '#6c4a9c', { at: [s * 0.22, 1.42, 0.06], turn: [-0.25, 0, -s * 0.55], shade: 0.4 }),
      part(cone(0.05, 0.28, 5), '#8e66c8', { at: [s * 0.38, 1.6, 0.0], turn: [-0.2, 0, s * 0.35], shade: 0.4 }),
      part(rock(0.19), '#2c1d4c', { at: [s * 0.46, 0.76, 0.05], jitter: 0.08, shade: 0.5, seed: s + 3 }),
      part(cone(0.1, 0.5, 5), '#1f1436', { at: [s * 0.52, 0.42, 0.14], turn: [Math.PI, 0, s * 0.15], shade: 0.5 }),
    ]),
    around(7, (a) => part(cone(0.13, 0.5, 5), '#1f1436', { at: [Math.cos(a) * 0.26, 0.24, Math.sin(a) * 0.24], turn: [Math.PI, 0, 0], shade: 0.5 })),
    around(5, (a, i) => part(cone(0.06, 0.24, 4), '#c63bff', { at: [(i - 2) * 0.13, 0.98 + (i % 2) * 0.06, -0.34], turn: [-0.9, 0, 0], glow: 1.3 })),
    part(gem(0.12), '#ff3d7a', { at: [0, 0.74, 0.36], scale: [1, 1.4, 0.7], glow: 2.6 }),
    eyes(0.1, 1.17, 0.35, 0.045, '#ff3d5e'),
  ),
};
export const orb = (color) => part(new IcosahedronGeometry(1, 1), color, { glow: 2.4 });
export const rubble = () => part(rock(0.5), '#ffffff', { jitter: 0.35, shade: 0.5 });
export { UP };

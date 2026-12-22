// Baut alle 3D-Modelle aus einfachen Körpern. Farbe, Leuchtkraft und Gelenke stecken in den
// Eckpunkten, dadurch reicht ein Material für alles und die Grafikkarte bewegt die Horde.
import {
  BoxGeometry, BufferAttribute, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry,
  mergeGeometries, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3,
} from '../../licht/vendor/three.js';

export const UP = new Vector3(0, 1, 0);

/** Gemeinsame Werte aller Materialien, je nach Tageszeit anders. */
export const shared = {
  uTime: { value: 0 },
  uHeight: { value: 1 }, // Höhe des Bildes in Pixeln, für die Größe von Lichtpunkten
  uMist: { value: new Color('#2a2436') }, // Dunst, in dem die Ferne verschwindet
  uRim: { value: new Color('#7f8fc0') }, // Gegenlicht an den Kanten
  uSpots: { value: new Float32Array(12) }, // drei Lichtkegel am Boden, je x, z, Radius, Stärke
  uSpotColor: { value: new Color('#fff1c9') },
  uWet: { value: 0 },
  uFar: { value: new Float32Array([0, -1, 3.5, 46]) }, // Blickrichtung in die Tiefe (x, z) und wo der Dunst beginnt und endet
};

/** limbs: bewegt Arme und Beine je Instanz, ground: Straße mit Rissen, Markierung und Pfützen */
export function paintedMaterial({ rim = 0.3, limbs = false, ground = false, warm = 0, ...options } = {}) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05, flatShading: true, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uRimPower: { value: rim } });
    shader.vertexShader = `attribute float glow;\nvarying float vGlow;\nvarying vec3 vWorld;\nvarying vec4 vAnim;
      ${limbs ? 'attribute vec4 joint;\nattribute vec4 anim;' : ''}\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = glow; vAnim = vec4(0.0);
        ${limbs ? `vAnim = anim;
          // joint: Höhe und Tiefe des Gelenks, Ausschlag, Takt. anim: Schritt, Angriff, Treffer, Brand
          float swing = sin(anim.x + joint.w) * joint.z;
          if (joint.w > 7.0) swing = sin(anim.x * 0.5 + joint.w) * joint.z * 0.4 + anim.y * (sin(uTimeV * 9.0 + anim.x + joint.w) * 0.7 - 0.15);
          float cs = cos(swing), sn = sin(swing); vec2 rel = transformed.yz - joint.xy;
          transformed.yz = joint.xy + vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs);
          float bend = sin(anim.x * 0.5) * 0.07; transformed.x += bend * transformed.y; transformed.z += anim.y * 0.16 * transformed.y;` : ''}
        vec4 paintedWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          paintedWorld = instanceMatrix * paintedWorld;
        #endif
        vWorld = (modelMatrix * paintedWorld).xyz;`);
    if (limbs) {
      shader.uniforms.uTimeV = shared.uTime;
      shader.vertexShader = `uniform float uTimeV;\n${shader.vertexShader}`;
    }
    const noise = `float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`;
    shader.fragmentShader = `varying float vGlow;\nvarying vec3 vWorld;\nvarying vec4 vAnim;\nuniform vec3 uMist, uRim, uSpotColor;\nuniform float uRimPower, uWet;\nuniform vec4 uFar;\nuniform vec4 uSpots[3];
      ${ground ? noise : ''}\n${shader.fragmentShader}`;
    if (ground) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 gp = vWorld.xz; float road = smoothstep(3.25, 3.05, abs(gp.y + 0.1));
          float rough = n2(gp * 1.3) * 0.5 + n2(gp * 4.1) * 0.3 + n2(gp * 13.0) * 0.2;
          vec3 asphalt = vec3(0.105, 0.108, 0.12) * (0.7 + rough * 0.7);
          float crack = smoothstep(0.045, 0.0, abs(n2(gp * 0.9 + 9.0) - 0.5)) * smoothstep(0.35, 0.6, n2(gp * 0.5));
          asphalt *= 1.0 - crack * 0.75;
          float line = smoothstep(0.09, 0.07, abs(gp.y)) * step(0.45, fract(gp.x * 0.36)) + smoothstep(0.06, 0.045, abs(abs(gp.y + 0.1) - 2.85));
          asphalt = mix(asphalt, vec3(0.42, 0.39, 0.3), line * smoothstep(0.35, 0.6, rough) * 0.8);
          vec3 dirt = mix(vec3(0.1, 0.085, 0.07), vec3(0.16, 0.14, 0.11), rough) * (0.8 + 0.4 * n2(gp * 8.0));
          diffuseColor.rgb = mix(dirt, asphalt, road);
          float puddle = smoothstep(0.62, 0.7, n2(gp * vec2(0.55, 1.1) + 4.0)) * road * uWet;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - uWet * 0.25, 0.08, puddle);\ndiffuseColor.rgb *= 1.0 - puddle * 0.6;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow;
        float spotLight = 0.0;
        for (int i = 0; i < 3; i++) { vec4 s = uSpots[i]; spotLight += s.w * smoothstep(1.0, 0.15, length((vWorld.xz - s.xy) * vec2(1.0, 0.75)) / max(0.01, s.z)); }
        spotLight *= smoothstep(4.5, 0.0, vWorld.y);
        totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * uSpotColor * min(spotLight, 1.7) * ${ground ? '1.0' : '0.42'};
        ${warm ? `totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * ${warm.toFixed(2)};` : ''}
        ${ground ? 'totalEmissiveRadiance += uMist * puddle * 0.9;' : `float paintedRim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);
        totalEmissiveRadiance += uRim * paintedRim * uRimPower;`}
        ${limbs ? 'totalEmissiveRadiance += vec3(1.0, 0.85, 0.7) * vAnim.z + vec3(1.0, 0.25, 0.03) * vAnim.w;' : ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, smoothstep(uFar.z, uFar.w, dot(vWorld.xz, uFar.xy)) * 0.94);`);
  };
  material.customProgramCacheKey = () => `horde-${rim}-${limbs}-${ground}-${warm}`;
  return material;
}

// --- Baukasten ---

/** Färbt und platziert einen Körper. joint: [Höhe, Tiefe, Ausschlag, Takt] für bewegliche Teile. */
function part(geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, glow = 0, jitter = 0, shade = 0.15, seed = 1, joint = null } = {}) {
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
  const c = new Color();
  const colors = new Float32Array(p.count * 3);
  const joints = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i += 1) {
    const v = Math.sin((Math.floor(i / 3) + seed * 7) * 127.1) * 43758.5453;
    c.copy(base).multiplyScalar(1 + (v - Math.floor(v) - 0.5) * shade).toArray(colors, i * 3);
    if (joint) joints.set(joint, i * 4);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('glow', new BufferAttribute(new Float32Array(p.count).fill(glow), 1));
  g.setAttribute('joint', new BufferAttribute(joints, 4));
  return g;
}
const join = (...parts) => mergeGeometries(parts.flat(Infinity));
const box = (w, h, d) => new BoxGeometry(w, h, d);
const tube = (top, bottom, h, n = 8) => new CylinderGeometry(top, bottom, h, n);
const cone = (r, h, n = 6) => new ConeGeometry(r, h, n);
const ball = (r, n = 7) => new SphereGeometry(r, n, Math.max(4, n - 2));
const rock = (r) => new DodecahedronGeometry(r);
const pill = (r, h) => new CapsuleGeometry(r, h, 2, 6);
const list = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// --- Zombies: blicken nach +z, etwa eine Einheit groß ---

const LEG = 0.62;
const ARM = 0.16;
function zombie({ skin = '#7f9a6a', shirt = '#4d5a66', trousers = '#33363f', eyes = '#d8ff4a', hair = '#2a2622', bulk = 1, reach = 1.35, hunch = 0.12, extra = [] }) {
  const leg = (side) => part(box(0.13 * bulk, 0.44, 0.14), trousers, { at: [side * 0.085 * bulk, 0.22, 0], jitter: 0.03, joint: [0.44, 0, LEG, side > 0 ? 0 : Math.PI] });
  const foot = (side) => part(box(0.12 * bulk, 0.07, 0.2), '#1f1d1f', { at: [side * 0.085 * bulk, 0.035, 0.04], joint: [0.44, 0, LEG, side > 0 ? 0 : Math.PI] });
  const arm = (side) => {
    const joint = [0.76, 0.03, ARM * 2, side > 0 ? 8 : 9.3];
    return [
      part(box(0.085, 0.085, 0.24), shirt, { at: [side * 0.2 * bulk, 0.76, 0.14], turn: [-(reach - 1.35), 0, 0], jitter: 0.02, joint }),
      part(box(0.07, 0.07, 0.24), skin, { at: [side * 0.19 * bulk, 0.75 + (reach - 1.35) * 0.3, 0.35], jitter: 0.02, joint }),
      part(box(0.1, 0.05, 0.1), skin, { at: [side * 0.185 * bulk, 0.75 + (reach - 1.35) * 0.4, 0.5], jitter: 0.03, joint }),
    ];
  };
  return join(
    leg(-1), leg(1), foot(-1), foot(1), arm(-1), arm(1),
    part(box(0.32 * bulk, 0.42, 0.2 * bulk), shirt, { at: [0, 0.63, hunch * 0.5], turn: [hunch, 0, 0], jitter: 0.05, shade: 0.3 }),
    part(box(0.1, 0.1, 0.06), '#5b2f33', { at: [0.05 * bulk, 0.66, 0.1 * bulk + hunch * 0.6], jitter: 0.03 }),
    part(box(0.2, 0.22, 0.2), skin, { at: [0, 0.94, 0.05 + hunch], turn: [0.1, 0.12, 0.12], jitter: 0.04, shade: 0.25 }),
    part(box(0.21, 0.08, 0.2), hair, { at: [0, 1.05, 0.02 + hunch], turn: [0.1, 0.12, 0.12], jitter: 0.05 }),
    part(box(0.12, 0.05, 0.05), '#3a1c20', { at: [0.01, 0.87, 0.15 + hunch], jitter: 0.02 }),
    [-1, 1].map((s) => part(ball(0.03, 5), eyes, { at: [s * 0.055, 0.96, 0.155 + hunch], glow: 2.6 })),
    extra,
  );
}

export const ZOMBIE_MODELS = {
  schlurfer: [
    () => zombie({}),
    () => zombie({ shirt: '#8a4a3a', trousers: '#2f3a4e', skin: '#8fa574', hair: '#6b5a35', reach: 1.15 }),
    () => zombie({ shirt: '#c98a2e', trousers: '#3a3d45', skin: '#758f72', extra: [part(box(0.24, 0.06, 0.26), '#e0a52e', { at: [0, 1.09, 0.13] }), part(ball(0.13), '#e0a52e', { at: [0, 1.06, 0.12], scale: [1, 0.75, 1] })] }),
  ],
  laeufer: [
    () => zombie({ shirt: '#7a2f3f', trousers: '#5a2a35', skin: '#93a06e', eyes: '#ffb13a', hunch: 0.26, bulk: 0.86, reach: 0.9 }),
    () => zombie({ shirt: '#3f6f7a', trousers: '#27434b', skin: '#8a9c70', eyes: '#ffb13a', hunch: 0.26, bulk: 0.86, reach: 0.9 }),
  ],
  kriecher: [() => join(
    part(box(0.3, 0.17, 0.42), '#5a5348', { at: [0, 0.15, -0.05], jitter: 0.05, shade: 0.3 }),
    part(box(0.2, 0.18, 0.2), '#88a070', { at: [0, 0.27, 0.25], jitter: 0.04 }),
    [-1, 1].map((s) => part(ball(0.03, 5), '#d8ff4a', { at: [s * 0.055, 0.3, 0.35], glow: 2.6 })),
    [-1, 1].map((s) => part(box(0.075, 0.07, 0.34), '#88a070', { at: [s * 0.19, 0.12, 0.25], jitter: 0.03, joint: [0.16, 0.05, 0.5, s > 0 ? 0 : Math.PI] })),
    part(box(0.2, 0.09, 0.3), '#3a2a2c', { at: [0, 0.08, -0.36], jitter: 0.08 }),
  )],
  speier: [() => zombie({
    shirt: '#59663a', trousers: '#3a3f2c', skin: '#9fc04c', eyes: '#f2ff6a', bulk: 1.05, reach: 0.5,
    extra: [part(ball(0.19), '#a8e03c', { at: [0, 0.6, 0.17], jitter: 0.04, glow: 0.7 }), part(ball(0.09), '#c6ff52', { at: [0, 0.84, 0.23], glow: 1.1 })],
  })],
  panzer: [() => zombie({
    shirt: '#2f3f4e', trousers: '#26303a', skin: '#7c8f70', bulk: 1.18, reach: 1.2, eyes: '#ff6a4a',
    extra: [
      part(box(0.42, 0.36, 0.09), '#51687c', { at: [0, 0.66, 0.17], jitter: 0.02 }),
      part(ball(0.165, 8), '#3d5163', { at: [0, 1.0, 0.13], scale: [1, 0.95, 1] }),
      part(box(0.24, 0.1, 0.04), '#9fc4d8', { at: [0, 0.98, 0.28], glow: 0.15 }),
      [-1, 1].map((s) => part(box(0.14, 0.14, 0.2), '#51687c', { at: [s * 0.25, 0.82, 0.04], jitter: 0.03 })),
    ],
  })],
  brocken: [() => join(
    part(ball(0.44, 9), '#8a9a72', { at: [0, 0.82, 0.04], scale: [1.05, 1.05, 0.95], jitter: 0.09, shade: 0.3 }),
    part(box(0.8, 0.3, 0.7), '#5d6b7a', { at: [0, 0.6, 0.02], jitter: 0.12, shade: 0.3 }),
    part(ball(0.18), '#8a9a72', { at: [0, 1.32, 0.18], jitter: 0.04 }),
    [-1, 1].map((s) => [
      part(ball(0.035, 5), '#d8ff4a', { at: [s * 0.07, 1.36, 0.34], glow: 2.6 }),
      part(pill(0.13, 0.36), '#8a9a72', { at: [s * 0.52, 0.86, 0.28], turn: [1.2, 0, 0], jitter: 0.04, joint: [1.0, 0.05, 0.3, s > 0 ? 8 : 9.3] }),
      part(tube(0.17, 0.15, 0.44, 7), '#39414c', { at: [s * 0.2, 0.22, 0], jitter: 0.04, joint: [0.46, 0, 0.45, s > 0 ? 0 : Math.PI] }),
    ]),
    [[0.2, 1.0, 0.4], [-0.24, 0.75, 0.43], [0.05, 0.62, 0.47]].map(([x, y, z]) => part(ball(0.07, 5), '#b2553f', { at: [x, y, z], glow: 0.3 })),
  )],
  boss: [() => join(
    part(box(1.15, 1.0, 0.75), '#6f8566', { at: [0, 1.75, 0.1], turn: [0.25, 0, 0], jitter: 0.16, shade: 0.35 }),
    part(ball(0.6, 9), '#5d7158', { at: [0, 1.25, 0.05], scale: [1, 0.8, 0.85], jitter: 0.12, shade: 0.35 }),
    part(box(0.42, 0.42, 0.42), '#7d9471', { at: [0, 2.36, 0.48], jitter: 0.08, shade: 0.3 }),
    part(box(0.34, 0.12, 0.12), '#2e1518', { at: [0, 2.23, 0.7], jitter: 0.03 }),
    [-1, 1].map((s) => [
      part(ball(0.06, 6), '#ff5a2a', { at: [s * 0.11, 2.42, 0.7], glow: 3 }),
      part(ball(0.36, 8), '#6f8566', { at: [s * 0.78, 2.05, 0.15], jitter: 0.1 }),
      part(pill(0.23, 0.75), '#6f8566', { at: [s * 0.86, 1.5, 0.45], turn: [0.6, 0, s * 0.08], jitter: 0.08, joint: [2.05, 0.15, 0.4, s > 0 ? 8 : 9.3] }),
      part(rock(0.33), '#7d9471', { at: [s * 0.88, 1.0, 0.82], jitter: 0.1, joint: [2.05, 0.15, 0.4, s > 0 ? 8 : 9.3] }),
      part(tube(0.28, 0.24, 0.85, 8), '#2f3640', { at: [s * 0.32, 0.43, 0], jitter: 0.08, joint: [0.9, 0, 0.42, s > 0 ? 0 : Math.PI] }),
      part(box(0.42, 0.16, 0.6), '#6f8566', { at: [s * 0.32, 0.08, 0.1], jitter: 0.05, joint: [0.9, 0, 0.42, s > 0 ? 0 : Math.PI] }),
    ]),
    list(4, (i) => part(cone(0.1, 0.5, 5), '#cfc7a8', { at: [(i - 1.5) * 0.28, 2.3 - Math.abs(i - 1.5) * 0.1, -0.3], turn: [-0.8, 0, 0], jitter: 0.04 })),
    [[0.25, 1.9, 0.58], [-0.3, 1.5, 0.58], [0.1, 1.3, 0.55]].map(([x, y, z]) => part(ball(0.11, 6), '#ff6a2a', { at: [x, y, z], glow: 1.3 })),
  )],
};

// --- Soldaten und Waffen: blicken nach +x ---

const GREEN = '#56623f';
const GREEN2 = '#454f33';
const STEEL = '#59616b';
const DARK = '#2b2f36';
const SAND = '#a08d63';
const SKIN = '#c99a76';
export const ORANGE = '#ff8a2a';

/** Soldat ohne Arme; die gehören zur beweglichen Waffe. */
function soldier(x, y, z, { crouch = 0, helmet = GREEN2, vest = '#3f4a34' } = {}) {
  const h = 0.42 - crouch * 0.2;
  return [
    [-1, 1].map((s) => part(box(0.15, h, 0.13), GREEN, { at: [x + s * 0.03, y + h / 2, z + s * 0.085], jitter: 0.02 })),
    part(box(0.22, 0.4, 0.32), vest, { at: [x, y + h + 0.19, z], jitter: 0.03 }),
    part(box(0.13, 0.26, 0.26), GREEN2, { at: [x - 0.15, y + h + 0.22, z], jitter: 0.03 }),
    part(box(0.18, 0.19, 0.18), SKIN, { at: [x + 0.02, y + h + 0.49, z], jitter: 0.02 }),
    part(ball(0.155, 8), helmet, { at: [x, y + h + 0.55, z], scale: [1.08, 0.8, 1] }),
    part(box(0.1, 0.03, 0.24), helmet, { at: [x + 0.14, y + h + 0.54, z] }),
  ];
}
const arms = (x, y, z) => [-1, 1].map((s) => part(box(0.32, 0.085, 0.085), GREEN, { at: [x + 0.12, y - 0.02, z + s * 0.13], turn: [0, s * 0.3, 0] }));
const rifle = (x, y, z, length = 0.62) => [
  part(box(length * 0.62, 0.08, 0.05), DARK, { at: [x + 0.2, y, z] }),
  part(tube(0.016, 0.016, length * 0.6, 5), STEEL, { at: [x + 0.2 + length * 0.55, y + 0.015, z], turn: [0, 0, Math.PI / 2] }),
  part(box(0.05, 0.14, 0.04), DARK, { at: [x + 0.24, y - 0.1, z] }),
];
const crate = (x, y, z, s = 0.26, color = '#5d5a3c') => part(box(s * 1.3, s, s), color, { at: [x, y + s / 2, z], jitter: 0.02, shade: 0.3 });

/**
 * Jede Waffe: base steht fest, gun neigt sich um pivot zum Ziel, muzzles sind die Mündungen am Gewehr.
 * Koordinaten in der Etage: x von -2.4 (hinten) bis 0 (Brüstung), y = 0 Boden.
 */
const WEAPON_MODELS = {
  gewehr: (l) => {
    const spots = [[-0.62, 0.35], [-0.78, -0.45], [-1.35, 0.75]].slice(0, l);
    return {
      base: join(spots.map(([x, z]) => soldier(x, 0, z)), crate(-1.9, 0, -0.7), l > 1 ? crate(-1.9, 0.26, -0.7, 0.2, '#6b4a2c') : [], l > 2 ? crate(-2, 0, 0.1) : []),
      gun: join(spots.map(([x, z]) => [arms(x, 0.7 - 0.72, z), rifle(x + 0.02, 0, z)])),
      pivot: [0, 0.72, 0],
      muzzles: spots.map(([x, z]) => [x + 0.75, 0, z]),
    };
  },
  mg: (l) => ({
    base: join(
      soldier(-0.95, 0, 0.1, { crouch: 0.35 }),
      list(3, (i) => part(tube(0.022, 0.022, 0.6, 5), DARK, { at: [-0.45 + (i - 1) * 0.12, 0.26, 0.1 + (i - 1) * 0.16], turn: [(i - 1) * -0.5, 0, (i - 1) * 0.3] })),
      crate(-0.75, 0, 0.75, 0.24, '#5d5a3c'), l > 1 ? [soldier(-1.5, 0, 0.7, { crouch: 0.2 }), crate(-1.95, 0, -0.5, 0.32)] : [],
    ),
    gun: join(
      arms(-0.86, 0.02, 0.1),
      (l > 2 ? [-0.09, 0.09] : [0]).map((o) => [
        part(box(0.5, 0.12, 0.1), DARK, { at: [-0.45, 0.02, 0.1 + o] }),
        part(tube(0.04, 0.04, 0.55, 7), STEEL, { at: [0.02, 0.03, 0.1 + o], turn: [0, 0, Math.PI / 2] }),
      ]),
      part(box(0.035, 0.4 + l * 0.04, 0.5 + l * 0.06), GREEN2, { at: [-0.2, 0.04, 0.1], jitter: 0.02 }),
      part(box(0.16, 0.14, 0.14), '#7a6a34', { at: [-0.5, -0.06, 0.24] }),
    ),
    pivot: [-0.45, 0.56, 0],
    muzzles: l > 2 ? [[0.78, 0.03, 0.01], [0.78, 0.03, 0.19]] : [[0.78, 0.03, 0.1]],
  }),
  flammen: (l) => ({
    base: join(
      soldier(-0.8, 0, 0.1, { helmet: '#6b3b22', vest: '#4a3a30' }),
      [-1, 1].map((s) => part(pill(0.085, 0.3), '#b5472a', { at: [-1.05, 0.68, 0.1 + s * 0.1], shade: 0.2 })),
      l > 1 ? list(l, (i) => part(tube(0.19, 0.19, 0.55, 9), i % 2 ? '#8f3a24' : '#b5472a', { at: [-1.75, 0.28, -0.7 + i * 0.45] })) : [],
      crate(-2.05, 0, 0.8),
    ),
    gun: join(
      arms(-0.75, 0, 0.1),
      part(tube(0.035 + l * 0.012, 0.045 + l * 0.01, 0.62, 7), DARK, { at: [-0.38, 0, 0.1], turn: [0, 0, -Math.PI / 2] }),
      part(tube(0.07 + l * 0.02, 0.04, 0.13, 8), STEEL, { at: [-0.04, 0, 0.1], turn: [0, 0, -Math.PI / 2] }),
      part(ball(0.03, 5), '#ffb347', { at: [0.05, -0.06, 0.1], glow: 3 }),
    ),
    pivot: [0, 0.72, 0],
    muzzles: [[0.08, 0, 0.1]],
  }),
  moerser: (l) => ({
    base: join(
      soldier(-1.15, 0, 0.7, { crouch: 0.2 }), l > 1 ? soldier(-1.75, 0, -0.35) : [],
      part(tube(0.3, 0.34, 0.07, 9), STEEL, { at: [-0.75, 0.035, 0] }),
      list(2 + l, (i) => [part(tube(0.055, 0.055, 0.2, 7), '#5e6b3a', { at: [-1.9 + (i % 3) * 0.17, 0.1, 0.85 - Math.floor(i / 3) * 0.2] }), part(cone(0.055, 0.1, 7), '#c9a43a', { at: [-1.9 + (i % 3) * 0.17, 0.25, 0.85 - Math.floor(i / 3) * 0.2] })]),
    ),
    gun: join(
      (l > 2 ? [-0.14, 0.14] : [0]).map((o) => [
        part(tube(0.1 + l * 0.01, 0.11 + l * 0.01, 0.95, 9), GREEN2, { at: [0.3, 0.32, o], turn: [0, 0, -0.75] }),
        part(new TorusGeometry(0.11 + l * 0.01, 0.025, 5, 10), DARK, { at: [0.6, 0.64, o], turn: [Math.PI / 2, 0, -0.75] }),
      ]),
      [-1, 1].map((s) => part(tube(0.02, 0.02, 0.6, 5), DARK, { at: [0.42, 0.18, s * 0.12], turn: [s * -0.2, 0, 0.3] })),
    ),
    pivot: [-0.8, 0.07, 0],
    fixed: true,
    muzzles: [[0.66, 0.7, 0]],
  }),
  scharf: (l) => ({
    base: join(
      soldier(-0.95, 0, 0.15, { crouch: 0.4, helmet: '#4a4a32', vest: '#5a5636' }),
      l > 1 ? [soldier(-1.4, 0, -0.65), part(tube(0.035, 0.045, 0.26, 7), DARK, { at: [-1.18, 0.95, -0.65], turn: [0, 0, Math.PI / 2] })] : [],
      crate(-0.35, 0, 0.15, 0.4, '#6b6342'), l > 2 ? part(box(0.5, 0.5, 0.05), '#1f3a2c', { at: [-1.9, 0.9, -1.2], glow: 0.7 }) : [],
    ),
    gun: join(
      arms(-0.88, 0, 0.15), rifle(-0.85, 0, 0.15, 1.25 + l * 0.08),
      part(tube(0.035, 0.035, 0.26, 7), DARK, { at: [-0.6, 0.09, 0.15], turn: [0, 0, Math.PI / 2] }),
      part(ball(0.028, 5), '#ff4a3a', { at: [-0.46, 0.09, 0.15], glow: 2 + l }),
    ),
    pivot: [0, 0.54, 0],
    muzzles: [[0.45 + l * 0.05, 0, 0.15]],
  }),
  rakete: (l) => {
    const rows = l > 2 ? 3 : 2;
    const cols = l > 1 ? 3 : 2;
    return {
      base: join(soldier(-1.75, 0, 0.75), part(tube(0.13, 0.24, 0.4, 8), DARK, { at: [-0.8, 0.2, 0] }), part(box(0.24, 0.3, 0.3), GREEN2, { at: [-1.8, 0.4, -0.5] }), part(box(0.02, 0.16, 0.2), '#5affa0', { at: [-1.67, 0.45, -0.5], glow: 1.2 })),
      gun: join(
        part(box(0.85, rows * 0.2 + 0.08, cols * 0.2 + 0.08), GREEN, { at: [0, 0.12, 0], jitter: 0.02 }),
        list(rows * cols, (i) => [
          part(tube(0.078, 0.078, 0.04, 9), DARK, { at: [0.44, 0.12 + (Math.floor(i / cols) - (rows - 1) / 2) * 0.2, (i % cols - (cols - 1) / 2) * 0.2], turn: [0, 0, Math.PI / 2] }),
          part(cone(0.055, 0.1, 7), '#d8452e', { at: [0.45, 0.12 + (Math.floor(i / cols) - (rows - 1) / 2) * 0.2, (i % cols - (cols - 1) / 2) * 0.2], turn: [0, 0, -Math.PI / 2], glow: 0.2 }),
        ]),
      ),
      pivot: [-0.8, 0.52, 0],
      muzzles: [[0.5, 0.12, 0]],
    };
  },
};
const cache = new Map();
export function weaponModel(kind, level) {
  const key = kind + level;
  if (!cache.has(key)) cache.set(key, WEAPON_MODELS[kind](level));
  return cache.get(key);
}

// --- Festung ---

export const GROUND_FLOOR = 1.15; // Höhe des Erdgeschosses mit der Werkstatt
export const FLOOR = 1.62; // Höhe einer Etage
export const TOWER_WIDTH = 2.6;
const HALF = 1.35; // halbe Tiefe
const CONCRETE = '#7a7872';
const CONCRETE2 = '#65635f';

const bags = (x0, y0, z0, z1, rows, along = 'z') => list(rows, (row) => {
  const count = Math.round((z1 - z0) / 0.36);
  return list(count, (i) => {
    const p = z0 + (i + 0.5 + (row % 2) * 0.35) * ((z1 - z0) / count);
    return part(pill(0.085, 0.2), row % 2 ? SAND : '#927f57', { at: along === 'z' ? [x0, y0 + row * 0.15, p] : [p, y0 + row * 0.15, x0], turn: along === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], scale: [1.15, 0.9, 1], jitter: 0.03, seed: i + row * 3 });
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
        part(box(TOWER_WIDTH + 0.16, 0.04, 0.04), i % 2 ? '#c98a2a' : '#8a8780', { at: [-TOWER_WIDTH / 2, y - 0.04, HALF + 0.1] }),
      ];
    }),
    // Dach: Funkmast, Wassertank, Antennenschüssel
    part(tube(0.03, 0.05, 1.7, 5), STEEL, { at: [-2.2, top + 0.85, -0.7] }),
    list(3, (i) => part(box(0.5 - i * 0.12, 0.025, 0.025), STEEL, { at: [-2.2, top + 0.7 + i * 0.38, -0.7] })),
    part(ball(0.05, 6), '#ff3a2a', { at: [-2.2, top + 1.74, -0.7], glow: 3 }),
    part(tube(0.34, 0.34, 0.5, 10), '#6b5a48', { at: [-1.45, top + 0.38, -0.8], shade: 0.3 }),
    part(cone(0.38, 0.18, 10), '#57493a', { at: [-1.45, top + 0.72, -0.8] }),
    bags(-0.12, top + 0.08, -HALF, HALF, 2),
  );
};

/** Eine besetzte Etage: Rückwand, Brüstung, Lampe, Kleinkram. */
export const room = (level) => join(
  part(box(TOWER_WIDTH - 0.2, FLOOR - 0.15, 0.1), level > 2 ? '#4f5b63' : level > 1 ? '#66695f' : '#6e675a', { at: [-TOWER_WIDTH / 2, (FLOOR - 0.15) / 2, -HALF + 0.05], jitter: 0.03, shade: 0.2 }),
  part(box(0.1, FLOOR - 0.15, HALF * 2 - 0.2), '#565349', { at: [-TOWER_WIDTH + 0.12, (FLOOR - 0.15) / 2, 0], jitter: 0.03 }),
  // Brüstung: Sandsäcke, dann Beton, dann Stahl
  level === 1 ? bags(-0.06, 0.09, -HALF, HALF, 3)
    : [part(box(0.18, 0.46, HALF * 2), level > 2 ? STEEL : CONCRETE, { at: [-0.05, 0.23, 0], jitter: 0.03 }), level > 2 ? list(6, (i) => part(ball(0.03, 4), '#a9b3bd', { at: [0.05, 0.23 + (i % 2) * 0.12 - 0.06, -1.1 + i * 0.44] })) : bags(-0.06, 0.52, -HALF, HALF, 1)],
  part(box(0.02, 0.18, 0.02), DARK, { at: [-1.3, FLOOR - 0.25, 0.1] }),
  part(cone(0.13, 0.1, 8), DARK, { at: [-1.3, FLOOR - 0.36, 0.1] }),
  part(ball(0.055, 6), '#ffd08a', { at: [-1.3, FLOOR - 0.42, 0.1], glow: 2.6 }),
  part(box(0.42, 0.3, 0.02), ['#4b6a80', '#7a5a3a', '#3c6a55'][level - 1], { at: [-1.75, 1.0, -HALF + 0.12], glow: 0.12 }),
);
/** Leere Etage: Gerüst. */
export const scaffold = () => join(
  list(2, (i) => part(tube(0.028, 0.028, FLOOR, 5), '#a97d3c', { at: [-0.75 - i * 1.1, FLOOR / 2 - 0.06, HALF - 0.12] })),
  part(tube(0.022, 0.022, 1.75, 5), '#8f6a33', { at: [-1.3, FLOOR / 2 - 0.06, HALF - 0.1], turn: [0, 0, 0.8] }),
  part(box(1.7, 0.05, 0.4), '#8f6a33', { at: [-1.35, 0.42, -0.9], jitter: 0.03 }),
  part(box(0.05, 0.05, HALF * 2), '#a97d3c', { at: [-0.06, 0.5, 0] }),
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
  part(box(0.05, 0.05, WALL_HALF * 2), '#c98a2a', { at: [-1.9, WALL_TOP - 0.02, 0] }),
  // Zwei Ecktürme mit Lampenmast, Treppe und Kisten im Hof
  [-1, 1].map((s) => [
    part(box(1.1, WALL_TOP + 0.75, 0.7), CONCRETE, { at: [-0.75, (WALL_TOP + 0.75) / 2, s * (WALL_HALF + 0.3)], jitter: 0.05, shade: 0.2 }),
    part(box(1.25, 0.12, 0.85), CONCRETE2, { at: [-0.75, WALL_TOP + 0.78, s * (WALL_HALF + 0.3)], jitter: 0.03 }),
    part(tube(0.04, 0.05, 0.8, 6), STEEL, { at: [-0.45, WALL_TOP + 1.2, s * (WALL_HALF + 0.3)] }),
  ]),
  part(ball(0.05, 6), '#ff3a2a', { at: [-0.45, WALL_TOP + 1.65, -WALL_HALF - 0.3], glow: 3 }),
  list(5, (i) => part(box(0.26, 0.28 * (5 - i), 0.8), CONCRETE, { at: [-2.0 - i * 0.26, 0.14 * (5 - i), -2.1], jitter: 0.02, seed: i })),
  crate(-2.2, 0, 0.1, 0.42), crate(-2.3, 0, 0.75, 0.36, '#6b4a2c'), crate(-2.2, 0.42, 0.15, 0.3, '#6b4a2c'),
);
/** Stellung auf der Bastion; Stufe 0 ist noch leer. */
export const nest = (level) => join(
  level === 0 ? [bags(-0.06, 0.09, -0.92, 0.92, 1), part(box(1.1, 0.05, 1.1), '#8f6a33', { at: [-1.1, 0.03, 0], jitter: 0.03 })]
    : level === 1 ? bags(-0.06, 0.09, -0.92, 0.92, 3)
      : [part(box(0.18, 0.46, 1.84), level > 2 ? STEEL : CONCRETE, { at: [-0.05, 0.23, 0], jitter: 0.03 }), level > 2 ? list(4, (i) => part(ball(0.03, 4), '#a9b3bd', { at: [-0.15, 0.32, -0.66 + i * 0.44] })) : bags(-0.06, 0.52, -0.92, 0.92, 1)],
  level > 0 ? [-1, 1].map((s) => part(box(1.0, 0.3 + level * 0.06, 0.08), level > 2 ? STEEL : '#6e675a', { at: [-0.6, 0.15 + level * 0.03, s * 0.9], jitter: 0.03 })) : [],
);

/** Panzerung am Fuß der Festung, je Ausbaustufe schwerer. half: halbe Breite */
export const armor = (level, half = 1.7) => {
  const row = (gap, make) => { const n = Math.round((half * 2) / gap); return list(n, (i) => make(-half + (i + 0.5) * ((half * 2) / n), i)); };
  return join(
    level < 2 ? bags(0.08, 0.09, -half - 0.2, half + 0.2, 3 + level) : [],
    level === 1 ? row(0.6, (z, i) => part(box(0.08, 1.15, 0.34), '#7a5b38', { at: [0.02, 0.6, z], turn: [0, 0, 0.05], jitter: 0.05, seed: i })) : [],
    level >= 2 ? row(0.85, (z, i) => part(box(0.3, level > 2 ? 1.25 : 0.85, 0.82), CONCRETE, { at: [0.1, level > 2 ? 0.62 : 0.42, z], jitter: 0.05, shade: 0.25, seed: i })) : [],
    level >= 3 ? row(0.85, (z, i) => part(box(0.07, 1.0, 0.72), STEEL, { at: [0.3, 0.62, z], turn: [0, 0, 0.06], jitter: 0.03, shade: 0.3, seed: i })) : [],
    level >= 4 ? row(0.42, (z, i) => part(cone(0.06, 0.55, 5), '#8b949e', { at: [0.5, 0.5 + (i % 2) * 0.45, z], turn: [0, 0, -1.3] })) : [],
    level >= 5 ? [
      part(box(0.16, 0.5, half * 2 + 0.1), '#3f464e', { at: [0.12, 1.45, 0], jitter: 0.04, shade: 0.25 }),
      row(0.45, (z, i) => part(box(0.02, 0.2, 0.26), i % 2 ? '#e09a22' : '#20222a', { at: [0.22, 1.5, z] })),
    ] : [],
  );
};

/** Stacheldrahtrollen vor der Festung. */
export const wire = (level) => join(list(level, (row) => list(10, (i) => {
  const x = 0.75 + row * 0.55;
  return [
    part(new TorusGeometry(0.19, 0.012, 3, 9), '#9aa2ab', { at: [x + (i % 2) * 0.05, 0.19, -2.3 + i * 0.5], turn: [0.35, (i % 2 ? 1 : -1) * 0.5, 0] }),
    part(new TorusGeometry(0.19, 0.012, 3, 9), '#7f8790', { at: [x, 0.19, -2.05 + i * 0.5], turn: [-0.3, (i % 2 ? -1 : 1) * 0.6, 0] }),
    i % 3 === 0 ? part(box(0.05, 0.42, 0.05), '#6a5136', { at: [x, 0.2, -2.3 + i * 0.5], turn: [0, 0, 0.1] }) : [],
  ];
})));

/** Werkstatt im Erdgeschoss. */
export const workshop = (level) => join(
  part(box(0.9, 0.06, 0.4), '#7a5b38', { at: [-1.7, 0.5, -0.8] }), part(box(0.08, 0.45, 0.35), '#5b442a', { at: [-2.05, 0.25, -0.8] }), part(box(0.08, 0.45, 0.35), '#5b442a', { at: [-1.35, 0.25, -0.8] }),
  soldier(-1.35, 0.08, -0.2, { helmet: '#d9a02a', vest: '#b5652a' }),
  level > 1 ? [part(box(0.6, 0.42, 0.45), '#c98a2a', { at: [-0.7, 0.3, 0.55] }), part(tube(0.05, 0.05, 0.4, 6), DARK, { at: [-0.55, 0.65, 0.55] }), part(box(0.02, 0.1, 0.1), '#5affa0', { at: [-0.7, 0.35, 0.79], turn: [0, Math.PI / 2, 0], glow: 1.4 })] : [],
  level > 2 ? [soldier(-2.05, 0.08, 0.5, { helmet: '#d9a02a', vest: '#b5652a' }), crate(-0.75, 0.05, -0.7, 0.4)] : [],
);

export const lamp = () => join(
  part(tube(0.17, 0.11, 0.24, 9), DARK, { turn: [0, 0, -Math.PI / 2] }),
  part(tube(0.145, 0.145, 0.03, 9), '#fff3cf', { at: [0.13, 0, 0], turn: [0, 0, -Math.PI / 2], glow: 4 }),
);
export const mine = () => join(part(tube(0.1, 0.13, 0.06, 8), '#3a3f33', { at: [0, 0.03, 0] }), part(ball(0.028, 5), '#ff3a2a', { at: [0, 0.075, 0], glow: 3 }));

// --- Straße und Umgebung ---

export const car = (color) => join(
  part(box(1.7, 0.36, 0.8), color, { at: [0, 0.38, 0], jitter: 0.07, shade: 0.4 }),
  part(box(0.9, 0.32, 0.7), color, { at: [-0.1, 0.7, 0], jitter: 0.09, shade: 0.4 }),
  part(box(0.8, 0.2, 0.72), '#15171c', { at: [-0.1, 0.71, 0.01], jitter: 0.02 }),
  [[-0.55, 0.38], [0.55, 0.38], [-0.55, -0.38], [0.5, -0.38]].map(([x, z]) => part(tube(0.17, 0.17, 0.12, 9), '#15161a', { at: [x, 0.17, z], turn: [Math.PI / 2, 0, 0] })),
);
export const barrel = () => join(part(tube(0.2, 0.2, 0.56, 10), '#7a3a22', { at: [0, 0.28, 0], shade: 0.4 }), part(new TorusGeometry(0.2, 0.018, 4, 12), '#4f2818', { at: [0, 0.38, 0], turn: [Math.PI / 2, 0, 0] }), part(tube(0.17, 0.17, 0.02, 10), '#ff7a26', { at: [0, 0.55, 0], glow: 2 }));
export const streetlamp = (lit) => join(
  part(tube(0.035, 0.06, 3.1, 6), '#3a3d44', { at: [0, 1.55, 0] }), part(box(0.6, 0.05, 0.05), '#3a3d44', { at: [0.28, 3.08, 0] }),
  part(box(0.3, 0.07, 0.13), lit ? '#ffc878' : '#22242a', { at: [0.55, 3.04, 0], glow: lit ? 3 : 0 }),
);
export const hedgehog = () => join(list(3, (i) => part(box(0.09, 0.95, 0.09), '#5a4a3f', { at: [0, 0.32, 0], turn: [i === 0 ? 0.8 : i === 1 ? -0.8 : 0, i * 1.1, i === 2 ? 0.9 : 0.5], shade: 0.4 })));

/** Hausruine: Fassade mit Fensterlöchern, oben abgebrochen. random liefert 0 bis 1. */
export function ruin(width, floors, random, { color = '#4d4a4c', lit = 0.12, detail = true } = {}) {
  const parts = [];
  const cols = Math.max(2, Math.round(width / 0.75));
  const cell = width / cols;
  const high = 1.05;
  for (let c = 0; c < cols; c += 1) {
    const top = floors - Math.floor(random() ** 2 * 2.6);
    for (let f = 0; f < top; f += 1) {
      const x = -width / 2 + (c + 0.5) * cell;
      const y = f * high;
      const seed = c * 7 + f * 3;
      parts.push(part(box(cell * 0.32, high, 0.34), color, { at: [x - cell * 0.34, y + high / 2, 0], jitter: 0.05, shade: 0.25, seed }));
      parts.push(part(box(cell * 0.32, high, 0.34), color, { at: [x + cell * 0.34, y + high / 2, 0], jitter: 0.05, shade: 0.25, seed: seed + 1 }));
      parts.push(part(box(cell, 0.34, 0.34), color, { at: [x, y + 0.17, 0], jitter: 0.05, shade: 0.25, seed: seed + 2 }));
      if (random() < 0.8) parts.push(part(box(cell, 0.13, 0.4), color, { at: [x, y + high - 0.06, 0.02], jitter: 0.05, shade: 0.3, seed: seed + 3 }));
      const bright = random() < lit;
      parts.push(part(box(cell * 0.5, 0.62, 0.05), bright ? '#ffb45a' : '#0d0e14', { at: [x, y + 0.62, -0.12], glow: bright ? 1.1 : 0 }));
    }
  }
  if (detail) {
    for (let i = 0; i < width * 2; i += 1) parts.push(part(rock(0.1 + random() * 0.24), color, { at: [(random() - 0.5) * width * 1.1, 0.06, 0.25 + random() * 0.7], jitter: 0.12, shade: 0.4, seed: i }));
  }
  return join(parts);
}
/** Ferner Block der Skyline, nur Umriss mit einzelnen Lichtern. */
export function block(width, height, random) {
  const parts = [part(box(width, height, 1), '#23222c', { at: [0, height / 2, 0] })];
  if (random() < 0.5) parts.push(part(box(width * 0.45, height * 0.25, 0.9), '#23222c', { at: [(random() - 0.5) * width * 0.4, height * 1.1, 0], turn: [0, 0, (random() - 0.5) * 0.4] }));
  for (let i = 0; i < 5; i += 1) if (random() < 0.4) parts.push(part(box(0.24, 0.3, 0.05), '#ffa85a', { at: [(random() - 0.5) * width * 0.8, random() * height * 0.9, 0.52], glow: 1.3 }));
  return join(parts);
}

// --- Fluggerät und Geschosse ---

export const heli = () => join(
  part(ball(0.42, 9), GREEN2, { at: [0.25, 0, 0], scale: [1.35, 0.95, 0.9], jitter: 0.03 }), part(ball(0.3, 8), '#8fc4d8', { at: [0.62, 0.06, 0], scale: [0.9, 0.85, 0.95], glow: 0.15 }),
  part(tube(0.07, 0.15, 1.5, 7), GREEN2, { at: [-0.95, 0.08, 0], turn: [0, 0, Math.PI / 2 + 0.05] }), part(box(0.3, 0.45, 0.05), GREEN, { at: [-1.65, 0.28, 0], turn: [0, 0, 0.3] }),
  [-1, 1].map((s) => [part(box(1.0, 0.04, 0.05), DARK, { at: [0.2, -0.55, s * 0.3] }), part(box(0.5, 0.05, 0.4), GREEN, { at: [0.05, -0.12, s * 0.5] }), part(tube(0.1, 0.1, 0.45, 8), DARK, { at: [0.1, -0.2, s * 0.62], turn: [0, 0, Math.PI / 2] })]),
  part(ball(0.05, 5), '#ff3a2a', { at: [-1.6, 0.5, 0], glow: 3 }), part(tube(0.04, 0.04, 0.2, 6), DARK, { at: [0.15, 0.45, 0] }),
);
export const rotor = () => join(list(2, (i) => part(box(3.1, 0.02, 0.11), '#1b1d22', { turn: [0, i * Math.PI / 2, 0] })));
export const jet = () => join(
  part(cone(0.22, 2.6, 7), '#5b6470', { turn: [0, 0, -Math.PI / 2] }), part(box(0.9, 0.05, 2.4), '#4d5560', { at: [-0.35, 0, 0], jitter: 0.03 }), part(box(0.5, 0.5, 0.05), '#4d5560', { at: [-1, 0.3, 0], turn: [0, 0, 0.4] }),
  part(ball(0.13, 6), '#ffb060', { at: [-1.3, 0, 0], glow: 4 }),
);
export const shell = () => part(new IcosahedronGeometry(1, 1), '#ffffff', { glow: 2 });
export const bomb = () => join(part(pill(0.1, 0.26), '#3b4236', { turn: [0, 0, Math.PI / 2] }), part(box(0.12, 0.2, 0.2), DARK, { at: [-0.22, 0, 0] }));
export const rubble = () => part(rock(0.5), '#ffffff', { jitter: 0.4, shade: 0.5 });
/** Pluszeichen über einer leeren Etage. */
export const plus = () => join(part(box(0.42, 0.11, 0.05), ORANGE, { glow: 1.6 }), part(box(0.11, 0.42, 0.05), ORANGE, { glow: 1.6 }));
export const plane = (w, d) => part(box(w, 0.1, d), '#ffffff', { at: [0, -0.05, 0], shade: 0 });

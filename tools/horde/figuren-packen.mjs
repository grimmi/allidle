// Vereinfacht die Rohfiguren aus figuren.py auf zwei Feinheitsstufen und packt sie in figuren.bin.
// Aufruf: node figuren-packen.mjs <Arbeitsordner> <Zielordner> (braucht meshoptimizer und sharp im NODE_PATH-Ordner)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [work, target, modules] = process.argv.slice(2);
const require = createRequire(join(modules, 'x.js'));
const { MeshoptSimplifier } = await import(require.resolve('meshoptimizer'));
const sharp = require('sharp');
await MeshoptSimplifier.ready;

const IDS = ['mann', 'frau', 'arbeiter', 'kapuze', 'sport', 'speier', 'polizei', 'brocken', 'koloss', 'soldat'];
// Dreiecke je Stufe für Kopf, Arme und Hände, Kleidung, Schuhe, Haare
const BUDGET = [[420, 330, 720, 130, 260], [150, 130, 330, 50, 90]];
const out = [];
let offset = 0;
const push = (typed) => {
  const at = offset;
  const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  out.push(bytes);
  offset += bytes.length;
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { out.push(Buffer.alloc(pad)); offset += pad; }
  return at;
};

const figures = [];
for (const [layer, id] of IDS.entries()) {
  const head = JSON.parse(readFileSync(`${work}/${id}.json`));
  const raw = readFileSync(`${work}/${id}.raw`);
  const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const { vertices: n, triangles: f } = head;
  let at = 0;
  const take = (Kind, count) => { const a = new Kind(buffer, at, count); at += count * 4; return a; };
  const pos = take(Float32Array, n * 3);
  const nor = take(Float32Array, n * 3);
  const uv = take(Float32Array, n * 2);
  const bone = take(Float32Array, n * 2);
  const weight = take(Float32Array, n * 2);
  const index = take(Uint32Array, f * 3);
  const kinds = take(Uint32Array, f);
  // Merkmale, die beim Vereinfachen erhalten bleiben sollen
  const attributes = new Float32Array(n * 6);
  for (let i = 0; i < n; i += 1) {
    attributes.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2] * 2, uv[i * 2 + 1], weight[i * 2]], i * 6);
  }
  const neck = head.joints[3][1];
  const groups = [[], [], [], [], []];
  for (let t = 0; t < f; t += 1) {
    const tri = index.subarray(t * 3, t * 3 + 3);
    const y = pos[tri[0] * 3 + 1];
    const group = kinds[t] === 1 ? (uv[tri[0] * 2] > 0.5 ? 3 : 2) : kinds[t] === 2 ? 4 : y > neck ? 0 : 1;
    groups[group].push(...tri);
  }
  const lods = BUDGET.map((budget) => {
    const all = [];
    const strong = id === 'koloss' ? 2.4 : id === 'soldat' ? 1.7 : 1;
    groups.forEach((g, i) => {
      if (!g.length) return;
      const src = new Uint32Array(g);
      const count = Math.min(src.length, Math.round(budget[i] * strong * (i === 2 && !groups[4].length ? 1.15 : 1)) * 3);
      let [less] = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attributes, 6, [0.25, 0.25, 0.25, 0.6, 0.6, 0.15], null, count, 1, []);
      // Haarflächen haben nur Ränder und widersetzen sich, deshalb notfalls grob
      if (less.length > count * 1.3) {
        const quads = src.length / 6;
        const keep = count / 6;
        const picked = [];
        for (let k = 0; k < keep; k += 1) picked.push(...src.subarray(Math.floor((k * quads) / keep) * 6, Math.floor((k * quads) / keep) * 6 + 6));
        less = i === 4 && picked.length ? picked : less;
      }
      all.push(...less);
    });
    // Nur benutzte Ecken behalten
    const map = new Map();
    const used = [];
    const small = new Uint16Array(all.length);
    all.forEach((v, i) => {
      if (!map.has(v)) { map.set(v, used.length); used.push(v); }
      small[i] = map.get(v);
    });
    const P = new Int16Array(used.length * 4);
    const N = new Int8Array(used.length * 4);
    const T = new Uint16Array(used.length * 2);
    const B = new Uint8Array(used.length * 4);
    used.forEach((v, i) => {
      for (let k = 0; k < 3; k += 1) {
        P[i * 4 + k] = Math.round((pos[v * 3 + k] / 2) * 32767); // Bereich -2 bis 2
        N[i * 4 + k] = Math.round(nor[v * 3 + k] * 127);
      }
      T[i * 2] = Math.round(Math.min(1, Math.max(0, uv[v * 2])) * 65535);
      T[i * 2 + 1] = Math.round(Math.min(1, Math.max(0, uv[v * 2 + 1])) * 65535);
      B.set([bone[v * 2], bone[v * 2 + 1], Math.round(weight[v * 2] * 255), 0], i * 4);
    });
    return { vertices: used.length, triangles: small.length / 3, position: push(P), normal: push(N), uv: push(T), bone: push(B), index: push(small) };
  });
  figures.push({ id, layer, height: head.height, joints: head.joints, tips: head.tips, lods });
  console.log(id, lods.map((l) => `${l.triangles}/${l.vertices}`).join('  '));
}
const json = Buffer.from(JSON.stringify(figures));
const start = Buffer.alloc(4);
start.writeUInt32LE(json.length + ((4 - (json.length % 4)) % 4));
writeFileSync(`${target}/figuren.bin`, Buffer.concat([start, json, Buffer.alloc((4 - (json.length % 4)) % 4, 32), ...out]));

// Alle Bildkarten untereinander; im Spiel werden daraus die Schichten einer einzigen Bildliste
const strip = async (suffix, width, name, quality) => {
  const parts = await Promise.all(IDS.map(async (id, i) => ({ input: await sharp(`${work}/${id}${suffix}.png`).ensureAlpha().toBuffer(), left: 0, top: i * 512 })));
  await sharp({ create: { width, height: 512 * IDS.length, channels: 4, background: '#000' }, limitInputPixels: false }).composite(parts).webp({ quality, alphaQuality: 80, effort: 6 }).toFile(`${target}/${name}`);
};
await Promise.all([strip('', 1024, 'figuren.webp', 82), strip('-n', 512, 'figuren-relief.webp', 70)]);

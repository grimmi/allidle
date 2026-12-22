// Vereinfacht die Requisiten aus kulisse.py und schreibt kulisse.bin sowie alle Bilder als WebP.
// Aufruf: node kulisse-packen.mjs <Arbeitsordner> <Ordner der Bildfolgen> <Zielordner> <node_modules>
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [work, effects, target, modules] = process.argv.slice(2);
const require = createRequire(join(modules, 'x.js'));
const { MeshoptSimplifier } = await import(require.resolve('meshoptimizer'));
const sharp = require('sharp');
await MeshoptSimplifier.ready;
const info = JSON.parse(readFileSync(`${work}/kulisse.json`));
const out = [];
let offset = 0;
const push = (typed) => {
  const at = offset;
  const pad = (4 - (typed.byteLength % 4)) % 4;
  out.push(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), Buffer.alloc(pad));
  offset += typed.byteLength + pad;
  return at;
};
const props = {};
for (const { id, vertices: n, triangles: f, budget } of info.props) {
  const raw = readFileSync(`${work}/${id}.raw`);
  const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  let at = 0;
  const take = (Kind, count) => { const a = new Kind(buffer, at, count); at += count * 4; return a; };
  const [pos, nor, uv, layer] = [3, 3, 2, 1].map((k) => take(Float32Array, n * k));
  const index = take(Uint32Array, f * 3);
  const attributes = new Float32Array(n * 5);
  for (let i = 0; i < n; i += 1) attributes.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
  const wall = id.startsWith('wall');
  let [less] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attributes, 5, wall ? [0.1, 0.1, 0.1, 0.05, 0.05] : [0.2, 0.2, 0.2, 0.5, 0.5], null, Math.min(index.length, budget * 3), 1, wall ? [] : id.startsWith('door') ? [] : ['Prune']);
  if (less.length > budget * 3 * 1.6) [less] = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, budget * 3, 1);
  const map = new Map();
  const used = [];
  const small = new Uint16Array(less.length);
  less.forEach((v, i) => { if (!map.has(v)) { map.set(v, used.length); used.push(v); } small[i] = map.get(v); });
  const pick = (from, k, Kind, scale) => { const a = new Kind(used.length * k); used.forEach((v, i) => { for (let j = 0; j < k; j += 1) a[i * k + j] = Math.round(from[v * k + j] * scale); }); return push(a); };
  props[id] = { vertices: used.length, triangles: less.length / 3, position: pick(pos, 3, Int16Array, 6000), normal: pick(nor, 3, Int8Array, 127), uv: pick(uv, 2, Int16Array, 16000), layer: pick(layer, 1, Uint8Array, 1), index: push(small) };
  console.log(id, less.length / 3, used.length);
}
const json = Buffer.from(JSON.stringify({ props, layers: info.layers, means: info.means }));
const pad = (4 - (json.length % 4)) % 4;
const start = Buffer.alloc(4);
start.writeUInt32LE(json.length + pad);
writeFileSync(`${target}/kulisse.bin`, Buffer.concat([start, json, Buffer.alloc(pad, 32), ...out]));
copyFileSync(`${work}/umgebung.bin`, `${target}/umgebung.bin`);
const webp = (from, to, quality) => sharp(from, { limitInputPixels: false }).webp({ quality, effort: 5 }).toFile(`${target}/${to}.webp`);
await Promise.all([
  webp(`${work}/stoffe.png`, 'stoffe', 76), webp(`${work}/stoffe-relief.png`, 'stoffe-relief', 72),
  ...['abend', 'nacht', 'blut'].map((a) => webp(`${work}/himmel-${a}.png`, `himmel-${a}`, 82)),
  ...['explosion', 'flamme', 'rauch'].map((a) => webp(`${effects}/${a}.png`, a, 80)),
]);

// Lädt Figuren, Requisiten, Oberflächen, Himmel und Bildfolgen. Herkunft und Lizenzen: ../assets/LIESMICH.md
import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataArrayTexture, DataTexture, EquirectangularReflectionMapping, HalfFloatType, LinearFilter,
  LinearMipmapLinearFilter, LinearSRGBColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture,
} from '../vendor/three.js';

const at = (name) => new URL(`../assets/${name}`, import.meta.url);
const CELL = 512; // Kantenlänge einer Ebene in den Bildstreifen
export const ACT_IDS = ['abend', 'nacht', 'blut'];

async function file(name) {
  const answer = await fetch(at(name));
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer;
}
const bytes = async (name) => (await file(name)).arrayBuffer();
async function picture(name) {
  const url = URL.createObjectURL(await (await file(name)).blob());
  const image = new Image();
  image.src = url;
  await image.decode();
  URL.revokeObjectURL(url);
  return image;
}

/** Bildstreifen mit Ebenen untereinander als Stapel für die Grafikkarte. */
function stack(image, size, colorSpace, anisotropy) {
  const layers = image.height / CELL;
  const data = new Uint8Array(size * size * 4 * layers);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < layers; i += 1) {
    pen.drawImage(image, 0, i * CELL, CELL, CELL, 0, 0, size, size);
    data.set(pen.getImageData(0, 0, size, size).data, i * size * size * 4);
  }
  const texture = new DataArrayTexture(data, size, size, layers);
  Object.assign(texture, { format: RGBAFormat, colorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true });
  return texture;
}
/** Eine Zeile aus einem Bildstreifen als eigenes Bild. */
function slice(image, row, width, height, colorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(image, 0, row * CELL, image.width, CELL, 0, 0, width, height);
  return plain(canvas, colorSpace);
}
function plain(image, colorSpace) {
  const texture = new Texture(image);
  Object.assign(texture, { colorSpace, flipY: false, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 2, needsUpdate: true });
  return texture;
}

function unpack(buffer) {
  const length = new DataView(buffer).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))), start: 4 + length };
}

/** detail 0 = fein, 1 = grob. bone: zwei Gelenke und das Gewicht des ersten. */
function figureGeometry(buffer, start, lod) {
  const n = lod.vertices;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(new Int16Array(buffer, start + lod.position, n * 4), (v) => (v / 32767) * 2).filter((_, i) => i % 4 < 3), 3));
  g.setAttribute('normal', new BufferAttribute(new Int8Array(buffer, start + lod.normal, n * 4), 4, true));
  g.setAttribute('uv', new BufferAttribute(new Uint16Array(buffer, start + lod.uv, n * 2), 2, true));
  g.setAttribute('bone', new BufferAttribute(new Uint8Array(buffer, start + lod.bone, n * 4), 4));
  g.setIndex(new BufferAttribute(new Uint16Array(buffer, start + lod.index, lod.triangles * 3), 1));
  return g;
}
function propParts(buffer, start, prop) {
  const n = prop.vertices;
  return {
    position: Float32Array.from(new Int16Array(buffer, start + prop.position, n * 3), (v) => v / 6000),
    normal: Float32Array.from(new Int8Array(buffer, start + prop.normal, n * 3), (v) => v / 127),
    uv: Float32Array.from(new Int16Array(buffer, start + prop.uv, n * 2), (v) => v / 16000),
    layer: new Uint8Array(buffer, start + prop.layer, n),
    index: new Uint16Array(buffer, start + prop.index, prop.triangles * 3),
  };
}

/** progress: wird mit 0 bis 1 aufgerufen. small: halbe Bildgröße für schwache Geräte. */
export async function loadAssets({ progress = () => {}, small = false } = {}) {
  let done = 0;
  const names = 13;
  const track = async (promise) => { const result = await promise; done += 1; progress(done / names); return result; };
  const [figureData, propData, light, cloth, relief, stuff, stuffRelief, explosion, flame, smoke, ...skies] = await Promise.all([
    bytes('figuren.bin'), bytes('kulisse.bin'), bytes('umgebung.bin'), picture('figuren.webp'), picture('figuren-relief.webp'), picture('stoffe.webp'), picture('stoffe-relief.webp'),
    picture('explosion.webp'), picture('flamme.webp'), picture('rauch.webp'), ...ACT_IDS.map((id) => picture(`himmel-${id}.webp`)),
  ].map(track));
  const size = small ? 256 : 512;

  const figures = {};
  {
    const { head, start } = unpack(figureData);
    for (const f of head) {
      figures[f.id] = {
        ...f,
        map: slice(cloth, f.layer, size * 2, size, SRGBColorSpace),
        normalMap: slice(relief, f.layer, size / 2, size / 2, LinearSRGBColorSpace),
        geometry: f.lods.map((lod) => figureGeometry(figureData, start, lod)),
      };
    }
  }
  const props = {};
  const { head, start } = unpack(propData);
  for (const [id, prop] of Object.entries(head.props)) props[id] = propParts(propData, start, prop);
  const environments = ACT_IDS.map((_, i) => {
    const map = new DataTexture(new Uint16Array(light, i * 128 * 64 * 8, 128 * 64 * 4), 128, 64, RGBAFormat, HalfFloatType);
    // Datenbilder beginnen unten, die Zeilen der Datei oben
    const row = 128 * 4;
    const flipped = new Uint16Array(map.image.data.length);
    for (let y = 0; y < 64; y += 1) flipped.set(map.image.data.subarray(y * row, (y + 1) * row), (63 - y) * row);
    map.image.data = flipped;
    Object.assign(map, { mapping: EquirectangularReflectionMapping, minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
    return map;
  });
  return {
    figures,
    props,
    layers: Object.fromEntries(head.layers.map((name, i) => [name, i])),
    means: head.means,
    environments,
    skies: skies.map((image) => plain(image, SRGBColorSpace)),
    surface: stack(stuff, size, SRGBColorSpace, small ? 1 : 4),
    relief: stack(stuffRelief, size, LinearSRGBColorSpace, small ? 1 : 4),
    sheets: { explosion: plain(explosion, LinearSRGBColorSpace), flame: plain(flame, LinearSRGBColorSpace), smoke: plain(smoke, LinearSRGBColorSpace) },
  };
}

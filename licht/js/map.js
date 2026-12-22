// Erzeugt die Inseln. Felder: ' ' Abgrund, '.' Wiese, 'p' Weg, 't' Baum oder Fels,
// 'c' Kristallader, 'h' Hügel. Der Weg führt von oben zum Leuchtfeuer unten.
import { MAP_HEIGHT as H, MAP_WIDTH as W } from './data.js';

/** Kleiner Zufallsgenerator mit festem Startwert; der Zustand steckt im Spielstand. */
export function random(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(holder.rng ^ (holder.rng >>> 15), 1 | holder.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const pick = (holder, list) => list[Math.floor(random(holder) * list.length)];
export const between = (holder, min, max) => min + Math.floor(random(holder) * (max - min + 1));

export const tileAt = (map, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? ' ' : map.tiles[y * W + x]);
export const isBuildable = (map, x, y) => '.ch'.includes(tileAt(map, x, y));

export function createMap(holder) {
  // Weg: abwechselnd nach unten und quer, jede Querung führt deutlich zur Seite
  const path = [];
  let x = between(holder, 1, W - 2);
  let y = 0;
  path.push([x, y]);
  while (y < H - 2) {
    const down = Math.min(H - 2 - y, between(holder, 2, 3));
    for (let i = 0; i < down; i += 1) path.push([x, (y += 1)]);
    if (y >= H - 2) break;
    const targets = [];
    for (let to = 1; to < W - 1; to += 1) if (Math.abs(to - x) >= 3) targets.push(to);
    const target = pick(holder, targets);
    while (x !== target) path.push([(x += Math.sign(target - x)), y]);
  }

  const tiles = Array(W * H).fill(' ');
  const near = (px, py) => Math.min(...path.map(([a, b]) => Math.max(Math.abs(a - px), Math.abs(b - py))));
  for (let ty = 0; ty < H; ty += 1) {
    for (let tx = 0; tx < W; tx += 1) {
      const distance = near(tx, ty);
      const edge = tx === 0 || ty === 0 || tx === W - 1 || ty === H - 1;
      // Direkt am Weg ist immer Land, am Rand bröckelt die Insel
      if (distance <= 1 || random(holder) > (edge ? 0.55 : 0.08)) tiles[ty * W + tx] = '.';
      if (tiles[ty * W + tx] === '.' && random(holder) < (distance > 1 ? 0.3 : 0.1)) tiles[ty * W + tx] = 't';
    }
  }
  for (const [px, py] of path) tiles[py * W + px] = 'p';

  // Besondere Bauplätze direkt am Weg
  const spots = [];
  tiles.forEach((tile, i) => { if (tile === '.' && near(i % W, Math.floor(i / W)) === 1) spots.push(i); });
  for (const kind of ['c', 'c', 'c', 'h', 'h', 'h']) {
    if (spots.length) tiles[spots.splice(Math.floor(random(holder) * spots.length), 1)[0]] = kind;
  }
  return { tiles: tiles.join(''), path };
}

/** Ort auf dem Weg nach distance Feldern. */
export function along(map, distance) {
  const { path } = map;
  const i = Math.max(0, Math.min(path.length - 2, Math.floor(distance)));
  const t = Math.max(0, Math.min(1, distance - i));
  const [ax, ay] = path[i];
  const [bx, by] = path[i + 1];
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: bx - ax, dy: by - ay };
}

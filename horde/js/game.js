// Spiellogik ohne Bezug zur Oberfläche, in festen Schritten.
import {
  BASE, CARDS, FLOORS, HALF_DEPTH, HEADQUARTERS, HEALTH_GROWTH, LOOT_DROP, MAX_ALIVE, MAX_LEVEL, MINE_DAMAGE, MINE_SPLASH, RARITY_WEIGHT,
  REPAIR_SHARE, SELL_SHARE, SPAWN_X, SPECIALS, START_MATERIAL, THREAT_HEALTH, THREAT_MEDALS, TOTAL_WAVES, WAVE_SIZE, WAVES_PER_ACT,
  WEAPONS, WIRE_WIDTH, ZOMBIES,
} from './data.js';

export const STEP = 1 / 30;

const weaponById = new Map(WEAPONS.map((w) => [w.id, w]));
const zombieById = new Map(ZOMBIES.map((z) => [z.id, z]));
const cardById = new Map(CARDS.map((c) => [c.id, c]));
const specialById = new Map(SPECIALS.map((s) => [s.id, s]));
const baseById = new Map(BASE.map((b) => [b.id, b]));

// --- Zufall mit festem Startwert; der Zustand steckt im Spielstand ---

function random(run) {
  run.rng = (run.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(run.rng ^ (run.rng >>> 15), 1 | run.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (run, list) => list[Math.floor(random(run) * list.length)];

// --- Dauerhafter Fortschritt ---

export const newMeta = () => ({ medals: 0, hq: {}, threat: 1, best: 0, wins: 0 });
export const hqLevel = (meta, id) => meta.hq[id] ?? 0;
const hqBonus = (meta, id) => hqLevel(meta, id) * HEADQUARTERS.find((h) => h.id === id).step;
export const hqCost = (meta, id) => HEADQUARTERS.find((h) => h.id === id).costs[hqLevel(meta, id)] ?? null;

export function buyHq(meta, id) {
  const cost = hqCost(meta, id);
  if (cost === null || cost > meta.medals) return false;
  meta.medals -= cost;
  meta.hq[id] = hqLevel(meta, id) + 1;
  return true;
}

// --- Neuer Einsatz ---

export function newRun(meta, { seed = Math.floor(Math.random() * 2 ** 31), threat = 1 } = {}) {
  const run = {
    version: 1,
    rng: seed,
    threat,
    wave: 0,
    phase: 'build', // build, wave, choice, won, lost
    material: START_MATERIAL + hqBonus(meta, 'material'),
    wallBonus: 1 + hqBonus(meta, 'mauer'),
    power: 1 + hqBonus(meta, 'schaden'),
    rerolls: hqBonus(meta, 'wurf'),
    choiceSize: 3 + hqBonus(meta, 'karte'),
    known: WEAPONS.filter((w) => w.start).map((w) => w.id),
    cards: {},
    choices: [],
    base: Object.fromEntries(BASE.map((b) => [b.id, 0])),
    slots: Array(FLOORS).fill(null),
    specials: Object.fromEntries(SPECIALS.filter((s) => s.start).map((s) => [s.id, 0])), // Wartezeit je Angriff
    wall: 0,
    kills: 0,
    waves: [],
    // Nur während einer Welle gefüllt
    time: 0,
    nextId: 1,
    zombies: [],
    shells: [], // Granaten, Raketen, Bomben und Speichel in der Luft
    mines: [],
    queue: [],
    fires: [], // brennende Streifen: { x, width, damage, left }
    heli: null, // { left, wait, damage }
    events: [], // für die Darstellung, wird dort geleert
  };
  if (hqLevel(meta, 'waffe')) run.known.push(pick(run, WEAPONS.filter((w) => !w.start)).id);
  // Die ersten Schützen stehen schon bereit
  run.slots[2] = { kind: 'gewehr', level: 1, spent: 60, wait: 0 };
  run.waves = Array.from({ length: TOTAL_WAVES }, (_, n) => createWave(run, n));
  run.wall = wallMax(run);
  return run;
}

/** Eine Welle ist eine Liste von Gruppen: { kind, count }. Sie kommen durcheinander. */
function createWave(run, n) {
  const boss = (n + 1) % WAVES_PER_ACT === 0;
  const [a, b, c] = WAVE_SIZE;
  const budget = (a + b * n + c * n * n) * (boss ? 0.7 : 1);
  const kinds = ZOMBIES.filter((z) => z.from <= n && z.id !== 'schlurfer');
  const groups = [];
  let rest = budget;
  if (kinds.length) {
    // Neue Arten kommen in der Welle, in der sie freigeschaltet werden, sicher vor
    const chosen = new Set([kinds.find((z) => z.from === n) ?? pick(run, kinds)]);
    if (n > 3) chosen.add(pick(run, kinds));
    if (n > 8) chosen.add(pick(run, kinds));
    for (const kind of chosen) {
      const share = budget * (0.18 + random(run) * 0.14);
      const count = Math.max(1, Math.round(share / kind.value));
      groups.push({ kind: kind.id, count });
      rest -= count * kind.value;
    }
  }
  groups.unshift({ kind: 'schlurfer', count: Math.max(4, Math.round(rest)) });
  if (boss) groups.push({ kind: 'boss', count: Math.ceil((n + 1) / (WAVES_PER_ACT * 2)) });
  return groups;
}

export const actOf = (run) => Math.min(2, Math.floor(run.wave / WAVES_PER_ACT));

// --- Werte aus Karten ---

function cardList(run, weaponId) {
  return Object.entries(run.cards)
    .map(([id, count]) => [cardById.get(id), count])
    .filter(([card]) => !card.weapon || card.weapon === weaponId);
}
const factor = (run, weaponId, key) => cardList(run, weaponId).reduce((f, [c, n]) => f * (c[key] ?? 1) ** n, 1);
const bonus = (run, weaponId, key) => cardList(run, weaponId).reduce((sum, [c, n]) => sum + (c[key] ?? 0) * n, 0);

export const baseValue = (run, id, level = run.base[id]) => baseById.get(id).value[level];
export const wallMax = (run, level = run.base.mauer) => Math.round(baseValue(run, 'mauer', level) * run.wallBonus * factor(run, null, 'wall'));
export const specialCooldown = (run, id) => specialById.get(id).cooldown * factor(run, null, 'specialCooldown');

// Werte ändern sich nur durch Karten, Stufen und Notlage; dazwischen gilt das letzte Ergebnis.
const statsCache = new WeakMap();

export function weaponStats(run, { kind, level }) {
  const desperate = run.wall < wallMaxCached(run) * 0.35;
  let cache = statsCache.get(run);
  const state = `${cardKey(run)}${desperate}${run.base.licht}${run.power}`;
  if (cache?.state !== state) {
    cache = { ...cache, state, values: new Map() };
    statsCache.set(run, cache);
  }
  const key = kind + level;
  if (!cache.values.has(key)) cache.values.set(key, computeStats(run, kind, level, desperate));
  return cache.values.get(key);
}
const cardKey = (run) => Object.values(run.cards).join() + Object.keys(run.cards).length + Object.keys(run.cards).at(-1);
const wallCache = new WeakMap();
function wallMaxCached(run) {
  const key = cardKey(run) + run.base.mauer;
  if (wallCache.get(run)?.key !== key) wallCache.set(run, { key, value: wallMax(run) });
  return wallCache.get(run).value;
}

function computeStats(run, kind, level, desperate) {
  const base = weaponById.get(kind);
  return {
    damage: base.damage[level - 1] * factor(run, kind, 'damage') * run.power
      * (1 + baseValue(run, 'licht')) * (desperate ? 1 + bonus(run, kind, 'lastStand') : 1),
    range: base.range * factor(run, kind, 'range'),
    near: base.near ?? 0,
    cooldown: base.cooldown / factor(run, kind, 'rate'),
    spread: base.spread ?? 0,
    pierce: (base.pierce ?? 0) + bonus(run, kind, 'pierce'),
    splash: (base.splash ?? 0) * factor(run, kind, 'splash'),
    targets: 1 + bonus(run, kind, 'targets'),
    crit: bonus(run, kind, 'crit'),
    afterburn: bonus(run, kind, 'afterburn'),
    bossDamage: bonus(run, kind, 'bossDamage'),
  };
}

// --- Bauen ---

const canBuild = (run) => run.phase === 'build' || run.phase === 'wave';
const priced = (run, cost) => Math.round(cost * factor(run, null, 'cost'));

export const weaponCost = (run, kind) => priced(run, weaponById.get(kind).cost);
export const upgradeCost = (run, gun) => (gun.level >= MAX_LEVEL ? null : priced(run, weaponById.get(gun.kind).upgrade[gun.level - 1]));
export const sellValue = (gun) => Math.floor(gun.spent * SELL_SHARE);
export function baseCost(run, id) {
  const cost = baseById.get(id).costs[run.base[id]];
  return cost === undefined ? null : priced(run, cost);
}

export function buildWeapon(run, slot, kind) {
  if (!canBuild(run) || run.slots[slot] !== null || !run.known.includes(kind)) return false;
  const cost = weaponCost(run, kind);
  if (cost > run.material) return false;
  run.material -= cost;
  run.slots[slot] = { kind, level: 1, spent: cost, wait: 0 };
  run.events.push({ type: 'build', slot });
  return true;
}

export function upgradeWeapon(run, slot) {
  const gun = run.slots[slot];
  const cost = gun && upgradeCost(run, gun);
  if (!canBuild(run) || !cost || cost > run.material) return false;
  run.material -= cost;
  gun.spent += cost;
  gun.level += 1;
  run.events.push({ type: 'build', slot });
  return true;
}

export function sellWeapon(run, slot) {
  const gun = run.slots[slot];
  if (!canBuild(run) || !gun) return false;
  run.material += sellValue(gun);
  run.slots[slot] = null;
  run.events.push({ type: 'sell', slot });
  return true;
}

export function upgradeBase(run, id) {
  const cost = baseCost(run, id);
  if (!canBuild(run) || cost === null || cost > run.material) return false;
  const before = wallMax(run);
  run.material -= cost;
  run.base[id] += 1;
  if (id === 'mauer') run.wall += wallMax(run) - before; // der neue Teil der Mauer ist heil
  run.events.push({ type: 'base', id });
  return true;
}

// --- Welle ---

export function startWave(run) {
  if (run.phase !== 'build') return false;
  run.phase = 'wave';
  run.time = 0;
  const all = run.waves[run.wave].flatMap(({ kind, count }) => Array(count).fill(kind)).filter((kind) => kind !== 'boss');
  for (let i = all.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random(run) * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  // Drei Schübe, jeder dichter als der vorige
  const length = 15 + run.wave * 1.6;
  run.queue = all.map((kind, i) => {
    const t = (i + random(run)) / all.length;
    return { kind, at: 0.5 + length * (t + Math.sin(t * Math.PI * 6) * 0.045) };
  });
  for (const { kind, count } of run.waves[run.wave]) {
    if (kind === 'boss') for (let i = 0; i < count; i += 1) run.queue.push({ kind, at: length * (0.35 + i * 0.35) });
  }
  run.queue.sort((a, b) => a.at - b.at);

  const mines = baseValue(run, 'minen');
  run.mines = Array.from({ length: mines }, () => ({ x: 2.5 + random(run) * 6, y: (random(run) - 0.5) * HALF_DEPTH * 1.8 }));
  return true;
}

const healthScale = (run) => (1 + HEALTH_GROWTH[0] * run.wave + HEALTH_GROWTH[1] * run.wave ** 2) * (1 + THREAT_HEALTH * (run.threat - 1));

function spawn(run, kind) {
  const type = zombieById.get(kind);
  const hp = type.hp * (type.boss ? healthScale(run) ** 1.1 : healthScale(run));
  const y = type.boss ? 0 : (random(run) - 0.5) * (HALF_DEPTH * 2 - 0.5);
  const zombie = {
    id: run.nextId, kind, type, hp, max: hp, x: SPAWN_X + random(run) * 1.5, y, lane: y, speed: type.speed * (0.85 + random(run) * 0.3),
    wait: random(run), burn: 0, burnFor: 0, hit: 0, moved: 0, attacking: false,
  };
  zombie.px = zombie.x;
  zombie.py = zombie.y;
  run.nextId += 1;
  run.zombies.push(zombie);
  if (type.boss) run.events.push({ type: 'boss', zombie });
}

/** cause: 'shot', 'fire' oder 'blast'; from: Ort der Explosion, damit Getroffene davonfliegen */
function hurt(run, zombie, amount, { pierce = false, cause = 'shot', from = null } = {}) {
  if (zombie.hp <= 0) return;
  zombie.hp -= zombie.type.armor && !pierce ? amount * (1 - zombie.type.armor) : amount;
  zombie.hit = 0.1;
  if (zombie.hp > 0) return;
  run.kills += 1;
  run.loot = (run.loot ?? 0) + zombie.type.loot * factorCached(run, 'loot');
  const whole = Math.floor(run.loot);
  run.loot -= whole;
  run.material += whole;
  run.events.push({ type: 'death', zombie, cause, from });
  const chance = factorCached(run, 'explode');
  if (chance && random(run) < chance) blast(run, zombie.x, zombie.y, 1.1, zombie.max * 0.6, 'chain');
}
// Je Zombie gebraucht, deshalb einmal je Welle ausgerechnet
function factorCached(run, key) {
  run.quick ??= { loot: factor(run, null, 'loot') / (1 + LOOT_DROP * run.wave), explode: bonus(run, null, 'explode'), thorns: bonus(run, null, 'thorns') };
  return run.quick[key];
}

function blast(run, x, y, radius, damage, look) {
  run.events.push({ type: 'blast', x, y, radius, look });
  for (const other of run.zombies) {
    if (other.hp <= 0) continue;
    const gap = Math.hypot(other.x - x, other.y - y) - other.type.size;
    // Am Rand noch die halbe Wirkung
    if (gap < radius) hurt(run, other, damage * (1 - 0.5 * Math.max(0, gap / radius)), { pierce: true, cause: 'blast', from: { x, y } });
  }
}

const inReach = (zombie, stats) => zombie.hp > 0 && zombie.x <= stats.range && zombie.x >= stats.near && zombie.x < SPAWN_X;

/** Das beste Ziel in Reichweite nach einer Bewertung. */
function findTarget(run, stats, rate) {
  let best = null;
  let most = -Infinity;
  for (const zombie of run.zombies) {
    if (!inReach(zombie, stats)) continue;
    const score = rate(zombie);
    if (score > most) {
      most = score;
      best = zombie;
    }
  }
  return best;
}
const byNearness = (zombie) => -zombie.x;
const byStrength = (zombie) => zombie.hp - zombie.x;

/** Wie viele Zombies stehen um diesen herum? */
function crowd(run, zombie, radius) {
  let n = 0;
  for (const other of run.zombies) {
    if (other.hp > 0 && Math.abs(other.x - zombie.x) < radius && Math.abs(other.y - zombie.y) < radius) n += Math.max(1, other.type.value || 12);
  }
  return n;
}

/** Schuss geradeaus: trifft das Ziel und dahinter weitere in der Linie. */
function shootLine(run, target, stats, options) {
  const hits = [target];
  if (stats.pierce) {
    const behind = run.zombies
      .filter((z) => z !== target && z.hp > 0 && z.x >= target.x && z.x < stats.range + 1.5 && Math.abs(z.y - target.y) < z.type.size + 0.1)
      .sort((a, b) => a.x - b.x);
    hits.push(...behind.slice(0, stats.pierce));
  }
  const critical = stats.crit && random(run) < stats.crit;
  hits.forEach((zombie, i) => {
    const boss = zombie.type.boss ? 1 + stats.bossDamage : 1;
    hurt(run, zombie, stats.damage * (critical ? 4 : 1) * boss * 0.7 ** i, options);
  });
  return hits.at(-1);
}

function fire(run, slot, gun, dt) {
  const stats = weaponStats(run, gun);
  gun.wait -= dt;
  if (gun.wait > 0) return;

  if (gun.kind === 'moerser' || gun.kind === 'rakete') {
    const candidates = run.zombies.filter((z) => inReach(z, stats));
    if (!candidates.length) {
      gun.wait = 0.1;
      return;
    }
    gun.wait += stats.cooldown;
    const used = [];
    for (let shot = 0; shot < stats.targets; shot += 1) {
      // Stichprobe statt aller Paare: der dichteste Haufen unter einigen Kandidaten
      let best = null;
      let most = -Infinity;
      for (let i = 0; i < Math.min(14, candidates.length); i += 1) {
        const zombie = candidates.length <= 14 ? candidates[i] : pick(run, candidates);
        const again = used.some((u) => Math.hypot(u.x - zombie.x, u.y - zombie.y) < stats.splash);
        const score = crowd(run, zombie, stats.splash * 0.8) - (again ? 1e6 : 0);
        if (score > most) {
          most = score;
          best = zombie;
        }
      }
      used.push(best);
      const flight = gun.kind === 'moerser' ? 1.3 : 0.25 + best.x / 14;
      const lead = best.attacking ? 0 : best.speed * flight * 0.9;
      run.shells.push({ id: run.nextId, kind: gun.kind, slot, tx: Math.max(0.4, best.x - lead), ty: best.y, age: -shot * 0.18, flight, damage: stats.damage, splash: stats.splash });
      run.nextId += 1;
    }
    run.events.push({ type: 'fire', slot, kind: gun.kind, x: used[0].x, y: used[0].y });
    return;
  }

  const target = findTarget(run, stats, gun.kind === 'scharf' ? byStrength : byNearness);
  if (!target) {
    gun.wait = 0;
    return;
  }
  gun.wait += stats.cooldown;

  if (gun.kind === 'flammen') {
    for (const zombie of run.zombies) {
      if (!inReach(zombie, stats) || Math.abs(zombie.y - target.y) > 1.2) continue;
      hurt(run, zombie, stats.damage * stats.cooldown, { pierce: true, cause: 'fire' });
      if (stats.afterburn) Object.assign(zombie, { burn: Math.max(zombie.burn, stats.damage * 0.5), burnFor: stats.afterburn });
      else zombie.burnFor = Math.max(zombie.burnFor, 0.4);
    }
    run.events.push({ type: 'fire', slot, kind: 'flammen', x: stats.range, y: target.y });
    return;
  }
  const miss = stats.spread && random(run) < stats.spread;
  const end = miss
    ? { x: target.x + random(run) * 2, y: target.y + (random(run) - 0.5) * 1.6 }
    : shootLine(run, target, stats, { pierce: gun.kind === 'scharf' });
  run.events.push({ type: 'fire', slot, kind: gun.kind, x: end.x, y: end.y, miss });
}

// --- Spezialangriffe ---

/** Die Stelle mit den meisten Zombies in Reichweite eines Angriffs, für Unentschlossene. */
export function densestSpot(run) {
  let best = 5;
  let most = -1;
  for (const zombie of run.zombies) {
    if (zombie.x > SPAWN_X - 1) continue;
    const n = crowd(run, zombie, 2) - zombie.x * 0.1;
    if (n > most) {
      most = n;
      best = zombie.x;
    }
  }
  return best;
}

/** x: gewählte Stelle auf der Straße, nur für Angriffe mit Zielpunkt. */
export function useSpecial(run, id, x = 6) {
  if (run.phase !== 'wave' || run.specials[id] === undefined || run.specials[id] > 0) return false;
  const special = specialById.get(id);
  run.specials[id] = specialCooldown(run, id);
  const damage = special.damage * healthScale(run) ** 0.8 * factor(run, null, 'specialDamage');
  const middle = Math.max(1.5, Math.min(SPAWN_X - 1.5, x));
  if (id === 'luftschlag') {
    for (let i = 0; i < special.bombs; i += 1) {
      const tx = Math.max(0.8, middle + (i - (special.bombs - 1) / 2) * 0.95);
      run.shells.push({ id: run.nextId, kind: 'bombe', tx, ty: (random(run) - 0.5) * 1.8, age: -i * 0.1, flight: special.delay, damage, splash: special.splash });
      run.nextId += 1;
    }
  } else if (id === 'napalm') {
    run.shells.push({ id: run.nextId, kind: 'napalm', tx: middle, ty: 0, age: 0, flight: special.delay, damage, splash: special.width });
    run.nextId += 1;
  } else {
    run.heli = { left: special.seconds, wait: 1, damage };
  }
  run.events.push({ type: 'special', id, x: middle });
  return true;
}

function runSpecials(run, dt) {
  for (const id of Object.keys(run.specials)) run.specials[id] = Math.max(0, run.specials[id] - dt);
  for (const flames of run.fires) {
    flames.left -= dt;
    for (const zombie of run.zombies) {
      if (zombie.hp <= 0 || Math.abs(zombie.x - flames.x) > flames.width) continue;
      zombie.burnFor = Math.max(zombie.burnFor, 0.4);
      hurt(run, zombie, flames.damage * dt, { pierce: true, cause: 'fire' });
    }
  }
  run.fires = run.fires.filter((flames) => flames.left > 0);
  const { heli } = run;
  if (!heli) return;
  heli.left -= dt;
  heli.wait -= dt;
  while (heli.wait <= 0) {
    heli.wait += specialById.get('heli').cooldownShot;
    const targets = run.zombies.filter((z) => z.hp > 0 && z.x < SPAWN_X);
    if (!targets.length) break;
    const target = pick(run, targets);
    hurt(run, target, heli.damage, { pierce: true });
    run.events.push({ type: 'heliShot', x: target.x, y: target.y });
  }
  if (heli.left <= 0) run.heli = null;
}

function damageWall(run, amount) {
  run.wall = Math.max(0, run.wall - amount);
  run.wallHit = 0.2;
}

// Raster für das Gedränge; wird je Schritt neu gefüllt
const CELL = 0.5;
const COLS = Math.ceil((SPAWN_X + 3) / CELL);
const ROWS = Math.ceil((HALF_DEPTH * 2) / CELL);
const grid = Array.from({ length: COLS * ROWS }, () => []);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const colOf = (x) => clamp(Math.floor(x / CELL), 0, COLS - 1);
const rowOf = (y) => clamp(Math.floor((y + HALF_DEPTH) / CELL), 0, ROWS - 1);

function moveZombies(run, dt) {
  const slow = 1 - baseValue(run, 'draht');
  const thorns = factorCached(run, 'thorns');
  for (const cell of grid) cell.length = 0;
  for (const zombie of run.zombies) grid[colOf(zombie.x) + rowOf(zombie.y) * COLS].push(zombie);

  for (const zombie of run.zombies) {
    const { type } = zombie;
    zombie.px = zombie.x;
    zombie.py = zombie.y;
    zombie.hit = Math.max(0, zombie.hit - dt);
    if (zombie.burnFor > 0) {
      zombie.burnFor -= dt;
      if (zombie.burn) hurt(run, zombie, zombie.burn * dt, { pierce: true, cause: 'fire' });
      if (zombie.hp <= 0) continue;
    }

    const front = 0.2 + type.size;
    const stop = type.reach ?? front;
    zombie.attacking = zombie.x <= stop + 0.1;
    if (zombie.attacking) {
      zombie.wait -= dt;
      if (zombie.wait <= 0) {
        zombie.wait += 1;
        if (type.reach) {
          run.shells.push({ id: run.nextId, kind: 'speichel', x: zombie.x, y: zombie.y, tx: 0, ty: zombie.y, age: 0, flight: 0.9, harm: type.harm });
          run.nextId += 1;
          zombie.wait += 1.2;
        } else {
          damageWall(run, type.harm);
          run.events.push({ type: 'bite', y: zombie.y, big: type.harm > 5 });
          if (thorns) hurt(run, zombie, thorns * healthScale(run), { pierce: true });
        }
      }
    } else {
      const pace = zombie.speed * (zombie.x < WIRE_WIDTH ? slow : 1) * dt;
      zombie.x = Math.max(stop, zombie.x - pace);
      zombie.y += clamp(zombie.lane - zombie.y, -0.3, 0.3) * pace * 0.4;
    }

    // Im Gedränge auseinanderdrücken
    const col = colOf(zombie.x);
    const row = rowOf(zombie.y);
    const wide = type.size > 0.3 ? 2 : 1;
    for (let r = Math.max(0, row - wide); r <= Math.min(ROWS - 1, row + wide); r += 1) {
      for (let c = Math.max(0, col - wide); c <= Math.min(COLS - 1, col + wide); c += 1) {
        for (const other of grid[c + r * COLS]) {
          if (other === zombie) continue;
          const dx = zombie.x - other.x;
          const dy = zombie.y - other.y;
          const room = type.size + other.type.size;
          const d2 = dx * dx + dy * dy;
          if (d2 >= room * room) continue;
          const d = Math.sqrt(d2) || 0.01;
          // Schwere schieben Leichte weg, nicht umgekehrt
          const push = ((room - d) / d) * 0.65 * (other.type.size / room);
          zombie.x += dx * push * 0.8;
          zombie.y += (dy || 0.01) * push;
        }
      }
    }
    zombie.x = clamp(zombie.x, front, SPAWN_X + 2.5);
    zombie.y = clamp(zombie.y, -HALF_DEPTH + type.size, HALF_DEPTH - type.size);
    zombie.moved += Math.hypot(zombie.x - zombie.px, zombie.y - zombie.py);
  }
}

function runShell(run, shell, dt) {
  shell.age += dt;
  if (shell.age < shell.flight) return true;
  if (shell.kind === 'speichel') {
    damageWall(run, shell.harm);
    run.events.push({ type: 'splat', y: shell.ty });
  } else if (shell.kind === 'napalm') {
    run.fires.push({ x: shell.tx, width: shell.splash, damage: shell.damage, left: specialById.get('napalm').seconds });
    run.events.push({ type: 'napalm', x: shell.tx, width: shell.splash });
  } else {
    blast(run, shell.tx, shell.ty, shell.splash, shell.damage, shell.kind);
  }
  return false;
}

/** Ein fester Zeitschritt der laufenden Welle. */
export function step(run) {
  if (run.phase !== 'wave') return;
  const dt = STEP;
  run.time += dt;
  while (run.queue.length && run.queue[0].at <= run.time && run.zombies.length < MAX_ALIVE) spawn(run, run.queue.shift().kind);

  moveZombies(run, dt);
  run.slots.forEach((gun, slot) => { if (gun) fire(run, slot, gun, dt); });
  runSpecials(run, dt);
  if (run.shells.length) run.shells = run.shells.filter((shell) => runShell(run, shell, dt));

  if (run.mines.length) {
    run.mines = run.mines.filter((mine) => {
      if (!run.zombies.some((z) => z.hp > 0 && Math.abs(z.x - mine.x) < z.type.size + 0.15 && Math.abs(z.y - mine.y) < z.type.size + 0.15)) return true;
      blast(run, mine.x, mine.y, MINE_SPLASH, MINE_DAMAGE * healthScale(run), 'mine');
      return false;
    });
  }
  run.zombies = run.zombies.filter((z) => z.hp > 0);
  const repair = baseValue(run, 'werkstatt');
  if (repair && run.wall > 0) run.wall = Math.min(wallMaxCached(run), run.wall + repair * dt);

  if (run.wall <= 0) finish(run, 'lost');
  else if (!run.queue.length && !run.zombies.length) endWave(run);
}

/** Räumt auf, was nur während einer Welle gilt. */
function clear(run) {
  Object.assign(run, { shells: [], mines: [], queue: [], fires: [], heli: null });
  delete run.quick;
  for (const gun of run.slots) if (gun) gun.wait = 0;
}

function finish(run, phase) {
  clear(run);
  run.phase = phase;
  run.events.push({ type: phase });
}

function endWave(run) {
  clear(run);
  run.material += 25 + 4 * run.wave;
  run.wall = Math.min(wallMax(run), run.wall + (wallMax(run) - run.wall) * REPAIR_SHARE);
  if (run.wave + 1 >= TOTAL_WAVES) {
    run.wave += 1;
    finish(run, 'won');
    return;
  }
  run.events.push({ type: 'cleared' });
  run.phase = 'choice';
  run.choices = drawCards(run);
}

// --- Karten ---

function drawCards(run) {
  const pool = CARDS.filter((c) => (run.cards[c.id] ?? 0) < c.max
    && !(c.unlocks && run.known.includes(c.unlocks))
    && !(c.special && run.specials[c.special] !== undefined)
    && !(c.weapon && !run.known.includes(c.weapon)));
  const choices = [];
  // Am Anfang liegt sicher eine neue Waffe dabei
  if (run.known.length < 4) {
    const plans = pool.filter((c) => c.unlocks);
    if (plans.length) choices.push(pick(run, plans).id);
  }
  while (choices.length < run.choiceSize) {
    const rest = pool.filter((c) => !choices.includes(c.id));
    if (!rest.length) break;
    let roll = random(run) * rest.reduce((sum, c) => sum + RARITY_WEIGHT[c.rarity], 0);
    choices.push((rest.find((c) => (roll -= RARITY_WEIGHT[c.rarity]) < 0) ?? rest[0]).id);
  }
  return choices;
}

export function reroll(run) {
  if (run.phase !== 'choice' || run.rerolls < 1) return false;
  run.rerolls -= 1;
  run.choices = drawCards(run);
  return true;
}

export function choose(run, id) {
  if (run.phase !== 'choice' || !run.choices.includes(id)) return false;
  const card = cardById.get(id);
  const before = wallMax(run);
  run.cards[id] = (run.cards[id] ?? 0) + 1;
  if (card.unlocks) run.known.push(card.unlocks);
  if (card.special) run.specials[card.special] = 0;
  run.wall = Math.min(wallMax(run), run.wall + wallMax(run) - before + (card.heal ?? 0));
  run.choices = [];
  run.phase = 'build';
  run.wave += 1;
  return true;
}

// --- Ende eines Einsatzes ---

export const wavesDone = (run) => (run.phase === 'won' ? TOTAL_WAVES : run.wave + (run.phase === 'choice' ? 1 : 0));

export function medalsFor(run) {
  const n = wavesDone(run);
  return Math.round((n * 2 + n * n * 0.12 + (run.phase === 'won' ? 25 : 0)) * (1 + THREAT_MEDALS * (run.threat - 1)));
}

/** Schreibt das Ergebnis gut und gibt die verdienten Orden zurück. */
export function settle(meta, run) {
  const medals = medalsFor(run);
  meta.medals += medals;
  meta.best = Math.max(meta.best, wavesDone(run));
  if (run.phase === 'won') {
    meta.wins += 1;
    meta.threat = Math.max(meta.threat, run.threat + 1);
  }
  return medals;
}

// --- Spielstand ---

/** run nur zwischen den Wellen speichern. */
export const serialize = (meta, run) => JSON.stringify({ game: 'horde', version: 1, meta, run: run && { ...run, events: [], zombies: [] } });

export function deserialize(text) {
  const raw = JSON.parse(text);
  if (raw?.game !== 'horde' || raw.version !== 1) throw new Error('Kein Spielstand von Sperrzone');
  const whole = (value, min = 0) => (Number.isFinite(value) ? Math.max(min, Math.floor(value)) : min);
  const meta = newMeta();
  meta.medals = whole(raw.meta?.medals);
  meta.threat = whole(raw.meta?.threat, 1);
  meta.best = whole(raw.meta?.best);
  meta.wins = whole(raw.meta?.wins);
  for (const h of HEADQUARTERS) {
    const level = Math.min(h.costs.length, whole(raw.meta?.hq?.[h.id]));
    if (level) meta.hq[h.id] = level;
  }
  const { run } = raw;
  // Ein Einsatz aus einer unpassenden Fassung wird verworfen, der Fortschritt bleibt.
  const usable = run?.version === 1 && ['build', 'choice'].includes(run.phase) && run.waves?.length === TOTAL_WAVES && run.wave < TOTAL_WAVES
    && run.slots?.length === FLOORS && run.slots.every((g) => g === null || (weaponById.has(g.kind) && g.level >= 1 && g.level <= MAX_LEVEL))
    && run.known?.every((id) => weaponById.has(id)) && Object.keys(run.specials ?? { fehlt: 0 }).every((id) => specialById.has(id)) && BASE.every((b) => b.value[run.base?.[b.id]] !== undefined)
    && Object.keys(run.cards ?? {}).every((id) => cardById.has(id)) && run.choices?.every((id) => cardById.has(id));
  return { meta, run: usable ? run : null };
}

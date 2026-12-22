// Spiellogik ohne Bezug zur Oberfläche. Läuft in festen Schritten, damit gleiche Eingaben
// immer zum gleichen Ergebnis führen.
import {
  CARDS, ENEMIES, HEALTH_GROWTH, ISLANDS, MAX_LEVEL, NIGHT_EMBER, NIGHT_HEALTH, HILL_RANGE, RARITY_WEIGHT, SELL_SHARE,
  SHRINE, START_GOLD, START_LIVES, TOWERS, VEIN_DAMAGE, WAVES_PER_ISLAND,
} from './data.js';
import { along, between, createMap, isBuildable, pick, random, tileAt } from './map.js';

export const STEP = 1 / 30;
const AURA_TICK = 0.25;

const towerById = new Map(TOWERS.map((t) => [t.id, t]));
const enemyById = new Map(ENEMIES.map((e) => [e.id, e]));
const cardById = new Map(CARDS.map((c) => [c.id, c]));

// --- Dauerhafter Fortschritt ---

export const newMeta = () => ({ ember: 0, shrine: {}, night: 1, best: 0, wins: 0 });

export const shrineLevel = (meta, id) => meta.shrine[id] ?? 0;
const shrineBonus = (meta, id) => shrineLevel(meta, id) * SHRINE.find((s) => s.id === id).step;
export const shrineCost = (meta, id) => SHRINE.find((s) => s.id === id).costs[shrineLevel(meta, id)] ?? null;

export function buyShrine(meta, id) {
  const cost = shrineCost(meta, id);
  if (cost === null || cost > meta.ember) return false;
  meta.ember -= cost;
  meta.shrine[id] = shrineLevel(meta, id) + 1;
  return true;
}

// --- Neue Nacht ---

export function newRun(meta, { seed = Math.floor(Math.random() * 2 ** 31), night = 1 } = {}) {
  const lives = START_LIVES + shrineBonus(meta, 'leben');
  const run = {
    version: 1,
    rng: seed,
    night,
    island: 0,
    wave: 0, // innerhalb der Insel
    phase: 'build', // build, wave, choice, won, lost
    gold: START_GOLD + shrineBonus(meta, 'gold'),
    lives,
    rerolls: shrineBonus(meta, 'wurf'),
    choiceSize: 3 + shrineBonus(meta, 'karte'),
    power: 1 + shrineBonus(meta, 'schaden'),
    known: TOWERS.filter((t) => t.start).map((t) => t.id),
    cards: {},
    choices: [],
    towers: [],
    enemies: [],
    shots: [],
    queue: [], // noch nicht erschienene Schatten: { kind, at }
    time: 0,
    nextId: 1,
    kills: 0,
    map: null,
    waves: [],
    events: [], // für die Darstellung, wird dort geleert
  };
  if (shrineLevel(meta, 'plan')) run.known.push(pick(run, TOWERS.filter((t) => !t.start)).id);
  enterIsland(run);
  return run;
}

function enterIsland(run) {
  run.map = createMap(run);
  run.waves = Array.from({ length: WAVES_PER_ISLAND }, (_, i) => createWave(run, i));
  run.towers = [];
  run.wave = 0;
}

export const waveNumber = (run) => run.island * WAVES_PER_ISLAND + run.wave;
export const TOTAL_WAVES = ISLANDS.length * WAVES_PER_ISLAND;

/** Eine Welle ist eine Liste von Gruppen: { kind, count, gap }. */
function createWave(run, index) {
  const n = run.island * WAVES_PER_ISLAND + index;
  const boss = index === WAVES_PER_ISLAND - 1;
  const budget = (8 + n * 3.6 + n * n * 0.2) * (boss ? 0.6 : 1);
  const kinds = ENEMIES.filter((e) => e.from <= n);
  const groups = [];
  const size = n === 0 ? 1 : between(run, 2, 3);
  for (let i = 0; i < size; i += 1) {
    // Neue Arten kommen in der Welle, in der sie freigeschaltet werden, sicher vor
    const kind = i === 0 ? kinds.find((e) => e.from === n) ?? pick(run, kinds) : pick(run, kinds);
    groups.push({ kind: kind.id, count: Math.max(1, Math.round(budget / size / kind.value)), gap: kind.id === 'schwarm' ? 0.28 : 0.75 / kind.speed ** 0.7 });
  }
  if (boss) groups.push({ kind: 'boss', count: 1, gap: 1 });
  return groups;
}

// --- Werte aus Karten ---

function cardList(run, towerId) {
  return Object.entries(run.cards)
    .map(([id, count]) => [cardById.get(id), count])
    .filter(([card]) => !card.tower || card.tower === towerId);
}
const factor = (run, towerId, key) => cardList(run, towerId).reduce((f, [c, n]) => f * (c[key] ?? 1) ** n, 1);
const bonus = (run, towerId, key) => cardList(run, towerId).reduce((sum, [c, n]) => sum + (c[key] ?? 0) * n, 0);

// Werte ändern sich nur durch Karten, Stufe, Feld und Notlage; dazwischen gilt das letzte Ergebnis.
const statsCache = new WeakMap();

/** Alle wirksamen Werte eines Turms, auch für einen, der erst gebaut werden soll. */
export function towerStats(run, tower) {
  let cache = statsCache.get(run);
  const state = `${JSON.stringify(run.cards)}${run.lives <= 5}`;
  if (cache?.state !== state || cache.map !== run.map) {
    cache = { state, map: run.map, values: new Map() };
    statsCache.set(run, cache);
  }
  return cachedStats(run, cache.values, tower);
}

function cachedStats(run, values, tower) {
  const key = `${tower.kind}${tower.level}${tileAt(run.map, tower.x, tower.y)}`;
  if (!values.has(key)) values.set(key, computeStats(run, tower));
  return values.get(key);
}

function computeStats(run, { kind, level, x, y }) {
  const base = towerById.get(kind);
  const tile = tileAt(run.map, x, y);
  const lastStand = run.lives <= 5 ? 1 + bonus(run, kind, 'lastStand') : 1;
  const rate = factor(run, kind, 'rate');
  return {
    damage: base.damage[level - 1] * factor(run, kind, 'damage') * run.power * lastStand * (tile === 'c' ? VEIN_DAMAGE : 1),
    range: base.range * factor(run, kind, 'range') * (tile === 'h' ? HILL_RANGE : 1),
    rate,
    cooldown: base.cooldown ? base.cooldown / rate : 0,
    slow: base.slow ? Math.min(0.8, base.slow[level - 1] + bonus(run, kind, 'slow')) : 0,
    splash: base.splash ? base.splash * factor(run, kind, 'splash') : 0,
    jumps: base.jumps ? base.jumps + bonus(run, kind, 'jumps') : 0,
    heat: base.heat ? base.heat * factor(run, kind, 'heat') : 0,
    targets: 1 + bonus(run, kind, 'targets'),
  };
}

// --- Bauen ---

export const buildCost = (run, kind) => Math.round(towerById.get(kind).cost * factor(run, null, 'cost'));
export function upgradeCost(run, tower) {
  if (tower.level >= MAX_LEVEL) return null;
  return Math.round(towerById.get(tower.kind).upgrade[tower.level - 1] * factor(run, null, 'cost'));
}
export const sellValue = (tower) => Math.floor(tower.spent * SELL_SHARE);
export const towerAt = (run, x, y) => run.towers.find((t) => t.x === x && t.y === y);

const canBuildNow = (run) => run.phase === 'build' || run.phase === 'wave';

export function build(run, kind, x, y) {
  if (!canBuildNow(run) || !run.known.includes(kind) || !isBuildable(run.map, x, y) || towerAt(run, x, y)) return null;
  const cost = buildCost(run, kind);
  if (cost > run.gold) return null;
  run.gold -= cost;
  const tower = { id: run.nextId, kind, x, y, level: 1, spent: cost, wait: 0, shots: 0, heat: [] };
  run.nextId += 1;
  run.towers.push(tower);
  run.events.push({ type: 'build', tower });
  return tower;
}

export function upgrade(run, tower) {
  const cost = upgradeCost(run, tower);
  if (!canBuildNow(run) || cost === null || cost > run.gold) return false;
  run.gold -= cost;
  tower.spent += cost;
  tower.level += 1;
  run.events.push({ type: 'upgrade', tower });
  return true;
}

export function sell(run, tower) {
  if (!canBuildNow(run) || !run.towers.includes(tower)) return false;
  run.gold += sellValue(tower);
  run.towers = run.towers.filter((t) => t !== tower);
  run.events.push({ type: 'sell', tower });
  return true;
}

// --- Welle ---

export function startWave(run) {
  if (run.phase !== 'build') return false;
  run.phase = 'wave';
  run.time = 0;
  run.queue = [];
  let at = 0.5;
  for (const { kind, count, gap } of run.waves[run.wave]) {
    for (let i = 0; i < count; i += 1) {
      run.queue.push({ kind, at });
      at += gap;
    }
    at += 1.5;
  }
  return true;
}

function healthScale(run) {
  const n = waveNumber(run);
  return (1 + HEALTH_GROWTH[0] * n + HEALTH_GROWTH[1] * n * n) * (1 + NIGHT_HEALTH * (run.night - 1));
}

function spawn(run, kind) {
  const hp = enemyById.get(kind).hp * healthScale(run);
  const [x, y] = run.map.path[0];
  const enemy = { id: run.nextId, kind, hp, max: hp, distance: 0, x, y, slow: 0, burn: 0, burnFor: 0, stun: 0, hit: 0 };
  run.nextId += 1;
  run.enemies.push(enemy);
  run.events.push({ type: 'spawn', enemy });
}

/** pierce: Schaden, der Panzer ignoriert */
function hurt(run, enemy, amount, pierce = false) {
  if (enemy.hp <= 0) return;
  const type = enemyById.get(enemy.kind);
  let damage = amount;
  if (type.armor && !pierce) damage *= 1 - type.armor;
  if (type.boss) damage *= 1 + bonus(run, null, 'bossDamage');
  if (enemy.slow > 0) damage *= 1 + bonus(run, 'frost', 'brittle');
  enemy.hp -= damage;
  enemy.hit = 0.12;
  if (enemy.hp > 0) return;

  const { x, y } = enemy;
  run.kills += 1;
  run.gold += Math.round(type.gold * factor(run, null, 'gold'));
  run.events.push({ type: 'death', enemy, x, y });
  if (random(run) < bonus(run, null, 'explode')) {
    run.events.push({ type: 'explosion', x, y, radius: 1.2 });
    for (const other of inRange(run, x, y, 1.2)) hurt(run, other, enemy.max * 0.35, true);
  }
}

/** Lebende Schatten im Umkreis, der am weitesten gekommene zuerst. */
function inRange(run, x, y, range) {
  return run.enemies
    .filter((e) => e.hp > 0 && (e.x - x) ** 2 + (e.y - y) ** 2 <= range * range)
    .sort((a, b) => b.distance - a.distance);
}

function runTower(run, tower, dt) {
  const s = towerStats(run, tower);
  tower.wait -= dt;

  if (tower.kind === 'linse') {
    const targets = inRange(run, tower.x, tower.y, s.range).slice(0, s.targets);
    // heat merkt sich je Ziel, wie lange der Strahl schon darauf liegt
    tower.heat = targets.map((e) => ({ id: e.id, time: (tower.heat.find((h) => h.id === e.id)?.time ?? 0) + dt }));
    targets.forEach((e, i) => {
      const hot = 1 + (s.heat - 1) * Math.min(1, tower.heat[i].time / 2.5);
      hurt(run, e, s.damage * s.rate * hot * dt);
    });
    return;
  }
  if (tower.wait > 0) return;

  const targets = inRange(run, tower.x, tower.y, s.range);
  if (!targets.length) {
    tower.wait = 0;
    return;
  }
  switch (tower.kind) {
    case 'funke':
      tower.wait += s.cooldown;
      for (const target of targets.slice(0, s.targets)) {
        tower.shots += 1;
        const strong = bonus(run, 'funke', 'overload') && tower.shots % 5 === 0;
        run.shots.push({ id: run.nextId, kind: 'funke', x: tower.x, y: tower.y, target: target.id, damage: s.damage * (strong ? bonus(run, 'funke', 'overload') : 1), strong: Boolean(strong), age: 0 });
        run.nextId += 1;
      }
      run.events.push({ type: 'fire', tower });
      break;
    case 'flamme':
      tower.wait += AURA_TICK;
      for (const e of targets) {
        hurt(run, e, s.damage * s.rate * AURA_TICK, true);
        const afterburn = bonus(run, 'flamme', 'afterburn');
        if (afterburn) Object.assign(e, { burn: Math.max(e.burn, s.damage * 0.5), burnFor: afterburn });
      }
      run.events.push({ type: 'fire', tower });
      break;
    case 'frost':
      tower.wait += AURA_TICK;
      for (const e of targets) {
        hurt(run, e, s.damage * s.rate * AURA_TICK);
        if (!enemyById.get(e.kind).unslowed) {
          // Bosse lassen sich nur halb so stark bremsen
          const slow = enemyById.get(e.kind).boss ? s.slow / 2 : s.slow;
          e.slow = Math.max(e.slow, slow);
          e.slowFor = AURA_TICK * 1.6;
        }
      }
      break;
    case 'donner': {
      tower.wait += s.cooldown;
      const hit = [targets[0]];
      while (hit.length <= s.jumps) {
        const from = hit.at(-1);
        const next = inRange(run, from.x, from.y, 1.6).find((e) => !hit.includes(e));
        if (!next) break;
        hit.push(next);
      }
      const stun = bonus(run, 'donner', 'stun');
      const points = hit.map(({ x, y }) => ({ x, y }));
      hit.forEach((e, i) => {
        hurt(run, e, s.damage * 0.85 ** i);
        if (stun && !enemyById.get(e.kind).boss) e.stun = Math.max(e.stun, stun);
      });
      run.events.push({ type: 'lightning', tower, points });
      break;
    }
    case 'moerser': {
      tower.wait += s.cooldown;
      // Vorhalten: dorthin zielen, wo das Ziel beim Einschlag ist
      const flight = 0.9;
      const type = enemyById.get(targets[0].kind);
      const at = along(run.map, targets[0].distance + type.speed * (1 - targets[0].slow) * flight);
      run.shots.push({ id: run.nextId, kind: 'moerser', x: tower.x, y: tower.y, tx: at.x, ty: at.y, flight, damage: s.damage, splash: s.splash, age: 0 });
      run.nextId += 1;
      run.events.push({ type: 'fire', tower });
      break;
    }
    default:
  }
}

function runShot(run, shot, dt) {
  shot.age += dt;
  if (shot.kind === 'moerser') {
    if (shot.age < shot.flight) return true;
    run.events.push({ type: 'explosion', x: shot.tx, y: shot.ty, radius: shot.splash, moon: true });
    for (const e of inRange(run, shot.tx, shot.ty, shot.splash)) hurt(run, e, shot.damage, true);
    return false;
  }
  const target = run.enemies.find((e) => e.id === shot.target && e.hp > 0);
  if (!target) return false;
  const at = target;
  const dx = at.x - shot.x;
  const dy = at.y - shot.y;
  const gap = Math.hypot(dx, dy);
  const reach = 11 * dt;
  if (gap <= reach) {
    run.events.push({ type: 'hit', x: at.x, y: at.y, strong: shot.strong });
    hurt(run, target, shot.damage);
    return false;
  }
  shot.x += (dx / gap) * reach;
  shot.y += (dy / gap) * reach;
  return true;
}

/** Ort und Laufrichtung auf dem Weg. */
export const pathAt = (run, distance) => along(run.map, distance);

/** Ein fester Zeitschritt der laufenden Welle. */
export function step(run) {
  if (run.phase !== 'wave') return;
  const dt = STEP;
  run.time += dt;
  while (run.queue.length && run.queue[0].at <= run.time) spawn(run, run.queue.shift().kind);

  const end = run.map.path.length - 1;
  for (const e of run.enemies) {
    e.px = e.x; // vorige Stelle, damit die Darstellung weich überblenden kann
    e.py = e.y;
    e.hit = Math.max(0, e.hit - dt);
    if (e.burnFor > 0) {
      e.burnFor -= dt;
      hurt(run, e, e.burn * dt, true);
    }
    if (e.slowFor > 0) e.slowFor -= dt;
    else e.slow = 0;
    if (e.stun > 0) e.stun -= dt;
    else e.distance += enemyById.get(e.kind).speed * (1 - e.slow) * dt;
    ({ x: e.x, y: e.y } = along(run.map, e.distance));
    if (e.hp > 0 && e.distance >= end) {
      const { harm } = enemyById.get(e.kind);
      run.lives = Math.max(0, run.lives - harm);
      e.hp = 0;
      run.events.push({ type: 'breach', harm });
    }
  }
  for (const tower of run.towers) runTower(run, tower, dt);
  run.shots = run.shots.filter((shot) => runShot(run, shot, dt));
  run.enemies = run.enemies.filter((e) => e.hp > 0);

  if (run.lives <= 0) finish(run, 'lost');
  else if (!run.queue.length && !run.enemies.length) endWave(run);
}

function finish(run, phase) {
  run.phase = phase;
  run.enemies = [];
  run.shots = [];
  run.queue = [];
  run.events.push({ type: phase });
}

function endWave(run) {
  run.shots = [];
  const n = waveNumber(run);
  const interest = Math.min(50, Math.floor(run.gold * bonus(run, null, 'interest')));
  run.gold += 22 + 3 * n + interest;
  run.events.push({ type: 'cleared' });
  if (n + 1 >= TOTAL_WAVES) {
    run.wave += 1;
    finish(run, 'won');
    return;
  }
  run.phase = 'choice';
  run.choices = drawCards(run);
}

// --- Karten ---

function drawCards(run) {
  const pool = CARDS.filter((c) => (run.cards[c.id] ?? 0) < c.max
    && !(c.blueprint && run.known.includes(c.blueprint))
    && !(c.tower && !run.known.includes(c.tower)));
  const choices = [];
  // In den ersten Wellen liegt sicher ein Bauplan dabei
  if (run.known.length < 4) {
    const plans = pool.filter((c) => c.blueprint);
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
  run.cards[id] = (run.cards[id] ?? 0) + 1;
  if (card.blueprint) run.known.push(card.blueprint);
  if (card.heal) run.lives += card.heal;
  run.choices = [];
  run.phase = 'build';
  run.wave += 1;
  if (run.wave >= WAVES_PER_ISLAND) {
    // Auf zur nächsten Insel: die Türme werden zum vollen Preis eingetauscht
    run.gold += run.towers.reduce((sum, t) => sum + t.spent, 0);
    run.island += 1;
    enterIsland(run);
    run.events.push({ type: 'island' });
  }
  return true;
}

// --- Ende einer Nacht ---

/** Geschaffte Wellen dieser Nacht. */
export const wavesDone = (run) => (run.phase === 'won' ? TOTAL_WAVES : waveNumber(run) + (run.phase === 'choice' ? 1 : 0));

export function emberFor(run) {
  const n = wavesDone(run);
  return Math.round((n * 2 + n * n * 0.12 + (run.phase === 'won' ? 25 : 0)) * (1 + NIGHT_EMBER * (run.night - 1)));
}

/** Schreibt das Ergebnis gut und gibt die verdiente Glut zurück. */
export function settle(meta, run) {
  const ember = emberFor(run);
  meta.ember += ember;
  meta.best = Math.max(meta.best, wavesDone(run));
  if (run.phase === 'won') {
    meta.wins += 1;
    meta.night = Math.max(meta.night, run.night + 1);
  }
  return ember;
}

// --- Spielstand ---

/** run nur zwischen den Wellen speichern; während einer Welle gilt der Stand davor. */
export const serialize = (meta, run) => JSON.stringify({ game: 'licht', version: 1, meta, run: run && { ...run, events: [] } });

export function deserialize(text) {
  const raw = JSON.parse(text);
  if (raw?.game !== 'licht' || raw.version !== 1) throw new Error('Kein Spielstand von Letztes Licht');
  const whole = (value, min = 0) => (Number.isFinite(value) ? Math.max(min, Math.floor(value)) : min);
  const meta = newMeta();
  meta.ember = whole(raw.meta?.ember);
  meta.night = whole(raw.meta?.night, 1);
  meta.best = whole(raw.meta?.best);
  meta.wins = whole(raw.meta?.wins);
  for (const s of SHRINE) {
    const level = Math.min(s.costs.length, whole(raw.meta?.shrine?.[s.id]));
    if (level) meta.shrine[s.id] = level;
  }
  const run = raw.run;
  // Eine Nacht aus einer unpassenden Fassung wird verworfen, der Fortschritt bleibt.
  const usable = run?.version === 1 && ['build', 'choice'].includes(run.phase)
    && run.island < ISLANDS.length && run.map?.path?.length > 1 && run.waves?.length === WAVES_PER_ISLAND
    && run.known?.every((id) => towerById.has(id)) && run.towers?.every((t) => towerById.has(t.kind))
    && Object.keys(run.cards ?? {}).every((id) => cardById.has(id)) && run.choices?.every((id) => cardById.has(id));
  return { meta, run: usable ? run : null };
}

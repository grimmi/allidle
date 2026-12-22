// Spiellogik ohne Bezug zur Oberfläche.
import {
  COST_GROWTH, MACHINES, MAX_OFFLINE_SECONDS, PATENT_BASE, PATENT_BONUS, UPGRADES,
} from './data.js';

const machineById = new Map(MACHINES.map((m) => [m.id, m]));
const upgradeById = new Map(UPGRADES.map((u) => [u.id, u]));

export function newGame(now = Date.now()) {
  return {
    version: 1,
    money: 0,
    runEarned: 0, // Umsatz der aktuellen Firma
    lifetimeEarned: 0, // Umsatz über alle Firmen hinweg
    clicks: 0,
    patents: 0,
    machines: Object.fromEntries(MACHINES.map((m) => [m.id, 0])),
    upgrades: [],
    lastTick: now,
  };
}

function earn(state, amount) {
  state.money += amount;
  state.runEarned += amount;
  state.lifetimeEarned += amount;
}

// --- Einnahmen ---

export function globalFactor(state) {
  let factor = 1 + state.patents * PATENT_BONUS;
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    if (u.factor && !u.machine) factor *= u.factor;
  }
  return factor;
}

/** Einnahmen pro Sekunde für ein Stück dieser Maschine. */
export function unitRate(state, machineId) {
  let rate = machineById.get(machineId).rate * globalFactor(state);
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    if (u.machine === machineId) rate *= u.factor;
  }
  return rate;
}

export function totalRate(state) {
  return MACHINES.reduce((sum, m) => sum + state.machines[m.id] * unitRate(state, m.id), 0);
}

export function clickValue(state) {
  let base = 1 + state.patents * PATENT_BONUS;
  let share = 0;
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    base *= u.clickFactor ?? 1;
    share += u.clickShare ?? 0;
  }
  return base + share * totalRate(state);
}

export function click(state) {
  const value = clickValue(state);
  earn(state, value);
  state.clicks += 1;
  return value;
}

/**
 * Rechnet die Zeit seit dem letzten Aufruf ab, egal ob 100 ms oder eine ganze Nacht.
 * Eine zurückgestellte Uhr bringt nichts, kostet aber auch nichts.
 */
export function advance(state, now = Date.now()) {
  const elapsed = Math.max(0, (now - state.lastTick) / 1000);
  const seconds = Math.min(elapsed, MAX_OFFLINE_SECONDS);
  const earned = totalRate(state) * seconds;
  earn(state, earned);
  state.lastTick = now;
  return { elapsed, seconds, earned };
}

// --- Maschinen ---

export function machineCost(state, machineId, amount = 1) {
  const owned = state.machines[machineId];
  const first = machineById.get(machineId).cost * COST_GROWTH ** owned;
  return Math.ceil((first * (COST_GROWTH ** amount - 1)) / (COST_GROWTH - 1) - 1e-6);
}

export function maxAffordable(state, machineId) {
  const first = machineById.get(machineId).cost * COST_GROWTH ** state.machines[machineId];
  let n = Math.floor(Math.log((state.money * (COST_GROWTH - 1)) / first + 1) / Math.log(COST_GROWTH));
  // Rundungsfehler an der Grenze ausgleichen
  while (n > 0 && machineCost(state, machineId, n) > state.money) n -= 1;
  while (machineCost(state, machineId, n + 1) <= state.money) n += 1;
  return n;
}

export function buyMachine(state, machineId, amount = 1) {
  const cost = machineCost(state, machineId, amount);
  if (amount < 1 || cost > state.money) return false;
  state.money -= cost;
  state.machines[machineId] += amount;
  return true;
}

// --- Upgrades ---

export function isUnlocked(state, upgrade) {
  return upgrade.machine
    ? state.machines[upgrade.machine] >= upgrade.count
    : state.runEarned >= upgrade.earned;
}

export function availableUpgrades(state) {
  return UPGRADES
    .filter((u) => !state.upgrades.includes(u.id) && isUnlocked(state, u))
    .sort((a, b) => a.cost - b.cost);
}

export function buyUpgrade(state, upgradeId) {
  const u = upgradeById.get(upgradeId);
  if (!u || state.upgrades.includes(u.id) || !isUnlocked(state, u) || u.cost > state.money) return false;
  state.money -= u.cost;
  state.upgrades.push(u.id);
  return true;
}

// --- Prestige: Firma verkaufen, Patente behalten ---

export function patentGain(state) {
  return Math.max(0, Math.floor(Math.sqrt(state.lifetimeEarned / PATENT_BASE)) - state.patents);
}

/** Gesamtumsatz, ab dem ein Verkauf ein weiteres Patent bringt. */
export function nextPatentAt(state) {
  return PATENT_BASE * (state.patents + patentGain(state) + 1) ** 2;
}

export function sellCompany(state) {
  const gain = patentGain(state);
  if (gain < 1) return 0;
  const { lifetimeEarned, clicks, patents, lastTick } = state;
  Object.assign(state, newGame(lastTick), { lifetimeEarned, clicks, patents: patents + gain });
  return gain;
}

// --- Spielstand ---

export function serialize(state) {
  return btoa(JSON.stringify(state));
}

/** Liest einen Spielstand und wirft einen Fehler, wenn er nicht brauchbar ist. */
export function deserialize(text, now = Date.now()) {
  const raw = JSON.parse(atob(text.trim()));
  if (raw?.version !== 1) throw new Error('Unbekannte Spielstand-Version');
  const number = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);
  const state = newGame(now);
  for (const key of ['money', 'runEarned', 'lifetimeEarned']) state[key] = number(raw[key]);
  for (const key of ['clicks', 'patents']) state[key] = Math.floor(number(raw[key]));
  for (const m of MACHINES) state.machines[m.id] = Math.floor(number(raw.machines?.[m.id]));
  if (Array.isArray(raw.upgrades)) {
    state.upgrades = [...new Set(raw.upgrades)].filter((id) => upgradeById.has(id));
  }
  if (Number.isFinite(raw.lastTick)) state.lastTick = raw.lastTick;
  return state;
}

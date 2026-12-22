// Spiellogik ohne Bezug zur Oberfläche.
import {
  ACHIEVEMENT_BONUS, ACHIEVEMENTS, AUTO_BUY_SHARE, BOOST_FACTOR, BOOST_SECONDS, COST_GROWTH,
  FOCUSES, MACHINES, ORDER_FIRST_GAP, ORDER_FROM_REVENUE, ORDER_GAP, ORDER_NAMES,
  ORDER_OFFER_SECONDS, PATENT_BASE, PATENT_BONUS, PATENT_UPGRADES, RUSH_GOAL, RUSH_REWARD_SECONDS, RUSH_SECONDS,
  UPGRADES,
} from './data.js';

const machineById = new Map(MACHINES.map((m) => [m.id, m]));
const upgradeById = new Map(UPGRADES.map((u) => [u.id, u]));
const patentUpgradeById = new Map(PATENT_UPGRADES.map((u) => [u.id, u]));

export function newGame(now = Date.now()) {
  return {
    version: 1,
    money: 0,
    runEarned: 0, // Umsatz der aktuellen Firma
    lifetimeEarned: 0, // Umsatz über alle Firmen hinweg
    clicks: 0,
    patents: 0, // alle je verdienten, auch die ausgegebenen
    patentUpgrades: {}, // id → gekaufte Stufe
    autoBuy: true, // Einkaufsabteilung eingeschaltet
    sales: 0,
    focus: null, // Ausrichtung dieser Firma, id aus FOCUSES
    focusesSold: [], // Ausrichtungen, mit denen schon verkauft wurde
    ordersDone: 0,
    achievements: [],
    machines: Object.fromEntries(MACHINES.map((m) => [m.id, 0])),
    upgrades: [],
    order: null, // laufender Großauftrag, siehe updateOrders()
    nextOrderAt: 0, // 0 = noch keiner geplant
    lastTick: now,
  };
}

function earn(state, amount) {
  state.money += amount;
  state.runEarned += amount;
  state.lifetimeEarned += amount;
}

// --- Ausrichtung ---

const NO_FOCUS = {};
const focusOf = (state) => FOCUSES.find((f) => f.id === state.focus) ?? NO_FOCUS;
const focusMachine = (state, id, key) => {
  const { machines } = focusOf(state);
  return (machines?.[id] ?? machines?.all)?.[key] ?? 1;
};

/** Erst wer schon einmal verkauft hat, wählt eine Ausrichtung, und zwar einmal je Firma. */
export const canChooseFocus = (state) => state.sales > 0 && state.focus === null;

export function chooseFocus(state, id) {
  if (!canChooseFocus(state) || !FOCUSES.some((f) => f.id === id)) return false;
  state.focus = id;
  return true;
}

// --- Patent-Laden ---

export const patentLevel = (state, id) => state.patentUpgrades[id] ?? 0;

/** Wirkung einer dauerhaften Verbesserung auf ihrer aktuellen oder einer anderen Stufe. */
export function patentValue(state, id, level = patentLevel(state, id)) {
  const u = patentUpgradeById.get(id);
  return u.values ? u.values[level] : u.factor ** level;
}

/** Preis der Stufe nach level, null wenn es keine mehr gibt. */
function patentPrice(upgrade, level) {
  return upgrade.costs ? upgrade.costs[level] ?? null : Math.ceil(upgrade.cost * upgrade.growth ** level);
}

export const patentUpgradeCost = (state, id) =>
  patentPrice(patentUpgradeById.get(id), patentLevel(state, id));

export function freePatents(state) {
  let spent = 0;
  for (const u of PATENT_UPGRADES) {
    for (let level = 0; level < patentLevel(state, u.id); level += 1) spent += patentPrice(u, level);
  }
  return state.patents - spent;
}

export function buyPatentUpgrade(state, id) {
  if (!patentUpgradeById.has(id)) return false;
  const cost = patentUpgradeCost(state, id);
  if (cost === null || cost > freePatents(state)) return false;
  const before = patentValue(state, id);
  state.patentUpgrades[id] = patentLevel(state, id) + 1;
  // Startkapital hilft sofort und nicht erst nach dem nächsten Verkauf.
  if (id === 'startkapital') addCapital(state, patentValue(state, id) - before);
  return true;
}

/** Kapital schaltet frei wie Umsatz, zählt aber nicht für Patente. */
function addCapital(state, amount) {
  state.money += amount;
  state.runEarned += amount;
}

export const maxOfflineSeconds = (state) => patentValue(state, 'nachtschicht') * 3600;

/** Die Einkaufsabteilung kauft alles, was höchstens AUTO_BUY_SHARE des Geldes kostet. */
export function autoBuy(state) {
  const level = patentValue(state, 'einkauf');
  if (!level || !state.autoBuy) return 0;
  let bought = 0;
  for (;;) {
    const budget = state.money * AUTO_BUY_SHARE;
    const upgrade = level > 1 ? availableUpgrades(state)[0] : null;
    if (upgrade && upgradeCost(state, upgrade) <= budget) {
      buyUpgrade(state, upgrade.id);
    } else {
      const offers = MACHINES
        .map((m) => ({ id: m.id, cost: machineCost(state, m.id) }))
        .filter((offer) => offer.cost <= budget)
        .sort((a, b) => a.cost / unitRate(state, a.id) - b.cost / unitRate(state, b.id));
      if (!offers.length) return bought;
      buyMachine(state, offers[0].id);
    }
    bought += 1;
  }
}

// --- Einnahmen ---

/** Boni, die einen Verkauf überstehen. */
function permanentFactor(state) {
  return (1 + state.patents * PATENT_BONUS)
    * (1 + state.achievements.length * ACHIEVEMENT_BONUS)
    * patentValue(state, 'forschung');
}

export function globalFactor(state) {
  let factor = permanentFactor(state);
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    if (u.factor && !u.machine) factor *= u.factor;
  }
  return factor;
}

/** Einnahmen pro Sekunde für ein Stück dieser Maschine. */
export function unitRate(state, machineId) {
  let rate = machineById.get(machineId).rate * globalFactor(state) * focusMachine(state, machineId, 'rate')
    * (1 + (focusOf(state).perPiece ?? 0) * state.machines[machineId]);
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    if (u.machine === machineId) rate *= u.factor;
  }
  return rate;
}

/** Dauerhafte Einnahmen pro Sekunde, ohne den Schub eines Großauftrags. */
export function totalRate(state) {
  return MACHINES.reduce((sum, m) => sum + state.machines[m.id] * unitRate(state, m.id), 0);
}

/** Vervielfacher durch einen laufenden Großauftrag, sonst 1. */
export function boostFactor(state) {
  const { order, lastTick } = state;
  return order?.kind === 'boost' && order.active && lastTick < order.until ? BOOST_FACTOR : 1;
}

export function clickValue(state) {
  let base = permanentFactor(state);
  let share = patentValue(state, 'handwerk');
  for (const id of state.upgrades) {
    const u = upgradeById.get(id);
    base *= u.clickFactor ?? 1;
    share += u.clickShare ?? 0;
  }
  return (base + share * totalRate(state)) * (focusOf(state).click ?? 1) * boostFactor(state);
}

export function click(state) {
  const value = clickValue(state);
  earn(state, value);
  state.clicks += 1;
  if (state.order?.kind === 'rush' && state.order.active) state.order.done += 1;
  return value;
}

/**
 * Rechnet die Zeit seit dem letzten Aufruf ab, egal ob 100 ms oder eine ganze Nacht.
 * Eine zurückgestellte Uhr bringt nichts, kostet aber auch nichts.
 */
export function advance(state, now = Date.now()) {
  const elapsed = Math.max(0, (now - state.lastTick) / 1000);
  const seconds = Math.min(elapsed, maxOfflineSeconds(state));
  // Ein Schub zählt nur bis zu seinem Ende, auch wenn die Abrechnung viel später kommt.
  const boosted = boostFactor(state) > 1
    ? Math.min(seconds, Math.max(0, (state.order.until - state.lastTick) / 1000))
    : 0;
  const earned = totalRate(state) * (seconds + boosted * (BOOST_FACTOR - 1));
  earn(state, earned);
  state.lastTick = now;
  return { elapsed, seconds, earned };
}

// --- Maschinen ---

/** Ungerundeter Preis der nächsten Maschine. */
function nextCost(state, machineId) {
  return machineById.get(machineId).cost * COST_GROWTH ** state.machines[machineId]
    * patentValue(state, 'rabatt') * focusMachine(state, machineId, 'cost');
}

export function machineCost(state, machineId, amount = 1) {
  const first = nextCost(state, machineId);
  return Math.ceil((first * (COST_GROWTH ** amount - 1)) / (COST_GROWTH - 1) - 1e-6);
}

export function maxAffordable(state, machineId) {
  const first = nextCost(state, machineId);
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

export const upgradeCost = (state, upgrade) => upgrade.cost * (focusOf(state).upgradeCost ?? 1);

export function buyUpgrade(state, upgradeId) {
  const u = upgradeById.get(upgradeId);
  if (!u || state.upgrades.includes(u.id) || !isUnlocked(state, u)) return false;
  const cost = upgradeCost(state, u);
  if (cost > state.money) return false;
  state.money -= cost;
  state.upgrades.push(u.id);
  return true;
}

// --- Großaufträge ---

const orderGap = (state, random) => between(ORDER_GAP, random) * patentValue(state, 'vertrieb')
  * (focusOf(state).orderGap ?? 1);
const between = ([min, max], random) => min + random() * (max - min);

function planOrder(state, now, seconds) {
  state.order = null;
  state.nextOrderAt = now + seconds * 1000;
}

/**
 * Lässt Aufträge erscheinen, ablaufen und abschließen.
 * Gibt zurück, was passiert ist: offer, expired, delivered, failed, finished oder null.
 * Neue Angebote gibt es nur, wenn jemand hinsieht (visible).
 */
export function updateOrders(state, now = Date.now(), { visible = true, random = Math.random } = {}) {
  const { order } = state;
  if (order) {
    // Uhr zurückgestellt: Frist nicht länger als ursprünglich werden lassen
    order.until = Math.min(order.until, now + orderSeconds(order) * 1000);
    const { kind, active, reward } = order;
    const delivered = active && kind === 'rush' && order.done >= order.goal;
    if (!delivered && now < order.until) return null;
    planOrder(state, now, orderGap(state, random));
    if (!active) return { type: 'expired' };
    if (kind === 'rush' && !delivered) return { type: 'failed' };
    state.ordersDone += 1;
    if (kind === 'boost') return { type: 'finished' };
    earn(state, reward);
    return { type: 'delivered', reward };
  }

  if (state.runEarned < ORDER_FROM_REVENUE || totalRate(state) === 0) return null;
  if (!state.nextOrderAt) planOrder(state, now, ORDER_FIRST_GAP);
  state.nextOrderAt = Math.min(state.nextOrderAt, now + ORDER_GAP[1] * 1000);
  if (now < state.nextOrderAt || !visible) return null;

  const kind = random() < 0.5 ? 'rush' : 'boost';
  const goal = kind === 'rush' ? Math.round(between(RUSH_GOAL, random)) : 0;
  state.order = {
    kind,
    name: Math.floor(random() * ORDER_NAMES[kind].length),
    active: false,
    until: now + ORDER_OFFER_SECONDS * 1000,
    goal,
    done: 0,
    reward: kind === 'rush'
      ? (totalRate(state) * RUSH_REWARD_SECONDS + clickValue(state) * goal * 2) * (focusOf(state).orderReward ?? 1)
      : 0,
  };
  return { type: 'offer' };
}

/** Wie lange die aktuelle Phase des Auftrags insgesamt dauert. */
export function orderSeconds(order) {
  if (!order.active) return ORDER_OFFER_SECONDS;
  return order.kind === 'rush' ? RUSH_SECONDS : BOOST_SECONDS;
}

export function acceptOrder(state, now = Date.now()) {
  const { order } = state;
  if (!order || order.active || now >= order.until) return false;
  order.active = true;
  order.until = now + orderSeconds(order) * 1000;
  return true;
}

// --- Erfolge ---

export function stats(state) {
  const counts = Object.values(state.machines);
  return {
    clicks: state.clicks,
    machines: counts.reduce((sum, n) => sum + n, 0),
    kinds: counts.filter((n) => n > 0).length,
    largest: Math.max(...counts),
    revenue: state.lifetimeEarned,
    upgrades: state.upgrades.length,
    sales: state.sales,
    focuses: state.focusesSold.length,
    patents: state.patents,
    orders: state.ordersDone,
  };
}

/** Trägt neu erreichte Erfolge ein und gibt sie zurück. */
export function unlockAchievements(state) {
  const current = stats(state);
  const fresh = ACHIEVEMENTS.filter(
    (a) => current[a.stat] >= a.goal && !state.achievements.includes(a.id),
  );
  state.achievements.push(...fresh.map((a) => a.id));
  return fresh;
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
  const {
    lifetimeEarned, clicks, patents, patentUpgrades, autoBuy: autoBuyOn, sales, ordersDone, achievements, lastTick,
    focus, focusesSold,
  } = state;
  Object.assign(state, newGame(lastTick), {
    lifetimeEarned,
    clicks,
    ordersDone,
    achievements,
    patentUpgrades,
    autoBuy: autoBuyOn,
    patents: patents + gain,
    sales: sales + 1,
    focusesSold: focus && !focusesSold.includes(focus) ? [...focusesSold, focus] : focusesSold,
  });
  addCapital(state, patentValue(state, 'startkapital'));
  return gain;
}

// --- Spielstand ---

export function serialize(state) {
  return btoa(JSON.stringify(state));
}

function readOrder(raw) {
  if (!raw || !Object.hasOwn(ORDER_NAMES, raw.kind) || !ORDER_NAMES[raw.kind][raw.name]) return null;
  const numbers = [raw.until, raw.goal, raw.done, raw.reward];
  if (!numbers.every((n) => Number.isFinite(n) && n >= 0)) return null;
  const { kind, name, until, goal, done, reward } = raw;
  return { kind, name, active: raw.active === true, until, goal, done, reward };
}

/** Liest einen Spielstand und wirft einen Fehler, wenn er nicht brauchbar ist. */
export function deserialize(text, now = Date.now()) {
  const raw = JSON.parse(atob(text.trim()));
  if (raw?.version !== 1) throw new Error('Unbekannte Spielstand-Version');
  const number = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);
  const state = newGame(now);
  for (const key of ['money', 'runEarned', 'lifetimeEarned']) state[key] = number(raw[key]);
  for (const key of ['clicks', 'patents', 'sales', 'ordersDone']) state[key] = Math.floor(number(raw[key]));
  for (const m of MACHINES) state.machines[m.id] = Math.floor(number(raw.machines?.[m.id]));
  if (Array.isArray(raw.upgrades)) {
    state.upgrades = [...new Set(raw.upgrades)].filter((id) => upgradeById.has(id));
  }
  if (Array.isArray(raw.achievements)) {
    state.achievements = ACHIEVEMENTS.map((a) => a.id).filter((id) => raw.achievements.includes(id));
  }
  for (const u of PATENT_UPGRADES) {
    const level = Math.min(Math.floor(number(raw.patentUpgrades?.[u.id])), u.costs?.length ?? 100);
    if (level) state.patentUpgrades[u.id] = level;
  }
  if (freePatents(state) < 0) state.patentUpgrades = {}; // mehr ausgegeben als verdient: ungültig
  state.autoBuy = raw.autoBuy !== false;
  // Ältere Spielstände kennen die Zahl der Verkäufe nicht, Patente gibt es aber nur dadurch.
  if (state.patents > 0) state.sales = Math.max(1, state.sales);
  const isFocus = (id) => FOCUSES.some((f) => f.id === id);
  if (state.sales > 0 && isFocus(raw.focus)) state.focus = raw.focus;
  if (Array.isArray(raw.focusesSold)) state.focusesSold = [...new Set(raw.focusesSold)].filter(isFocus);
  state.order = readOrder(raw.order);
  state.nextOrderAt = number(raw.nextOrderAt);
  if (Number.isFinite(raw.lastTick)) state.lastTick = raw.lastTick;
  return state;
}

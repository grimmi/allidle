// Spiellogik ohne Bezug zur Oberfläche.
import {
  COACHES, COACHES_PER_DINER, LOCOS, MAX_COACHES, MAX_OFFLINE_SECONDS, MINUTES_PER_SECOND, PRESSURE_BOOST,
  PRESSURE_LOSS, PRESSURE_PER_TAP, ROUTES, STOP_SECONDS, UPGRADES,
} from './data.js';

const coachById = new Map(COACHES.map((c) => [c.id, c]));
const upgradeById = new Map(UPGRADES.map((u) => [u.id, u]));
const zeros = (list) => Object.fromEntries(list.map((x) => [x.id, 0]));

export function newGame(now = Date.now()) {
  return {
    version: 1,
    money: 0,
    earned: 0,
    passengers: 0,
    happy: 0, // Fahrgäste, gewichtet mit ihrer Zufriedenheit
    trips: 0,
    loco: 0, // Index in LOCOS
    owned: { ...zeros(COACHES), zweite: 1 },
    coupled: { ...zeros(COACHES), zweite: 1 }, // höchstens owned, der Rest steht im Depot
    upgrades: zeros(UPGRADES),
    routes: 1, // so viele Strecken sind freigeschaltet
    route: 0, // Index in ROUTES
    progress: 0, // Anteil der laufenden Fahrt samt Halt
    pressure: 0,
    lastTick: now,
  };
}

// --- Zug ---

export const trainLength = (state) => COACHES.reduce((sum, c) => sum + state.coupled[c.id], 0);

/** Summe einer Wirkung über alle Stufen der Verbesserungen. */
function upgradeSum(state, effect) {
  return UPGRADES.reduce((sum, u) => sum + (u[effect] ?? 0) * state.upgrades[u.id], 0);
}

/** Anteil des vollen Tempos, der bei dieser Zuglänge übrig bleibt. */
export function pullFactor(state) {
  return Math.min(1, LOCOS[state.loco].pull / Math.max(1, trainLength(state))) ** 2;
}

/** Reisetempo in km/h, ohne Volle Kraft. */
export function speed(state, route = state.route) {
  const own = LOCOS[state.loco].speed * (1 + upgradeSum(state, 'speed')) * pullFactor(state);
  return Math.min(own, ROUTES[route].limit);
}

/** Speisewagen wirken nur, wenn genug Sitz- und Schlafwagen dazugehören. */
export function usefulDiners(state) {
  const { speise } = state.coupled;
  return Math.min(speise, Math.ceil((trainLength(state) - speise) / COACHES_PER_DINER));
}

export function comfort(state) {
  return upgradeSum(state, 'comfort') + usefulDiners(state) * coachById.get('speise').comfort;
}

// --- Fahrt ---

/** Zufriedenheit von 0 bis 1, je zur Hälfte aus Tempo und Komfort. */
export function satisfaction(state, route = state.route) {
  const { wantSpeed, wantComfort } = ROUTES[route];
  const bySpeed = Math.min(1, speed(state, route) / wantSpeed);
  const byComfort = Math.min(1, comfort(state) / wantComfort);
  return { bySpeed, byComfort, total: (bySpeed + byComfort) / 2 };
}

/** Was eine Fahrt auf dieser Strecke mit dem jetzigen Zug bringt. */
export function tripResult(state, route = state.route) {
  const { km, fare, demand } = ROUTES[route];
  const mood = satisfaction(state, route).total;
  // Zufriedenheit lockt mehr Leute an und lässt sie bis zu 50 % mehr zahlen.
  const wanting = demand * (1 + upgradeSum(state, 'demand')) * (0.25 + 0.75 * mood);
  const aboard = {}; // Fahrgäste je Wagenklasse
  let passengers = 0;
  let income = 0;
  for (const c of COACHES) {
    if (!c.seats || km < (c.minKm ?? 0)) continue;
    // Teure Klassen buchen fast nur zufriedene Leute.
    const interested = wanting * c.share * (c.fare > 1 ? mood : 1);
    const seated = Math.min(state.coupled[c.id] * c.seats, Math.floor(interested));
    if (seated) aboard[c.id] = seated;
    passengers += seated;
    income += seated * fare * c.fare;
  }
  income *= (1 + 0.5 * mood) * (1 + usefulDiners(state) * coachById.get('speise').sales);
  return { passengers, aboard, happy: passengers * mood, income, wanting: Math.floor(wanting) };
}

export function tripSeconds(state, route = state.route) {
  return STOP_SECONDS + (ROUTES[route].km / speed(state, route)) * (60 / MINUTES_PER_SECOND);
}

/** Einnahmen pro Sekunde ohne Volle Kraft. */
export const incomeRate = (state, route = state.route) =>
  tripResult(state, route).income / tripSeconds(state, route);

/** Wie sich Einnahmen und Zufriedenheit ändern, wenn change auf den Zustand angewendet wird. */
export function preview(state, change) {
  const next = structuredClone(state);
  change(next);
  return {
    rate: incomeRate(next) - incomeRate(state),
    mood: satisfaction(next).total - satisfaction(state).total,
  };
}

export function push(state) {
  state.pressure = Math.min(1, state.pressure + PRESSURE_PER_TAP);
}

/** Rechnet die Zeit seit dem letzten Aufruf ab, egal ob 100 ms oder eine ganze Nacht. */
export function advance(state, now = Date.now()) {
  const elapsed = Math.max(0, (now - state.lastTick) / 1000);
  const seconds = Math.min(elapsed, MAX_OFFLINE_SECONDS);
  state.lastTick = now;

  // Der Druck sinkt gleichmäßig; seine Wirkung ist die Fläche darunter.
  const pushed = Math.min(seconds, state.pressure / PRESSURE_LOSS);
  const extra = PRESSURE_BOOST * (state.pressure * pushed - (PRESSURE_LOSS * pushed ** 2) / 2);
  state.pressure = Math.max(0, state.pressure - PRESSURE_LOSS * seconds);

  const total = state.progress + (seconds + extra) / tripSeconds(state);
  const trips = Math.floor(total + 1e-9);
  state.progress = Math.max(0, total - trips);
  const result = tripResult(state);
  state.trips += trips;
  state.passengers += trips * result.passengers;
  state.happy += trips * result.happy;
  state.money += trips * result.income;
  state.earned += trips * result.income;
  return { elapsed, seconds, trips, earned: trips * result.income };
}

// --- Kaufen ---

function pay(state, cost) {
  if (cost === null || cost > state.money) return false;
  state.money -= cost;
  return true;
}

export function coachCost(state, id) {
  const { cost, growth } = coachById.get(id);
  // Der erste Wagen 2. Klasse gehört zur Startausstattung.
  const bought = state.owned[id] - (id === 'zweite' ? 1 : 0);
  return Math.ceil(cost * growth ** Math.max(0, bought));
}

/** Koppelt einen Wagen aus dem Depot an oder kauft einen neuen. */
export function addCoach(state, id) {
  if (trainLength(state) >= MAX_COACHES) return false;
  if (state.coupled[id] === state.owned[id]) {
    if (!pay(state, coachCost(state, id))) return false;
    state.owned[id] += 1;
  }
  state.coupled[id] += 1;
  return true;
}

export function removeCoach(state, id) {
  if (state.coupled[id] < 1 || trainLength(state) === 1) return false;
  state.coupled[id] -= 1;
  return true;
}

export function upgradeCost(state, id) {
  const { cost, growth, max } = upgradeById.get(id);
  const level = state.upgrades[id];
  return level >= (max ?? Infinity) ? null : Math.ceil(cost * growth ** level);
}

export function buyUpgrade(state, id) {
  if (!pay(state, upgradeCost(state, id))) return false;
  state.upgrades[id] += 1;
  return true;
}

export function buyLoco(state) {
  const next = LOCOS[state.loco + 1];
  if (!next || !pay(state, next.cost)) return false;
  state.loco += 1;
  return true;
}

// --- Strecken ---

export function canUnlockRoute(state) {
  const next = ROUTES[state.routes];
  return Boolean(next) && state.happy >= next.happy && state.money >= next.cost;
}

export function unlockRoute(state) {
  if (!canUnlockRoute(state)) return false;
  pay(state, ROUTES[state.routes].cost);
  state.routes += 1;
  return true;
}

export function chooseRoute(state, route) {
  if (!Number.isInteger(route) || route < 0 || route >= state.routes || route === state.route) return false;
  state.route = route;
  state.progress = 0;
  return true;
}

// --- Spielstand ---

export function serialize(state) {
  return btoa(JSON.stringify({ game: 'zug', ...state }));
}

/** Liest einen Spielstand und wirft einen Fehler, wenn er nicht brauchbar ist. */
export function deserialize(text, now = Date.now()) {
  const raw = JSON.parse(atob(text.trim()));
  if (raw?.game !== 'zug' || raw.version !== 1) throw new Error('Kein Spielstand des Zugspiels');
  const number = (value, max = Infinity) => (Number.isFinite(value) && value >= 0 ? Math.min(value, max) : 0);
  const whole = (value, max) => Math.floor(number(value, max));
  const state = newGame(now);
  for (const key of ['money', 'earned', 'passengers', 'happy']) state[key] = number(raw[key]);
  state.trips = whole(raw.trips);
  state.loco = whole(raw.loco, LOCOS.length - 1);
  state.routes = Math.max(1, whole(raw.routes, ROUTES.length));
  state.route = whole(raw.route, state.routes - 1);
  for (const c of COACHES) {
    state.owned[c.id] = whole(raw.owned?.[c.id], 1000);
    state.coupled[c.id] = whole(raw.coupled?.[c.id], state.owned[c.id]);
  }
  if (trainLength(state) > MAX_COACHES) Object.assign(state.coupled, zeros(COACHES));
  if (trainLength(state) === 0) {
    state.owned.zweite = Math.max(1, state.owned.zweite);
    state.coupled.zweite = 1;
  }
  for (const u of UPGRADES) state.upgrades[u.id] = whole(raw.upgrades?.[u.id], u.max ?? 1000);
  state.progress = number(raw.progress) % 1;
  state.pressure = number(raw.pressure, 1);
  if (Number.isFinite(raw.lastTick)) state.lastTick = raw.lastTick;
  return state;
}

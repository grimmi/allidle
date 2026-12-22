// Oberfläche: zeigt den Spielzustand an und reicht Eingaben an game.js weiter.
import {
  COACHES, LOCOS, MAX_COACHES, MAX_OFFLINE_SECONDS, PRESSURE_BOOST, ROUTES, UPGRADES, VERSION,
} from './data.js';
import * as game from './game.js';
import { createScene } from './scene.js';
import { formatDuration, formatMoney, formatNumber } from '../../js/format.js';

const SAVE_KEY = 'zug-save';
const OWNER_KEY = 'zug-tab';
const TICK_MS = 100;
const SAVE_EVERY_MS = 10_000;
const REPORT_AFTER_SECONDS = 60; // ab dieser Abwesenheit wird der Offline-Ertrag gemeldet

const $ = (id) => document.getElementById(id);
const tabId = String(Math.random());
const scene = createScene($('scene'));

let state = game.newGame();
let paused = false;

// Setzt Text nur bei Änderung, damit der Browser nicht zehnmal pro Sekunde neu zeichnet.
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, onClick) {
  const node = el('button', className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

const percent = (share) => `${Math.round(share * 100)}\u00a0%`;
const kmh = (speed) => `${Math.round(speed)}\u00a0km/h`;
const count = (n) => formatNumber(Math.floor(n));

function setCost(node, cost) {
  const affordable = state.money >= cost;
  node.disabled = !affordable;
  node.style.setProperty('--progress', `${affordable ? 100 : Math.floor((state.money / cost) * 100)}%`);
}

/** Führt eine Änderung aus; vorher wird die Zeit mit dem alten Zug abgerechnet. */
function act(change) {
  game.advance(state);
  if (change(state) === false) return;
  save();
  render();
}

// --- Speichern ---

const storage = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch { /* voll oder gesperrt */ }
  },
};

/** Nur der zuletzt geöffnete Tab darf speichern, sonst überschreiben sich Spielstände. */
function ownsSave() {
  const owner = storage.get(OWNER_KEY);
  return owner === null || owner === tabId;
}

function save() {
  if (paused) return;
  if (ownsSave()) storage.set(SAVE_KEY, game.serialize(state));
  else pause();
}

function pause() {
  paused = true;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  $('paused-dialog').showModal();
}

function load() {
  storage.set(OWNER_KEY, tabId);
  paused = false;
  const text = storage.get(SAVE_KEY);
  if (text) {
    try {
      state = game.deserialize(text);
    } catch (error) {
      // Unlesbaren Stand aufheben, statt ihn beim nächsten Speichern zu verlieren.
      console.error('Spielstand nicht lesbar', error);
      storage.set(`${SAVE_KEY}-defekt`, text);
    }
  }
  tick();
  save();
}

// --- Vorschau: was würde dieser Kauf ändern? ---

/** idle: Begründung, wenn sich auf dieser Strecke nichts ändert. */
function showEffect(node, change, idle) {
  const { rate, mood } = game.preview(state, (next) => {
    next.money = Number.MAX_VALUE; // auch zeigen, was man sich noch nicht leisten kann
    change(next);
  });
  const parts = [];
  if (Math.abs(rate) >= 0.005) parts.push(`${rate > 0 ? '+' : '−'}${formatMoney(Math.abs(rate))}/s`);
  if (Math.abs(mood) >= 0.005) parts.push(`${mood > 0 ? '+' : '−'}${percent(Math.abs(mood))} zufrieden`);
  setText(node, parts.join(', ') || idle);
  node.classList.toggle('bad', rate < -0.005);
  node.classList.toggle('idle', parts.length === 0);
}

// --- Bereich Zug ---

function row(list, ...controls) {
  const item = el('li', 'row');
  const info = el('div');
  const name = el('strong');
  const text = el('small');
  const effect = el('small', 'effect');
  info.append(name, text, effect);
  item.append(info, ...controls);
  $(list).append(item);
  return { item, name, text, effect };
}

const coachRows = COACHES.map((coach) => {
  const stepper = el('div', 'stepper');
  const remove = button('quiet', () => act((s) => game.removeCoach(s, coach.id)));
  remove.textContent = '−';
  remove.setAttribute('aria-label', `${coach.name} abkoppeln`);
  const add = button('go', () => act((s) => game.addCoach(s, coach.id)));
  stepper.append(remove, add);
  return { coach, remove, add, ...row('coaches', stepper) };
});

const locoBuy = button('go', () => act(game.buyLoco));
const locoRow = row('loco', locoBuy);

function idleCoach(coach) {
  if (!coach.seats) return 'Dafür ist der Zug noch zu kurz';
  if (ROUTES[state.route].km < (coach.minKm ?? 0)) return 'Auf dieser Strecke schläft niemand';
  return 'Es sind noch Plätze frei';
}

function renderTrain() {
  const length = game.trainLength(state);
  const loco = LOCOS[state.loco];
  const full = length >= MAX_COACHES;
  const slow = game.pullFactor(state);
  setText($('train-text'), slow < 1
    ? `${length} Wagen sind zu schwer. Deine Lok zieht ${loco.pull} mit vollem Tempo, so bleiben ihr ${percent(slow)}.`
    : `${length} von ${loco.pull} Wagen, die deine Lok mit vollem Tempo zieht.`);

  for (const { coach, remove, add, name, text, effect } of coachRows) {
    const coupled = state.coupled[coach.id];
    const depot = state.owned[coach.id] - coupled;
    setText(name, `${coupled}× ${coach.name}`);
    setText(text, depot ? `${coach.text}. ${depot} im Depot` : coach.text);
    remove.disabled = coupled < 1 || length === 1;
    const cost = depot ? 0 : game.coachCost(state, coach.id);
    if (full) {
      setText(add, 'Bahnsteig voll');
      setText(effect, `Mehr als ${MAX_COACHES} Wagen passen nicht`);
      effect.classList.remove('bad');
      add.disabled = true;
      add.style.setProperty('--progress', '0%');
      continue;
    }
    setText(add, depot ? 'Ankoppeln' : formatMoney(cost));
    add.setAttribute('aria-label', depot ? `${coach.name} ankoppeln` : `${coach.name} kaufen für ${formatMoney(cost)}`);
    setCost(add, cost);
    showEffect(effect, (s) => game.addCoach(s, coach.id), idleCoach(coach));
  }

  const next = LOCOS[state.loco + 1];
  locoBuy.hidden = !next;
  if (next) {
    setText(locoRow.name, next.name);
    setText(locoRow.text, `${kmh(next.speed)}, zieht ${next.pull} Wagen. Jetzt: ${loco.name}, ${kmh(loco.speed)}`);
    setText(locoBuy, formatMoney(next.cost));
    setCost(locoBuy, next.cost);
    showEffect(locoRow.effect, game.buyLoco, 'Diese Strecke erlaubt kein höheres Tempo');
  } else {
    setText(locoRow.name, loco.name);
    setText(locoRow.text, `${kmh(loco.speed)}, zieht ${loco.pull} Wagen. Eine schnellere gibt es nicht.`);
    setText(locoRow.effect, '');
  }
  $('train-badge').hidden = !next || state.money < next.cost;
}

// --- Verbesserungen, verteilt auf die Bereiche ---

const UPGRADE_LIST = { train: 'loco', comfort: 'comfort-list', routes: 'routes-list' };

const IDLE_UPGRADE = {
  train: 'Diese Strecke erlaubt kein höheres Tempo',
  comfort: 'Auf dieser Strecke reicht der Komfort schon',
  routes: 'Der Zug ist schon voll',
};

function upgradeText(u) {
  if (u.comfort) return `+${u.comfort} Komfort je Stufe`;
  if (u.speed) return `+${percent(u.speed)} Tempo der Lok je Stufe`;
  return `+${percent(u.demand)} Nachfrage je Stufe`;
}

const upgradeRows = UPGRADES.map((upgrade) => {
  const buy = button('go', () => act((s) => game.buyUpgrade(s, upgrade.id)));
  return { upgrade, buy, ...row(UPGRADE_LIST[upgrade.tab], buy) };
});

function renderUpgrades() {
  for (const { upgrade, buy, name, text, effect } of upgradeRows) {
    const level = state.upgrades[upgrade.id];
    const cost = game.upgradeCost(state, upgrade.id);
    setText(name, level ? `${upgrade.name} ${level}` : upgrade.name);
    setText(text, upgradeText(upgrade));
    if (cost === null) {
      setText(buy, 'Ausgebaut');
      setText(effect, '');
      buy.disabled = true;
      buy.style.setProperty('--progress', '0%');
    } else {
      setText(buy, formatMoney(cost));
      buy.setAttribute('aria-label', `${upgrade.name} kaufen für ${formatMoney(cost)}`);
      setCost(buy, cost);
      showEffect(effect, (s) => game.buyUpgrade(s, upgrade.id), IDLE_UPGRADE[upgrade.tab]);
    }
  }
}

function renderMood() {
  const route = ROUTES[state.route];
  const { bySpeed, byComfort, total } = game.satisfaction(state);
  setText($('mood-text'), `${percent(total)} auf der Strecke nach ${route.to}. Zufriedene kommen zahlreicher, zahlen mehr und zählen für neue Strecken.`);
  setText($('speed-text'), `${kmh(game.speed(state))} von erwarteten ${kmh(route.wantSpeed)}`);
  setText($('comfort-text'), `${game.comfort(state)} von erwarteten ${route.wantComfort}`);
  $('speed-bar').style.transform = `scaleX(${bySpeed})`;
  $('comfort-bar').style.transform = `scaleX(${byComfort})`;
}

// --- Bereich Strecken ---

const routeRows = ROUTES.map((route, index) => {
  const choose = button('go', () => act((s) => (index < s.routes ? game.chooseRoute(s, index) : game.unlockRoute(s) && game.chooseRoute(s, index))));
  const track = el('div', 'track');
  const bar = el('i');
  track.append(bar);
  const r = row('routes', choose);
  r.item.append(track);
  return { route, index, choose, track, bar, ...r };
});

function renderRoutes() {
  setText($('routes-text'), 'Neue Strecken kosten Geld und verlangen einen guten Ruf: genug zufriedene Fahrgäste insgesamt.');
  for (const { route, index, item, choose, track, bar, name, text, effect } of routeRows) {
    // Freigeschaltete und die nächste zeigen
    item.hidden = index > state.routes;
    if (item.hidden) continue;
    const unlocked = index < state.routes;
    const current = index === state.route;
    item.classList.toggle('current', current);
    setText(name, `${route.from} – ${route.to}`);
    setText(text, `${formatNumber(route.km)}\u00a0km, bis ${kmh(route.limit)}, ${count(game.tripResult(state, index).wanting)} Leute je Fahrt`);
    setText(effect, `Mit deinem Zug ${formatMoney(game.incomeRate(state, index))}/s, ${percent(game.satisfaction(state, index).total)} zufrieden`);
    track.hidden = unlocked || state.happy >= route.happy;
    if (unlocked) {
      setText(choose, current ? 'Fährt hier' : 'Hier fahren');
      choose.disabled = current;
      choose.style.setProperty('--progress', '0%');
    } else if (state.happy < route.happy) {
      choose.disabled = true;
      choose.style.setProperty('--progress', '0%');
      setText(choose, formatMoney(route.cost));
      setText(effect, `${count(state.happy)} von ${count(route.happy)} zufriedenen Fahrgästen`);
      bar.style.transform = `scaleX(${state.happy / route.happy})`;
    } else {
      setText(choose, formatMoney(route.cost));
      setCost(choose, route.cost);
    }
  }
  $('routes-badge').hidden = !game.canUnlockRoute(state);
}

// --- Bereich Mehr ---

function renderMore() {
  setText($('stat-trips'), count(state.trips));
  setText($('stat-passengers'), count(state.passengers));
  setText($('stat-happy'), count(state.happy));
  setText($('stat-earned'), formatMoney(state.earned));
}

// --- Fahrt ---

/** Fahrten mit gerader Nummer gehen hin, die anderen zurück. */
function currentRide() {
  const { from, to } = ROUTES[state.route];
  const back = state.trips % 2 === 1;
  return back ? { from: to, to: from, back } : { from, to, back };
}

function renderRide() {
  const { passengers } = game.tripResult(state);
  const boost = 1 + PRESSURE_BOOST * state.pressure;
  setText($('ride-text'), `Nach ${currentRide().to}`);
  setText($('ride-numbers'), `${count(passengers)} Fahrgäste, ${kmh(game.speed(state) * boost)}`);
  setText($('push-label'), LOCOS[state.loco].push);
  setText($('push-effect'), `+${percent(boost - 1)} Tempo`);
  $('pressure').style.transform = `scaleX(${state.pressure})`;
}

function drawScene() {
  requestAnimationFrame(drawScene);
  if (paused || document.hidden) return;
  const duration = game.tripSeconds(state);
  // Zwischen zwei Abrechnungen weiterrechnen, damit die Fahrt flüssig aussieht
  const since = Math.min(0.5, Math.max(0, (Date.now() - state.lastTick) / 1000));
  const seconds = Math.min(duration, state.progress * duration + since * (1 + PRESSURE_BOOST * state.pressure));
  scene.draw({
    state,
    seconds,
    duration,
    aboard: game.tripResult(state).aboard,
    mood: game.satisfaction(state).total,
    ...currentRide(),
  });
}

// --- Ablauf ---

function render() {
  setText($('money'), formatMoney(Math.floor(state.money)));
  setText($('rate'), `${formatMoney(game.incomeRate(state))}/s`);
  setText($('mood'), `${percent(game.satisfaction(state).total)} zufrieden`);
  renderRide();
  renderTrain();
  renderMood();
  renderUpgrades();
  renderRoutes();
  renderMore();
}

function tick() {
  if (paused) return;
  const { elapsed, seconds, trips, earned } = game.advance(state);
  if (elapsed >= REPORT_AFTER_SECONDS && trips > 0) {
    const limit = elapsed > seconds ? ` Ohne dich fährt er höchstens ${formatDuration(MAX_OFFLINE_SECONDS)} am Stück.` : '';
    setText($('offline-text'),
      `In ${formatDuration(seconds)} hat dein Zug ${count(trips)} ${trips === 1 ? 'Fahrt' : 'Fahrten'} geschafft und ${formatMoney(earned)} eingenommen.${limit}`);
    if (!document.querySelector('dialog[open]')) $('offline-dialog').showModal();
  }
  render();
}

function pushTrain() {
  game.push(state);
  renderRide();
}
// Schon beim Berühren zählen: reagiert sofort und erlaubt Tippen mit mehreren Fingern,
// denn "click" gibt es nur für den ersten Finger.
let handledByPointer = false;
$('push').addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  handledByPointer = true;
  pushTrain();
});
// Tastatur und Bedienungshilfen lösen nur "click" aus.
$('push').addEventListener('click', (event) => {
  if (event.detail === 0 || !handledByPointer) pushTrain();
  handledByPointer = false;
});
$('push').addEventListener('keydown', (event) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
});

// Auf kleinen Bildschirmen ist immer nur ein Bereich sichtbar, jeder merkt sich seine Position.
const scrollPositions = {};
$('tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('button');
  if (!tab) return;
  scrollPositions[document.body.dataset.view] = scrollY;
  document.body.dataset.view = tab.dataset.view;
  for (const other of $('tabs').children) {
    if (other === tab) other.setAttribute('aria-current', 'true');
    else other.removeAttribute('aria-current');
  }
  scrollTo(0, scrollPositions[tab.dataset.view] ?? 0);
});

$('open-save').addEventListener('click', () => {
  $('save-text').value = game.serialize(state);
  setText($('save-message'), '');
  $('save-dialog').showModal();
});
$('save-copy').addEventListener('click', async () => {
  $('save-text').value = game.serialize(state);
  try {
    await navigator.clipboard.writeText($('save-text').value);
    setText($('save-message'), 'Kopiert.');
  } catch {
    $('save-text').select();
    setText($('save-message'), 'Der Browser erlaubt kein Kopieren. Der Text ist markiert, kopiere ihn von Hand.');
  }
});
$('save-import').addEventListener('click', () => {
  let imported;
  try {
    imported = game.deserialize($('save-text').value);
  } catch {
    setText($('save-message'), 'Das ist kein gültiger Spielstand dieses Spiels. Füge den vollständigen Text ein.');
    return;
  }
  if (!confirm('Aktuellen Spielstand durch den eingefügten ersetzen?')) return;
  state = imported;
  $('save-dialog').close();
  tick();
  save();
});
$('save-reset').addEventListener('click', () => {
  if (!confirm('Wirklich alles löschen und von vorn beginnen? Das lässt sich nicht rückgängig machen.')) return;
  state = game.newGame();
  save();
  render();
  $('save-dialog').close();
});

$('resume').addEventListener('click', () => {
  $('paused-dialog').close();
  load();
});
$('paused-dialog').addEventListener('cancel', (event) => event.preventDefault());

addEventListener('storage', (event) => {
  if (event.key === OWNER_KEY && !paused && !ownsSave()) pause();
});
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
});

setText($('version'), `Version ${VERSION.number} · ${VERSION.date}`);
load();
drawScene();
setInterval(tick, TICK_MS);
setInterval(save, SAVE_EVERY_MS);

// Oberfläche: zeigt den Spielzustand an und reicht Eingaben an game.js weiter.
import {
  ACHIEVEMENT_BONUS, ACHIEVEMENTS, BOOST_FACTOR, BOOST_SECONDS, FOCUSES, MACHINES,
  ORDER_NAMES, PATENT_BONUS, PATENT_UPGRADES, RUSH_SECONDS, VERSION,
} from './data.js';
import * as game from './game.js';
import { formatDuration, formatMoney, formatNumber } from './format.js';

const SAVE_KEY = 'allidle-save';
const OWNER_KEY = 'allidle-tab';
const TICK_MS = 100;
const SAVE_EVERY_MS = 10_000;
const REPORT_AFTER_SECONDS = 60; // ab dieser Abwesenheit wird der Offline-Ertrag gemeldet

const $ = (id) => document.getElementById(id);
const tabId = String(Math.random());

let state = game.newGame();
let buyAmount = 1;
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

function setAffordable(button, cost, have = state.money) {
  const affordable = have >= cost;
  button.disabled = !affordable;
  button.style.setProperty('--progress', affordable ? '100%' : `${Math.floor((have / cost) * 100)}%`);
}

function setBadge(badge, count, meaning) {
  badge.hidden = !count;
  setText(badge, count > 99 ? '99+' : String(count));
  badge.title = meaning;
}

// --- Speichern ---

const storage = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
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

// --- Maschinen ---

const machineRows = MACHINES.map((machine) => {
  const row = el('li', 'machine');
  const count = el('span', 'count');
  const info = el('div');
  const name = el('h3', '', machine.name);
  const text = el('p');
  const total = el('span');
  const each = el('span', 'each');
  text.append(total, each);
  info.append(name, text);
  const button = el('button', 'buy');
  button.type = 'button';
  const label = el('span');
  const price = el('strong');
  button.append(label, price);
  row.append(count, info, button);
  button.addEventListener('click', () => {
    game.advance(state);
    if (game.buyMachine(state, machine.id, amountFor(machine.id))) render();
  });
  $('machines').append(row);
  return { machine, row, count, name, total, each, button, label, price };
});

function amountFor(machineId) {
  return buyAmount === 'max' ? Math.max(1, game.maxAffordable(state, machineId)) : buyAmount;
}

function renderMachines() {
  let previewShown = false;
  for (const { machine, row, count, name, total, each, button, label, price } of machineRows) {
    const owned = state.machines[machine.id];
    const known = machine === MACHINES[0] || owned > 0 || state.runEarned >= machine.cost / 2;
    // Unbekannte Maschinen: nur die nächste als Ausblick zeigen.
    row.hidden = !known && previewShown;
    if (row.hidden) continue;
    if (!known) previewShown = true;
    row.classList.toggle('locked', !known);

    const amount = known ? amountFor(machine.id) : 1;
    const cost = game.machineCost(state, machine.id, amount);
    setText(count, known ? String(owned) : '');
    setText(name, known ? machine.name : 'Noch unbekannt');
    const rate = game.unitRate(state, machine.id);
    if (!known) setText(total, 'Mach mehr Umsatz, um die Pläne zu bekommen.');
    else setText(total, owned ? `${formatMoney(owned * rate)}/s` : machine.text);
    setText(each, owned ? `, je Stück ${formatMoney(rate)}/s` : '');
    setText(label, known ? `${formatNumber(amount)}× kaufen` : 'Ab');
    setText(price, formatMoney(cost));
    button.setAttribute('aria-label', known
      ? `${amount} mal ${machine.name} kaufen für ${formatMoney(cost)}`
      : `Unbekannte Maschine ab ${formatMoney(cost)}`);
    setAffordable(button, cost);
    if (!known) button.disabled = true;
  }
}

// --- Verbesserungen ---

let upgradeButtons = [];
let upgradeKey = null;

function effectText(u) {
  if (u.clickFactor) return `Handarbeit bringt ${u.clickFactor}× so viel`;
  if (u.clickShare) return `Handarbeit bringt zusätzlich ${Math.round(u.clickShare * 100)} % der Einnahmen pro Sekunde`;
  if (u.machine) return `${MACHINES.find((m) => m.id === u.machine).name}: ${u.factor}× Einnahmen`;
  return `Alle Maschinen: +${Math.round((u.factor - 1) * 100)} % Einnahmen`;
}

function renderUpgrades() {
  const upgrades = game.availableUpgrades(state);
  // Die Ausrichtung ändert die Preise
  const key = [state.focus, ...upgrades.map((u) => u.id)].join();
  if (key !== upgradeKey) {
    upgradeKey = key;
    upgradeButtons = upgrades.map((upgrade) => {
      const button = el('button', 'buy upgrade');
      button.type = 'button';
      button.append(
        el('strong', '', upgrade.name),
        el('span', 'price', formatMoney(game.upgradeCost(state, upgrade))),
        el('span', 'effect', effectText(upgrade)),
      );
      button.addEventListener('click', () => {
        game.advance(state);
        if (game.buyUpgrade(state, upgrade.id)) render();
      });
      return { upgrade, button };
    });
    $('upgrades').replaceChildren(...upgradeButtons.map(({ button }) => {
      const item = el('li');
      item.append(button);
      return item;
    }));
    $('upgrades-empty').hidden = upgrades.length > 0;
  }
  let affordable = 0;
  for (const { upgrade, button } of upgradeButtons) {
    setAffordable(button, game.upgradeCost(state, upgrade));
    if (!button.disabled) affordable += 1;
  }
  setBadge($('upgrades-badge'), affordable, 'bezahlbar');
}

// --- Firma ---

const plural = (n) => `${formatNumber(n)} ${n === 1 ? 'Patent' : 'Patente'}`;
const bonus = (n) => `+${formatNumber(Math.round(n * PATENT_BONUS * 100))} %`;

function renderCompany() {
  const gain = game.patentGain(state);
  setText($('run-earned'), formatMoney(state.runEarned));
  setText($('lifetime-earned'), formatMoney(state.lifetimeEarned));
  setText($('patents'), state.patents ? `${formatNumber(state.patents)} (${bonus(state.patents)})` : '0');
  setText($('patent-hint'),
    `Beim Verkauf der Firma beginnst du neu, bekommst aber Patente. Jedes bringt dauerhaft ${bonus(1)} Einnahmen `
    + `und lässt sich zusätzlich im Patent-Laden ausgeben. `
    + `Nächstes Patent bei ${formatMoney(game.nextPatentAt(state))} Umsatz insgesamt.`);
  const sell = $('sell');
  setText(sell, gain ? `Verkaufen für ${plural(gain)}` : 'Noch kein Käufer');
  sell.disabled = !gain;
  const progress = state.lifetimeEarned / game.nextPatentAt(state);
  sell.style.setProperty('--progress', `${Math.floor(progress * 100)}%`);
}

// --- Ausrichtung ---

let focusKey = null;
let focusCandidate = null;

function renderFocus() {
  const open = game.canChooseFocus(state);
  $('focus').hidden = !open && !state.focus;
  const key = `${open}${state.focus}`;
  if (key === focusKey) return;
  focusKey = key;
  setText($('focus-summary'), open
    ? 'Wähle, worauf sich diese Firma spezialisiert. Das gilt bis zum Verkauf.'
    : 'Gilt bis zum Verkauf dieser Firma.');
  $('focus-list').replaceChildren(...FOCUSES.filter((f) => open || f.id === state.focus).map((focus) => {
    const item = el('li', 'focus-item');
    const text = el('div');
    text.append(el('strong', '', focus.name), el('span', 'plus', focus.plus), el('span', 'minus', focus.minus));
    item.append(text);
    if (open) {
      text.append(el('span', 'tip', focus.hint));
      const button = el('button', 'buy', 'Wählen');
      button.type = 'button';
      button.setAttribute('aria-label', `${focus.name} wählen`);
      button.addEventListener('click', () => {
        focusCandidate = focus;
        setText($('focus-dialog-title'), `${focus.name} festlegen?`);
        setText($('focus-dialog-text'), `${focus.plus} ${focus.minus} Du kannst das erst mit der nächsten Firma ändern.`);
        $('focus-dialog').returnValue = '';
        $('focus-dialog').showModal();
      });
      item.append(button);
    }
    return item;
  }));
}

$('focus-dialog').addEventListener('close', () => {
  if ($('focus-dialog').returnValue !== 'choose') return;
  game.advance(state);
  game.chooseFocus(state, focusCandidate.id);
  save();
  render();
});

// --- Patent-Laden ---

const percent = (share) => `${Math.round(share * 100)} %`;

// Beschreibt die Wirkung auf einer Stufe, value kommt aus game.patentValue()
const SHOP_TEXT = {
  startkapital: (v) => `Jede Firma startet mit ${formatMoney(v)}, auch die jetzige`,
  nachtschicht: (v) => `Die Fabrik läuft ohne dich bis zu ${v} Stunden`,
  handwerk: (v) => `Handarbeit bringt zusätzlich ${percent(v)} der Einnahmen pro Sekunde`,
  vertrieb: (v) => `Großaufträge kommen nach ${percent(v)} der üblichen Wartezeit`,
  rabatt: (v) => `Maschinen kosten ${percent(1 - v)} weniger`,
  einkauf: (v) => (v > 1 ? 'Kauft auch Verbesserungen selbst' : 'Kauft Maschinen selbst, solange das Spiel offen ist'),
  forschung: (v) => `Alle Einnahmen × ${formatNumber(v)}`,
};

const shopRows = PATENT_UPGRADES.map((upgrade) => {
  const item = el('li');
  const button = el('button', 'buy upgrade');
  button.type = 'button';
  const name = el('strong');
  const price = el('span', 'price');
  const effect = el('span', 'effect');
  button.append(name, price, effect);
  button.addEventListener('click', () => {
    game.advance(state);
    if (!game.buyPatentUpgrade(state, upgrade.id)) return;
    save();
    render();
  });
  item.append(button);
  $('shop-list').append(item);
  return { upgrade, button, name, price, effect };
});

$('auto-buy').addEventListener('change', (event) => {
  state.autoBuy = event.target.checked;
  save();
});

/** Zeigt den Laden an und gibt zurück, wie viele Angebote gerade bezahlbar sind. */
function renderShop() {
  $('shop').hidden = state.patents === 0;
  if (state.patents === 0) return 0;
  const free = game.freePatents(state);
  let affordable = 0;
  setText($('shop-summary'), `${plural(free)} zum Ausgeben. Der Bonus auf deine Einnahmen bleibt dabei erhalten.`);
  $('auto-buy-row').hidden = !game.patentLevel(state, 'einkauf');
  $('auto-buy').checked = state.autoBuy;
  for (const { upgrade, button, name, price, effect } of shopRows) {
    const level = game.patentLevel(state, upgrade.id);
    const cost = game.patentUpgradeCost(state, upgrade.id);
    const complete = cost === null;
    setText(name, level ? `${upgrade.name} ${level}` : upgrade.name);
    setText(price, complete ? 'Ausgebaut' : plural(cost));
    // Vor dem Kauf zeigen, was man bekommt; ausgebaut, was man hat.
    setText(effect, SHOP_TEXT[upgrade.id](game.patentValue(state, upgrade.id, complete ? level : level + 1)));
    button.classList.toggle('complete', complete);
    if (complete) button.disabled = true;
    else setAffordable(button, cost, free);
    if (!button.disabled) affordable += 1;
  }
  return affordable;
}

// --- Großaufträge ---

let shownOrder = null;

function renderOrder(now) {
  const { order } = state;
  $('order').hidden = !order;
  document.body.classList.toggle('has-order', Boolean(order));
  if (!order) {
    shownOrder = null;
    return;
  }
  const name = ORDER_NAMES[order.kind][order.name];
  const secondsLeft = Math.max(0, (order.until - now) / 1000);
  const left = `noch ${Math.ceil(secondsLeft)}\u00a0s`;
  const rush = order.kind === 'rush';
  setText($('order-name'), name);
  if (order.active) {
    setText($('order-text'), rush
      ? `${Math.min(order.done, order.goal)} von ${order.goal} Werkstücken, ${left}`
      : `${BOOST_FACTOR}× Einnahmen, ${left}`);
  } else {
    setText($('order-text'), rush
      ? `${order.goal} Werkstücke in ${RUSH_SECONDS}\u00a0s für ${formatMoney(order.reward)}`
      : `${BOOST_FACTOR}× Einnahmen für ${BOOST_SECONDS} s`);
  }
  $('order-accept').hidden = order.active;
  $('order-bar').style.transform = `scaleX(${Math.min(1, secondsLeft / game.orderSeconds(order))})`;

  // Vorlesen lassen, wenn ein neues Angebot da ist, aber nicht jede Sekunde den Countdown.
  if (shownOrder !== order) {
    shownOrder = order;
    if (!order.active) setText($('order-news'), `Neuer Großauftrag: ${name}. ${$('order-text').textContent}`);
  }
}

function stepOrder(now) {
  const event = game.updateOrders(state, now, { visible: !document.hidden });
  if (event?.type === 'delivered') toast('Auftrag geliefert', `+${formatMoney(event.reward)}`);
  if (event?.type === 'failed') toast('Zu spät geliefert', 'Der nächste Auftrag kommt bestimmt.');
}

$('order-accept').addEventListener('click', () => {
  if (game.acceptOrder(state)) save();
  render();
});

// --- Erfolge ---

const GOAL_TEXT = {
  clicks: (n) => `${formatNumber(n)} Werkstücke von Hand fertigen`,
  machines: (n) => (n === 1 ? 'Eine Maschine besitzen' : `${formatNumber(n)} Maschinen besitzen`),
  kinds: (n) => `${n} verschiedene Maschinen besitzen`,
  largest: (n) => `${n} Maschinen einer Art besitzen`,
  revenue: (n) => `${formatMoney(n)} Umsatz insgesamt`,
  upgrades: (n) => `${n} Verbesserungen in einer Firma`,
  sales: (n) => (n === 1 ? 'Eine Firma verkaufen' : `${n} Firmen verkaufen`),
  patents: (n) => `${n} Patente besitzen`,
  focuses: (n) => `Mit ${n} verschiedenen Ausrichtungen verkaufen`,
  orders: (n) => (n === 1 ? 'Einen Großauftrag erfüllen' : `${n} Großaufträge erfüllen`),
};

let goalRows = [];
let achievedCount = -1;

function achievementRow(achievement) {
  const row = el('li', 'goal');
  row.append(el('strong', '', achievement.name), el('span', '', GOAL_TEXT[achievement.stat](achievement.goal)));
  return row;
}

function renderAchievements() {
  if (achievedCount !== state.achievements.length) {
    achievedCount = state.achievements.length;
    const done = (a) => state.achievements.includes(a.id);
    // Von jeder Reihe nur das nächste Ziel zeigen
    const next = ACHIEVEMENTS.filter((a, i) =>
      !done(a) && !ACHIEVEMENTS.slice(0, i).some((b) => b.stat === a.stat && !done(b)));
    goalRows = next.map((achievement) => {
      const row = achievementRow(achievement);
      const bar = el('i');
      const track = el('div', 'track');
      track.append(bar);
      row.append(track);
      return { achievement, row, bar };
    });
    $('goals').replaceChildren(...goalRows.map(({ row }) => row));
    $('achieved-list').replaceChildren(...ACHIEVEMENTS.filter(done).map(achievementRow));
    $('achieved').hidden = achievedCount === 0;
    setText($('achieved-title'), `Erreicht (${achievedCount})`);
    setText($('achievements-summary'),
      `${achievedCount} von ${ACHIEVEMENTS.length} erreicht. Jeder bringt dauerhaft +${ACHIEVEMENT_BONUS * 100} % Einnahmen, `
      + `zusammen +${Math.round(achievedCount * ACHIEVEMENT_BONUS * 100)} %.`);
  }
  const current = game.stats(state);
  for (const { achievement, bar } of goalRows) {
    bar.style.transform = `scaleX(${Math.min(1, current[achievement.stat] / achievement.goal)})`;
  }
}

function stepAchievements() {
  const fresh = game.unlockAchievements(state);
  if (fresh.length === 1) toast(`Erfolg: ${fresh[0].name}`, GOAL_TEXT[fresh[0].stat](fresh[0].goal));
  if (fresh.length > 1) {
    toast(`${fresh.length} Erfolge erreicht`,
      fresh.length > 3 ? 'Du findest sie im Bereich Firma.' : fresh.map((a) => a.name).join(', '));
  }
}

// --- Kurze Meldungen, nacheinander ---

const TOAST_MS = 3500;
const toasts = [];
let toastTimer = null;

function toast(title, text) {
  toasts.push([title, text]);
  if (!toastTimer) nextToast();
}

function nextToast() {
  const next = toasts.shift();
  toastTimer = next ? setTimeout(nextToast, TOAST_MS) : null;
  $('toast').classList.toggle('visible', Boolean(next));
  if (next) $('toast').replaceChildren(el('strong', '', next[0]), el('span', '', next[1]));
}

// --- Fließband ---

const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
let nextPartAt = 0;

function addPart(byHand) {
  const belt = $('belt');
  if (calmMotion.matches || belt.childElementCount > 80) return;
  const part = el('i', byHand ? 'part hand' : 'part');
  // Gleiches Tempo wie das Band: 60 px pro Sekunde
  part.style.setProperty('--travel', `${innerWidth / 60}s`);
  part.addEventListener('animationend', () => part.remove());
  belt.append(part);
}

function renderBelt(now) {
  const total = MACHINES.reduce((sum, m) => sum + state.machines[m.id], 0);
  $('belt').classList.toggle('running', total > 0 || $('belt').childElementCount > 0);
  if (!total || document.hidden || now < nextPartAt) return;
  addPart(false);
  nextPartAt = now + Math.max(350, 4000 / Math.sqrt(total));
}

// --- Ablauf ---

function render() {
  const rate = game.totalRate(state) * game.boostFactor(state);
  setText($('money'), formatMoney(state.money));
  setText($('rate'), `${formatMoney(rate)}/s`);
  setText($('click-value'), `+${formatMoney(game.clickValue(state))}`);
  renderMachines();
  renderUpgrades();
  renderCompany();
  const offers = renderShop();
  renderFocus();
  const choices = offers + (game.canChooseFocus(state) ? 1 : 0);
  if (choices) setBadge($('company-badge'), choices, 'Ausrichtung oder Patent-Laden');
  else setBadge($('company-badge'), game.patentGain(state), 'Patente beim Verkauf');
  renderAchievements();
  renderOrder(Date.now());
}

function tick() {
  if (paused) return;
  const now = Date.now();
  const { elapsed, seconds, earned } = game.advance(state, now);
  if (elapsed >= REPORT_AFTER_SECONDS && earned > 0) {
    const limit = elapsed > seconds
      ? ` Ohne dich läuft sie höchstens ${formatDuration(seconds)} am Stück.`
      : '';
    setText($('offline-text'),
      `In ${formatDuration(seconds)} hat deine Fabrik ${formatMoney(earned)} eingenommen.${limit}`);
    if (!document.querySelector('dialog[open]')) $('offline-dialog').showModal();
  }
  game.autoBuy(state);
  stepOrder(now);
  stepAchievements();
  render();
  renderBelt(now);
}

function press() {
  game.click(state);
  stepOrder(Date.now());
  addPart(true);
  render();
}
// Schon beim Berühren zählen: reagiert sofort und erlaubt Tippen mit mehreren Fingern,
// denn "click" gibt es nur für den ersten Finger.
let handledByPointer = false;
$('press').addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  handledByPointer = true;
  press();
});
// Tastatur und Bedienungshilfen lösen nur "click" aus.
$('press').addEventListener('click', (event) => {
  if (event.detail === 0 || !handledByPointer) press();
  handledByPointer = false;
});
// Gedrückt gehaltene Eingabetaste soll nicht dauerklicken.
$('press').addEventListener('keydown', (event) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
});

// Auf kleinen Bildschirmen ist immer nur ein Bereich sichtbar, jeder merkt sich seine Position.
const scrollPositions = {};
function showView(view) {
  scrollPositions[document.body.dataset.view] = scrollY;
  document.body.dataset.view = view;
  for (const tab of $('tabs').children) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'true');
    else tab.removeAttribute('aria-current');
  }
  scrollTo(0, scrollPositions[view] ?? 0);
}
$('tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('button');
  if (tab) showView(tab.dataset.view);
});

$('amounts').addEventListener('click', (event) => {
  const value = event.target.dataset.amount;
  if (!value) return;
  buyAmount = value === 'max' ? 'max' : Number(value);
  for (const button of $('amounts').children) {
    button.setAttribute('aria-pressed', String(button === event.target));
  }
  render();
});

$('sell').addEventListener('click', () => {
  const gain = game.patentGain(state);
  setText($('sell-text'),
    `Geld, Maschinen und Verbesserungen gehen an den Käufer. Du bekommst ${plural(gain)} `
    + `zum Ausgeben im Patent-Laden und startest die nächste Firma mit ${bonus(state.patents + gain)} Einnahmen.`);
  $('sell-dialog').returnValue = '';
  $('sell-dialog').showModal();
});
$('sell-dialog').addEventListener('close', () => {
  if ($('sell-dialog').returnValue !== 'sell') return;
  game.sellCompany(state);
  save();
  render();
  // Auf dem Handy gleich Ausrichtung und Patent-Laden zeigen; auf dem Desktop ist alles sichtbar.
  showView('company');
  if ($('tabs').offsetParent) $('focus').scrollIntoView();
  else scrollTo(0, 0);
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
    setText($('save-message'), 'Das ist kein gültiger Spielstand. Füge den vollständigen Text ein.');
    return;
  }
  if (!confirm('Aktuellen Spielstand durch den eingefügten ersetzen?')) return;
  state = imported;
  $('save-dialog').close();
  tick();
  save();
});
$('save-reset').addEventListener('click', () => {
  if (!confirm('Wirklich alles löschen, auch deine Patente? Das lässt sich nicht rückgängig machen.')) return;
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
setInterval(tick, TICK_MS);
setInterval(save, SAVE_EVERY_MS);

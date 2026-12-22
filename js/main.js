// Oberfläche: zeigt den Spielzustand an und reicht Eingaben an game.js weiter.
import { MACHINES, MAX_OFFLINE_SECONDS, PATENT_BONUS } from './data.js';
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

function setAffordable(button, cost) {
  const affordable = state.money >= cost;
  button.disabled = !affordable;
  button.style.setProperty('--progress', affordable ? '100%' : `${Math.floor((state.money / cost) * 100)}%`);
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
  const key = upgrades.map((u) => u.id).join();
  if (key !== upgradeKey) {
    upgradeKey = key;
    upgradeButtons = upgrades.map((upgrade) => {
      const button = el('button', 'buy upgrade');
      button.type = 'button';
      button.append(
        el('strong', '', upgrade.name),
        el('span', 'price', formatMoney(upgrade.cost)),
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
    setAffordable(button, upgrade.cost);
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
    `Beim Verkauf der Firma beginnst du neu, behältst aber Patente. Jedes bringt dauerhaft ${bonus(1)} Einnahmen. `
    + `Nächstes Patent bei ${formatMoney(game.nextPatentAt(state))} Umsatz insgesamt.`);
  setBadge($('company-badge'), gain, 'Patente beim Verkauf');
  const sell = $('sell');
  setText(sell, gain ? `Verkaufen für ${plural(gain)}` : 'Noch kein Käufer');
  sell.disabled = !gain;
  const progress = state.lifetimeEarned / game.nextPatentAt(state);
  sell.style.setProperty('--progress', `${Math.floor(progress * 100)}%`);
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
  const rate = game.totalRate(state);
  setText($('money'), formatMoney(state.money));
  setText($('rate'), `${formatMoney(rate)}/s`);
  setText($('click-value'), `+${formatMoney(game.clickValue(state))}`);
  renderMachines();
  renderUpgrades();
  renderCompany();
}

function tick() {
  if (paused) return;
  const now = Date.now();
  const { elapsed, seconds, earned } = game.advance(state, now);
  if (elapsed >= REPORT_AFTER_SECONDS && earned > 0) {
    const limit = elapsed > MAX_OFFLINE_SECONDS
      ? ` Ohne dich läuft sie höchstens ${formatDuration(MAX_OFFLINE_SECONDS)} am Stück.`
      : '';
    setText($('offline-text'),
      `In ${formatDuration(seconds)} hat deine Fabrik ${formatMoney(earned)} eingenommen.${limit}`);
    if (!document.querySelector('dialog[open]')) $('offline-dialog').showModal();
  }
  render();
  renderBelt(now);
}

function press() {
  game.click(state);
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
    + `und startest die nächste Firma mit ${bonus(state.patents + gain)} Einnahmen.`);
  $('sell-dialog').returnValue = '';
  $('sell-dialog').showModal();
});
$('sell-dialog').addEventListener('close', () => {
  if ($('sell-dialog').returnValue !== 'sell') return;
  game.sellCompany(state);
  save();
  render();
  showView('machines');
  scrollTo(0, 0);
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

load();
setInterval(tick, TICK_MS);
setInterval(save, SAVE_EVERY_MS);

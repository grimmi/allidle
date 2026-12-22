// Oberfläche und Steuerung.
import { ACTS, BASE, CARDS, HEADQUARTERS, RARITIES, SPECIALS, THREAT_HEALTH, THREAT_MEDALS, TOTAL_WAVES, VERSION, WEAPONS, ZOMBIES } from './data.js';
import * as game from './game.js';
import { loadAssets } from './assets.js';
import { createScene } from './scene.js';

const SAVE_KEY = 'horde-save';
const QUALITY_KEY = 'horde-grafik';
const SPEEDS = [1, 2, 3];
const $ = (id) => document.getElementById(id);
const find = (list) => (id) => list.find((entry) => entry.id === id);
const weapon = find(WEAPONS);
const zombie = find(ZOMBIES);
const special = find(SPECIALS);
const basePart = find(BASE);
const number = (n, digits = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
const percent = (n) => `${Math.round(n * 100)}\u00a0%`;

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}
function button(className, text, action) {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function picture(src) {
  const img = el('img');
  img.src = src;
  img.alt = '';
  return img;
}
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// --- Spielstand ---

function load() {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text) return game.deserialize(text);
  } catch (error) {
    console.warn('Spielstand nicht lesbar', error);
  }
  return { meta: game.newMeta(), run: null };
}
let { meta, run } = load();

function save() {
  // Mitten in der Welle bleibt der Stand von ihrem Beginn gespeichert
  if (run?.phase === 'wave') return;
  try {
    localStorage.setItem(SAVE_KEY, game.serialize(meta, run));
  } catch (error) {
    console.warn('Speichern nicht möglich', error);
  }
}

// --- Szene ---

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let scene;
try {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL 2 fehlt');
} catch (error) {
  noScene(error);
}
const assets = await loadAssets({ small: (navigator.deviceMemory ?? 8) <= 3, progress: (share) => $('load').style.setProperty('--share', share) }).catch((error) => {
  $('load').hidden = true;
  $('notice').hidden = false;
  $('notice').textContent = 'Die Bilder für die Grafik konnten nicht geladen werden. Prüfe deine Verbindung und lade die Seite neu.';
  throw error;
});
try {
  scene = createScene($('scene'), assets, { calm });
} catch (error) {
  noScene(error);
}
$('load').hidden = true;
function noScene(error) {
  $('load').hidden = true;
  $('notice').hidden = false;
  $('notice').textContent = 'Dein Browser kann hier keine 3D-Grafik zeigen. Prüfe, ob WebGL oder die Hardwarebeschleunigung ausgeschaltet ist, oder nimm einen anderen Browser.';
  throw error;
}

let quality = localStorage.getItem(QUALITY_KEY) ?? 'auto';
let level = quality === 'auto' ? 'schoen' : quality;
const images = scene.thumbnails();

function insets() {
  if (document.body.dataset.screen !== 'play') return { top: 0, right: 0, bottom: 0, left: 0 };
  const dock = $('dock').getBoundingClientRect();
  const top = document.querySelector('.hud').getBoundingClientRect().bottom + 4;
  return dock.top > innerHeight * 0.3
    ? { top, right: 0, bottom: innerHeight - dock.top - 8, left: 0 }
    : { top: top - 10, right: innerWidth - dock.left - 16, bottom: 4, left: 0 };
}
const resize = () => scene.resize(innerWidth, innerHeight, insets());
addEventListener('resize', resize);
new ResizeObserver(() => {
  document.body.style.setProperty('--dock', `${$('dock').offsetHeight}px`);
  resize();
}).observe($('dock')); // die Schrift lädt nach und ändert die Höhe
scene.setQuality(level);

/** Hinter dem Startmenü tobt eine Schlacht, die niemand verliert. */
function showcase() {
  const demo = game.newRun(game.newMeta(), { seed: 21 });
  Object.assign(demo, { wave: [2, 7, 12][Math.floor(Math.random() * 3)], power: 0.8 });
  Object.assign(demo.base, { mauer: 3, draht: 2, werkstatt: 2, licht: 2 });
  ['mg', 'flammen', 'gewehr', 'rakete', 'moerser'].forEach((kind, i) => { demo.slots[i] = { kind, level: 2 + (i % 2), spent: 0, wait: 0 }; });
  game.startWave(demo);
  return demo;
}
let backdrop = showcase();

// --- Ablauf ---

let speed = 1;
let paused = false;
let slot = null; // gewählte Stellung
let kind = null; // gewählte Waffe zum Bauen
let part = null; // gewählter Teil der Festung
let aim = null; // Spezialangriff, der auf sein Ziel wartet
const isPlaying = () => document.body.dataset.screen === 'play';
const nothing = () => { [slot, kind, part, aim] = [null, null, null, null]; };

function show(screen) {
  document.body.dataset.screen = screen;
  nothing();
  panelKey = '';
  tilesKey = '';
  scene.setMenu(screen !== 'play');
  if (screen === 'menu') {
    backdrop = showcase();
    renderMenu();
  }
  $('choice').hidden = true;
  resize();
}

function play() {
  paused = false;
  speed = 1;
  show('play');
  renderSpecials();
  if (run.phase === 'choice') renderChoice();
  else announce(ACTS[game.actOf(run)].name);
}

function begin() {
  run = game.newRun(meta, { threat });
  save();
  play();
}

function announce(text) {
  const banner = $('banner');
  banner.textContent = text;
  banner.classList.remove('show');
  void banner.offsetWidth; // Animation neu starten
  banner.classList.add('show');
}

function startWave() {
  save();
  if (!game.startWave(run)) return;
  nothing();
  if (run.waves[run.wave].some((g) => zombie(g.kind).boss)) announce('Ein Koloss kommt');
}

function finish() {
  const { phase } = run;
  const waves = game.wavesDone(run);
  const medals = game.settle(meta, run);
  const { threat: played, kills } = run;
  nothing();
  setText($('end-title'), phase === 'won' ? 'Zone gehalten' : 'Festung gefallen');
  setText($('end-text'), phase === 'won'
    ? `Alle ${TOTAL_WAVES} Wellen abgewehrt, ${number(kills)} Zombies erledigt. Gefahrenstufe ${played + 1} ist jetzt offen.`
    : `${waves} von ${TOTAL_WAVES} Wellen abgewehrt, ${number(kills)} Zombies erledigt.`);
  setText($('end-medals'), `+${number(medals)} Orden`);
  threat = phase === 'won' ? meta.threat : threat;
  backdrop = run;
  run = null;
  save();
  setTimeout(() => $('end-dialog').showModal(), 2600);
}

let last = performance.now();
let rest = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // die Uhr des ersten Bildes liegt vor dem Aufbau
  last = now;
  watchSpeed(dt);
  const stopped = paused || document.querySelector('dialog[open]');
  if (isPlaying() && run?.phase === 'wave' && !stopped) {
    rest += dt * speed;
    while (rest >= game.STEP && run.phase === 'wave') {
      game.step(run);
      rest -= game.STEP;
    }
    if (run.phase !== 'wave') rest = 0;
    if (run.phase === 'choice') {
      nothing();
      save();
      const waiting = run;
      setTimeout(() => { if (run === waiting && isPlaying() && run.phase === 'choice') renderChoice(); }, 1000);
    }
  } else if (!isPlaying() && !calm) {
    rest += dt;
    while (rest >= game.STEP) {
      game.step(backdrop);
      backdrop.wall = game.wallMax(backdrop);
      rest -= game.STEP;
    }
    if (backdrop.phase !== 'wave') backdrop = showcase();
  }
  const own = run && isPlaying();
  scene.render(own ? run : backdrop, stopped && own ? 0 : dt, rest / game.STEP, own ? { slot, aim } : {});
  if (own) {
    renderHud();
    if (run.phase === 'won' || run.phase === 'lost') finish();
  }
}

// Läuft das Bild zu zäh, schaltet die Automatik eine Stufe herunter.
let frames = 0;
let time = 0;
function watchSpeed(dt) {
  if (quality !== 'auto' || level === 'sparsam' || document.hidden) return;
  frames += 1;
  if (frames <= 30) return; // Anlaufen nicht mitzählen
  time += dt;
  if (frames < 100) return;
  if (time / 70 > 1 / 40) {
    level = level === 'schoen' ? 'mittel' : 'sparsam';
    scene.setQuality(level);
  }
  frames = 0;
  time = 0;
}

// --- Anzeige ---

let panelKey = '';
let tilesKey = '';
function renderHud() {
  const max = game.wallMax(run);
  const wall = Math.max(0, Math.ceil(run.wall));
  setText($('wall-text'), `${wall}/${max}`);
  $('wall-fill').style.transform = `scaleX(${Math.max(0, run.wall / max)})`;
  $('wall').setAttribute('aria-valuenow', wall);
  $('wall').setAttribute('aria-valuemax', max);
  $('wall').classList.toggle('low', run.wall < max * 0.35);
  setText($('material'), number(Math.floor(run.material)));
  setText($('speed'), `${speed}×`);
  for (const node of $('specials').children) {
    const { id } = node.dataset;
    const wait = run.specials[id];
    node.disabled = run.phase !== 'wave' || wait > 0;
    node.classList.toggle('on', aim === id);
    node.style.setProperty('--wait', wait / game.specialCooldown(run, id));
    setText(node.querySelector('i'), wait > 0 ? String(Math.ceil(wait)) : '');
  }
  if (aim && run.phase !== 'wave') aim = null;

  const gun = slot === null ? null : run.slots[slot];
  const building = slot !== null && !gun;
  const wantedTiles = [building, building ? run.known.length : Object.values(run.base).join(), run.cards.pioniere].join();
  if (wantedTiles !== tilesKey) {
    tilesKey = wantedTiles;
    renderTiles(building);
  }
  for (const node of $('tiles').children) {
    const { cost, id } = node.dataset;
    if (cost) node.classList.toggle('poor', Number(cost) > run.material);
    node.classList.toggle('on', id !== undefined && id === (building ? kind : part));
  }
  const left = run.phase === 'wave' ? run.queue.length + run.zombies.length : 0;
  const cost = gun ? game.upgradeCost(run, gun) : kind ? game.weaponCost(run, kind) : part ? game.baseCost(run, part) : 0;
  const key = [run.phase, run.wave, left, slot, kind, part, aim, gun?.kind, gun?.level, part && run.base[part], cost <= run.material, run.slots.some(Boolean)].join();
  if (key === panelKey) return;
  panelKey = key;
  renderPanel(gun, left);
}

/** Schaden je Sekunde gegen ein einzelnes Ziel. */
function damageText(id, stats) {
  const perSecond = id === 'flammen' ? stats.damage : (stats.damage / stats.cooldown) * (1 - stats.spread) * stats.targets;
  return number(perSecond);
}
function valueText(id, level) {
  const value = game.baseValue(run, id, level);
  if (id === 'mauer') return number(game.wallMax(run, level));
  return value < 1 ? percent(value) : number(value, 1);
}

function renderPanel(gun, left) {
  const text = el('div');
  const actions = el('div', 'actions');
  const line = (content) => text.append(el('p', '', content));
  const title = (content) => text.append(el('strong', '', content));
  const change = (before, after, unit) => {
    const p = el('p', '', before);
    if (after !== null) p.append(' → ', el('em', '', after));
    p.append(unit);
    text.append(p);
  };
  if (aim) {
    title(special(aim).name);
    line('Tippe auf die Straße. Oder tippe noch einmal auf den Knopf, dann trifft es die dichteste Stelle.');
    actions.append(button('quiet', 'Abbrechen', () => { aim = null; }));
  } else if (gun) {
    const now = game.weaponStats(run, gun);
    const cost = game.upgradeCost(run, gun);
    title(`${weapon(gun.kind).name}, Stufe ${gun.level}`);
    change(`Schaden ${damageText(gun.kind, now)}`, cost === null ? null : damageText(gun.kind, game.weaponStats(run, { ...gun, level: gun.level + 1 })), ' je Sek.');
    line(`Reichweite ${number(now.range, 1)}`);
    const up = button('go', cost === null ? 'Voll ausgebaut' : `Ausbauen ${cost}`, () => { game.upgradeWeapon(run, slot); save(); });
    up.disabled = cost === null || cost > run.material;
    actions.append(up, button('quiet', `Verkaufen +${game.sellValue(gun)}`, () => { game.sellWeapon(run, slot); slot = null; save(); }));
  } else if (kind) {
    const stats = game.weaponStats(run, { kind, level: 1 });
    title(weapon(kind).name);
    line(weapon(kind).text);
    line(`Schaden ${damageText(kind, stats)} je Sek.`);
    const cost = game.weaponCost(run, kind);
    const go = button('go', `Bauen ${cost}`, () => {
      if (!game.buildWeapon(run, slot, kind)) return;
      nothing();
      save();
    });
    go.disabled = cost > run.material;
    actions.append(go);
  } else if (slot !== null) {
    title('Freie Stellung');
    line('Welche Waffe soll hier stehen?');
    actions.append(button('quiet', 'Schließen', nothing));
  } else if (part) {
    const level = run.base[part];
    const cost = game.baseCost(run, part);
    const { name, text: what, unit } = basePart(part);
    title(level ? `${name}, Stufe ${level}` : name);
    line(what);
    if (level) change(valueText(part, level), cost === null ? null : valueText(part, level + 1), ` ${unit}`);
    else text.append(el('p')), text.lastChild.append(el('em', '', `${valueText(part, 1)} ${unit}`));
    const go = button('go', cost === null ? 'Voll ausgebaut' : `${level ? 'Ausbauen' : 'Bauen'} ${cost}`, () => { game.upgradeBase(run, part); save(); });
    go.disabled = cost === null || cost > run.material;
    actions.append(go, button('quiet', 'Schließen', nothing));
  } else if (run.phase === 'wave') {
    title(`Welle ${run.wave + 1} von ${TOTAL_WAVES}`);
    line(left === 1 ? 'Noch ein Zombie' : `Noch ${left} Zombies`);
    line('Deine Leute feuern von selbst. Ausbauen geht jederzeit.');
  } else {
    title(`Welle ${run.wave + 1} von ${TOTAL_WAVES}`);
    const foes = el('p', 'foes');
    for (const { kind: id, count } of run.waves[run.wave] ?? []) {
      const foe = el('span', '', `${count}×`);
      foe.title = zombie(id).plural;
      foe.append(picture(images[id]), el('span', 'visually-hidden', count === 1 ? zombie(id).name : zombie(id).plural));
      foes.append(foe);
    }
    text.append(foes);
    if (run.wave === 0) line('Tippe auf ein + und stell eine Waffe auf.');
    const go = button('go', 'Welle starten', startWave);
    go.disabled = run.phase !== 'build' || !run.slots.some(Boolean);
    actions.append(go);
  }
  $('panel').replaceChildren(text, ...(actions.childElementCount ? [actions] : []));
}

function pips(level, max) {
  const node = el('span', 'pips');
  for (let i = 0; i < max; i += 1) node.append(el('i', i < level ? 'lit' : ''));
  node.setAttribute('aria-label', `Stufe ${level} von ${max}`);
  node.setAttribute('role', 'img');
  return node;
}

/** Unten stehen die Teile der Festung, bei gewählter freier Stellung die Waffen. */
function renderTiles(building) {
  $('tiles').classList.toggle('base', !building);
  $('tiles').replaceChildren(...(building ? WEAPONS.map(({ id, name }) => {
    if (!run.known.includes(id)) {
      const node = button('tile locked', 'Karte fehlt', () => announce(name));
      node.setAttribute('aria-label', `${name}: Karte fehlt noch`);
      return node;
    }
    const cost = game.weaponCost(run, id);
    const node = button('tile', '', () => { kind = kind === id ? null : id; });
    Object.assign(node.dataset, { id, cost });
    node.setAttribute('aria-label', `${name}, ${cost} Material`);
    node.append(picture(images[id]), String(cost));
    return node;
  }) : BASE.map(({ id, name, costs }) => {
    const cost = game.baseCost(run, id);
    const node = button('tile', '', () => {
      const same = part === id;
      nothing();
      part = same ? null : id;
    });
    Object.assign(node.dataset, { id, cost: cost ?? '' });
    node.setAttribute('aria-label', cost === null ? `${name}, voll ausgebaut` : `${name}, ${cost} Material`);
    node.append(picture(images[id]), cost === null ? 'voll' : String(cost), pips(run.base[id], costs.length));
    return node;
  })));
}

// --- Spezialangriffe ---

function strike(id, x) {
  if (game.useSpecial(run, id, x)) announce(special(id).name);
  aim = null;
}
function renderSpecials() {
  $('specials').replaceChildren(...SPECIALS.filter((s) => run.specials[s.id] !== undefined).map(({ id, name, aim: needsAim, text }) => {
    const node = button('special', '', () => {
      if (!needsAim) strike(id);
      else if (aim === id) strike(id, game.densestSpot(run));
      else {
        nothing();
        aim = id;
      }
    });
    node.dataset.id = id;
    node.title = text;
    const round = el('b');
    round.append(picture(images[id]), el('i'));
    node.append(round, name);
    return node;
  }));
}

// --- Kartenwahl ---

const CARD_IMAGES = {
  munition: 'gewehr', drill: 'gewehr', fernglas: 'scharf', beton: 'mauer', stacheln: 'draht', pluendern: 'schlurfer', pioniere: 'werkstatt',
  funk: 'luftschlag', bomben: 'luftschlag', kette: 'minen', gefecht: 'festung',
};
function renderChoice() {
  $('choice').hidden = false;
  const next = run.wave + 1;
  setText($('choice-text'), next % 5 === 0
    ? `Der Koloss ist gefallen. Als Nächstes: ${ACTS[next / 5].name}.`
    : `Welle ${next} abgewehrt. Die Karte gilt für den ganzen Einsatz.`);
  $('cards').replaceChildren(...run.choices.map((id) => {
    const card = CARDS.find((c) => c.id === id);
    const node = button(`card ${card.rarity}`, '', () => pickCard(id));
    const body = el('span');
    const owned = run.cards[id] ? `, hast du ${run.cards[id]}×` : '';
    body.append(el('small', '', RARITIES[card.rarity] + owned), el('strong', '', card.name), el('span', '', card.text));
    node.append(picture(images[card.unlocks ?? card.special ?? card.weapon ?? CARD_IMAGES[id]]), body);
    return node;
  }));
  $('reroll').hidden = run.rerolls < 1;
  setText($('reroll'), `Neue Karten ziehen (${run.rerolls})`);
}

function pickCard(id) {
  const act = game.actOf(run);
  if (!game.choose(run, id)) return;
  $('choice').hidden = true;
  renderSpecials();
  save();
  if (game.actOf(run) !== act) announce(ACTS[game.actOf(run)].name);
}
$('reroll').addEventListener('click', () => {
  if (game.reroll(run)) {
    save();
    renderChoice();
  }
});

// --- Startmenü und Hauptquartier ---

let threat = meta.threat;
function renderMenu() {
  threat = Math.min(threat, meta.threat);
  $('resume').hidden = !run;
  if (run) setText($('resume'), `Weiterspielen: Welle ${run.wave + 1}`);
  setText($('start'), run ? 'Neuen Einsatz beginnen' : 'Einsatz beginnen');
  $('threats').hidden = meta.threat < 2;
  setText($('threat-name'), `Gefahrenstufe ${threat}`);
  setText($('threat-text'), threat === 1 ? 'Normale Horde' : `Zombies ${percent(THREAT_HEALTH * (threat - 1))} zäher, ${percent(THREAT_MEDALS * (threat - 1))} mehr Orden`);
  $('threat-less').disabled = threat <= 1;
  $('threat-more').disabled = threat >= meta.threat;
  setText($('menu-medals'), `${number(meta.medals)} Orden`);
  setText($('record'), meta.wins ? `${meta.wins}× gehalten` : meta.best ? `Bisher: Welle ${meta.best} von ${TOTAL_WAVES}` : '');
  setText($('version'), `Version ${VERSION.number} · ${VERSION.date}`);
}

function renderHq() {
  setText($('hq-medals'), `Du hast ${number(meta.medals)} Orden.`);
  $('hq-list').replaceChildren(...HEADQUARTERS.map((s) => {
    const item = el('li');
    const text = el('div');
    text.append(el('strong', '', s.name), el('span', '', s.text), pips(game.hqLevel(meta, s.id), s.costs.length));
    const cost = game.hqCost(meta, s.id);
    const buy = button('go', cost === null ? 'Fertig' : `${cost} Orden`, () => {
      if (game.buyHq(meta, s.id)) {
        save();
        renderHq();
        renderMenu();
      }
    });
    buy.disabled = cost === null || cost > meta.medals;
    buy.setAttribute('aria-label', cost === null ? `${s.name} ist vollständig` : `${s.name} für ${cost} Orden ausbauen`);
    item.append(text, buy);
    return item;
  }));
}
const openHq = () => { renderHq(); $('hq-dialog').showModal(); };

function confirm(title, text, yes, action) {
  setText($('confirm-title'), title);
  setText($('confirm-text'), text);
  setText($('confirm-yes'), yes);
  const dialog = $('confirm-dialog');
  dialog.returnValue = '';
  dialog.onclose = () => { if (dialog.returnValue === 'yes') action(); };
  dialog.showModal();
}
/** Laufenden Einsatz beenden und die Orden dafür gutschreiben. */
function abandon() {
  run.phase = 'lost';
  game.settle(meta, run);
  run = null;
  save();
}

$('resume').addEventListener('click', play);
$('start').addEventListener('click', () => {
  if (!run) begin();
  else confirm('Neuer Einsatz?', `Der laufende Einsatz endet. Du bekommst ${game.medalsFor(run)} Orden dafür.`, 'Neu beginnen', () => { abandon(); begin(); });
});
$('threat-less').addEventListener('click', () => { threat -= 1; renderMenu(); });
$('threat-more').addEventListener('click', () => { threat += 1; renderMenu(); });
$('open-hq').addEventListener('click', openHq);

// --- Pause ---

$('speed').addEventListener('click', () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; });
function openPause() {
  const cards = Object.entries(run.cards).map(([id, n]) => CARDS.find((c) => c.id === id).name + (n > 1 ? ` ${n}×` : ''));
  setText($('pause-cards'), cards.length ? `Deine Karten: ${cards.join(', ')}.` : 'Karten sammelst du nach jeder Welle.');
  $('pause-dialog').returnValue = '';
  $('pause-dialog').showModal();
}
$('pause').addEventListener('click', openPause);
$('pause-dialog').addEventListener('close', () => {
  const choice = $('pause-dialog').returnValue;
  if (choice === 'menu') {
    // Eine angefangene Welle beginnt beim Weiterspielen von vorn
    if (run.phase === 'wave') run = load().run;
    show('menu');
  } else if (choice === 'quit') {
    confirm('Einsatz abbrechen?', `Du bekommst ${game.medalsFor(run)} Orden für die geschafften Wellen.`, 'Abbrechen', () => { abandon(); show('menu'); });
  }
});
$('end-dialog').addEventListener('close', () => {
  show('menu');
  if ($('end-dialog').returnValue === 'hq') openHq();
});

for (const input of document.querySelectorAll('[name=quality]')) {
  input.checked = input.value === quality;
  input.addEventListener('change', () => {
    quality = input.value;
    level = quality === 'auto' ? 'schoen' : quality;
    frames = 0;
    time = 0;
    localStorage.setItem(QUALITY_KEY, quality);
    scene.setQuality(level);
  });
}

// --- Tippen ---

$('scene').addEventListener('pointerup', (event) => {
  if (!isPlaying() || !run || !['build', 'wave'].includes(run.phase)) return;
  const { clientX: x, clientY: y } = event;
  if (aim) {
    strike(aim, scene.pickRoad(x, y));
    return;
  }
  const tapped = scene.pickFloor(x, y);
  const same = tapped === slot;
  nothing();
  if (!same) slot = tapped;
});

addEventListener('keydown', (event) => {
  if (!isPlaying() || !run || document.querySelector('dialog[open]') || !$('choice').hidden) return;
  if (event.key === 'Escape') nothing();
  else if (event.key >= '1' && event.key <= '3') $('specials').children[event.key - 1]?.click();
  else if (event.key === ' ' && event.target === document.body) {
    event.preventDefault();
    if (run.phase === 'build' && run.slots.some(Boolean)) startWave();
  }
});
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  // Wer mitten in der Welle wegwechselt, findet das Spiel angehalten vor
  if (document.hidden && isPlaying() && run?.phase === 'wave' && !document.querySelector('dialog[open]')) openPause();
});

// Für die automatischen Prüfungen
window.horde = { scene, get run() { return run; }, game, get level() { return level; }, get meta() { return meta; } };

show('menu');
requestAnimationFrame(frame);

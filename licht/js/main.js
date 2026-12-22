// Oberfläche und Steuerung.
import { CARDS, ENEMIES, HILL_RANGE, ISLANDS, NIGHT_EMBER, NIGHT_HEALTH, RARITIES, SHRINE, TOWERS, VEIN_DAMAGE, VERSION, WAVES_PER_ISLAND } from './data.js';
import * as game from './game.js';
import { isBuildable, tileAt } from './map.js';
import { createScene } from './scene.js';

const SAVE_KEY = 'licht-save';
const QUALITY_KEY = 'licht-grafik';
const SPEEDS = [1, 2, 3];
const $ = (id) => document.getElementById(id);
const tower = (id) => TOWERS.find((t) => t.id === id);
const enemy = (id) => ENEMIES.find((e) => e.id === id);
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
  scene = createScene($('scene'), { calm });
} catch (error) {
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
new ResizeObserver(resize).observe($('dock')); // die Schrift lädt nach und ändert die Höhe
scene.setQuality(level);

/** Hinter dem Startmenü steht die laufende Nacht oder eine geschmückte Insel. */
function showcase() {
  if (run) return run;
  const demo = game.newRun(game.newMeta(), { seed: 21 });
  const [bx, by] = demo.map.path.at(-1);
  const kinds = ['linse', 'frost', 'funke', 'donner', 'flamme', 'moerser'];
  for (const [dx, dy] of [[-1, 0], [1, 0], [-1, -2], [1, -2], [-2, -1], [2, -1], [-2, 1], [2, 1], [-1, 1], [1, 1], [-2, -3], [2, -3]]) {
    const [x, y] = [bx + dx, by + dy];
    if (kinds.length && isBuildable(demo.map, x, y)) demo.towers.push({ id: demo.nextId++, kind: kinds.pop(), x, y, level: 3, heat: [], spent: 0 });
  }
  return demo;
}
let backdrop = showcase();

// --- Ablauf ---

let speed = 1;
let paused = false;
let selected = null; // Feld
let kind = null; // Turmart zum Bauen
const isPlaying = () => document.body.dataset.screen === 'play';

function show(screen) {
  document.body.dataset.screen = screen;
  selected = null;
  kind = null;
  panelKey = '';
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
  renderTowers();
  if (run.phase === 'choice') renderChoice();
  else announce(ISLANDS[run.island].name);
}

function begin() {
  run = game.newRun(meta, { night });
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
  selected = null;
  kind = null;
  if (run.waves[run.wave].some((g) => enemy(g.kind).boss)) announce('Ein Nachtmahr naht');
}

function finish() {
  const { phase } = run;
  const waves = game.wavesDone(run);
  const ember = game.settle(meta, run);
  const { night: played, kills } = run;
  const ended = run;
  setText($('end-title'), phase === 'won' ? 'Der Morgen kommt' : 'Das Licht ist erloschen');
  setText($('end-text'), phase === 'won'
    ? `Du hast Nacht ${played} überstanden und ${number(kills)} Schatten besiegt. Nacht ${played + 1} wartet.`
    : `${waves} von ${game.TOTAL_WAVES} Wellen geschafft, ${number(kills)} Schatten besiegt.`);
  setText($('end-ember'), `+${number(ember)} Glut`);
  night = phase === 'won' ? meta.night : night;
  run = null;
  save();
  backdrop = ended;
  setTimeout(() => $('end-dialog').showModal(), 1200);
}

let last = performance.now();
let rest = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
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
      save();
      const waiting = run;
      setTimeout(() => { if (run === waiting && isPlaying() && run.phase === 'choice') renderChoice(); }, 900);
    }
  }
  const shown = run && isPlaying() ? run : backdrop;
  const own = selected && shown === run ? game.towerAt(run, selected.x, selected.y) : null;
  scene.render(shown, dt, rest / game.STEP, shown === run && isPlaying() ? { tile: selected, kind, tower: own, places: Boolean(kind) && !own } : {});
  if (run && isPlaying()) {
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

// --- Anzeige und Baumenü ---

let panelKey = '';
function renderHud() {
  setText($('lives'), String(run.lives));
  $('lives').parentElement.classList.toggle('low', run.lives <= 5);
  setText($('gold'), String(run.gold));
  setText($('speed'), `${speed}×`);
  for (const node of $('towers').children) {
    const { id } = node.dataset;
    if (!id) continue;
    node.classList.toggle('poor', game.buildCost(run, id) > run.gold);
    node.classList.toggle('on', id === kind);
    node.setAttribute('aria-pressed', String(id === kind));
  }
  const own = selected && game.towerAt(run, selected.x, selected.y);
  const left = run.phase === 'wave' ? run.queue.length + run.enemies.length : 0;
  const cost = own ? game.upgradeCost(run, own) : kind ? game.buildCost(run, kind) : 0;
  const key = [run.phase, run.island, run.wave, left, selected?.x, selected?.y, kind, own?.id, own?.level, cost <= run.gold, run.towers.length > 0, run.lives <= 5].join();
  if (key === panelKey) return;
  panelKey = key;
  renderPanel(own, left);
}

const placeBonus = (x, y) => {
  const tile = tileAt(run.map, x, y);
  if (tile === 'c') return `Kristallader: ${percent(VEIN_DAMAGE - 1)} mehr Schaden`;
  if (tile === 'h') return `Hügel: ${percent(HILL_RANGE - 1)} mehr Reichweite`;
  return '';
};
function damageText(id, stats) {
  const perSecond = id === 'flamme' || id === 'frost' || id === 'linse';
  return perSecond ? `${number(stats.damage * stats.rate)} je Sek.` : number(stats.damage);
}

function renderPanel(own, left) {
  const text = el('div');
  const actions = el('div', 'actions');
  const line = (content) => text.append(el('p', '', content));
  if (own) {
    const now = game.towerStats(run, own);
    const cost = game.upgradeCost(run, own);
    text.append(el('strong', '', `${tower(own.kind).name}, Stufe ${own.level}`));
    const damage = el('p', '', `Schaden ${damageText(own.kind, now)}`);
    if (cost !== null) damage.append(' → ', el('em', '', damageText(own.kind, game.towerStats(run, { ...own, level: own.level + 1 }))));
    text.append(damage);
    if (now.slow) line(`Bremst um ${percent(now.slow)}`);
    else if (placeBonus(own.x, own.y)) line(placeBonus(own.x, own.y));
    const up = button('go', cost === null ? 'Höchste Stufe' : `Ausbauen ${cost}`, () => { game.upgrade(run, own); save(); });
    up.disabled = cost === null || cost > run.gold;
    actions.append(up, button('quiet', `Verkaufen +${game.sellValue(own)}`, () => { game.sell(run, own); selected = null; save(); }));
  } else if (kind) {
    const type = tower(kind);
    text.append(el('strong', '', type.name));
    if (selected) {
      const stats = game.towerStats(run, { kind, level: 1, ...selected });
      line(`Schaden ${damageText(kind, stats)}, Reichweite ${number(stats.range, 1)}`);
      if (placeBonus(selected.x, selected.y)) text.append(el('p')), text.lastChild.append(el('em', '', placeBonus(selected.x, selected.y)));
      else line(type.text);
      const cost = game.buildCost(run, kind);
      const go = button('go', `Bauen ${cost}`, buildHere);
      go.disabled = cost > run.gold;
      actions.append(go);
    } else {
      line(type.text);
      line('Tippe auf einen grünen Platz.');
      actions.append(button('quiet', 'Schließen', () => { kind = null; }));
    }
  } else if (selected) {
    text.append(el('strong', '', placeBonus(selected.x, selected.y).split(':')[0] || 'Freier Platz'));
    line(placeBonus(selected.x, selected.y) ? `Türme haben hier ${placeBonus(selected.x, selected.y).split(': ')[1]}.` : 'Welchen Turm willst du hier bauen?');
    actions.append(button('quiet', 'Schließen', () => { selected = null; }));
  } else if (run.phase === 'wave') {
    text.append(el('strong', '', `Welle ${run.wave + 1} von ${WAVES_PER_ISLAND}`));
    line(left === 1 ? 'Noch ein Schatten' : `Noch ${left} Schatten`);
    line('Du kannst jederzeit bauen.');
  } else {
    text.append(el('strong', '', `${ISLANDS[run.island].name}, Welle ${run.wave + 1} von ${WAVES_PER_ISLAND}`));
    if (!run.towers.length) line('Baue am Weg einen Turm: Tippe auf einen freien Platz.');
    else {
      const foes = el('p', 'foes');
      const counts = new Map();
      for (const g of run.waves[run.wave] ?? []) counts.set(g.kind, (counts.get(g.kind) ?? 0) + g.count);
      for (const [id, count] of counts) {
        const foe = el('span', '', `${count}×`);
        foe.title = enemy(id).plural;
        foe.append(picture(images[id]), el('span', 'visually-hidden', count === 1 ? enemy(id).name : enemy(id).plural));
        foes.append(foe);
      }
      text.append(foes);
    }
    const go = button('go', 'Welle starten', startWave);
    go.disabled = !run.towers.length || run.phase !== 'build';
    actions.append(go);
  }
  $('panel').replaceChildren(text, ...(actions.childElementCount ? [actions] : []));
}

function buildHere() {
  if (game.build(run, kind, selected.x, selected.y)) {
    // Die Turmart bleibt gewählt, damit der nächste Platz genügt
    selected = null;
    if (game.buildCost(run, kind) > run.gold) kind = null;
    save();
  }
}

function renderTowers() {
  $('towers').replaceChildren(...TOWERS.map((type) => {
    if (!run.known.includes(type.id)) {
      const node = button('tower locked', 'Bauplan fehlt', () => announceLocked(type));
      node.setAttribute('aria-label', `${type.name}: Bauplan fehlt noch`);
      return node;
    }
    const node = button('tower', '', () => {
      if (selected && game.towerAt(run, selected.x, selected.y)) selected = null;
      kind = kind === type.id ? null : type.id;
    });
    node.dataset.id = type.id;
    node.setAttribute('aria-label', `${type.name}, ${game.buildCost(run, type.id)} Gold`);
    node.append(picture(images[type.id]), String(game.buildCost(run, type.id)));
    return node;
  }));
  panelKey = '';
}

function announceLocked(type) {
  const text = el('div');
  text.append(el('strong', '', type.name), el('p', '', `${type.text} Den Bauplan findest du nach einer Welle.`));
  $('panel').replaceChildren(text);
  selected = null;
  kind = null;
  // Bleibt stehen, bis sich die Lage ändert
  panelKey = [run.phase, run.island, run.wave, run.phase === 'wave' ? run.queue.length + run.enemies.length : 0, undefined, undefined, null, undefined, undefined, true, run.towers.length > 0, run.lives <= 5].join();
}

// --- Kartenwahl ---

function renderChoice() {
  $('choice').hidden = false;
  setText($('choice-text'), run.wave === WAVES_PER_ISLAND - 1
    ? `${ISLANDS[run.island].name} ist gerettet. Deine Türme werden auf der nächsten Insel zum vollen Preis erstattet.`
    : 'Sie gilt für den Rest der Nacht.');
  $('cards').replaceChildren(...run.choices.map((id) => {
    const card = CARDS.find((c) => c.id === id);
    const node = button(`card ${card.rarity}`, '', () => pickCard(id));
    const body = el('span');
    const owned = run.cards[id] ? `, hast du ${run.cards[id]}×` : '';
    body.append(el('small', '', RARITIES[card.rarity] + owned), el('strong', '', card.name), el('span', '', card.text));
    node.append(picture(images[card.blueprint ?? card.tower ?? 'beacon']), body);
    return node;
  }));
  $('reroll').hidden = run.rerolls < 1;
  setText($('reroll'), `Neue Karten ziehen (${run.rerolls})`);
}

function pickCard(id) {
  const { island } = run;
  if (!game.choose(run, id)) return;
  $('choice').hidden = true;
  renderTowers();
  save();
  if (run.island !== island) announce(ISLANDS[run.island].name);
}
$('reroll').addEventListener('click', () => {
  if (game.reroll(run)) {
    save();
    renderChoice();
  }
});

// --- Startmenü und Schrein ---

let night = meta.night;
function renderMenu() {
  night = Math.min(night, meta.night);
  $('resume').hidden = !run;
  if (run) setText($('resume'), `Weiterspielen: ${ISLANDS[run.island].name}, Welle ${run.wave + 1}`);
  setText($('start'), run ? 'Neue Nacht beginnen' : 'Nacht beginnen');
  $('nights').hidden = meta.night < 2;
  setText($('night-name'), `Nacht ${night}`);
  setText($('night-text'), night === 1 ? 'Normale Schatten' : `Schatten +${percent(NIGHT_HEALTH * (night - 1))} zäher, Glut +${percent(NIGHT_EMBER * (night - 1))}`);
  $('night-less').disabled = night <= 1;
  $('night-more').disabled = night >= meta.night;
  setText($('menu-ember'), `${number(meta.ember)} Glut`);
  setText($('record'), meta.wins ? `${meta.wins} ${meta.wins === 1 ? 'Nacht' : 'Nächte'} überstanden` : meta.best ? `Bisher: Welle ${meta.best} von ${game.TOTAL_WAVES}` : '');
  setText($('version'), `Version ${VERSION.number} · ${VERSION.date}`);
}

function renderShrine() {
  setText($('shrine-ember'), `Du hast ${number(meta.ember)} Glut.`);
  $('shrine-list').replaceChildren(...SHRINE.map((s) => {
    const item = el('li');
    const text = el('div');
    const pips = el('span', 'pips');
    const reached = game.shrineLevel(meta, s.id);
    s.costs.forEach((_, i) => pips.append(el('i', i < reached ? 'lit' : '')));
    pips.setAttribute('aria-label', `Stufe ${reached} von ${s.costs.length}`);
    pips.setAttribute('role', 'img');
    text.append(el('strong', '', s.name), el('span', '', s.text), pips);
    const cost = game.shrineCost(meta, s.id);
    const buy = button('go', cost === null ? 'Entzündet' : `${cost} Glut`, () => {
      if (game.buyShrine(meta, s.id)) {
        save();
        renderShrine();
        renderMenu();
      }
    });
    buy.disabled = cost === null || cost > meta.ember;
    buy.setAttribute('aria-label', cost === null ? `${s.name} ist vollständig` : `${s.name} für ${cost} Glut entzünden`);
    item.append(text, buy);
    return item;
  }));
}
const openShrine = () => { renderShrine(); $('shrine-dialog').showModal(); };

function confirm(title, text, yes, action) {
  setText($('confirm-title'), title);
  setText($('confirm-text'), text);
  setText($('confirm-yes'), yes);
  const dialog = $('confirm-dialog');
  dialog.returnValue = '';
  dialog.onclose = () => { if (dialog.returnValue === 'yes') action(); };
  dialog.showModal();
}
/** Laufende Nacht beenden und die Glut dafür gutschreiben. */
function abandon() {
  run.phase = 'lost';
  const ember = game.settle(meta, run);
  run = null;
  save();
  return ember;
}

$('resume').addEventListener('click', play);
$('start').addEventListener('click', () => {
  if (!run) begin();
  else confirm('Neue Nacht?', `Die laufende Nacht endet. Du bekommst ${game.emberFor(run)} Glut dafür.`, 'Neu beginnen', () => { abandon(); begin(); });
});
$('night-less').addEventListener('click', () => { night -= 1; renderMenu(); });
$('night-more').addEventListener('click', () => { night += 1; renderMenu(); });
$('open-shrine').addEventListener('click', openShrine);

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
    confirm('Nacht aufgeben?', `Du bekommst ${game.emberFor(run)} Glut für die geschafften Wellen.`, 'Aufgeben', () => { abandon(); show('menu'); });
  }
});
$('end-dialog').addEventListener('close', () => {
  show('menu');
  if ($('end-dialog').returnValue === 'shrine') openShrine();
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

// --- Tippen, Ziehen, Zoomen ---

const canvas = $('scene');
const fingers = new Map();
let moved = false;

function tap(px, py) {
  if (!isPlaying() || !run || !['build', 'wave'].includes(run.phase)) return;
  const tile = scene.pick(px, py, (x, y) => isBuildable(run.map, x, y));
  if (!tile || (selected && tile.x === selected.x && tile.y === selected.y && !kind)) {
    selected = null;
    if (!tile) kind = null;
    return;
  }
  selected = tile;
  if (game.towerAt(run, tile.x, tile.y)) kind = null;
}

canvas.addEventListener('pointerdown', (event) => {
  if (!isPlaying()) return;
  canvas.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
  if (fingers.size === 1) moved = false;
  else moved = true;
});
canvas.addEventListener('pointermove', (event) => {
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  const before = [...fingers.values()].map((f) => ({ ...f }));
  finger.x = event.clientX;
  finger.y = event.clientY;
  if (Math.hypot(finger.x - finger.startX, finger.y - finger.startY) > 10) moved = true;
  if (!moved) return;
  const after = [...fingers.values()];
  if (after.length === 1) {
    if (scene.zoomed) scene.drag(before[0].x, before[0].y, after[0].x, after[0].y);
  } else {
    const gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
    const middle = ([a, b]) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
    scene.zoom(gap(after) / Math.max(1, gap(before)));
    scene.drag(...middle(before), ...middle(after));
  }
});
canvas.addEventListener('pointerup', (event) => {
  if (fingers.delete(event.pointerId) && !moved) tap(event.clientX, event.clientY);
});
canvas.addEventListener('pointercancel', (event) => fingers.delete(event.pointerId));
canvas.addEventListener('wheel', (event) => {
  if (isPlaying()) scene.zoom(Math.exp(-event.deltaY * 0.0015));
}, { passive: true });

addEventListener('keydown', (event) => {
  if (!isPlaying() || !run || document.querySelector('dialog[open]') || !$('choice').hidden) return;
  const type = TOWERS[Number(event.key) - 1];
  if (type && run.known.includes(type.id)) kind = type.id;
  else if (event.key === 'Escape') { selected = null; kind = null; } else if (event.key === ' ' && event.target === document.body) {
    event.preventDefault();
    if (run.phase === 'build' && run.towers.length) startWave();
  }
});
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  // Wer mitten in der Welle wegwechselt, findet das Spiel angehalten vor
  if (document.hidden && isPlaying() && run?.phase === 'wave' && !document.querySelector('dialog[open]')) openPause();
});

// Für die automatischen Prüfungen
window.licht = { scene, get run() { return run; }, game, get level() { return level; }, get meta() { return meta; } };

show('menu');
requestAnimationFrame(frame);

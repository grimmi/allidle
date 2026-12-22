import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, MAP_HEIGHT, MAP_WIDTH, SHRINE, TOWERS, VEIN_DAMAGE, WAVES_PER_ISLAND } from '../../licht/js/data.js';
import { isBuildable, tileAt } from '../../licht/js/map.js';
import * as g from '../../licht/js/game.js';
import { playNight } from './bot.js';

const newRun = (o = {}, meta = g.newMeta()) => g.newRun(meta, { seed: 7, ...o });
function spots(run, tile = '.') {
  const list = [];
  for (let y = 0; y < MAP_HEIGHT; y += 1) for (let x = 0; x < MAP_WIDTH; x += 1) if (tileAt(run.map, x, y) === tile) list.push([x, y]);
  return list;
}
const finishWave = (run) => { for (let i = 0; run.phase === 'wave' && i < 1e5; i += 1) g.step(run); };

test('Inseln: Weg ist lückenlos, kreuzt sich nicht und hat genug Bauplätze', () => {
  for (let seed = 0; seed < 300; seed += 1) {
    const { map } = newRun({ seed });
    assert.equal(map.path[0][1], 0);
    assert.equal(map.path.at(-1)[1], MAP_HEIGHT - 2);
    assert.equal(new Set(map.path.map(String)).size, map.path.length);
    for (let i = 1; i < map.path.length; i += 1) {
      assert.equal(Math.abs(map.path[i][0] - map.path[i - 1][0]) + Math.abs(map.path[i][1] - map.path[i - 1][1]), 1);
    }
    for (const [x, y] of map.path) assert.equal(tileAt(map, x, y), 'p');
    assert.ok(map.path.length >= 18, `Weg zu kurz: ${map.path.length}`);
    assert.ok([...map.tiles].filter((t) => '.ch'.includes(t)).length >= 25);
  }
});

test('Gleicher Startwert, gleiche Nacht', () => {
  const [a, b] = [1, 2].map(() => playNight(g.newMeta(), { seed: 99 }).run);
  assert.deepEqual([a.phase, a.kills, a.gold, a.lives, a.cards], [b.phase, b.kills, b.gold, b.lives, b.cards]);
});

test('Bauen, Ausbauen, Verkaufen', () => {
  const run = newRun();
  const [x, y] = spots(run)[0];
  assert.equal(g.build(run, 'donner', x, y), null, 'Bauplan fehlt');
  assert.equal(g.build(run, 'funke', ...run.map.path[3]), null, 'auf dem Weg');
  assert.equal(g.build(run, 'funke', -1, 0), null);
  const tower = g.build(run, 'funke', x, y);
  assert.equal(run.gold, 80);
  assert.equal(g.build(run, 'funke', x, y), null, 'besetzt');
  assert.ok(g.upgrade(run, tower));
  assert.equal(run.gold, 35);
  assert.equal(g.upgrade(run, tower), false, 'zu teuer');
  assert.ok(g.sell(run, tower));
  assert.equal(run.gold, 35 + Math.floor(95 * 0.75));
  assert.equal(g.sell(run, tower), false);
  run.gold = 999;
  const top = g.build(run, 'funke', x, y);
  g.upgrade(run, top);
  g.upgrade(run, top);
  assert.equal(g.upgradeCost(run, top), null);
  assert.equal(g.upgrade(run, top), false);
});

test('Kristalladern und Hügel verstärken Türme', () => {
  const run = newRun();
  const at = (tile) => { const [x, y] = spots(run, tile)[0]; return g.towerStats(run, { kind: 'funke', level: 1, x, y }); };
  assert.equal(at('c').damage, at('.').damage * VEIN_DAMAGE);
  assert.ok(at('h').range > at('.').range);
});

test('Karten verändern die Werte sofort', () => {
  const run = newRun();
  const [x, y] = spots(run)[0];
  const before = g.towerStats(run, { kind: 'funke', level: 1, x, y });
  run.cards.scharfekanten = 2;
  run.cards.brennpunkt = 1; // nur für Sonnenlinsen
  const after = g.towerStats(run, { kind: 'funke', level: 1, x, y });
  assert.ok(Math.abs(after.damage / before.damage - 1.15 ** 2) < 1e-9);
  run.cards.aufbaeumen = 1;
  run.lives = 5;
  assert.ok(Math.abs(g.towerStats(run, { kind: 'funke', level: 1, x, y }).damage / after.damage - 1.6) < 1e-9);
});

test('Ohne Türme geht das Licht aus', () => {
  const run = newRun();
  while (run.phase !== 'lost') {
    g.startWave(run);
    finishWave(run);
    if (run.phase === 'choice') g.choose(run, run.choices[0]);
  }
  assert.equal(run.lives, 0);
  assert.equal(g.startWave(run), false);
});

test('Nach der Welle: Belohnung, Auswahl, Bauplan sicher dabei', () => {
  const run = newRun();
  assert.ok(g.startWave(run));
  assert.equal(g.startWave(run), false);
  run.lives = 99;
  const gold = run.gold;
  finishWave(run);
  assert.equal(run.phase, 'choice');
  assert.equal(run.gold, gold + 22);
  assert.equal(run.choices.length, 3);
  assert.equal(new Set(run.choices).size, 3);
  assert.ok(run.choices[0].startsWith('plan-'));
  assert.equal(g.choose(run, 'gibtsnicht'), false);
  assert.equal(g.reroll(run), false);
  run.rerolls = 1;
  assert.ok(g.reroll(run));
  const plan = run.choices[0];
  g.choose(run, plan);
  assert.ok(run.known.includes(plan.slice(5)));
  assert.equal(run.phase, 'build');
  assert.equal(run.wave, 1);
});

test('Nächste Insel: Türme werden voll erstattet', () => {
  const run = newRun();
  g.build(run, 'funke', ...spots(run)[0]);
  run.wave = WAVES_PER_ISLAND - 1;
  run.phase = 'choice';
  run.choices = ['eile'];
  g.choose(run, 'eile');
  assert.equal(run.island, 1);
  assert.equal(run.wave, 0);
  assert.equal(run.gold, 130);
  assert.equal(run.towers.length, 0);
});

test('Jede fünfte Welle bringt einen Nachtmahr', () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const run = newRun({ seed });
    assert.ok(run.waves.at(-1).some((group) => group.kind === 'boss'));
    assert.deepEqual(run.waves[0].map((group) => group.kind), ['schatten']);
  }
});

test('Angebotene Karten passen immer zum Stand', () => {
  for (let seed = 1; seed <= 6; seed += 1) {
    const { run } = playNight({ ...g.newMeta(), shrine: { schaden: 5, plan: 1 } }, { seed });
    for (const [id, count] of Object.entries(run.cards)) {
      const card = CARDS.find((c) => c.id === id);
      assert.ok(count <= card.max, id);
      if (card.tower) assert.ok(run.known.includes(card.tower), id);
    }
  }
});

test('Schrein und Glut', () => {
  const meta = g.newMeta();
  assert.equal(g.buyShrine(meta, 'gold'), false);
  meta.ember = 45;
  assert.ok(g.buyShrine(meta, 'gold'));
  assert.ok(g.buyShrine(meta, 'gold'));
  assert.equal(meta.ember, 0);
  assert.equal(newRun({}, meta).gold, 130 + 50);
  meta.shrine = Object.fromEntries(SHRINE.map((s) => [s.id, s.costs.length]));
  for (const s of SHRINE) assert.equal(g.shrineCost(meta, s.id), null);
  const run = newRun({}, meta);
  assert.equal(run.known.length, 3);
  assert.equal(run.choiceSize, 4);
  run.phase = 'won';
  assert.ok(g.settle(meta, run) > 0);
  assert.equal(meta.night, 2);
  assert.equal(meta.wins, 1);
});

test('Spielstand: Nacht geht unverändert weiter, Kaputtes schadet nicht', () => {
  const meta = { ...g.newMeta(), ember: 12, shrine: { gold: 1 } };
  const run = newRun({}, meta);
  g.build(run, 'funke', ...spots(run)[0]);
  const loaded = g.deserialize(g.serialize(meta, run));
  assert.deepEqual(loaded.meta, meta);
  for (const r of [run, loaded.run]) { g.startWave(r); finishWave(r); r.events = []; }
  assert.deepEqual(loaded.run, run);

  const load = (o) => g.deserialize(JSON.stringify({ game: 'licht', version: 1, ...o }));
  assert.throws(() => g.deserialize('{}'));
  assert.deepEqual(load({ meta: { ember: 'x', night: -3, shrine: { gold: 99, quatsch: 1 } } }), { meta: { ...g.newMeta(), shrine: { gold: 4 } }, run: null });
  assert.equal(load({ run: { version: 1, phase: 'build' } }).run, null);
});

test('Alle Bauplätze liegen auf der Insel, Kennungen sind eindeutig', () => {
  const run = newRun();
  assert.equal(isBuildable(run.map, -1, 3), false);
  for (const list of [CARDS, TOWERS, SHRINE]) assert.equal(new Set(list.map((c) => c.id)).size, list.length);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, CARDS, FLOORS, HALF_DEPTH, HEADQUARTERS, SPAWN_X, SPECIALS, TOTAL_WAVES, WEAPONS, ZOMBIES } from '../../horde/js/data.js';
import * as g from '../../horde/js/game.js';
import { playRun } from './bot.js';

const newRun = (o = {}, meta = g.newMeta()) => g.newRun(meta, { seed: 7, ...o });
/** Laufende Welle ohne Nachschub, mit genau den gewünschten Zombies. */
function field(run, zombies) {
  if (run.phase === 'build') g.startWave(run);
  run.queue = [{ at: 1e9, kind: 'schlurfer' }];
  run.zombies = zombies.map(({ kind = 'schlurfer', x, y = 0, hp = 1e6 }, i) => {
    const type = ZOMBIES.find((z) => z.id === kind);
    return { id: 1000 + i, kind, type, hp, max: hp, x, y, px: x, py: y, lane: y, speed: type.speed, wait: 0, burn: 0, burnFor: 0, hit: 0, moved: 0, attacking: false };
  });
  return run.zombies;
}
const steps = (run, seconds) => { for (let i = 0; i < seconds * 30 && run.phase === 'wave'; i += 1) g.step(run); };
const unarmed = (o) => { const run = newRun(o); run.slots.fill(null); return run; };
const armed = (kind, o) => { const run = unarmed(o); run.slots[2] = { kind, level: 1, spent: 0, wait: 0 }; return run; };

test('Kennungen sind eindeutig, Karten verweisen auf Vorhandenes', () => {
  for (const list of [WEAPONS, BASE, SPECIALS, ZOMBIES, CARDS, HEADQUARTERS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.equal(new Set(CARDS.map((c) => c.name)).size, CARDS.length, 'zwei Karten heißen gleich');
  for (const c of CARDS) {
    if (c.weapon ?? c.unlocks) assert.ok(WEAPONS.some((w) => w.id === (c.weapon ?? c.unlocks)), c.id);
    if (c.special) assert.ok(SPECIALS.some((s) => s.id === c.special), c.id);
  }
});

test('Gleicher Startwert, gleicher Einsatz', () => {
  const [a, b] = [1, 2].map(() => playRun(g.newMeta(), { seed: 99 }).run);
  assert.deepEqual([a.phase, a.wave, a.kills, a.material, a.wall, a.cards], [b.phase, b.wave, b.kills, b.material, b.wall, b.cards]);
});

test('Jede fünfte Welle bringt einen Koloss, neue Arten kommen pünktlich', () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const { waves } = newRun({ seed });
    assert.equal(waves.length, TOTAL_WAVES);
    waves.forEach((groups, n) => {
      assert.equal(groups.some((x) => x.kind === 'boss'), (n + 1) % 5 === 0);
      for (const { kind, count } of groups) {
        assert.ok(count > 0);
        assert.ok(kind === 'boss' || ZOMBIES.find((z) => z.id === kind).from <= n);
      }
      for (const z of ZOMBIES) if (z.from === n && n > 0) assert.ok(groups.some((x) => x.kind === z.id), z.id);
    });
  }
});

test('Waffen bauen, ausbauen, verkaufen', () => {
  const run = newRun();
  assert.equal(run.slots.filter(Boolean).length, 1);
  assert.equal(g.buildWeapon(run, 2, 'mg'), false, 'besetzt');
  assert.equal(g.buildWeapon(run, FLOORS, 'mg'), false, 'gibt es nicht');
  assert.equal(g.buildWeapon(run, 0, 'rakete'), false, 'Karte fehlt');
  assert.ok(g.buildWeapon(run, 0, 'mg'));
  assert.equal(run.material, 20);
  assert.equal(g.upgradeWeapon(run, 0), false, 'zu teuer');
  run.material = 500;
  assert.ok(g.upgradeWeapon(run, 0));
  assert.ok(g.upgradeWeapon(run, 0));
  assert.equal(g.upgradeWeapon(run, 0), false, 'voll ausgebaut');
  assert.equal(run.material, 500 - 85 - 180);
  assert.ok(g.sellWeapon(run, 0));
  assert.equal(run.material, 235 + Math.floor(355 * 0.7));
  assert.equal(g.sellWeapon(run, 0), false);
});

test('Festung ausbauen: neue Panzerung ist heil', () => {
  const run = newRun();
  run.wall = 40;
  assert.ok(g.upgradeBase(run, 'mauer'));
  assert.equal(run.wall, 110);
  run.material = 1e5;
  for (const { id, costs } of BASE) {
    while (g.upgradeBase(run, id));
    assert.equal(run.base[id], costs.length);
    assert.equal(g.baseCost(run, id), null);
  }
});

test('Waffen feuern von selbst, halten Reichweite und Mindestabstand ein', () => {
  for (const { id, range, near = 0 } of WEAPONS) {
    const run = armed(id);
    const [far] = field(run, [{ x: range + 0.8 }]);
    if (range + 0.8 < SPAWN_X) {
      far.speed = 0;
      steps(run, 4);
      assert.equal(far.hp, far.max, `${id} schießt zu weit`);
    }
    const [target] = field(run, [{ x: (range + near) / 2 }]);
    target.speed = 0;
    steps(run, 6);
    assert.ok(target.hp < target.max, `${id} trifft nicht`);
    if (near) {
      const [close] = field(run, [{ x: near - 0.5 }]);
      run.shells = [];
      close.speed = 0;
      steps(run, 4);
      assert.equal(close.hp, close.max, `${id} schießt zu nah`);
    }
  }
});

test('Zwei Granaten zugleich bei nur einem Ziel', () => {
  const run = armed('moerser');
  run.cards.rohr = 1;
  field(run, [{ x: 6 }]);
  g.step(run);
  assert.equal(run.shells.length, 2);
});

test('Rüstung hält Kugeln ab, Flammen nicht', () => {
  const lost = (weapon, kind) => {
    const run = armed(weapon);
    const [z] = field(run, [{ kind, x: 2 }]);
    z.speed = 0;
    steps(run, 3);
    return z.max - z.hp;
  };
  assert.ok(lost('gewehr', 'panzer') < lost('gewehr', 'schlurfer') * 0.6);
  assert.ok(Math.abs(lost('flammen', 'panzer') - lost('flammen', 'schlurfer')) < 1);
});

test('Zombies laufen zur Festung, Stacheldraht bremst, die Festung fällt', () => {
  const time = (wire) => {
    const run = unarmed();
    run.base.draht = wire;
    const [z] = field(run, [{ x: 3 }]);
    while (!z.attacking) g.step(run);
    return run.time;
  };
  assert.ok(time(3) > time(0) * 1.3);
  const run = unarmed();
  field(run, Array.from({ length: 40 }, (_, i) => ({ x: 1 + i * 0.1, y: (i % 5) - 2 })));
  steps(run, 60);
  assert.equal(run.phase, 'lost');
  assert.ok(run.zombies.length > 0);
});

test('Im Gedränge bleibt jeder auf dem Feld', () => {
  const run = unarmed();
  run.wall = 1e9;
  field(run, Array.from({ length: 200 }, (_, i) => ({ kind: i % 20 ? 'schlurfer' : 'brocken', x: 4 + (i % 9) * 0.1, y: (i % 7) * 0.1 })));
  for (let i = 0; i < 600; i += 1) {
    g.step(run);
    run.wall = 1e9;
    for (const z of run.zombies) assert.ok(Number.isFinite(z.x) && z.x >= 0 && Math.abs(z.y) <= HALF_DEPTH, `${z.x} ${z.y}`);
  }
});

test('Spezialangriffe: nur im Kampf, mit Wartezeit, wirken an der gewählten Stelle', () => {
  const run = unarmed();
  assert.equal(g.useSpecial(run, 'luftschlag', 6), false, 'vor der Welle');
  const zombies = field(run, [{ x: 6 }, { x: 11 }]);
  for (const z of zombies) z.speed = 0;
  assert.equal(g.useSpecial(run, 'napalm', 6), false, 'Karte fehlt');
  assert.ok(g.useSpecial(run, 'luftschlag', 6));
  assert.equal(g.useSpecial(run, 'luftschlag', 6), false, 'noch nicht bereit');
  steps(run, 3);
  assert.ok(zombies[0].hp < zombies[0].max);
  assert.equal(zombies[1].hp, zombies[1].max);
  assert.ok(Math.abs(run.specials.luftschlag - 37) < 0.1);
  steps(run, 38);
  assert.equal(run.specials.luftschlag, 0);

  Object.assign(run.specials, { napalm: 0, heli: 0 });
  const [near] = field(run, [{ x: 6 }]);
  near.speed = 0;
  assert.ok(g.useSpecial(run, 'napalm', 6));
  steps(run, 3);
  const burning = near.hp;
  assert.ok(burning < near.max && run.fires.length === 1);
  steps(run, 8);
  assert.equal(run.fires.length, 0);
  const before = near.hp;
  assert.ok(g.useSpecial(run, 'heli'));
  steps(run, 9);
  assert.ok(near.hp < before && run.heli === null);
});

test('Dichteste Stelle liegt in der Menge', () => {
  const run = unarmed();
  field(run, [{ x: 2 }, ...Array.from({ length: 12 }, (_, i) => ({ x: 7 + i * 0.1, y: (i % 4) * 0.4 - 1 }))]);
  assert.ok(Math.abs(g.densestSpot(run) - 7.5) < 1);
});

test('Nach der Welle: Karte wählen, dann geht es weiter', () => {
  const run = newRun();
  run.power = 100;
  g.startWave(run);
  while (run.phase === 'wave') g.step(run);
  assert.equal(run.phase, 'choice');
  assert.equal(run.choices.length, 3);
  assert.ok(run.choices.some((id) => id.startsWith('plan-')), 'am Anfang ist eine Waffe dabei');
  assert.equal(g.choose(run, 'gibt-es-nicht'), false);
  assert.equal(g.startWave(run), false);
  const plan = run.choices.find((id) => id.startsWith('plan-'));
  assert.ok(g.choose(run, plan));
  assert.ok(run.known.includes(plan.slice(5)));
  assert.deepEqual([run.phase, run.wave], ['build', 1]);
});

test('Jede Karte lässt sich nehmen und danach weiterspielen', () => {
  for (const card of CARDS) {
    const run = newRun();
    Object.assign(run, { phase: 'choice', choices: [card.id], known: WEAPONS.map((w) => w.id), material: 1e5 });
    assert.ok(g.choose(run, card.id), card.id);
    WEAPONS.slice(0, FLOORS).forEach((w, i) => { run.slots[i] = { kind: w.id, level: 1, spent: 0, wait: 0 }; });
    if (card.weapon) run.slots[0].kind = card.weapon;
    if (card.special) assert.equal(run.specials[card.special], 0);
    g.startWave(run);
    steps(run, 12);
    assert.ok(Number.isFinite(run.wall) && Number.isFinite(run.material), card.id);
  }
});

test('Orden, Gefahrenstufe und Hauptquartier', () => {
  const meta = g.newMeta();
  const run = newRun({}, meta);
  Object.assign(run, { phase: 'won', wave: TOTAL_WAVES });
  assert.ok(g.settle(meta, run) > 50);
  assert.deepEqual([meta.wins, meta.threat, meta.best], [1, 2, TOTAL_WAVES]);
  assert.ok(g.buyHq(meta, 'material'));
  assert.equal(newRun({}, meta).material, 135);
  meta.medals = 1e5;
  for (const { id } of HEADQUARTERS) while (g.buyHq(meta, id));
  const strong = newRun({}, meta);
  assert.equal(strong.choiceSize, 4);
  assert.equal(strong.known.length, 3);
  assert.ok(g.wallMax(strong) > 100);
});

test('Spielstand übersteht Speichern, Unsinn wird abgefangen', () => {
  const meta = { ...g.newMeta(), medals: 12, hq: { material: 2 } };
  const run = newRun({}, meta);
  g.buildWeapon(run, 0, 'mg');
  const loaded = g.deserialize(g.serialize(meta, run));
  assert.deepEqual(loaded.meta, meta);
  assert.deepEqual(loaded.run, { ...run, events: [] });
  assert.throws(() => g.deserialize('{"game":"licht","version":1}'));
  const raw = JSON.parse(g.serialize(meta, run));
  raw.meta = { medals: -5, threat: 'x', hq: { material: 99, unsinn: 3 } };
  raw.run.slots[0].kind = 'laser';
  const fixed = g.deserialize(JSON.stringify(raw));
  assert.deepEqual([fixed.meta.medals, fixed.meta.threat, fixed.meta.hq, fixed.run], [0, 1, { material: 4 }, null]);
});

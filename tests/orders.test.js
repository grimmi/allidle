import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS, BOOST_SECONDS, ORDER_FIRST_GAP, ORDER_GAP, ORDER_OFFER_SECONDS, RUSH_SECONDS,
} from '../js/data.js';
import * as g from '../js/game.js';

// Firma mit 3 €/s (zwei Drehbänke), die groß genug für Aufträge ist
function company() {
  const s = g.newGame(0);
  s.runEarned = s.lifetimeEarned = 1000;
  s.machines.drehbank = 2;
  return s;
}
function withOffer(kind) {
  const s = company();
  s.nextOrderAt = 1;
  const roll = kind === 'rush' ? 0 : 0.9;
  assert.deepEqual(g.updateOrders(s, 1, { random: () => roll }), { type: 'offer' });
  assert.equal(s.order.kind, kind);
  return s;
}

test('Kleine Firmen bekommen keine Aufträge, größere nach der ersten Wartezeit', () => {
  const small = g.newGame(0);
  assert.equal(g.updateOrders(small, 1e9), null);
  assert.equal(small.nextOrderAt, 0);
  const s = company();
  assert.equal(g.updateOrders(s, 0), null);
  assert.equal(g.updateOrders(s, ORDER_FIRST_GAP * 1000 - 1), null);
  assert.equal(g.updateOrders(s, ORDER_FIRST_GAP * 1000).type, 'offer');
});

test('Angebote erscheinen nur, wenn das Spiel sichtbar ist', () => {
  const s = company();
  s.nextOrderAt = 1;
  assert.equal(g.updateOrders(s, 5000, { visible: false }), null);
  assert.equal(g.updateOrders(s, 6000).type, 'offer');
});

test('Nicht angenommenes Angebot verfällt und zählt nicht', () => {
  const s = withOffer('rush');
  const end = 1 + ORDER_OFFER_SECONDS * 1000;
  g.click(s);
  assert.equal(s.order.done, 0);
  assert.equal(g.updateOrders(s, end - 1), null);
  assert.equal(g.acceptOrder(s, end), false);
  assert.equal(g.updateOrders(s, end, { random: () => 0 }).type, 'expired');
  assert.equal(s.order, null);
  assert.equal(s.nextOrderAt, end + ORDER_GAP[0] * 1000);
  assert.equal(s.ordersDone, 0);
});

test('Eilauftrag: genug Werkstücke bringen die Prämie genau einmal', () => {
  const s = withOffer('rush');
  assert.equal(s.order.goal, 20);
  assert.equal(s.order.reward, 3 * 180 + 40);
  assert.equal(g.acceptOrder(s, 10), true);
  assert.equal(g.acceptOrder(s, 11), false);
  for (let i = 0; i < 19; i++) g.click(s);
  assert.equal(g.updateOrders(s, 20), null);
  g.click(s);
  const before = s.money;
  assert.deepEqual(g.updateOrders(s, 30), { type: 'delivered', reward: 580 });
  assert.equal(s.money, before + 580);
  assert.equal(g.updateOrders(s, 40), null);
  assert.equal(s.ordersDone, 1);
});

test('Eilauftrag: zu langsam bringt nichts', () => {
  const s = withOffer('rush');
  g.acceptOrder(s, 10);
  g.click(s);
  assert.equal(g.updateOrders(s, 10 + RUSH_SECONDS * 1000).type, 'failed');
  assert.equal(s.money, 1);
  assert.equal(s.ordersDone, 0);
});

test('Schub zählt nur für seine Dauer, auch bei später Abrechnung', () => {
  const live = withOffer('boost');
  const away = withOffer('boost');
  for (const s of [live, away]) {
    assert.equal(g.boostFactor(s), 1);
    g.acceptOrder(s, 0);
    assert.equal(g.boostFactor(s), 3);
    assert.equal(g.clickValue(s), 3);
  }
  for (let t = 500; t <= 600_000; t += 500) g.advance(live, t);
  g.advance(away, 600_000);
  assert.equal(away.money, 3 * (600 + 2 * BOOST_SECONDS));
  assert.ok(Math.abs(live.money - away.money) < 1e-6);
  assert.equal(g.boostFactor(away), 1);
  assert.equal(g.updateOrders(away, 600_000).type, 'finished');
  assert.equal(away.ordersDone, 1);
});

test('Zurückgestellte Uhr verlängert weder Auftrag noch Wartezeit', () => {
  const s = withOffer('boost');
  assert.equal(g.acceptOrder(s, 40_000), true);
  g.updateOrders(s, 0);
  assert.equal(s.order.until, BOOST_SECONDS * 1000);
  s.order = null;
  s.nextOrderAt = 1e12;
  g.updateOrders(s, 0);
  assert.equal(s.nextOrderAt, ORDER_GAP[1] * 1000);
});

test('Erfolge werden einmal vergeben und bringen je 1 %', () => {
  const s = g.newGame(0);
  s.machines.drehbank = 1;
  assert.deepEqual(g.unlockAchievements(s).map((a) => a.id), ['maschine1']);
  assert.deepEqual(g.unlockAchievements(s), []);
  assert.ok(Math.abs(g.totalRate(s) - 1.5 * 1.01) < 1e-9);
});

test('Alle Erfolge haben einen gültigen Wert und eindeutige IDs', () => {
  const known = g.stats(g.newGame(0));
  for (const a of ACHIEVEMENTS) assert.ok(a.stat in known, a.id);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});

test('Erfolge und Zähler überstehen den Verkauf, der Auftrag nicht', () => {
  const s = withOffer('boost');
  s.lifetimeEarned = 1e9;
  s.ordersDone = 4;
  g.unlockAchievements(s);
  const kept = [...s.achievements];
  assert.equal(g.sellCompany(s), 1);
  assert.deepEqual(s.achievements, kept);
  assert.equal(s.ordersDone, 4);
  assert.equal(s.sales, 1);
  assert.equal(s.order, null);
});

test('Laufender Auftrag übersteht Speichern und Laden', () => {
  const s = withOffer('rush');
  g.acceptOrder(s, 10);
  g.unlockAchievements(s);
  assert.deepEqual(g.deserialize(g.serialize(s)), s);
});

test('Alte und kaputte Spielstände', () => {
  const load = (o) => g.deserialize(btoa(JSON.stringify({ version: 1, ...o })));
  const old = load({ money: 5, patents: 3 });
  assert.equal(old.sales, 1);
  assert.deepEqual(old.achievements, []);
  assert.equal(old.order, null);
  assert.equal(load({ order: { kind: 'constructor', name: 0 } }).order, null);
  assert.equal(load({ order: { kind: 'rush', name: 99, until: 1, goal: 1, done: 0, reward: 1 } }).order, null);
  assert.equal(load({ order: { kind: 'rush', name: 0, until: 1, goal: 1, done: 0, reward: 'x' } }).order, null);
  assert.deepEqual(load({ achievements: ['quatsch', 'klick100', 'klick100'] }).achievements, ['klick100']);
});

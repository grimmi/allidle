import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_GAP, PATENT_UPGRADES } from '../js/data.js';
import * as g from '../js/game.js';

const rich = (patents, levels = {}) =>
  Object.assign(g.newGame(0), { patents, sales: 1, patentUpgrades: { ...levels } });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, b), `${a} ≠ ${b}`);

test('Kaufen verbraucht freie Patente, der Bonus bleibt', () => {
  const s = rich(6);
  const before = g.globalFactor(s);
  assert.equal(g.buyPatentUpgrade(s, 'nachtschicht'), true); // 2
  assert.equal(g.freePatents(s), 4);
  assert.equal(g.globalFactor(s), before);
  assert.equal(g.buyPatentUpgrade(s, 'nachtschicht'), false); // 10
  assert.equal(g.buyPatentUpgrade(s, 'gibtsnicht'), false);
  assert.equal(g.patentLevel(s, 'nachtschicht'), 1);
});

test('Jede Verbesserung hat zu jeder Stufe eine Wirkung und endet bei der letzten', () => {
  for (const u of PATENT_UPGRADES) {
    if (!u.costs) continue;
    assert.equal(u.values.length, u.costs.length + 1, u.id);
    const s = rich(1e6);
    for (const cost of u.costs) {
      assert.equal(g.patentUpgradeCost(s, u.id), cost);
      assert.equal(g.buyPatentUpgrade(s, u.id), true);
    }
    assert.equal(g.patentUpgradeCost(s, u.id), null);
    assert.equal(g.buyPatentUpgrade(s, u.id), false);
  }
});

test('Startkapital gilt sofort und nach jedem Verkauf, zählt aber nicht für Patente', () => {
  const s = rich(6);
  g.buyPatentUpgrade(s, 'startkapital');
  assert.equal(s.money, 5e3);
  g.buyPatentUpgrade(s, 'startkapital');
  assert.equal(s.money, 500e3);
  assert.equal(s.lifetimeEarned, 0);
  s.lifetimeEarned = 49e9;
  s.autoBuy = false;
  assert.equal(g.sellCompany(s), 1);
  assert.equal(s.money, 500e3);
  assert.equal(s.runEarned, 500e3);
  assert.equal(s.lifetimeEarned, 49e9);
  assert.deepEqual(s.patentUpgrades, { startkapital: 2 });
  assert.equal(s.autoBuy, false);
  assert.equal(g.freePatents(s), 1);
});

test('Nachtwache verlängert die Offline-Zeit', () => {
  const s = rich(100, { nachtschicht: 1 });
  s.machines.werkbank = 5;
  const { seconds } = g.advance(s, 1000 * 3600 * 1000);
  assert.equal(seconds, 24 * 3600);
});

test('Goldene Hände und Forschung wirken auf Einnahmen', () => {
  const s = rich(0, { handwerk: 2, forschung: 2 });
  s.machines.drehbank = 10;
  close(g.totalRate(s), 15 * 1.25 ** 2);
  close(g.clickValue(s), 1.25 ** 2 + 0.05 * g.totalRate(s));
});

test('Mengenrabatt gilt auch für Großeinkäufe', () => {
  const s = rich(0, { rabatt: 5 });
  assert.equal(g.machineCost(s, 'drehbank'), 90);
  for (const money of [89, 90, 1e4, 1e12]) {
    s.money = money;
    const n = g.maxAffordable(s, 'drehbank');
    assert.ok(n === 0 || g.machineCost(s, 'drehbank', n) <= money);
    assert.ok(g.machineCost(s, 'drehbank', n + 1) > money);
  }
});

test('Vertriebsbüro verkürzt die Wartezeit', () => {
  const s = rich(0, { vertrieb: 3 });
  s.order = { kind: 'rush', name: 0, active: false, until: 1000, goal: 20, done: 0, reward: 1 };
  g.updateOrders(s, 1000, { random: () => 0 });
  assert.equal(s.nextOrderAt, 1000 + (ORDER_GAP[0] / 2) * 1000);
});

test('Einkaufsabteilung kauft nur Günstiges und nur eingeschaltet', () => {
  const none = Object.assign(rich(0), { money: 1e6 });
  assert.equal(g.autoBuy(none), 0);
  const s = Object.assign(rich(0, { einkauf: 1 }), { money: 1e4, runEarned: 1e4, autoBuy: false });
  assert.equal(g.autoBuy(s), 0);
  s.autoBuy = true;
  assert.ok(g.autoBuy(s) > 0);
  assert.ok(s.money > 0);
  assert.deepEqual(s.upgrades, []);
  for (const id of Object.keys(s.machines)) assert.ok(g.machineCost(s, id) > s.money * 0.1);
  s.patentUpgrades.einkauf = 2;
  s.money = 1e4;
  g.autoBuy(s);
  assert.ok(s.upgrades.includes('hand1'));
});

test('Laden übersteht Speichern, ungültige Käufe nicht', () => {
  const s = rich(20, { startkapital: 2, forschung: 1 });
  s.autoBuy = false;
  assert.deepEqual(g.deserialize(g.serialize(s)), s);
  const load = (o) => g.deserialize(btoa(JSON.stringify({ version: 1, ...o })));
  assert.deepEqual(load({ patents: 3 }).patentUpgrades, {});
  assert.equal(load({ patents: 3 }).autoBuy, true);
  assert.deepEqual(load({ patents: 3, patentUpgrades: { rabatt: 5 } }).patentUpgrades, {});
  assert.deepEqual(load({ patents: 1e6, patentUpgrades: { rabatt: 99, quatsch: 1 } }).patentUpgrades, { rabatt: 5 });
});

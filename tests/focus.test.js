import test from 'node:test';
import assert from 'node:assert/strict';
import { FOCUSES, MACHINES, ORDER_GAP, UPGRADES } from '../js/data.js';
import * as g from '../js/game.js';

const second = (focus = null, o = {}) => Object.assign(g.newGame(0), { sales: 1, focus }, o);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test('Wählbar ab der zweiten Firma, einmal je Firma', () => {
  assert.equal(g.chooseFocus(g.newGame(0), 'masse'), false);
  const s = second();
  assert.equal(g.chooseFocus(s, 'gibtsnicht'), false);
  assert.equal(g.chooseFocus(s, 'masse'), true);
  assert.equal(g.chooseFocus(s, 'hightech'), false);
  assert.equal(s.focus, 'masse');
});

test('Ohne Ausrichtung bleibt alles wie bisher', () => {
  const s = second();
  s.machines.drehbank = 10;
  assert.equal(g.unitRate(s, 'drehbank'), 1.5);
  assert.equal(g.clickValue(s), 1);
  assert.equal(g.machineCost(s, 'chipfabrik'), 340e6);
  assert.equal(g.upgradeCost(s, UPGRADES[0]), UPGRADES[0].cost);
});

test('Manufaktur: starke Handarbeit und mehr Aufträge, schwächere Maschinen', () => {
  const s = second('manufaktur', { upgrades: ['hand3'] });
  s.machines.drehbank = 100;
  close(g.totalRate(s), 150 * 0.75);
  close(g.clickValue(s), (1 + 0.02 * 150 * 0.75) * 3);
  s.order = { kind: 'boost', name: 0, active: false, until: 1000, goal: 0, done: 0, reward: 0 };
  g.updateOrders(s, 1000, { random: () => 0 });
  assert.equal(s.nextOrderAt, 1000 + ORDER_GAP[0] * 500);
  s.runEarned = 1e6;
  g.updateOrders(s, s.nextOrderAt, { random: () => 0 });
  close(s.order.reward, (g.totalRate(s) * 180 + g.clickValue(s) * 20 * 2) * 2);
});

test('Massenfertigung: Zuschlag je Stück, teure Verbesserungen', () => {
  const s = second('masse');
  s.machines.drehbank = 50;
  close(g.totalRate(s), 50 * 1.5 * 2.5);
  s.money = 50 * 4 - 1;
  s.runEarned = 1e3;
  assert.equal(g.buyUpgrade(s, 'hand1'), false);
  s.money = 50 * 4;
  assert.equal(g.buyUpgrade(s, 'hand1'), true);
  assert.equal(s.money, 0);
});

test('Hightech: späte Maschinen billig und stark, frühe schwach', () => {
  const s = second('hightech');
  close(g.unitRate(s, 'werkbank'), 0.1);
  close(g.unitRate(s, 'chipfabrik'), 216e3);
  assert.equal(g.machineCost(s, 'chipfabrik'), 238e6);
  assert.equal(g.machineCost(s, 'montagehalle'), 2.1e6);
  for (const money of [1e8, 1e9, 1e12]) {
    s.money = money;
    const n = g.maxAffordable(s, 'chipfabrik');
    assert.ok(n === 0 || g.machineCost(s, 'chipfabrik', n) <= money);
    assert.ok(g.machineCost(s, 'chipfabrik', n + 1) > money);
  }
});

test('Verkauf beendet die Ausrichtung und merkt sie sich einmal', () => {
  const s = second('masse', { lifetimeEarned: 1e9 });
  g.sellCompany(s);
  assert.equal(s.focus, null);
  assert.deepEqual(s.focusesSold, ['masse']);
  g.chooseFocus(s, 'masse');
  s.lifetimeEarned = 4e9;
  g.sellCompany(s);
  assert.deepEqual(s.focusesSold, ['masse']);
  s.lifetimeEarned = 9e9;
  g.sellCompany(s); // ohne Ausrichtung
  assert.deepEqual(s.focusesSold, ['masse']);
  s.focusesSold = FOCUSES.map((f) => f.id);
  assert.ok(g.unlockAchievements(s).some((a) => a.id === 'ausrichtung3'));
});

test('Spielstände: Ausrichtung bleibt, alte und kaputte sind harmlos', () => {
  const s = second('hightech', { focusesSold: ['masse'] });
  assert.deepEqual(g.deserialize(g.serialize(s)), s);
  const load = (o) => g.deserialize(btoa(JSON.stringify({ version: 1, ...o })));
  assert.equal(load({ patents: 3 }).focus, null);
  assert.deepEqual(load({ patents: 3 }).focusesSold, []);
  assert.equal(load({ focus: 'masse' }).focus, null); // noch nie verkauft
  assert.equal(load({ sales: 1, focus: 'constructor' }).focus, null);
  assert.deepEqual(load({ focusesSold: ['x', 'masse', 'masse'] }).focusesSold, ['masse']);
});

test('Ausrichtungen nennen nur bekannte Maschinen', () => {
  const known = new Set(['all', ...MACHINES.map((m) => m.id)]);
  for (const f of FOCUSES) for (const id of Object.keys(f.machines ?? {})) assert.ok(known.has(id), id);
});

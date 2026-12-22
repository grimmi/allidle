import test from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES, MAX_OFFLINE_SECONDS, UPGRADES } from '../js/data.js';
import * as g from '../js/game.js';
import { formatDuration, formatMoney, formatNumber } from '../js/format.js';

const withMoney = (money) => Object.assign(g.newGame(0), { money });

test('Handarbeit bringt anfangs 1 €', () => {
  const s = g.newGame(0);
  g.click(s);
  assert.equal(s.money, 1);
  assert.equal(s.lifetimeEarned, 1);
});

test('Kauf zieht den Preis ab und scheitert ohne Geld', () => {
  const s = withMoney(10);
  assert.equal(g.buyMachine(s, 'werkbank'), true);
  assert.equal(s.money, 0);
  assert.equal(g.buyMachine(s, 'werkbank'), false);
  assert.equal(s.machines.werkbank, 1);
  assert.equal(g.machineCost(s, 'werkbank'), 12);
});

test('maxAffordable ist genau die Grenze', () => {
  for (const money of [0, 9, 10, 21, 22, 1e3, 123456, 1e12, 1e40]) {
    for (const m of MACHINES) {
      const s = withMoney(money);
      const n = g.maxAffordable(s, m.id);
      assert.ok(n === 0 || g.machineCost(s, m.id, n) <= money);
      assert.ok(g.machineCost(s, m.id, n + 1) > money);
      if (n) assert.ok(g.buyMachine(s, m.id, n) && s.money >= 0);
    }
  }
});

test('Einnahmen hängen nicht davon ab, wie oft abgerechnet wird', () => {
  const a = g.newGame(0);
  const b = g.newGame(0);
  a.machines.drehbank = b.machines.drehbank = 4;
  g.advance(a, 60_000);
  for (let t = 100; t <= 60_000; t += 100) g.advance(b, t);
  assert.equal(a.money, 360);
  assert.ok(Math.abs(a.money - b.money) < 1e-6);
});

test('Offline-Zeit ist begrenzt, zurückgestellte Uhr schadet nicht', () => {
  const s = g.newGame(0);
  s.machines.drehbank = 2;
  g.advance(s, 1000 * 3600 * 1000);
  assert.equal(s.money, 3 * MAX_OFFLINE_SECONDS);
  const before = s.money;
  g.advance(s, 0);
  assert.equal(s.money, before);
});

test('Maschinen-Upgrade verdoppelt nur seine Maschine', () => {
  const s = withMoney(200);
  s.machines.werkbank = 9;
  assert.equal(g.buyUpgrade(s, 'werkbank10'), false);
  s.machines.werkbank = 10;
  assert.equal(g.buyUpgrade(s, 'werkbank10'), true);
  assert.equal(g.buyUpgrade(s, 'werkbank10'), false);
  assert.equal(g.unitRate(s, 'werkbank'), 0.4);
  assert.equal(g.unitRate(s, 'drehbank'), 1.5);
});

test('Upgrade-IDs sind eindeutig', () => {
  assert.equal(new Set(UPGRADES.map((u) => u.id)).size, UPGRADES.length);
});

test('Verkauf setzt die Firma zurück und behält Patente', () => {
  const s = withMoney(5);
  assert.equal(g.sellCompany(s), 0);
  assert.equal(s.money, 5);
  s.lifetimeEarned = s.runEarned = 9.5e9;
  s.machines.stanze = 7;
  s.upgrades.push('hand1');
  assert.equal(g.nextPatentAt(s), 16e9);
  assert.equal(g.sellCompany(s), 3);
  assert.equal(s.patents, 3);
  assert.equal(s.money, 0);
  assert.equal(s.machines.stanze, 0);
  assert.deepEqual(s.upgrades, []);
  assert.equal(s.lifetimeEarned, 9.5e9);
  assert.equal(g.patentGain(s), 0);
  assert.ok(Math.abs(g.clickValue(s) - 1.15) < 1e-9);
});

test('Spielstand übersteht Export und Import', () => {
  const s = withMoney(123.45);
  s.machines.fliessband = 3;
  s.upgrades.push('alle1');
  assert.deepEqual(g.deserialize(g.serialize(s)), s);
});

test('Kaputte Spielstände werden abgelehnt oder bereinigt', () => {
  assert.throws(() => g.deserialize('kein spielstand!'));
  assert.throws(() => g.deserialize(btoa('null')));
  assert.throws(() => g.deserialize(btoa('{"version":99}')));
  const s = g.deserialize(btoa(JSON.stringify({
    version: 1, money: -5, patents: 'x', machines: { werkbank: 2.7, quatsch: 9 }, upgrades: ['hand1', 'hand1', 'gibtsnicht'],
  })), 42);
  assert.equal(s.money, 0);
  assert.equal(s.patents, 0);
  assert.equal(s.machines.werkbank, 2);
  assert.equal('quatsch' in s.machines, false);
  assert.deepEqual(s.upgrades, ['hand1']);
  assert.equal(s.lastTick, 42);
});

test('Zahlenformat', () => {
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(1.5), '1,50');
  assert.equal(formatNumber(999.999), '999,99');
  assert.equal(formatNumber(12345.6), '12.345');
  assert.equal(formatNumber(1e6), '1,00 Mio.');
  assert.equal(formatNumber(999_999_999), '999,99 Mio.');
  assert.equal(formatNumber(1e9), '1,00 Mrd.');
  assert.equal(formatNumber(1e40), '1,00 × 10^40');
  assert.equal(formatMoney(3), '3\u00a0€');
  assert.equal(formatMoney(2e6), '2,00\u00a0Mio.\u00a0€');
  assert.equal(formatDuration(59), '59 Sek.');
  assert.equal(formatDuration(3 * 3600 + 720), '3 Std. 12 Min.');
});

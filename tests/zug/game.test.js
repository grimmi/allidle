import test from 'node:test';
import assert from 'node:assert/strict';
import { COACHES, LOCOS, MAX_COACHES, MAX_OFFLINE_SECONDS, ROUTES, UPGRADES } from '../../zug/js/data.js';
import * as g from '../../zug/js/game.js';

const rich = (o = {}) => Object.assign(g.newGame(0), { money: 1e12 }, o);
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test('Der erste Zug fährt und verdient ohne Zutun', () => {
  const s = g.newGame(0);
  assert.equal(g.tripSeconds(s), 9); // 7 km mit 35 km/h plus Halt
  assert.equal(g.advance(s, 8999).trips, 0);
  const { trips, earned } = g.advance(s, 9000);
  assert.equal(trips, 1);
  assert.ok(earned > 0);
  assert.equal(s.money, earned);
  const { aboard, passengers } = g.tripResult(s);
  assert.deepEqual(aboard, { zweite: passengers });
  assert.ok(s.passengers > 0 && s.happy > 0 && s.happy < s.passengers);
});

test('Ergebnis hängt nicht davon ab, wie oft abgerechnet wird, auch mit Volle Kraft', () => {
  const a = rich({ pressure: 0.8 });
  const b = rich({ pressure: 0.8 });
  g.advance(a, 100_500);
  for (let t = 100; t <= 100_500; t += 100) g.advance(b, t);
  assert.equal(a.trips, b.trips);
  close(a.progress, b.progress);
  close(a.money, b.money);
  assert.equal(a.pressure, 0);
});

test('Volle Kraft beschleunigt und ist gedeckelt', () => {
  const s = g.newGame(0);
  for (let i = 0; i < 50; i++) g.push(s);
  assert.equal(s.pressure, 1);
  const plain = g.newGame(0);
  g.advance(s, 4000);
  g.advance(plain, 4000);
  assert.ok(s.progress > plain.progress * 1.3);
});

test('Offline-Zeit ist begrenzt, zurückgestellte Uhr schadet nicht', () => {
  const s = g.newGame(0);
  assert.equal(g.advance(s, 1e12).seconds, MAX_OFFLINE_SECONDS);
  const { money } = s;
  g.advance(s, 0);
  assert.equal(s.money, money);
});

test('Zu viele Wagen bremsen, eine stärkere Lok hilft', () => {
  const s = rich();
  g.addCoach(s, 'zweite');
  assert.equal(g.speed(s), 35);
  g.addCoach(s, 'zweite');
  close(g.speed(s), 35 * (2 / 3) ** 2);
  g.buyLoco(s);
  assert.equal(g.speed(s), ROUTES[0].limit);
});

test('Abkoppeln stellt ins Depot, Ankoppeln von dort ist kostenlos', () => {
  const s = rich({ money: 120 });
  assert.equal(g.removeCoach(s, 'zweite'), false); // letzter Wagen
  assert.equal(g.addCoach(s, 'zweite'), true);
  assert.equal(s.money, 0);
  assert.equal(g.addCoach(s, 'zweite'), false);
  assert.equal(g.removeCoach(s, 'zweite'), true);
  assert.equal(g.addCoach(s, 'zweite'), true);
  assert.equal(s.owned.zweite, 2);
  assert.equal(s.coupled.zweite, 2);
});

test('Der Zug ist höchstens so lang wie die Bahnsteige', () => {
  const s = rich();
  while (g.addCoach(s, 'zweite'));
  assert.equal(g.trainLength(s), MAX_COACHES);
  s.coupled.zweite = s.owned.zweite = 50;
  assert.equal(g.trainLength(g.deserialize(g.serialize(s))), 1);
});

test('Mehr Komfort bringt zufriedenere und zahlreichere Fahrgäste', () => {
  const s = rich();
  s.coupled.zweite = s.owned.zweite = 2;
  const before = g.tripResult(s);
  const mood = g.satisfaction(s).total;
  g.buyUpgrade(s, 'reinigung');
  assert.ok(g.satisfaction(s).total > mood);
  assert.ok(g.tripResult(s).passengers > before.passengers);
  assert.ok(g.tripResult(s).income > before.income);
  for (let i = 0; i < 30; i++) g.buyUpgrade(s, 'sitze');
  assert.equal(g.satisfaction(s).total, 1);
});

test('Speisewagen zählt nur mit genug Wagen, Schlafwagen nur auf langen Strecken', () => {
  const s = rich({ loco: 5 });
  g.addCoach(s, 'speise');
  assert.equal(g.usefulDiners(s), 1);
  g.addCoach(s, 'speise');
  assert.equal(g.usefulDiners(s), 1);
  g.buyUpgrade(s, 'wlan');
  const short = g.tripResult(s, 0).passengers;
  const long = g.tripResult(s, 5).passengers;
  g.addCoach(s, 'schlaf');
  assert.equal(g.tripResult(s, 0).passengers, short);
  assert.ok(g.tripResult(s, 5).passengers > long);
});

test('Neue Strecke braucht Geld und zufriedene Fahrgäste', () => {
  const s = rich();
  assert.equal(g.unlockRoute(s), false);
  assert.equal(g.chooseRoute(s, 1), false);
  s.happy = ROUTES[1].happy;
  s.money = ROUTES[1].cost - 1;
  assert.equal(g.unlockRoute(s), false);
  s.money = ROUTES[1].cost;
  assert.equal(g.unlockRoute(s), true);
  assert.equal(s.money, 0);
  s.progress = 0.5;
  assert.equal(g.chooseRoute(s, 1), true);
  assert.equal(s.progress, 0);
});

test('Vorschau verändert nichts und sagt den Kauf richtig voraus', () => {
  const s = rich();
  const copy = structuredClone(s);
  const seen = g.preview(s, (n) => g.addCoach(n, 'zweite'));
  assert.deepEqual(s, copy);
  const before = g.incomeRate(s);
  g.addCoach(s, 'zweite');
  close(g.incomeRate(s) - before, seen.rate);
});

test('Am Ende gibt es keine weitere Lok, Strecke oder Stufe', () => {
  const s = rich({ money: 1e15, happy: 1e9 });
  while (g.buyLoco(s));
  assert.equal(s.loco, LOCOS.length - 1);
  while (g.unlockRoute(s));
  assert.equal(s.routes, ROUTES.length);
  while (s.upgrades.fahrwerk < 100 && g.buyUpgrade(s, 'fahrwerk'));
  assert.equal(s.upgrades.fahrwerk, 10);
  assert.equal(g.upgradeCost(s, 'fahrwerk'), null);
});

test('Spielstand übersteht Speichern, fremde und kaputte werden abgelehnt oder bereinigt', () => {
  const s = rich({ happy: 1e6, pressure: 0.3, progress: 0.4 });
  g.addCoach(s, 'speise');
  g.unlockRoute(s);
  g.chooseRoute(s, 1);
  assert.deepEqual(g.deserialize(g.serialize(s)), s);
  const load = (o) => g.deserialize(btoa(JSON.stringify({ game: 'zug', version: 1, ...o })), 42);
  assert.throws(() => g.deserialize('quark!'));
  assert.throws(() => g.deserialize(btoa('{"version":1,"money":5}'))); // Fabrikspiel
  const odd = load({ money: -1, loco: 99, routes: 0, route: 7, owned: { zweite: 0 }, coupled: { erste: 9 }, upgrades: { fahrwerk: 99 } });
  assert.equal(odd.money, 0);
  assert.equal(odd.loco, LOCOS.length - 1);
  assert.equal(odd.route, 0);
  assert.equal(g.trainLength(odd), 1);
  assert.equal(odd.owned.zweite, 1);
  assert.equal(odd.upgrades.fahrwerk, 10);
});

test('IDs sind eindeutig', () => {
  for (const list of [LOCOS, COACHES, UPGRADES, ROUTES]) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  }
});

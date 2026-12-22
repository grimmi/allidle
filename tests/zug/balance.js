// Simuliert einen einfachen Spieler und zeigt, wann er was erreicht.
// Aufruf: npm run balance:zug [Stunden] [Druck durch Antippen, 0 bis 1]
import { COACHES, LOCOS, ROUTES, UPGRADES } from '../../zug/js/data.js';
import * as g from '../../zug/js/game.js';
import { formatDuration, formatMoney } from '../../js/format.js';

const hours = Number(process.argv[2] ?? 12);
const pressure = Number(process.argv[3] ?? 0);
const s = g.newGame(0);
const consist = () => COACHES.map((c) => s.coupled[c.id]).join('/');
const log = (t, text) => console.log(
  `${formatDuration(t).padEnd(16)} ${text.padEnd(26)} ${`${formatMoney(g.incomeRate(s))}/s`.padEnd(14)} `
  + `${Math.round(g.satisfaction(s).total * 100)} % zufrieden, ${Math.round(g.speed(s))} km/h, Wagen ${consist()}`,
);

for (let t = 1; t <= hours * 3600; t++) {
  s.pressure = pressure;
  g.advance(s, t * 1000);
  const unlocked = g.unlockRoute(s);
  // Immer die einträglichste Strecke
  const best = ROUTES.map((_, i) => i).slice(0, s.routes).sort((a, b) => g.incomeRate(s, b) - g.incomeRate(s, a))[0];
  g.chooseRoute(s, best);
  if (unlocked) log(t, `Strecke ${ROUTES[s.routes - 1].to}${best === s.routes - 1 ? '' : ' (noch nicht lohnend)'}`);

  for (;;) {
    const rate = g.incomeRate(s);
    const offers = [
      ...COACHES.map((c) => ({ cost: g.coachCost(s, c.id), buy: (n) => g.addCoach(n, c.id) })),
      ...UPGRADES.map((u) => ({ cost: g.upgradeCost(s, u.id), buy: (n) => g.buyUpgrade(n, u.id) })),
      { cost: LOCOS[s.loco + 1]?.cost ?? null, loco: true, buy: g.buyLoco },
    ].filter((o) => o.cost !== null);
    for (const o of offers) {
      // Zufriedenheit zählt etwas extra, weil sie Strecken freischaltet.
      const next = structuredClone(s);
      next.money = 1e15;
      o.buy(next);
      const gain = g.incomeRate(next) - rate + 0.3 * rate * (g.satisfaction(next).total - g.satisfaction(s).total);
      o.score = gain > 0 ? o.cost / gain + Math.max(0, o.cost - s.money) / rate : Infinity;
    }
    offers.sort((a, b) => a.score - b.score);
    // Für die nächste Strecke sparen, sobald nur noch das Geld fehlt
    const next = ROUTES[s.routes];
    if (next && s.happy >= next.happy && offers[0].score > next.cost / rate / 4) break;
    if (offers[0].score === Infinity || !offers[0].buy(s)) break;
    if (offers[0].loco) log(t, LOCOS[s.loco].name);
  }
}
log(hours * 3600, 'Ende');
console.log(`${formatMoney(s.earned)} verdient, ${Math.round(s.happy)} zufriedene Fahrgäste, Stufen ${JSON.stringify(s.upgrades)}`);

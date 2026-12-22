// Simuliert einen einfachen Spieler und zeigt, wann er was erreicht.
// Aufruf: npm run balance [Klicks pro Sekunde] [Stunden] [Minuten mit Großaufträgen je Stunde] [Ausrichtung] [Startpatente]
import { MACHINES, PATENT_UPGRADES } from '../js/data.js';
import * as g from '../js/game.js';
import { formatDuration, formatMoney } from '../js/format.js';

const clicksPerSecond = Number(process.argv[2] ?? 2);
const hours = Number(process.argv[3] ?? 12);
const orderMinutes = Number(process.argv[4] ?? 0);
const focus = process.argv[5];
const startPatents = Number(process.argv[6] ?? 0);
const s = g.newGame(0);
if (startPatents) {
  s.patents = startPatents;
  s.sales = 1;
  s.lifetimeEarned = 1e9 * startPatents ** 2;
}
g.chooseFocus(s, focus);
// Fester Zufall, damit Läufe vergleichbar sind
let seed = 1;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
let seen = new Set();
let sales = 0;
let runStart = 0;

for (let t = 1; t <= hours * 3600; t++) {
  g.advance(s, t * 1000);
  // Klickt in den ersten zehn Minuten einer Firma und danach nur, wenn er auch auf Aufträge achtet.
  const active = t % 3600 < orderMinutes * 60;
  if (t - runStart < 600 || active) for (let i = 0; i < clicksPerSecond; i++) g.click(s);

  if (orderMinutes) {
    g.updateOrders(s, t * 1000, { visible: active, random });
    g.acceptOrder(s, t * 1000);
    if (s.order?.kind === 'rush' && s.order.active) for (let i = 0; i < 3; i++) g.click(s);
  }
  g.unlockAchievements(s);

  for (const u of g.availableUpgrades(s)) {
    if ((u.clickFactor || u.clickShare) && g.upgradeCost(s, u) < s.money / 5) g.buyUpgrade(s, u.id);
  }

  // Kauft immer das Angebot mit der kürzesten Amortisation und spart notfalls darauf.
  for (;;) {
    const rate = g.totalRate(s);
    const options = [
      ...MACHINES.map((m) => {
        const cost = g.machineCost(s, m.id);
        return { cost, gain: g.unitRate(s, m.id), buy: () => g.buyMachine(s, m.id) };
      }),
      ...g.availableUpgrades(s).filter((u) => u.factor).map((u) => ({
        cost: g.upgradeCost(s, u),
        gain: (u.factor - 1) * (u.machine ? s.machines[u.machine] * g.unitRate(s, u.machine) : rate),
        buy: () => g.buyUpgrade(s, u.id),
      })),
    ];
    const score = (o) => o.cost / o.gain + Math.max(0, o.cost - s.money) / (rate + clicksPerSecond);
    options.sort((a, b) => score(a) - score(b));
    if (!options[0].buy()) break;
  }

  for (const m of MACHINES) {
    if (s.machines[m.id] && !seen.has(m.id)) {
      seen.add(m.id);
      console.log(`${formatDuration(t - runStart).padEnd(16)} ${m.name.padEnd(16)} ${formatMoney(g.totalRate(s))}/s`);
    }
  }
  const gain = g.patentGain(s);
  if (gain >= Math.max(10, s.patents)) {
    g.sellCompany(s);
    g.chooseFocus(s, focus);
    // Kauft im Patent-Laden immer das Günstigste
    for (;;) {
      const next = PATENT_UPGRADES
        .map((u) => ({ id: u.id, cost: g.patentUpgradeCost(s, u.id) }))
        .filter((o) => o.cost !== null)
        .sort((a, b) => a.cost - b.cost)[0];
      if (!g.buyPatentUpgrade(s, next.id)) break;
    }
    console.log(`--- Verkauf ${++sales} nach ${formatDuration(t - runStart)}: +${gain} Patente, gesamt ${s.patents} ---`);
    seen = new Set();
    runStart = t;
  }
}
console.log(`Ende: ${formatMoney(s.lifetimeEarned)} Umsatz, ${s.patents} Patente, ${s.achievements.length} Erfolge, ${s.ordersDone} Aufträge, Laden ${JSON.stringify(s.patentUpgrades)}`);

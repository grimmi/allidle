// Simuliert einen einfachen Spieler und zeigt, wann er was erreicht.
// Aufruf: npm run balance [Klicks pro Sekunde] [Stunden]
import { MACHINES } from '../js/data.js';
import * as g from '../js/game.js';
import { formatDuration, formatMoney } from '../js/format.js';

const clicksPerSecond = Number(process.argv[2] ?? 2);
const hours = Number(process.argv[3] ?? 12);
const s = g.newGame(0);
let seen = new Set();
let sales = 0;
let runStart = 0;

for (let t = 1; t <= hours * 3600; t++) {
  g.advance(s, t * 1000);
  // Nach den ersten zehn Minuten einer Firma klickt der Spieler nicht mehr mit.
  if (t - runStart < 600) for (let i = 0; i < clicksPerSecond; i++) g.click(s);

  // Kauft immer das Angebot mit der kürzesten Amortisation und spart notfalls darauf.
  for (;;) {
    const rate = g.totalRate(s);
    const options = [
      ...MACHINES.map((m) => {
        const cost = g.machineCost(s, m.id);
        return { cost, gain: g.unitRate(s, m.id), buy: () => g.buyMachine(s, m.id) };
      }),
      ...g.availableUpgrades(s).filter((u) => u.factor).map((u) => ({
        cost: u.cost,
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
    console.log(`--- Verkauf ${++sales} nach ${formatDuration(t - runStart)}: +${gain} Patente, gesamt ${s.patents} ---`);
    seen = new Set();
    runStart = t;
  }
}
console.log(`Ende: ${formatMoney(s.lifetimeEarned)} Umsatz, ${s.patents} Patente`);

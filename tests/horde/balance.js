// Lässt den Bot viele Einsätze spielen.
// Aufruf: npm run balance:horde [Einsätze] [Gefahrenstufe] [Leben a] [Leben b] [Größe c] [Größe d] [Größe e]
import { HEADQUARTERS, HEALTH_GROWTH, TOTAL_WAVES, WAVE_SIZE } from '../../horde/js/data.js';
import * as g from '../../horde/js/game.js';
import { playRun } from './bot.js';

const [count = 40, threat = 1, ...tune] = process.argv.slice(2).map(Number);
if (tune.length) {
  HEALTH_GROWTH.splice(0, 2, tune[0], tune[1]);
  if (tune.length > 2) WAVE_SIZE.splice(0, 3, ...tune.slice(2));
}
const full = Object.fromEntries(HEADQUARTERS.map((h) => [h.id, h.costs.length]));
const half = Object.fromEntries(HEADQUARTERS.map((h) => [h.id, Math.floor(h.costs.length / 2)]));
const stages = [['ohne Hauptquartier', {}], ['halb ausgebaut', half], ['voll ausgebaut', full]];
const only = process.env.STAND; // 0, 1 oder 2: nur diesen Ausbau spielen, so lassen sich Läufe parallel starten
for (const [name, hq] of only ? [stages[only]] : stages) {
  const ends = Array(TOTAL_WAVES + 1).fill(0);
  let medals = 0;
  let minutes = 0;
  let crowd = 0;
  for (let i = 0; i < count; i += 1) {
    const result = playRun({ ...g.newMeta(), hq }, { seed: i * 7919 + 1, threat });
    ends[g.wavesDone(result.run)] += 1;
    medals += g.medalsFor(result.run);
    minutes += result.minutes;
    crowd = Math.max(crowd, result.crowd);
  }
  console.log(`${name.padEnd(18)} Stufe ${threat}: ${Math.round((ends.at(-1) / count) * 100)} % gewonnen, Ø ${Math.round(medals / count)} Orden, `
    + `Ø ${(minutes / count).toFixed(1)} Min. Kampf, höchstens ${crowd} Zombies, Ende nach Welle: ${ends.map((n, i) => (n ? `${i}:${n}` : '')).filter(Boolean).join(' ')}`);
}

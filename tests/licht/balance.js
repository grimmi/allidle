// Lässt den Bot viele Nächte spielen. Aufruf: npm run balance:licht [Nächte] [Schwierigkeit] [Wachstum a] [Wachstum b]
import { HEALTH_GROWTH, SHRINE } from '../../licht/js/data.js';
import * as g from '../../licht/js/game.js';
import { playNight } from './bot.js';

const count = Number(process.argv[2] ?? 60);
const night = Number(process.argv[3] ?? 1);
if (process.argv[4]) HEALTH_GROWTH.splice(0, 2, Number(process.argv[4]), Number(process.argv[5]));
const full = Object.fromEntries(SHRINE.map((s) => [s.id, s.costs.length]));
const half = Object.fromEntries(SHRINE.map((s) => [s.id, Math.floor(s.costs.length / 2)]));
for (const [name, shrine] of [['ohne Schrein', {}], ['halber Schrein', half], ['voller Schrein', full]]) {
  const ends = Array(g.TOTAL_WAVES + 1).fill(0);
  let ember = 0;
  let minutes = 0;
  for (let i = 0; i < count; i += 1) {
    const result = playNight({ ...g.newMeta(), shrine }, { seed: i * 7919 + 1, night });
    ends[g.wavesDone(result.run)] += 1;
    ember += g.emberFor(result.run);
    minutes += result.minutes;
  }
  console.log(`${name.padEnd(15)} Nacht ${night}: ${Math.round((ends.at(-1) / count) * 100)} % gewonnen, Ø ${Math.round(ember / count)} Glut, `
    + `Ø ${(minutes / count).toFixed(1)} Min. Kampf, Ende nach Welle: ${ends.map((n, i) => (n ? `${i}:${n}` : '')).filter(Boolean).join(' ')}`);
}

// Spielt ganze Nächte mit einfachen Regeln: gute Plätze zuerst, dann ausbauen.
import { MAP_HEIGHT, MAP_WIDTH } from '../../licht/js/data.js';
import { isBuildable, random } from '../../licht/js/map.js';
import * as g from '../../licht/js/game.js';

const coverage = (run, x, y, range) => run.map.path.filter(([a, b]) => (a - x) ** 2 + (b - y) ** 2 <= range * range).length;

function spend(run) {
  for (let guard = 0; guard < 60; guard += 1) {
    const options = [];
    for (const kind of run.known) {
      const cost = g.buildCost(run, kind);
      let best = null;
      for (let y = 0; y < MAP_HEIGHT; y += 1) {
        for (let x = 0; x < MAP_WIDTH; x += 1) {
          if (!isBuildable(run.map, x, y) || g.towerAt(run, x, y)) continue;
          const s = g.towerStats(run, { kind, level: 1, x, y });
          const area = { flamme: 1.8, donner: 2, moerser: 2, linse: 1.8 }[kind] ?? 1;
          const power = kind === 'frost' ? 14 : (s.damage * area) / (s.cooldown || 1);
          const same = run.towers.filter((t) => t.kind === kind).length;
          const score = (power * coverage(run, x, y, s.range)) / cost / (1 + same * (kind === 'frost' ? 1 : 0.15));
          if (!best || score > best.score) best = { score, cost, act: () => g.build(run, kind, x, y) };
        }
      }
      if (best) options.push(best);
    }
    for (const tower of run.towers) {
      const cost = g.upgradeCost(run, tower);
      if (cost === null) continue;
      const now = g.towerStats(run, tower);
      const next = g.towerStats(run, { ...tower, level: tower.level + 1 });
      const area = { flamme: 1.8, donner: 2, moerser: 2, linse: 1.8 }[tower.kind] ?? 1;
      const gain = tower.kind === 'frost' ? 6 : ((next.damage - now.damage) * area) / (now.cooldown || 1);
      options.push({ score: (gain * coverage(run, tower.x, tower.y, now.range)) / cost, cost, act: () => g.upgrade(run, tower) });
    }
    options.sort((a, b) => b.score - a.score);
    // Rückgabe: ab so viel Gold lohnt der nächste Blick
    if (!options.length) return Infinity;
    if (options[0].cost > run.gold || !options[0].act()) return options[0].cost;
  }
  return 0;
}

/** skill: Anteil überlegter Kartenwahlen, only: einziger Bauplan neben den Starttürmen (zum Vergleich der Türme) */
export function playNight(meta, options, { skill = 0.6, only } = {}) {
  const run = g.newRun(meta, options);
  if (only) run.known.push(only);
  const dice = { rng: (options.seed ?? 1) ^ 0x5bd1e995 };
  const wanted = ['plan-', 'scharfekanten', 'eile', 'doppelfunke', 'kettenblitz', 'vollmond', 'brennpunkt', 'prisma', 'goldader', 'baumeister'];
  let steps = 0;
  while (run.phase !== 'won' && run.phase !== 'lost') {
    let wish = spend(run);
    g.startWave(run);
    while (run.phase === 'wave') {
      g.step(run);
      steps += 1;
      if (steps % 60 === 0 && run.gold >= wish) wish = spend(run);
      run.events.length = 0;
      if (steps > 400_000) throw new Error('Welle endet nicht');
    }
    if (run.phase !== 'choice') break;
    if (only) {
      run.choices = run.choices.filter((id) => !id.startsWith('plan-'));
      if (!run.choices.length) run.choices.push('warmesherz');
    }
    const smart = random(dice) < skill
      && wanted.map((w) => run.choices.find((id) => id.startsWith(w))).find((id) => id && (!id.startsWith('plan-') || run.known.length < 4));
    g.choose(run, smart || run.choices[Math.floor(random(dice) * run.choices.length)]);
  }
  return { run, minutes: (steps * g.STEP) / 60 };
}

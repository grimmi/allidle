// Spielt ganze Einsätze mit einfachen Regeln.
import { BASE, SPECIALS } from '../../horde/js/data.js';
import * as g from '../../horde/js/game.js';

function dps(run, gun) {
  const s = g.weaponStats(run, gun);
  const area = { flammen: 3.2, moerser: 4, rakete: 5.5, mg: 1.25, scharf: 1.6, gewehr: 1 }[gun.kind];
  return ((s.damage * (1 - s.spread)) / s.cooldown) * (gun.kind === 'flammen' ? s.cooldown : 1) * area * s.targets;
}

/** Kauft, was am meisten bringt. Rückgabe: ab so viel Material lohnt der nächste Blick. */
function spend(run) {
  for (let guard = 0; guard < 60; guard += 1) {
    const options = [];
    run.slots.forEach((gun, slot) => {
      if (gun) {
        const cost = g.upgradeCost(run, gun);
        if (cost) options.push({ cost, score: (dps(run, { ...gun, level: gun.level + 1 }) - dps(run, gun)) / cost, act: () => g.upgradeWeapon(run, slot) });
        return;
      }
      for (const kind of run.known) {
        const same = run.slots.filter((s) => s?.kind === kind).length;
        const cost = g.weaponCost(run, kind);
        options.push({ cost, score: dps(run, { kind, level: 1 }) / cost / (1 + same * 0.5), act: () => g.buildWeapon(run, slot, kind) });
      }
    });
    const all = run.slots.reduce((sum, gun) => sum + (gun ? dps(run, gun) : 0), 0);
    const missing = 1 - run.wall / g.wallMax(run);
    for (const { id } of BASE) {
      const cost = g.baseCost(run, id);
      if (cost === null) continue;
      const worth = { mauer: 0.12 + missing * 0.5, draht: 0.12, minen: 0.1, werkstatt: 0.06 + missing * 0.3, licht: 0.11 }[id];
      options.push({ cost, score: (all * worth) / cost, act: () => g.upgradeBase(run, id) });
    }
    options.sort((a, b) => b.score - a.score);
    if (!options.length) return Infinity;
    if (options[0].cost > run.material || !options[0].act()) return options[0].cost;
  }
  return 0;
}

/** skill: Anteil überlegter Kartenwahlen, only: einzige neue Waffe (zum Vergleich), special: Spezialangriffe nutzen */
export function playRun(meta, options, { skill = 0.6, only, special = true } = {}) {
  const run = g.newRun(meta, options);
  if (only) run.known.push(only);
  let dice = (options.seed ?? 1) >>> 0;
  const roll = () => { dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0; return dice / 2 ** 32; };
  const wanted = ['plan-', 'munition', 'drill', 'salve', 'rohr', 'kopfschuss', 'wolfram', 'kuehlung', 'streu', 'brandgel', 'pluendern', 'pioniere', 'spezial-', 'beton'];
  let steps = 0;
  let crowd = 0;
  while (run.phase !== 'won' && run.phase !== 'lost') {
    let wish = spend(run);
    g.startWave(run);
    while (run.phase === 'wave') {
      g.step(run);
      steps += 1;
      crowd = Math.max(crowd, run.zombies.length);
      if (steps % 30 === 0) {
        if (run.material >= wish) wish = spend(run);
        for (const { id, aim } of special ? SPECIALS : []) {
          if (run.specials[id] !== 0) continue;
          const near = run.zombies.filter((z) => z.x < 8);
          if (near.length > 14 || near.some((z) => z.type.boss)) {
            g.useSpecial(run, id, aim ? near.reduce((sum, z) => sum + z.x, 0) / near.length : undefined);
            break;
          }
        }
      }
      run.events.length = 0;
      if (steps > 400_000) throw new Error('Welle endet nicht');
    }
    if (run.phase !== 'choice') break;
    if (only) {
      run.choices = run.choices.filter((id) => !id.startsWith('plan-'));
      if (!run.choices.length) run.choices.push('munition');
    }
    const smart = roll() < skill
      && wanted.map((w) => run.choices.find((id) => id.startsWith(w))).find((id) => id && (!id.startsWith('plan-') || run.known.length < 5));
    g.choose(run, smart || run.choices[Math.floor(roll() * run.choices.length)]);
  }
  return { run, crowd, minutes: (steps * g.STEP) / 60 };
}

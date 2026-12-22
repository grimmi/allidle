// Pixelgrafik: der Zug in seiner echten Zusammenstellung, mit Fahrgästen in den Fenstern
// und auf dem Bahnsteig. Alles wird in groben Pixeln auf eine kleine Leinwand gemalt und
// vom Browser vergrößert. Die Bilder hängen nur von der Fahrzeit ab, es gibt keinen
// eigenen Zustand, der aus dem Takt geraten könnte.
import { COACHES, LOCOS, STOP_SECONDS } from './data.js';

const PACE = 80; // Pixel pro Sekunde bei voller Fahrt
const COACH_WIDTH = 42;
const COACH_STEP = 45;
const LOCO_WIDTH = 48;
const FLOOR = 15; // Abstand der Schienen vom unteren Rand
const MARGIN = 8;

// --- Sprites aus Textbildern, ein Zeichen je Pixel, Punkt = durchsichtig ---

function sprite(rows, colors) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...rows.map((r) => r.length));
  canvas.height = rows.length;
  const ctx = canvas.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (!colors[c]) return;
    ctx.fillStyle = colors[c];
    ctx.fillRect(x, y, 1, 1);
  }));
  return canvas;
}

/** Sprite aus Rechtecken: [Farbe, x, y, Breite, Höhe] */
function blocks(width, height, list) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  for (const [color, x, y, w, h] of list) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  return canvas;
}

// h Haare, s Haut, e Augen, r Wangen, c Kleidung, p Hose, x Schuhe
const HEADS = [
  ['.hhhhh.', 'hhhhhhh', 'hsssssh', 'ssesess', 'srsssrs', '.sssss.'], // kurz
  ['.hhhhh.', 'hhhhhhh', 'hhssshh', 'hsesesh', 'hrsssrh', 'hsssssh'], // lang
  ['..hhh..', '.hhhhh.', 'hhhhhhh', 'ssesess', 'srsssrs', '.sssss.'], // Mütze
  ['hh...hh', 'hhhhhhh', 'hsssssh', 'ssesess', 'srsssrs', '.sssss.'], // Zöpfe
];
const BODY = ['..ccc..', '.ccccc.', 'scccccs', '..ccc..'];
const LEGS = [['..p.p..', '..x.x..'], ['..p.p..', '.x...x.']]; // stehen, gehen
const HAIR = ['#4a2f23', '#e0a83a', '#22202e', '#b5502a', '#8c8fa3', '#d9527a'];
const SKIN = ['#ffd9b8', '#f0b98d', '#b9784f', '#7d4d34'];
const CLOTHES = ['#3b76d1', '#e2574c', '#43a566', '#f0b429', '#8a5bc7', '#2aa3a3'];

const PEOPLE = Array.from({ length: 24 }, (_, i) => {
  const colors = {
    h: HAIR[i % HAIR.length], s: SKIN[(i * 7 + (i >> 2)) % SKIN.length], c: CLOTHES[(i * 5 + 1) % CLOTHES.length],
    e: '#22202e', r: '#f2888a', p: '#3a4366', x: '#22202e',
  };
  const head = HEADS[(i * 3 + (i >> 3)) % HEADS.length];
  return { head: sprite(head, colors), body: LEGS.map((legs) => sprite([...head, ...BODY, ...legs], colors)) };
});

const HEART = sprite(['.r.r.', 'rwrrr', 'rrrrr', '.rrr.', '..r..'], { r: '#e8405a', w: '#ffd0d8' });
const NOTE = sprite(['..nn', '..n.', '..n.', 'nnn.', 'nn..'], { n: '#26324f' });
const STORM = sprite(['.ggg..', 'gggggg', 'gggggg', '..yy..', '.yy...', '..y...'], { g: '#5b6075', y: '#ffd84a' });
const CLOUD = sprite(['....wwww......', '..wwwwwwww....', '.wwwwwwwwwwww.', 'wwwwwwwwwwwwww', '.bbbbbbbbbbbb.'], { w: '#fff', b: '#dff1fa' });
const SHEEP = sprite(['..wwwww..', '.wwwwwwkk', 'wwwwwwwke', '.wwwwwwkk', '..k...k..'], { w: '#fff', k: '#3b3a48', e: '#fff' });
const TREE = sprite(['...gggg...', '..gglggg..', '.gglllgggg', 'ggllgggggg', 'gggggggggd', '.ggggggdd.', '..ggddd...', '....tt....', '....tt....', '....tt....'], { g: '#4fa35d', l: '#7cc67a', d: '#3a8550', t: '#7a5136' });
const PINE = sprite(['....g....', '...ggg...', '...gld...', '..gglgd..', '...ggd...', '..gglgd..', '.gglgggd.', '..gggdd..', '.gglggdd.', 'gglggggdd', '....t....', '....t....'], { g: '#3f8f5a', l: '#66b573', d: '#2d7047', t: '#6b4630' });
const HOUSE = sprite(['..........rr....', '....rrrrrrrr....', '...rrrrrrrrrr...', '..rrrrrrrrrrrr..', '.rrrrrrrrrrrrrr.', '..wwwwwwwwwwww..', '..wbbwwwwwbbww..', '..wbbwwddwbbww..', '..wwwwwddwwwww..', '..wwwwwddwwwww..'], { r: '#d2603f', w: '#fdf0d8', b: '#7fc4e8', d: '#8a5a3a' });

// Nur die Buchstaben, die in den Städtenamen vorkommen
const FONT = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.###', '#...', '#.##', '#..#', '.###'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['#', '#', '#', '#', '#'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'], M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'], P: ['##.', '#.#', '##.', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'], W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'], Z: ['###', '..#', '.#.', '#..', '###'],
};
const UMLAUTS = { Ä: 'A', Ö: 'O', Ü: 'U' };
const signs = new Map();
function signFor(name) {
  if (!signs.has(name)) {
    // Zwei Zeilen über den Buchstaben sind für die Umlautpunkte
    const letters = [...name.toUpperCase()].map((c) => {
      const shape = FONT[UMLAUTS[c] ?? c] ?? FONT.I;
      const blank = '.'.repeat(shape[0].length);
      return [UMLAUTS[c] ? '#.#' : blank, blank, ...shape];
    });
    const rows = letters[0].map((_, y) => letters.map((l) => l[y]).join('.'));
    const text = sprite(rows, { '#': '#fff' });
    const board = blocks(text.width + 8, 12, [['#fff', 0, 0, text.width + 8, 12], ['#173a86', 1, 1, text.width + 6, 10]]);
    board.getContext('2d').drawImage(text, 4, 2);
    signs.set(name, board);
  }
  return signs.get(name);
}

// --- Fahrzeuge, nach rechts fahrend, unterste Zeile steht auf der Schiene ---

const INK = '#22202e';
const GLASS = '#bfe6f5';
const wheels = (y, ...xs) => xs.flatMap((x) => [[INK, x + 1, y, 4, 6], [INK, x, y + 1, 6, 4], ['#9aa0b5', x + 2, y + 2, 2, 2]]);

/** seats: linke obere Ecken der Plätze, an denen Köpfe erscheinen */
function coach({ body, dark, stripe, inside = '#fff3c9', seats, extra = [] }) {
  const frames = seats.flatMap(([x, y]) => [[dark, x - 1, y - 1, 9, 8], [inside, x, y, 7, 6]]);
  return {
    seats,
    image: blocks(COACH_STEP, 28, [
      [INK, 0, 22, COACH_STEP, 1], ...wheels(22, 5, 12, 26, 33),
      [body, 0, 3, COACH_WIDTH, 19], ['#e9edf5', 1, 1, 40, 1], ['#b9c0d2', 0, 2, COACH_WIDTH, 1],
      [stripe, 0, 15, COACH_WIDTH, 2], [dark, 0, 20, COACH_WIDTH, 2],
      [dark, 1, 5, 6, 15], [GLASS, 2, 6, 4, 6], ...frames, ...extra,
    ]),
  };
}
const COACH_ART = {
  zweite: coach({ body: '#e2574c', dark: '#a93a35', stripe: '#fff3df', seats: [[10, 6], [18, 6], [26, 6], [34, 6]] }),
  erste: coach({ body: '#fbeecb', dark: '#c99a3a', stripe: '#f0b429', seats: [[11, 6], [22, 6], [33, 6]] }),
  speise: coach({
    body: '#9a4d86', dark: '#6d3160', stripe: '#ffd9ec', seats: [[11, 6], [18, 6], [26, 6], [33, 6]],
    // Tischlampen zwischen den Gästen
    extra: [['#ffd84a', 17, 7, 1, 2], ['#ffd84a', 32, 7, 1, 2]],
  }),
  schlaf: coach({ body: '#3d4f9e', dark: '#283572', stripe: '#a9b8f0', inside: '#6d7cc4', seats: [[11, 6], [22, 6], [33, 6]] }),
};

const steam = (main, dark) => ({
  driver: [6, 7],
  chimney: 39,
  image: blocks(LOCO_WIDTH, 28, [
    [dark, 2, 19, 42, 3], [main, 2, 4, 15, 16], [INK, 0, 2, 19, 2], [dark, 5, 6, 9, 8], [GLASS, 6, 7, 7, 6],
    [main, 17, 9, 26, 10], [dark, 17, 17, 26, 2], ['#ffe08a', 22, 9, 1, 10], ['#ffe08a', 31, 9, 1, 10],
    ['#f0b429', 26, 6, 4, 3], [INK, 38, 3, 4, 6], [INK, 37, 1, 6, 2], [INK, 43, 10, 2, 8], ['#ffe08a', 45, 12, 2, 3],
    ['#e2574c', 43, 21, 3, 2], ['#e2574c', 44, 23, 4, 2],
    ...wheels(22, 4), ['#e2574c', 16, 19, 7, 9], ['#e2574c', 15, 20, 9, 7], ['#fff3df', 18, 22, 3, 3],
    ['#e2574c', 29, 19, 7, 9], ['#e2574c', 28, 20, 9, 7], ['#fff3df', 31, 22, 3, 3], ['#c9cedd', 19, 24, 14, 1],
  ]),
});
const boxy = (main, dark, stripe, roof = []) => ({
  driver: [34, 8],
  image: blocks(LOCO_WIDTH, 28, [
    ...wheels(22, 4, 11, 28, 35), [INK, 0, 21, 46, 2], [main, 0, 5, 43, 16], [main, 43, 11, 3, 10], [main, 1, 4, 40, 1],
    ['#b9c0d2', 1, 3, 38, 1], [dark, 0, 18, 46, 3], [stripe, 0, 14, 46, 2], [dark, 33, 7, 10, 7], [GLASS, 34, 8, 8, 6],
    [dark, 5, 7, 4, 5], [dark, 12, 7, 4, 5], [dark, 19, 7, 4, 5], ['#ffe08a', 44, 15, 2, 2], ...roof,
  ]),
});
const sleek = (stripe, base) => ({
  driver: [27, 8],
  image: blocks(LOCO_WIDTH, 28, [
    ...base, ['#f7f9ff', 0, 3, 26, 18], ['#f7f9ff', 26, 4, 5, 17], ['#f7f9ff', 31, 6, 4, 15], ['#f7f9ff', 35, 8, 4, 13],
    ['#f7f9ff', 39, 11, 4, 10], ['#f7f9ff', 43, 14, 3, 7], ['#f7f9ff', 46, 17, 2, 4], ['#c9d3ea', 0, 20, 48, 2],
    [stripe, 0, 16, 47, 2], [INK, 26, 7, 9, 8], [INK, 35, 9, 3, 6], [GLASS, 27, 8, 7, 6], ['#26324f', 4, 7, 18, 5],
    [GLASS, 5, 8, 4, 3], [GLASS, 11, 8, 4, 3], [GLASS, 17, 8, 4, 3], ['#ffe08a', 44, 18, 3, 1],
  ]),
});
const LOCO_ART = {
  adler: steam('#43a566', '#2c7a4a'),
  schnelldampf: steam('#4a5a94', '#303c6b'),
  diesel: boxy('#e2574c', '#a93a35', '#fff3df'),
  elektro: boxy('#2aa3a3', '#1c7676', '#fff3df', [[INK, 12, 2, 10, 1], [INK, 13, 1, 1, 1], [INK, 20, 1, 1, 1], [INK, 11, 0, 12, 1]]),
  hochgeschwindigkeit: sleek('#e2574c', wheels(22, 4, 11, 28, 35)),
  magnet: sleek('#2ab7d6', [['#26324f', 0, 21, 45, 4], ['#6ee7ff', 2, 25, 41, 1]]),
};

// --- Hilfen ---

/** Fester Zufall zwischen 0 und 1 je Nummer, damit dieselben Leute dieselben bleiben. */
const pick = (n) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0;
  let H = 0;

  function resize() {
    const unit = canvas.clientHeight >= 200 ? 3 : 2;
    const w = Math.ceil(canvas.clientWidth / unit);
    const h = Math.round(canvas.clientHeight / unit);
    if (w === W && h === H) return;
    W = canvas.width = w;
    H = canvas.height = h;
  }

  const rect = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const put = (image, x, y) => ctx.drawImage(image, Math.round(x), Math.round(y));

  /** Verteilt Dinge gleichmäßig mit etwas Zufall über eine endlose Landschaft. */
  function scatter(offset, spacing, seed, place) {
    const first = Math.floor((-offset - 60) / spacing);
    for (let i = first; i * spacing + offset < W + 60; i += 1) {
      place(i * spacing + offset + pick(i + seed) * spacing * 0.6, pick(i * 3 + seed + 0.5), i);
    }
  }

  function landscape(offset, time, rail) {
    rect('#a8d8f0', 0, 0, W, H);
    rect('#c4e6f5', 0, rail - 34, W, 34);
    scatter(offset * 0.05 - time * 1.5, 70, 3, (x, r) => put(CLOUD, x, 3 + r * 12));
    // Hügel in Stufen, weit hinten
    for (let x = 0; x < W; x += 2) {
      const at = x - Math.round(offset * 0.15);
      const height = 17 + Math.round(6 * Math.sin(at / 31) + 4 * Math.sin(at / 13 + 2));
      rect('#9fd3a5', x, rail - height, 2, height);
    }
    scatter(offset * 0.4, 75, 17, (x, r) => { if (r > 0.55) put(HOUSE, x, rail - 16); });
    rect('#83c48a', 0, rail - 7, W, 8);
    scatter(offset * 0.4, 38, 29, (x, r) => put(r > 0.5 ? TREE : PINE, x, rail - (r > 0.5 ? 14 : 16)));
    // Bahndamm und Wiese davor
    rect('#b9a88c', 0, rail, W, 4);
    scatter(offset, 6, 41, (x) => rect('#7a5136', x, rail + 1, 3, 2));
    rect('#6b7088', 0, rail, W, 1);
    rect('#6fb877', 0, rail + 4, W, H - rail);
    scatter(offset, 11, 53, (x, r) => rect(r > 0.8 ? '#fff' : r > 0.65 ? '#ffd84a' : '#58a163', x, rail + 6 + r * 7, r > 0.65 ? 2 : 1, 2));
    scatter(offset, 130, 67, (x, r) => { if (r > 0.45) put(SHEEP, x, rail + 6 + (Math.floor(time * 1.5 + r * 9) % 4 === 0 ? 1 : 0)); });
  }

  function platform(x, half, rail, name, mirrored) {
    // Schild mit Pfosten hinter dem Zug
    const board = signFor(name);
    const top = rail - 41;
    const post = Math.floor(board.width / 2) - 5;
    rect('#6b7088', x - post - 1, top + 5, 2, 36);
    rect('#6b7088', x + post - 1, top + 5, 2, 36);
    ctx.save();
    ctx.translate(Math.round(x), top);
    if (mirrored) ctx.scale(-1, 1); // Schrift bleibt lesbar
    ctx.drawImage(board, -Math.floor(board.width / 2), 0);
    ctx.restore();
    return () => {
      // Bahnsteig vor dem Zug, wird erst nach ihm gemalt
      rect('#d8dbe6', x - half, rail + 3, half * 2, H - rail);
      rect('#fff', x - half, rail + 3, half * 2, 1);
      rect('#b4b9ca', x - half, rail + 5, half * 2, 1);
    };
  }

  function person(index, x, feet, walking, time) {
    const art = PEOPLE[index % PEOPLE.length].body;
    const step = Math.floor(time * 8 + index) % 2;
    // Wartende wippen leicht, jeder in seinem Takt
    const bob = walking ? step : Math.floor(time * 2 + pick(index) * 4) % 4 === 0 ? 1 : 0;
    put(art[walking ? step : 0], x - 3, feet - 12 + (walking ? -bob : bob));
  }

  /**
   * seconds: Zeit seit Beginn der Fahrt samt Halt, duration: Dauer der ganzen Fahrt.
   * back: Rückfahrt, dann wird das ganze Bild gespiegelt.
   */
  function draw({ state, seconds, duration, from, to, back, aboard, mood }) {
    resize();
    const time = calm.matches ? 0 : Date.now() / 1000;
    const rail = H - FLOOR;
    const kinds = COACHES.flatMap((c) => Array(state.coupled[c.id]).fill(c.id));
    const length = kinds.length * COACH_STEP + LOCO_WIDTH;

    // Weg des Zuges: sanft anfahren, gleichmäßig rollen, sanft bremsen
    const travel = duration - STOP_SECONDS;
    const ramp = Math.min(1.5, travel / 2);
    const way = (t) => (t < ramp ? (PACE * t * t) / (2 * ramp) : PACE * (t - ramp / 2));
    const gone = Math.max(0, seconds - STOP_SECONDS);
    const left = Math.max(0, duration - Math.max(seconds, STOP_SECONDS));
    const starting = gone < travel / 2;
    const moving = gone > 0;
    const position = calm.matches ? 0 : starting ? way(gone) : 2 * way(travel / 2) - way(left);

    // Kurze Züge stehen in der Mitte. An langen schwenkt die Kamera entlang.
    const fits = length <= W - 2 * MARGIN;
    const front = fits ? (W + length) / 2 : W - MARGIN;
    const pans = Math.max(1, Math.round(travel / 30));
    const pan = fits || calm.matches ? 0 : (length + 2 * MARGIN - W) * (1 - Math.cos((2 * Math.PI * pans * gone) / travel)) / 2;
    const nose = front + pan;

    ctx.save();
    if (back) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    landscape(pan - position, time, rail);

    const seen = Math.min(length, W - 2 * MARGIN);
    const stationX = front - seen / 2 + pan + (starting ? -way(gone) : way(left));
    const near = !(calm.matches && moving) && Math.abs(stationX - W / 2) < W * 2;
    const paveFront = near ? platform(stationX, Math.max(90, seen / 2 + 25), rail, starting ? from : to, back) : null;

    // Wagen von hinten nach vorn, dann die Lok
    const doors = [];
    const used = {};
    kinds.forEach((id, i) => {
      const x = nose - length + i * COACH_STEP;
      if (x + COACH_WIDTH > front - seen - 1 - 1e-6 && !moving) doors.push(x + 4 - stationX);
      if (x > W || x < -COACH_STEP) return;
      const art = COACH_ART[id];
      const hop = moving && Math.floor(time * 5 + i * 1.7) % 6 === 0 ? 1 : 0;
      const y = rail - 28 + (hop ? -1 : 0);
      put(art.image, x, y);
      // So viele Köpfe, wie Plätze belegt sind; im Speisewagen sitzt, wer zufrieden ist
      const { seats } = COACHES.find((c) => c.id === id);
      const share = seats ? (aboard[id] ?? 0) / (state.coupled[id] * seats) : mood;
      const heads = Math.ceil(share * art.seats.length * state.coupled[id]) - (used[id] ?? 0) * art.seats.length;
      used[id] = (used[id] ?? 0) + 1;
      art.seats.slice(0, Math.max(0, heads)).forEach(([sx, sy], n) => {
        const who = i * 5 + n * 3 + state.trips;
        const nod = Math.floor(time * 1.5 + pick(who) * 5) % 5 === 0 ? 1 : 0;
        ctx.drawImage(PEOPLE[who % PEOPLE.length].head, 0, 0, 7, 6 - nod, Math.round(x) + sx, y + sy + nod, 7, 6 - nod);
      });
      // Stimmung steigt ab und zu als Bildchen auf
      const phase = (time / 4 + pick(i + 5)) % 1;
      if (heads > 0 && phase < 0.35 && pick(i + Math.floor(time / 4 + pick(i + 5))) < 0.7) {
        put(mood >= 0.8 ? HEART : mood >= 0.5 ? NOTE : STORM, x + 12 + pick(i) * 16, y - 5 - phase * 14);
      }
    });

    const loco = LOCO_ART[LOCOS[state.loco].id];
    const locoX = nose - LOCO_WIDTH;
    if (loco.chimney) {
      for (let k = 0; k < 5; k += 1) {
        const age = (time * (moving ? 0.9 : 0.4) + k / 5) % 1;
        const size = 2 + Math.floor(age * 5);
        rect(age > 0.6 ? '#e4eef4' : '#fff', locoX + loco.chimney - age * (moving ? 38 : 5), rail - 30 - age * 13, size, size);
      }
    }
    put(loco.image, locoX, rail - 28);
    ctx.drawImage(PEOPLE[4].head, Math.round(locoX) + loco.driver[0], rail - 28 + loco.driver[1]);

    if (paveFront) {
      paveFront();
      crowd({ state, seconds, moving, starting, stationX, doors, rail, time, aboard, seen, nose, length });
    }
    ctx.restore();
  }

  /** Leute auf dem Bahnsteig: am Start steigen sie ein und aus, am Ziel warten schon die nächsten. */
  function crowd({ state, seconds, moving, starting, stationX, doors, rail, time, aboard, seen }) {
    const total = Object.values(aboard).reduce((sum, n) => sum + n, 0);
    const size = Math.min(Math.ceil(total / 12), Math.max(4, Math.floor(seen / 14)));
    const feet = rail + 13;
    const visit = state.trips + (starting ? 0 : 1);
    const half = seen / 2;
    for (let i = 0; i < size; i += 1) {
      const seed = visit * 31 + i;
      const home = mix(-half, half, (i + 0.2 + pick(seed) * 0.6) / size);
      const depth = Math.floor(pick(seed + 0.3) * 3); // nicht alle in einer Reihe
      if (!starting) {
        person(seed, stationX + home, feet - depth, false, time);
        continue;
      }
      // Einsteigen: zur nächsten Tür laufen und darin verschwinden
      if (!moving && doors.length) {
        const door = doors.reduce((a, b) => (Math.abs(b - home) < Math.abs(a - home) ? b : a));
        const t = clamp((seconds - 0.7 - pick(seed + 0.6) * 0.7) / 1.3);
        if (t < 1) person(seed, stationX + mix(home, door, t), feet - depth - t * 6, t > 0, time);
      }
      // Aussteigen: aus der Tür kommen, ein Stück gehen und dem Zug nachsehen
      if (i % 2 === 0) {
        const other = seed + 500;
        const target = mix(-half, half, pick(other));
        const origin = doors.length ? doors[i % doors.length] : target;
        const t = moving ? 1 : clamp((seconds - pick(other + 0.2) * 0.5) / 2);
        if (t > 0) person(other, stationX + mix(origin, target, t), feet - 4 + t * 4, t < 1, time);
      }
    }
  }

  return { draw };
}

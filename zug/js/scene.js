// Zeichnet den Zug in seiner echten Zusammenstellung und die vorbeiziehende Landschaft.
import { COACHES, LOCOS, STOP_SECONDS } from './data.js';

const NS = 'http://www.w3.org/2000/svg';
const HEIGHT = 120; // Einheiten der Zeichnung, die Breite folgt dem Bildschirm
const RAIL = 96;
const COACH_STEP = 45;
const LOCO_WIDTH = 58;
const TILE = 400; // Breite eines Landschaftsstücks

// Jede Lok steht mit den Rädern auf y = 0 und fährt nach rechts.
const wheel = (x, r, color = '#1d2436') => `<circle cx="${x}" cy="${-r}" r="${r}" fill="${color}"/>`;
const puffs = (x) => [0, 1, 2].map(() => `<circle class="puff" cx="${x}" cy="-33" r="5"/>`).join('');
const steam = (color) => `
  <path d="M2 -8V-30H18V-24H50V-8Z" fill="${color}"/><path d="M0 -30H20V-33H0Z" fill="#1d2436"/>
  <path d="M5 -27H15V-19H5Z" fill="#dff0f8"/><path d="M42 -24V-33H40V-36H50V-33H48V-24Z" fill="#1d2436"/>
  <path d="M50 -8H58L52 -2H46Z" fill="#a3241a"/>${wheel(9, 5)}${wheel(23, 7, '#a3241a')}${wheel(38, 7, '#a3241a')}${puffs(45)}`;
const boxy = (color, stripe) => `
  <path d="M2 -5V-27Q2 -30 5 -30H46L56 -18V-5Z" fill="${color}"/><path d="M2 -14H56V-10H2Z" fill="${stripe}"/>
  <path d="M43 -27L51 -18H43Z" fill="#dff0f8"/>${wheel(12, 4)}${wheel(22, 4)}${wheel(38, 4)}${wheel(48, 4)}`;
const sleek = (stripe) => `
  <path d="M0 -4V-29H24Q46 -28 58 -8Q58 -4 54 -4Z" fill="#fff"/><path d="M0 -12H55Q57 -10 58 -8H0Z" fill="${stripe}"/>
  <path d="M27 -26Q38 -24 45 -17H27Z" fill="#26324f"/>`;
const LOCO_ART = {
  adler: steam('#187a42'),
  schnelldampf: steam('#26324f'),
  diesel: boxy('#a3241a', '#fff'),
  elektro: `${boxy('#c9352a', '#f2ede2')}<path d="M14 -30L22 -39L30 -30M16 -39H28" fill="none" stroke="#1d2436" stroke-width="1.5"/>`,
  hochgeschwindigkeit: `${sleek('#c9352a')}${wheel(10, 4)}${wheel(20, 4)}${wheel(42, 4)}`,
  magnet: `${sleek('#0f86b0')}<path d="M0 -4H54V-1H0Z" fill="#26324f"/>`,
};

const windows = (y, h, list) => list.map(([x, w]) => `<path d="M${x} ${y}h${w}v${h}h-${w}Z"/>`).join('');
const coach = (body, stripe, openings) => `
  <path d="M0 -5V-25Q0 -28 3 -28H39Q42 -28 42 -25V-5Z" fill="${body}"/><path d="M0 -11H42V-8H0Z" fill="${stripe}"/>
  <g fill="#fdf3cf">${openings}</g>${wheel(9, 4)}${wheel(33, 4)}<path d="M-3 -8H0V-6H-3Z" fill="#1d2436"/>`;
const COACH_ART = {
  zweite: coach('#c9352a', '#f2ede2', windows(-23, 8, [[4, 5], [11, 5], [18, 5], [25, 5], [32, 5]])),
  erste: coach('#f2ede2', '#d9a514', windows(-23, 8, [[5, 8], [17, 8], [29, 8]]).replaceAll('/>', ' fill="#26324f"/>')),
  speise: coach('#7b2d5b', '#f2ede2', windows(-23, 10, [[4, 14], [24, 14]])),
  schlaf: coach('#26324f', '#8fa3d6', windows(-24, 4, [[5, 6], [18, 6], [31, 6]]) + windows(-17, 4, [[5, 6], [18, 6], [31, 6]])),
};

function make(tag, attributes, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}

/** Zweimal hintereinander gezeichnet, damit sich das Bild endlos verschieben lässt. */
function layer(svg, art, copies) {
  const group = make('g', {}, svg);
  for (let i = -1; i < copies; i += 1) make('g', { transform: `translate(${i * TILE} 0)` }, group).innerHTML = art;
  return group;
}

export function createScene(svg) {
  const tree = (x, s) => `<path d="M${x} 90v-${6 * s}" stroke="#5a4634" stroke-width="2"/><circle cx="${x}" cy="${88 - 9 * s}" r="${5 * s}" fill="#4d8a5c"/>`;
  const copies = 6;
  const hills = layer(svg, '<path d="M0 90V66Q60 34 130 62T260 56T400 66V90Z" fill="#a9cdb2"/>', copies);
  const fields = layer(svg, `<path d="M0 98V84Q100 74 200 84T400 84V98Z" fill="#7db388"/>${tree(40, 1.2)}${tree(58, 0.9)}${tree(210, 1)}${tree(330, 1.3)}`, copies);
  make('rect', { x: 0, y: RAIL, width: '100%', height: 30, fill: '#8f8371' }, svg);
  const ties = layer(svg, `<path d="M0 100.5H400" stroke="#5a4634" stroke-width="4" stroke-dasharray="6 10"/>`, copies);
  make('rect', { x: 0, y: RAIL, width: '100%', height: 2.5, fill: '#4a5063' }, svg);

  const station = make('g', {}, svg);
  station.innerHTML = '<path d="M-150 96V89H150V96Z" fill="#c9ced8"/><path d="M-150 89H150V91H-150Z" fill="#fff"/>'
    + '<path d="M-62 89V34M62 89V34" stroke="#4a5063" stroke-width="3"/><rect x="-70" y="14" width="140" height="24" rx="2" fill="#173a86"/>'
    + '<text x="0" y="31.5" text-anchor="middle" fill="#fff" font-size="17" font-weight="700"></text>';
  const sign = station.querySelector('text');
  const train = make('g', {}, svg);

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let trainKey = '';
  let trainWidth = 0;

  function drawTrain(state) {
    const kinds = COACHES.flatMap((c) => Array(state.coupled[c.id]).fill(c.id));
    const key = [state.loco, ...kinds].join();
    if (key === trainKey) return;
    trainKey = key;
    trainWidth = kinds.length * COACH_STEP + LOCO_WIDTH;
    train.innerHTML = kinds.map((id, i) => `<g transform="translate(${i * COACH_STEP} 0)">${COACH_ART[id]}</g>`).join('')
      + `<g transform="translate(${kinds.length * COACH_STEP} 0)">${LOCO_ART[LOCOS[state.loco].id]}</g>`;
  }

  /**
   * seconds: Zeit seit Beginn der Fahrt samt Halt, duration: Dauer der ganzen Fahrt.
   * back: Rückfahrt, also von rechts nach links.
   */
  function draw({ state, seconds, duration, from, to, back }) {
    const w = (svg.clientWidth / svg.clientHeight) * HEIGHT || 360;
    if (Math.abs(w - width) > 0.5) {
      width = w;
      svg.setAttribute('viewBox', `0 0 ${w} ${HEIGHT}`);
    }
    drawTrain(state);

    // Weg des Zuges: sanft anfahren, gleichmäßig rollen, sanft bremsen
    const travel = duration - STOP_SECONDS;
    const pace = 170;
    const ramp = Math.min(1.5, travel / 2);
    const way = (t) => (t < ramp ? (pace * t * t) / (2 * ramp) : pace * (t - ramp / 2));
    const gone = Math.max(0, seconds - STOP_SECONDS);
    const left = Math.max(0, duration - Math.max(seconds, STOP_SECONDS));
    const firstHalf = gone < travel / 2;
    const moving = seconds > STOP_SECONDS;
    const position = calm.matches ? 0 : firstHalf ? way(gone) : 2 * way(travel / 2) - way(left);
    const direction = back ? -1 : 1;

    const shift = (group, factor) => {
      const x = (((-direction * position * factor) % TILE) + TILE) % TILE;
      group.setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
    };
    shift(hills, 0.15);
    shift(fields, 0.5);
    shift(ties, 1);

    const stationX = calm.matches && moving ? 1e4 : direction * (firstHalf ? -way(gone) : way(left));
    station.setAttribute('transform', `translate(${(width / 2 + stationX).toFixed(1)} 0)`);
    const name = firstHalf ? from : to;
    if (sign.textContent !== name) {
      sign.textContent = name;
      sign.setAttribute('font-size', name.length > 9 ? 15 : 17);
    }

    const scale = Math.min(1.25, (width - 20) / trainWidth);
    train.setAttribute('transform',
      `translate(${width / 2} ${RAIL}) scale(${direction * scale} ${scale}) translate(${-trainWidth / 2} 0)`);
    svg.classList.toggle('moving', moving);
  }

  return { draw };
}

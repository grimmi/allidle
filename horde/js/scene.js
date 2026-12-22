// Zeigt den Spielstand in 3D. Liest nur aus dem Spiel, verändert es nie.
// Welt: x = Abstand zur Festung, y = Höhe, z = quer zur Straße. Im Querformat steht die Festung als Turm
// da und die Kamera schaut von der Seite; hochkant ist sie eine Bastion und die Horde kommt von oben.
import {
  Color, DirectionalLight, EffectComposer, Group, HalfFloatType, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, PointLight, Quaternion, Raycaster, RenderPass, Scene, ShaderPass, UnrealBloomPass, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
  ACESFilmicToneMapping, mergeGeometries,
} from '../vendor/three.js';
import { ACT_IDS } from './assets.js';
import { ACTS, FLOORS, HALF_DEPTH, MAX_ALIVE, SPAWN_X, WEAPONS, ZOMBIES } from './data.js';
import * as game from './game.js';
import * as models from './models.js';
import { Bars, Beams, BOOM, createCone, createSky, createWeather, Decals, FLASH, GLOW, GRADE, Marks, OOZE, SCORCH, SHADE, SMOKE, smokeLight, Sparks, Sprites, WAVE } from './effects.js';
import { BONE, Crowd, PITCH_HIGH, PITCH_LOW, SOLDIER_ROWS, ZOMBIE_ROWS } from './figures.js';
import { shared, worldMaterial } from './material.js';

const { FLOOR, GROUND_FLOOR, NEST_GAP, NEST_SCALE, TOWER_WIDTH, WALL_HALF, WALL_TOP } = models;
const color = (value) => new Color(value);
const WHITE = color('#ffffff');
const FIRE = color('#ff6a1e');
const WARM = color('#ffc26a');
const TRACER = color('#ffd98a');
const ACID = color('#b4ff3a');
const BLACK = color('#4a4340');
const DUST = color('#7c7064');
const GORE = color('#3c3a1e');
const BRASS = color('#ffffff');
const RED = color('#ff3b2a');
const MARK = color('#ff8a2a');
const BLUE = color('#9fc4ff');
const floorY = (slot) => GROUND_FLOOR + slot * FLOOR;

// mist: Dunst, key: Sonne oder Mond, env: Stärke des Himmelslichts, haze: Farbe des beleuchteten Rauchs
const LOOKS = {
  abend: { sky: 1.0, mist: '#5f4840', rim: '#ff9a5a', key: '#ffc594', keyPower: 3.6, hemi: '#7f86a4', ground: '#3a322c', ambient: 0.45, env: 0.8, haze: '#8f7c72', shadow: '#0e1a34', gain: '#fffaf4', exposure: 1.0, weather: 0, drops: '#8f7a68', wet: 0.12 },
  nacht: { sky: 0.85, mist: '#1d2a3f', rim: '#7f9fe0', key: '#9fb8f0', keyPower: 1.9, hemi: '#46587c', ground: '#161b26', ambient: 0.5, env: 0.85, haze: '#465268', shadow: '#0c1a38', gain: '#eaf2ff', exposure: 1.3, weather: 1, drops: '#8fa6cc', wet: 1 },
  blut: { sky: 1.0, mist: '#3d130d', rim: '#ff5a30', key: '#ffa27a', keyPower: 2.9, hemi: '#75565a', ground: '#24100c', ambient: 0.6, env: 1.3, haze: '#75503f', shadow: '#141226', gain: '#fff6f0', exposure: 1.45, weather: 2, drops: '#ff7a2a', wet: 0.45 },
};

export const QUALITY = {
  schoen: { ratio: 2, bloom: true, shadows: 2048, samples: 4, detail: 0, rich: 1 },
  mittel: { ratio: 1.5, bloom: true, shadows: 1024, samples: 2, detail: 1, rich: 0.75 },
  sparsam: { ratio: 1.1, bloom: false, shadows: 0, samples: 0, detail: 1, rich: 0.4, plain: true },
};
const ZOMBIE_SCALE = 1.12;
const TALL = { schlurfer: 1.25, laeufer: 1.2, kriecher: 0.6, speier: 1.3, panzer: 1.35, brocken: 1.65, boss: 2.95 };
// Je Zombieart: Figur, Gangart, Ausrüstung, Größe, Weg je Doppelschritt
const BODIES = {
  schlurfer: [['mann', 'gang'], ['frau', 'schleifen'], ['arbeiter', 'stapfen'], ['kapuze', 'schleifen']],
  laeufer: [['sport', 'rennen'], ['kapuze', 'rennen'], ['frau', 'rennen']],
  kriecher: [['mann', 'kriechen'], ['sport', 'kriechen']],
  speier: [['speier', 'stapfen', 'speier', 1.05]],
  panzer: [['polizei', 'stapfen', 'panzer', 1.1]],
  brocken: [['brocken', 'schleifen', null, 1.42]],
  boss: [['koloss', 'stapfen', 'boss', 1.75]],
};
const STEP_LENGTH = { gang: 0.8, schleifen: 0.62, stapfen: 0.84, rennen: 1.7, kriechen: 0.6 };

export function createScene(canvas, assets, { calm = false } = {}) {
  models.useAssets(assets);
  shared.uSurface.value = assets.surface;
  shared.uRelief.value = assets.relief;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 1, 260);

  // --- Licht ---
  const key = new DirectionalLight('#ffffff', 2);
  key.position.set(14, 11, 8);
  key.target.position.set(4, 1, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -7, near: 1, far: 42 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 2.5;
  const ambient = new HemisphereLight('#ffffff', '#222222', 1);
  const flash = new PointLight('#ffb060', 0, 14, 1.3);
  const lampLight = new PointLight('#ffb060', 9, 7, 1.4);
  lampLight.position.set(-1.3, GROUND_FLOOR + FLOOR * 1.6, 1.4);
  scene.add(key, key.target, ambient, flash, lampLight);
  const prefilter = new PMREMGenerator(renderer);
  const surroundings = assets.environments.map((map) => { const { texture } = prefilter.fromEquirectangular(map); map.dispose(); return texture; });
  prefilter.dispose();

  const solid = worldMaterial();
  const inside = solid;
  const groundMaterial = worldMaterial({ ground: true });
  const m4 = new Matrix4();
  const v = new Vector3();
  const v2 = new Vector3();
  const v3 = new Vector3();
  const q = new Quaternion();
  const q2 = new Quaternion();
  const facing = new Quaternion();
  const c = new Color();
  const Z = new Vector3(0, 0, 1);
  const X = new Vector3(1, 0, 0);

  // --- Feste Umgebung ---
  const sky = createSky(assets.skies[0]);
  const weather = createWeather();
  const decals = new Decals();
  const beams = new Beams();
  const marks = new Marks();
  const sprites = new Sprites(assets.sheets);
  const bars = new Bars();
  const sparks = new Sparks(1500);
  scene.add(sky, weather, marks.mesh, decals.mesh, beams.mesh, sprites.mesh, bars.mesh, sparks.points);

  let dice = 77;
  const random = () => { dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0; return dice / 2 ** 32; };
  const add = (geometry, x, y, z, { turn = 0, scale = 1, shadow = true, material = solid } = {}) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    mesh.scale.setScalar(scale);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  add(models.plane(210, 150), 50, 0, -10, { shadow: false, material: groundMaterial });
  const fires = []; // brennende Stellen: x, y, z, Größe
  const place = ({ geometry, fires: burning }, x, z, turn = 0, options = {}) => {
    const side = turn ? -1 : 1;
    for (const [fx, fy, fz] of burning) fires.push([x + fx * side, fy, z + fz * side, 1.15]);
    return add(geometry, x, 0, z, { turn, ...options });
  };
  {
    let x = -11;
    for (let i = 0; x < 30; i += 1) {
      const columns = 2 + Math.floor(random() * 2);
      const width = columns * models.MODULE;
      place(models.house(columns, 2 + Math.floor(random() * 2.4), random, { style: i, burning: i % 3 === 1 ? 0.5 : 0, lit: 0.07 }), x + width / 2, -5.9 - random() * 0.5);
      x += width + 0.5 + random() * 1.6;
    }
    x = -18;
    for (let i = 0; x < 38; i += 1) {
      const columns = 3 + Math.floor(random() * 2);
      const width = columns * models.MODULE;
      add(models.house(columns, 3 + Math.floor(random() * 3), random, { style: i + 2, detail: false, lit: 0.05 }).geometry, x + width / 2, 0, -13 - random() * 3, { shadow: false });
      x += width + 1.4 + random() * 3;
    }
    const far = [];
    for (let i = 0; i < 24; i += 1) far.push(models.block(2.6 + random() * 4, 6 + random() ** 2 * 12, random).translate(-26 + i * 3.3 + random() * 2, 0, -30 - random() * 24));
    add(mergeGeometries(far), 0, 0, 0, { shadow: false });
  }
  add(models.sidewalk(48), 10, 0, -4.55, { shadow: false });
  // Gegenüberliegende Straßenseite und Straßenende, nur hochkant zu sehen
  const opposite = [];
  {
    let x = -3;
    for (let i = 0; x < 30; i += 1) {
      const columns = 2 + Math.floor(random() * 2);
      const width = columns * models.MODULE;
      const from = fires.length;
      opposite.push(place(models.house(columns, 2 + Math.floor(random() * 2.4), random, { style: i + 3, burning: i % 3 === 0 ? 0.5 : 0, lit: 0.07 }), x + width / 2, 6.2 + random() * 0.4, Math.PI));
      for (const fire of fires.slice(from)) fire.tall = true;
      x += width + 0.5 + random() * 1.6;
    }
    const far = [];
    for (let i = 0; i < 20; i += 1) far.push(models.block(2.6 + random() * 4, 6 + random() ** 2 * 13, random).rotateY(-Math.PI / 2).translate(36 + random() * 34, 0, -46 + i * 4.8 + random() * 2));
    opposite.push(add(mergeGeometries(far), 0, 0, 0, { shadow: false }), add(models.sidewalk(48), 10, 0, 4.75, { shadow: false, turn: Math.PI }));
  }
  for (const [x, z, turn, tint, wreck] of [[5.4, -3.85, 0.18, [1.3, 1.1, 1], true], [10.6, -3.95, -0.25, [0.9, 1.1, 1.3]], [15.4, -3.7, 0.12, [1.4, 1.4, 1.2], true], [2.6, 4.5, 2.95, [1.1, 1.1, 1.1]]]) add(models.car(tint, wreck), x, 0, z, { turn });
  for (const [x, z] of [[3.2, -3.45], [8.2, -3.55], [12.9, -3.3]]) {
    add(models.barrel(), x, 0, z);
    fires.push([x, 0.48, z, 0.8]);
  }
  fires.push([5.75, 0.5, -3.75, 1.5], [15.2, 0.6, -3.6, 1.3]);
  for (const [x, lit] of [[1.6, true], [7.0, false], [11.8, true]]) add(models.streetlamp(lit), x, 0, -3.35, { turn: -Math.PI / 2 });
  for (const [x, z, t] of [[4.2, 3.7, 0.4], [6.4, 4.0, 1.3], [9.2, 3.8, 2.2], [-4.2, 3.4, 0.8]]) add(models.hedgehog(), x, 0, z, { turn: t });
  for (const [x, z, t] of [[7.4, -3.5, 0.15], [12.2, 3.75, 0.3], [-3.4, -3.5, 0]]) add(models.barrier(), x, 0, z, { turn: t });
  for (const [x, z] of [[1.0, -4.4], [9.4, -4.6], [-4.8, -4.4], [7.8, 4.6]]) add(models.trash(random), x, 0.04, z);
  {
    const stones = 150;
    const mesh = new InstancedMesh(models.rubble(), solid, stones);
    for (let i = 0; i < stones; i += 1) {
      const s = 0.03 + random() ** 4 * 0.4;
      const side = random() < 0.3 ? (random() - 0.5) * 5.6 : random() < 0.5 ? 3.2 + random() * 1.6 : -3.1 - random() * 1.7;
      const size = Math.abs(side) < 2.8 ? s * 0.35 : s;
      mesh.setMatrixAt(i, m4.compose(v.set(-5 + random() * 23, size * 0.22, side), q.setFromAxisAngle(models.UP, random() * 6), v2.set(size * 1.2, size * 0.75, size)));
      mesh.setColorAt(i, c.setScalar(0.6 + random() * 0.6));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // --- Festung ---
  const fort = new Group();
  scene.add(fort);
  const part = (geometry, material = solid) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    fort.add(mesh);
    return mesh;
  };
  const towerMesh = part(models.tower(FLOORS));
  const bastionMesh = part(models.bastion());
  const scaffolds = models.scaffold();
  const emptyNest = models.nest(0);
  const plusShape = models.plus();
  const floors = Array.from({ length: FLOORS }, (_, slot) => {
    const empty = part(scaffolds);
    const plus = new Mesh(plusShape, solid);
    fort.add(plus);
    return { key: '', empty, plus, group: null, gun: null, model: null, kick: 0, pop: 1, tilt: -0.25, yaw: 0, barrel: 0, crew: [] };
  });
  const baseLook = { mauer: { level: -1, mesh: null, make: (level) => models.armor(level, view.tall ? WALL_HALF - 0.1 : 1.7) }, draht: { level: 0, mesh: null, make: models.wire }, werkstatt: { level: 0, mesh: null, make: models.workshop } };
  const LAMPS = {
    tower: [[0.1, floorY(FLOORS) + 0.55, 0.9], [0.18, floorY(3) + 1.3, 1.35], [0.18, floorY(1) + 1.3, 1.35]],
    bastion: [[-0.4, WALL_TOP + 1.65, WALL_HALF + 0.3], [-0.4, WALL_TOP + 1.45, -WALL_HALF - 0.3], [0.15, WALL_TOP + 0.35, 0.7]],
  };
  const lamps = LAMPS.tower.map(([x, y, z], i) => {
    const head = new Mesh(models.lamp(), solid);
    const cone = createCone();
    fort.add(head);
    scene.add(cone);
    return { head, cone, aim: 4 + i * 2, x, y, z };
  });
  const mineMesh = new InstancedMesh(models.mine(), solid, 24);
  mineMesh.frustumCulled = false;
  scene.add(mineMesh);

  /** Mitte vorn einer Stellung: Ort und Maßstab, je nach Ansicht. */
  const slotAt = (slot) => (view.tall
    ? { x: 0, y: WALL_TOP, z: (slot - (FLOORS - 1) / 2) * NEST_GAP, scale: NEST_SCALE }
    : { x: 0, y: floorY(slot), z: 0, scale: 1 });
  /** Irgendeine Stelle auf der Festung, a und b von 0 bis 1. */
  const fortSpot = (a, b) => (view.tall ? [-a * 1.7, WALL_TOP * b + 0.2, (Math.random() - 0.5) * WALL_HALF * 2] : [-a * TOWER_WIDTH, floorY(FLOORS) * b, 1.2]);

  function setLayout(tall) {
    if (view.layout === tall) return;
    view.layout = tall;
    view.tall = tall;
    towerMesh.visible = !tall;
    bastionMesh.visible = tall;
    for (const mesh of opposite) mesh.visible = tall;
    shared.uFar.value.set(...(tall ? [1, 0, 9, 58] : [0, -1, 4.5, 40]));
    shared.uInside.value.set(tall ? 0 : 1, GROUND_FLOOR, FLOOR, GROUND_FLOOR + FLOOR * FLOORS + 0.05);
    for (const fire of fires) fire.off = fire.tall && !tall;
    sky.position.set(tall ? 112 : 12, tall ? 33 : 42, tall ? 4 : -88);
    sky.rotation.y = tall ? -Math.PI / 2 : 0;
    lamps.forEach((lamp, i) => {
      [lamp.x, lamp.y, lamp.z] = LAMPS[tall ? 'bastion' : 'tower'][i];
      lamp.head.position.set(lamp.x, lamp.y, lamp.z);
      lamp.cone.position.copy(lamp.head.position);
    });
    floors.forEach((f, slot) => {
      const { x, y, z, scale } = slotAt(slot);
      f.key = '?'; // neu aufbauen
      f.empty.geometry = tall ? emptyNest : scaffolds;
      f.empty.position.set(x, y, z);
      f.empty.scale.setScalar(scale);
      if (tall) f.plus.position.set(-0.75, y + 0.55, z);
      else f.plus.position.set(-TOWER_WIDTH / 2, y + FLOOR * 0.48, 0.8);
    });
    for (const look of Object.values(baseLook)) look.level = -1;
    lampLight.position.set(...(tall ? [-1.6, WALL_TOP + 1.9, 0] : [-1.3, GROUND_FLOOR + FLOOR * 1.6, 1.4]));
  }

  // --- Horde ---
  const crowds = {};
  for (const [kind, variants] of Object.entries(BODIES)) {
    for (const [figure, , gear] of variants) if (!crowds[figure]) crowds[figure] = new Crowd(assets.figures[figure], kind === 'boss' ? 6 : MAX_ALIVE + 60, { gear });
  }
  for (const gear of ['soldat', 'soldat-gewehr', 'soldat-scharf', 'soldat-flammen', 'soldat-bau']) crowds[gear] = new Crowd(assets.figures.soldat, 16, { gear });
  for (const crowd of Object.values(crowds)) scene.add(...crowd.meshes);
  const looks = new Map(); // je Zombie: Blickrichtung und Größe
  const bodies = []; // Gefallene, fliegen und versinken
  const debris = new InstancedMesh(models.rubble('schutt'), solid, 110);
  const brass = new InstancedMesh(models.casing(), solid, 90);
  for (const mesh of [debris, brass]) { mesh.frustumCulled = false; mesh.castShadow = true; mesh.setColorAt(0, WHITE); }
  scene.add(brass);
  const chunks = [];
  const shellsOut = []; // ausgeworfene Hülsen
  const stains = []; // bleibende Spuren am Boden
  const later = []; // verzögerte Explosionen
  const orbs = new InstancedMesh(models.shell(), solid, 40);
  orbs.frustumCulled = false;
  orbs.setColorAt(0, WHITE);
  const bombs = new InstancedMesh(models.bomb(), solid, 12);
  bombs.frustumCulled = false;
  scene.add(debris, orbs, bombs);
  const heli = new Group();
  heli.add(new Mesh(models.heli(), solid), new Mesh(models.rotor(), solid));
  heli.children[1].position.set(0.15, 0.56, 0);
  heli.children[0].castShadow = true;
  heli.scale.setScalar(1.15);
  heli.visible = false;
  const jet = new Group();
  const jetShape = models.jet();
  for (const [x, z] of [[0, 0], [-2.2, -1.9], [-2.2, 1.9]]) { const one = new Mesh(jetShape, solid); one.position.set(x, 0, z); jet.add(one); }
  jet.visible = false;
  scene.add(heli, jet);
  let heliAt = null;
  let jetAt = null;

  // --- Tageszeit, blendet weich über ---
  const now = Object.fromEntries(Object.entries(LOOKS.abend).map(([k, value]) => [k, typeof value === 'string' ? color(value) : value]));
  let act = 'abend';
  let skyNow = 0;
  const mood = {}; // Farbstimmung fürs fertige Bild
  function light(dt) {
    const goal = LOOKS[act];
    const t = dt === null ? 1 : Math.min(1, dt * 0.9);
    for (const [k, value] of Object.entries(goal)) {
      if (typeof value === 'string') now[k].lerp(c.set(value), t);
      else now[k] += (value - now[k]) * t;
    }
    const u = sky.material.uniforms;
    const index = ACT_IDS.indexOf(act);
    if (dt === null || (index !== skyNow && u.uMix.value >= 1)) { u.uA.value = assets.skies[dt === null ? index : skyNow]; u.uB.value = assets.skies[index]; u.uMix.value = dt === null ? 1 : 0; skyNow = index; }
    u.uMix.value = Math.min(1, u.uMix.value + (dt ?? 1) * 0.6);
    scene.environment = quality.plain ? null : surroundings[index];
    scene.environmentIntensity = now.env + storm * 1.5;
    u.uPower.value = now.sky;
    shared.uMist.value.copy(now.mist);
    shared.uRim.value.copy(now.rim).multiplyScalar(0.9);
    shared.uWet.value = now.wet;
    smokeLight.value.copy(now.haze);
    key.color.copy(now.key);
    key.intensity = now.keyPower + storm * 5;
    ambient.color.copy(now.hemi);
    ambient.groundColor.copy(now.ground);
    ambient.intensity = now.ambient + storm * 1.5 + (quality.plain ? now.env * 1.7 : 0);
    u.uFlash.value = storm;
    weather.material.uniforms.uKind.value = goal.weather;
    weather.material.uniforms.uColor.value.copy(now.drops);
    Object.assign(mood, { shadow: now.shadow, gain: now.gain, exposure: now.exposure });
    renderer.toneMappingExposure = now.exposure;
  }
  let storm = 0; // Blitz am Himmel
  let nextStorm = 4;

  // --- Kamera ---
  const view = { width: 1, height: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 }, menu: true, shake: 0, tall: false, layout: null };
  let clock = 0;
  const base = { x: 4, y: 4, distance: 30 };
  const PITCH = 0.17;
  const TALL_PITCH = 0.5;

  // Was hochkant ins Bild muss: Bastion mit etwas Hof unten, Straße bis kurz vor dem Dunst oben
  const FRAME = [[-2.5, 0, 0], [-1.6, WALL_TOP, WALL_HALF - 0.05], [0.2, 0, WALL_HALF], [11, 1.4, 0]];
  function placeTall(x, distance) {
    camera.position.set(x - Math.cos(TALL_PITCH) * distance, Math.sin(TALL_PITCH) * distance, 0);
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld();
  }
  function fitTall() {
    // Von nah nach fern, bis alles passt; der Hof schließt unten bündig ab, oben bleibt Platz für den Horizont
    for (let distance = 8; distance < 60; distance += 0.25) {
      let low = -4;
      let high = 14;
      let top = 0;
      let bottom = 0;
      let wide = 0;
      for (let i = 0; i < 14; i += 1) {
        const x = (low + high) / 2;
        placeTall(x, distance);
        [top, bottom, wide] = [-9, 9, 0];
        for (const point of FRAME) {
          v.set(...point).project(camera);
          top = Math.max(top, v.y);
          bottom = Math.min(bottom, v.y);
          wide = Math.max(wide, Math.abs(v.x));
        }
        if (bottom > -0.96) low = x; else high = x;
      }
      if (top <= 0.8 && wide <= 0.98) return Object.assign(base, { x: (low + high) / 2, distance });
    }
    return base;
  }

  /** Festung und Straße füllen das freie Bildfeld; unten schließt die Straße ab. */
  function fitCamera() {
    const { width, height, insets: i } = view;
    const w = Math.max(80, width - i.left - i.right);
    const h = Math.max(80, height - i.top - i.bottom);
    camera.clearViewOffset();
    camera.aspect = w / h;
    setLayout(!view.menu && height * 1.1 > width);
    camera.fov = view.tall ? 38 : 24;
    camera.updateProjectionMatrix();
    if (view.tall) {
      fitTall();
      camera.setViewOffset(w, h, -i.left, -i.top, width, height);
      camera.updateProjectionMatrix();
      return;
    }
    const half = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const left = -TOWER_WIDTH - 0.35;
    const wide = 10.2 - left; // so viel Straße muss mindestens zu sehen sein
    const high = floorY(FLOORS) + 1.6; // Festung mit Dach
    const distance = Math.max(wide / (2 * half * camera.aspect), (high + 1.7) / (2 * half));
    const seenWide = 2 * half * camera.aspect * distance;
    const seenHigh = 2 * half * distance;
    Object.assign(base, { distance: distance + HALF_DEPTH * 0.6, x: left + seenWide / 2, y: seenHigh / 2 - 1.55 });
    camera.setViewOffset(w, h, -i.left, -i.top, width, height);
    camera.updateProjectionMatrix();
  }

  function moveCamera(dt) {
    view.shake = Math.max(0, view.shake - dt * 2.6);
    const s = calm ? 0 : view.shake ** 2 * 0.09;
    let { x, y, distance } = base;
    let pitch = PITCH;
    if (view.menu) {
      const sway = calm ? 0 : Math.sin(clock * 0.12);
      const tall = view.height > view.width;
      distance = tall ? 31 : 21;
      x = (tall ? 0.7 : -1.2) + sway * 0.5;
      y = 3.9;
      pitch = 0.02;
      camera.position.set(x + sway * 2.2 + 1.4, y - 1.6, distance);
      camera.lookAt(x, y, 0);
    } else if (view.tall) {
      placeTall(x + (Math.random() - 0.5) * s, distance);
      camera.position.z += (Math.random() - 0.5) * s;
    } else {
      x += (Math.random() - 0.5) * s;
      y += (Math.random() - 0.5) * s;
      camera.position.set(x, y + Math.sin(pitch) * distance, Math.cos(pitch) * distance);
      camera.lookAt(x, y, 0);
    }
    camera.updateMatrixWorld();
  }

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  function rayAt(px, py) {
    pointer.set((px / view.width) * 2 - 1, 1 - (py / view.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray;
  }

  // --- Bildqualität ---
  let quality = null;
  let composer = null;
  let bloom = null;
  let grade = null;
  function setQuality(name) {
    quality = QUALITY[name];
    renderer.shadowMap.enabled = quality.shadows > 0;
    key.castShadow = quality.shadows > 0;
    if (quality.shadows) {
      key.shadow.mapSize.set(quality.shadows, quality.shadows);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    composer?.dispose();
    composer = null;
    if (quality.bloom) {
      composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: quality.samples }));
      bloom = new UnrealBloomPass(new Vector2(256, 256), 0.26, 0.6, 1.05);
      grade = new ShaderPass(GRADE);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(grade);
    } else grade = null;
    for (const crowd of Object.values(crowds)) crowd.detail(crowd.capacity > 20 || quality.shadows === 0 ? quality.detail : 0);
    scene.traverse((one) => { if (!one.material?.isMeshStandardMaterial) return; if (quality.plain) one.material.defines.PLAIN = ''; else delete one.material.defines.PLAIN; one.material.needsUpdate = true; });
    resize(view.width, view.height, view.insets);
  }
  function resize(width, height, insets) {
    Object.assign(view, { width, height, insets });
    const ratio = Math.min(window.devicePixelRatio || 1, quality.ratio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    if (composer) {
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      bloom.setSize(width * ratio * 0.5, height * ratio * 0.5);
    }
    if (grade) grade.uniforms.uAspect.value = width / height;
    shared.uHeight.value = height * ratio;
    fitCamera();
  }

  // --- Effekte ---
  const waves = [];
  const tracers = [];
  function lightUp(x, y, z, tint, power) {
    if (power < flash.intensity) return;
    flash.position.set(x, y, z + 0.8);
    flash.color.copy(tint);
    flash.intensity = power;
  }
  /** Rauchballen. tint: Helligkeit oder Farbe */
  function puff(x, y, z, size, strength, life, rise = 0.6, tint = 0.9) {
    sprites.play(SMOKE, x, y, z, size * 1.7, life * 1.35, { vx: (Math.random() - 0.5) * 0.4 + 0.15, vy: rise * (0.6 + Math.random() * 0.6), vz: (Math.random() - 0.5) * 0.3, grow: 1.1, alpha: Math.min(1, strength * 1.3), tint, spin: (Math.random() - 0.5) * 0.5, from: 0.12, drag: 0.4 });
  }
  let punch = 0; // kurzer Schlag aufs Bild
  function stain(kind, x, z, radius, life, ember = 0) {
    if (Math.abs(z) > 5.5) return;
    if (stains.length > 70) stains.shift();
    stains.push({ kind, x, z, radius, life, ember, age: 0, seed: Math.random() * 40, wide: kind === OOZE ? 1.25 : 1.1 });
  }
  /** Der große Knall: Lichtblitz, Feuerbälle, Staubring, Funkenregen, Trümmer, Rauchsäule, Druckwelle, Brandfleck. */
  function explode(x, y, z, radius, { tint = FIRE, stones = 8, fireball = 1, dust = 1 } = {}) {
    const { rich } = quality;
    const r = radius;
    sprites.play(FLASH, x, y + r * 0.5, z + 0.3, r * 5.5, 0.13, { power: 1.7, tint: WARM });
    sprites.play(BOOM, x, y + r * 0.85, z, r * 3.5 * fireball, 1.15 + r * 0.2, { vy: 0.5, grow: 0.35, power: 1.3, tint: 0.36, alpha: view.tall ? 0.8 : 1, spin: (Math.random() - 0.5) * 0.3 });
    for (let i = 0; i < Math.round((1 + r * 1.6) * rich); i += 1) {
      const a = Math.random() * 6.3;
      sprites.play(BOOM, x + Math.cos(a) * r * 0.7, y + r * (0.35 + Math.random() * 0.9), z + Math.sin(a) * r * 0.45, r * (1.5 + Math.random() * 1.1), 0.9 + Math.random() * 0.6, { vx: Math.cos(a) * r * 0.8, vy: 0.6 + Math.random(), grow: 0.4, power: 1.2, tint: 0.32, delay: 0.03 + Math.random() * 0.13 });
    }
    const ring = Math.round((7 + r * 3) * rich * dust);
    for (let i = 0; i < ring; i += 1) {
      const a = (i / ring) * 6.283 + Math.random() * 0.4;
      const speed = r * (2.6 + Math.random() * 1.2);
      sprites.play(SMOKE, x + Math.cos(a) * r * 0.4, y + 0.22 + r * 0.1, z + Math.sin(a) * r * 0.3, r * (0.8 + Math.random() * 0.5), 0.9 + Math.random() * 0.5, { vx: Math.cos(a) * speed, vy: 0.25, vz: Math.sin(a) * speed * 0.55, grow: 1.7, alpha: view.tall ? 0.3 : 0.45, tint: DUST, spin: (Math.random() - 0.5), from: 0.1, drag: 2.6 });
    }
    for (let i = 0; i < Math.round((1 + r) * rich * dust); i += 1) sprites.play(SMOKE, x + (Math.random() - 0.5) * r, y + r * 0.9, z, r * (1.3 + Math.random() * 0.8), 2.0 + Math.random(), { vx: 0.3, vy: 1.6 + Math.random() * 0.9, grow: 1.1, alpha: view.tall ? 0.26 : 0.42, tint: BLACK, spin: (Math.random() - 0.5) * 0.3, delay: 0.25 + Math.random() * 0.3, drag: 0.35 });
    sparks.burst(x, y + 0.3, z, (22 + r * 26) * rich, r * 5.2, 0.07, WARM, 4.5, 0.95, 8, 0.35);
    sparks.burst(x, y + 0.3, z, (8 + r * 10) * rich, r * 2.6, 0.12, tint, 3, 1.3, 5, 0.3);
    waves.push({ x, z, age: 0, life: 0.55, radius: r * 1.9, tint, y: y + 0.4, bend: composer && r > 0.7 ? Math.min(0.012, r * 0.007) : 0 });
    if (y < 0.5) stain(SCORCH, x, z, r * 1.15, 16, 1);
    for (let i = 0; i < stones * (0.6 + rich * 0.7) && chunks.length < 110; i += 1) {
      const a = Math.random() * 6.3;
      const far = 0.5 + Math.random();
      chunks.push({ x, y: y + 0.2, z, vx: Math.cos(a) * r * 2.4 * far, vy: 3 + Math.random() * 4.5, vz: Math.sin(a) * r * 1.5 * far, size: 0.04 + Math.random() ** 2 * 0.2, spin: 3 + Math.random() * 9, age: 0, hot: i % 3 === 0 });
    }
    lightUp(x, y + 0.9, z, tint, 60 * r);
    punch = Math.min(1, punch + r * 0.4);
    view.shake = Math.min(2.2, Math.max(view.shake, r * 0.62));
  }
  const blastLater = (delay, ...args) => later.push({ at: clock + delay, args });
  /** Mündungsfeuer mit Funken, Rauch und Hülse. */
  function muzzleFlash(from, size, eject) {
    sprites.play(FLASH, from.x + size * 0.15, from.y, from.z + 0.05, size, 0.055, { power: 2.4, tint: WARM });
    if (Math.random() < 0.5 * quality.rich) sprites.play(SMOKE, from.x + 0.1, from.y, from.z, size * 0.5, 0.7, { vx: 0.9, vy: 0.3, grow: 1.6, alpha: 0.3, tint: 1, from: 0.2 });
    for (let i = 0; i < 2; i += 1) sparks.add(from.x, from.y, from.z, 3 + Math.random() * 4, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.045, WARM, 3, 0.12);
    if (eject && shellsOut.length < 90) shellsOut.push({ x: from.x - 0.42, y: from.y + 0.02, z: from.z + 0.04, vx: -0.4 - Math.random() * 0.5, vy: 1.3 + Math.random() * 0.8, vz: 0.9 + Math.random() * 0.8, spin: 9 + Math.random() * 14, age: 0, floor: from.y - 0.7 });
  }
  /** Getroffener Körper: dunkler Sprühnebel statt Blut. */
  function splash(x, y, z, size) {
    sprites.play(SMOKE, x, y, z, size, 0.42, { vx: 0.9, vy: 0.3, grow: 1.4, alpha: 0.75, tint: GORE, spin: 1, from: 0.05 });
  }

  function muzzle(slot, index = 0) {
    const f = floors[slot];
    if (!f.gun) {
      const shooters = f.crew.filter((one) => one.shoots);
      const one = shooters[index % shooters.length];
      if (!one) return v.set(0, slotAt(slot).y + 0.8, slotAt(slot).z);
      const r = models.RIFLE_AT(assets.figures.soldat);
      return one.crowd.pointAt(one.row, BONE.chest, [r.x, r.y, r.z + (one.long ? 0.62 : 0.52)], v).applyMatrix4(one.matrix);
    }
    const points = f.model.muzzles;
    const [mx, my, mz] = points[index % points.length];
    f.gun.updateWorldMatrix(true, false);
    return v.set(mx, my, mz).applyMatrix4(f.gun.matrixWorld);
  }

  function handle(event, run) {
    const x = event.x ?? 0;
    const z = event.y ?? 0;
    switch (event.type) {
      case 'fire': {
        const f = floors[event.slot];
        if (!f.model) break;
        f.kick = 1;
        f.barrel += 1;
        const from = muzzle(event.slot, f.barrel).clone();
        if (event.kind === 'flammen') {
          // Strahl aus wachsenden Flammenballen, die über die Straße rollen
          for (let i = 0; i < 7; i += 1) {
            const far = event.x * (0.55 + Math.random() * 0.5);
            const life = 0.55 + Math.random() * 0.3;
            sprites.play(BOOM, from.x, from.y, from.z, 0.42 + Math.random() * 0.3, life * 1.5, { vx: (far - from.x) / life * 1.1, vy: (0.35 - from.y) / life, vz: (z + (Math.random() - 0.5) * 1.3 - from.z) / life, grow: 3.4, power: 1.5, tint: 0.4, alpha: 0.85, delay: i * 0.02, spin: 2, from: 0.06, drag: 0.35 });
          }
          sprites.flame(event.x * 0.8, 0, z, 1.1, 1.2, event.slot);
          for (let i = 0; i < 4; i += 1) sparks.add(from.x, from.y, from.z, 5 + Math.random() * 4, -1.5 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.05, WARM, 3, 0.5, 6, 0.3);
          if (Math.random() < 0.25) stain(SCORCH, event.x * (0.6 + Math.random() * 0.4), z, 0.6, 8, 1);
          lightUp(1.8, 0.9, z, FIRE, 26);
          break;
        }
        const big = event.kind === 'moerser' || event.kind === 'rakete';
        const force = event.kind === 'scharf' ? 1.8 : big ? 2.4 : 1;
        muzzleFlash(from, (event.kind === 'mg' ? 0.75 : 0.55) * force * (view.tall ? 0.8 : 1), !big);
        if (big) for (let i = 0; i < 5; i += 1) puff(from.x - (event.kind === 'rakete' ? 1.1 : 0) + (Math.random() - 0.5) * 0.4, from.y, from.z, 0.42, 0.42, 0.6);
        else {
          tracers.push({ a: from, b: new Vector3(x, 0.45 + Math.random() * 0.4, z), age: 0, life: event.kind === 'scharf' ? 0.16 : 0.055, width: event.kind === 'scharf' ? 0.022 : 0.011, strength: event.kind === 'scharf' ? 2.4 : 1.7 });
          if (event.miss) { puff(x, 0.12, z, 0.26, 0.6, 0.6, 0.6, DUST); sparks.burst(x, 0.05, z, 3, 2.4, 0.035, WARM, 3, 0.25, 7); }
          else splash(x + 0.05, 0.6 + Math.random() * 0.3, z, 0.3 + Math.random() * 0.2);
        }
        lightUp(from.x + 0.3, from.y, from.z, WARM, 6 * force);
        break;
      }
      case 'death': fall(event); break;
      case 'blast':
        explode(x, 0, z, event.radius * (event.look === 'bombe' ? 1.25 : 1), { stones: event.look === 'bombe' ? 16 : 8 });
        if (event.look === 'bombe') { blastLater(0.09, x - 0.8, 0.4, z + 0.5, event.radius * 0.6, { stones: 4 }); blastLater(0.17, x + 0.9, 0.7, z - 0.4, event.radius * 0.7, { stones: 4 }); }
        break;
      case 'napalm':
        // Feuerwalze: rollt quer über die Straße
        for (let i = -3; i <= 3; i += 1) blastLater(0.05 + (i + 3) * 0.055, event.x + i * event.width * 0.33, 0.1, i % 2 ? 1.0 : -0.9, 1.25 + Math.random() * 0.3, { stones: 1, fireball: 1.35, dust: 0 });
        for (let i = 0; i < 9; i += 1) stain(SCORCH, event.x + (Math.random() - 0.5) * event.width * 2, (Math.random() - 0.5) * 4, 1.2, 22, 1);
        break;
      case 'special':
        if (event.id === 'heli') heliAt = { x: -9, y: 9.5, age: 0 };
        else jetAt = { x: -12, target: event.x };
        break;
      case 'heliShot': {
        const from = v.set(heli.position.x + 0.7, heli.position.y - 0.45, heli.position.z + 0.6).clone();
        tracers.push({ a: from, b: new Vector3(x, 0.4, z), age: 0, life: 0.06, width: 0.013, strength: 1.9 });
        sprites.play(FLASH, from.x, from.y, from.z, 0.8, 0.06, { power: 2.4, tint: WARM });
        sparks.burst(x, 0.15, z, 5, 3, 0.04, WARM, 3.5, 0.35, 7, 0.3);
        puff(x, 0.15, z, 0.35, 0.6, 0.7, 0.8, DUST);
        lightUp(from.x, from.y, from.z, WARM, 9);
        break;
      }
      case 'boss':
        view.shake = 1.4;
        break;
      case 'bite':
        sparks.burst(0.35, 0.5 + Math.random() * 0.6, z, event.big ? 14 : 3, 1.9, 0.045, WARM, 2.6, 0.3, 6);
        if (event.big) { view.shake = Math.max(view.shake, 0.7); puff(0.3, 0.6, z, 0.9, 0.7, 1.2, 0.6, DUST); }
        break;
      case 'splat': sparks.burst(0.2, 1, z, 9, 1.6, 0.13, ACID, 1.3, 0.5, 5); break;
      case 'build': {
        syncFloors(run);
        floors[event.slot].pop = 0;
        const at = slotAt(event.slot);
        sparks.burst(-1, at.y + 0.6, at.z + (view.tall ? 0 : 1.2), 34, 2.6, 0.05, WARM, 3, 0.7, 5, 0.3);
        break;
      }
      case 'sell':
        for (let i = 0; i < 6; i += 1) puff(-1.3 + Math.random(), slotAt(event.slot).y + 0.5, slotAt(event.slot).z + (view.tall ? 0 : 1), 0.8, 0.4, 1);
        break;
      case 'base':
        if (event.id === 'mauer' || event.id === 'draht') sparks.burst(event.id === 'mauer' ? 0.3 : 1.2, 0.6, 1, 34, 2.6, 0.05, WARM, 3, 0.7, 5, 0.3);
        else sparks.burst(-1.3, event.id === 'licht' ? lamps[0].y : 0.6, 1.3, 34, 2.6, 0.05, WARM, 3, 0.7, 5, 0.3);
        break;
      case 'lost':
        collapse = 0.001;
        break;
      case 'won':
        for (let i = 0; i < 5; i += 1) rockets.push(clock + i * 0.45);
        break;
      default:
    }
  }
  let collapse = 0; // Zeit seit dem Fall der Festung
  const rockets = []; // Feuerwerk nach dem Sieg

  // --- Gefallene ---
  function fall({ zombie, cause, from }) {
    const look = looks.get(zombie.id);
    looks.delete(zombie.id);
    if (bodies.length > 100) bodies.shift();
    const boss = zombie.type.boss;
    const b = { ...(look ?? lookOf(zombie)), clip: zombie.kind === 'kriecher' ? 'kriechen' : zombie.id % 5 < 3 ? 'rueckwaerts' : 'vorwaerts', x: zombie.x, y: 0, z: zombie.y, lean: 0, spin: 0, vx: 0.35 + Math.random() * 0.5, vy: 0, vz: 0, age: 0, heat: cause === 'fire' ? 0.95 : cause === 'blast' ? 0.5 : 0, boss, pace: boss ? 0.42 : 1 + Math.random() * 0.5, frozen: ZOMBIE_ROWS.kriechen.start + (zombie.moved * 1.7 % 1) * 23 };
    if (cause === 'blast' && from && !boss) {
      const dx = zombie.x - from.x;
      const dz = zombie.y - from.y;
      const d = Math.hypot(dx, dz) || 0.5;
      Object.assign(b, { clip: 'wirbeln', vx: (dx / d) * 3.4 + (Math.random() - 0.5), vy: 4 + Math.random() * 4.5, vz: (dz / d) * 1.8, spin: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 7) });
    }
    bodies.push(b);
    splash(zombie.x, TALL[zombie.kind] * 0.5, zombie.y, boss ? 3 : 0.75);
    if (Math.random() < 0.55 || boss) stain(OOZE, zombie.x + 0.25, zombie.y, boss ? 1.9 : 0.24 + Math.random() * 0.26, 14);
    if (boss) {
      view.shake = 1.8;
      explode(zombie.x, 0.6, zombie.y, 1.9, { stones: 16 });
      for (let i = 1; i < 6; i += 1) blastLater(i * 0.22, zombie.x + (Math.random() - 0.5) * 2, 0.3 + Math.random() * 1.6, zombie.y + (Math.random() - 0.5) * 1.5, 0.7 + Math.random() * 0.5, { stones: 4 });
    }
  }

  // --- Festung zeichnen ---
  function syncFloors(run) {
    run.slots.forEach((gun, slot) => {
      const f = floors[slot];
      const key2 = gun ? gun.kind + gun.level : '';
      if (key2 === f.key) return;
      f.key = key2;
      if (f.group) {
        fort.remove(f.group);
        f.room?.dispose();
      }
      Object.assign(f, { group: null, gun: null, model: null, crew: [] });
      f.empty.visible = !gun;
      if (!gun) return;
      const model = models.weaponModel(gun.kind, gun.level);
      const group = new Group();
      const at = slotAt(slot);
      group.position.set(at.x, at.y, at.z);
      f.scale = at.scale;
      group.scale.setScalar(at.scale);
      f.room = view.tall ? models.nest(gun.level) : models.room(gun.level);
      const mesh = (geometry, material = inside) => {
        const one = new Mesh(geometry, material);
        one.castShadow = true;
        one.receiveShadow = true;
        group.add(one);
        return one;
      };
      mesh(f.room);
      mesh(model.base);
      const arm = model.gun ? mesh(model.gun) : null;
      if (arm) {
        arm.position.set(...model.pivot);
        arm.rotation.order = 'YZX';
      }
      f.crew = model.crew.map((one) => ({ ...one, crowd: crowds[one.gear], matrix: new Matrix4(), row: SOLDIER_ROWS[one.clip].start }));
      fort.add(group);
      Object.assign(f, { group, gun: arm, model });
    });
    for (const [id, look] of Object.entries(baseLook)) {
      if (look.level === run.base[id]) continue;
      look.level = run.base[id];
      if (look.mesh) {
        fort.remove(look.mesh);
        look.mesh.geometry.dispose();
        look.mesh = null;
      }
      if (look.level || id === 'mauer') look.mesh = part(look.make(look.level));
      if (id === 'werkstatt' && look.mesh) {
        look.mesh.material = inside;
        look.mesh.scale.setScalar(view.tall ? 1 : 0.86);
        look.mesh.position.set(view.tall ? -0.9 : -0.1, 0.02, view.tall ? 2.3 : 0.25);
      }
    }
  }

  /** Eine Soldatin oder ein Soldat an ihrem Platz auf der Festung. */
  function drawMan(one, at, scale, row, yaw, back = 0) {
    one.row = row;
    one.matrix.compose(v3.set(at.x + (one.x - back) * scale, at.y + one.y * scale, at.z + one.z * scale), q.setFromAxisAngle(models.UP, Math.PI / 2 + yaw), v2.setScalar(scale)).premultiply(fort.matrixWorld);
    one.crowd.put(one.matrix, WHITE, row);
  }
  function drawCrew(f, slot, gun) {
    const at = slotAt(slot);
    const shooters = f.crew.filter((one) => one.shoots).length;
    f.crew.forEach((one, i) => {
      const { start, length } = SOLDIER_ROWS[one.clip];
      const aims = one.shoots || one.mans;
      const pitch = MathUtils.clamp(f.tilt + Math.sin(clock * 1.3 + i * 2 + slot) * 0.012, PITCH_LOW, PITCH_HIGH);
      const share = aims ? (pitch - PITCH_LOW) / (PITCH_HIGH - PITCH_LOW) : (clock * (one.clip === 'arbeiten' ? 0.45 : 0.16) + i * 0.37 + slot * 0.21) % 1;
      const kicked = one.shoots ? (f.barrel % shooters === i % shooters ? f.kick : 0) : one.mans ? f.kick * 0.4 : 0;
      drawMan(one, at, at.scale * 0.98, start + share * (length - 0.01), (aims ? f.yaw : 0) + one.turn, kicked * (gun.kind === 'scharf' ? 0.09 : 0.035));
    });
  }
  const crew = Array.from({ length: 2 }, () => ({ crowd: crowds['soldat-bau'], matrix: new Matrix4() }));

  function drawFort(run, dt, ui) {
    syncFloors(run);
    fort.updateMatrixWorld();
    if (!collapse) {
      const at = view.tall ? { x: -0.9, y: 0, z: 2.3 } : { x: -0.1, y: 0, z: 0.25 };
      models.workers(run.base.werkstatt).forEach((one, i) => drawMan(Object.assign(crew[i], one), at, view.tall ? 0.8 : 0.86, SOLDIER_ROWS.arbeiten.start + ((clock * 0.5 + i * 0.4) % 1) * 31.9, one.turn));
    }
    // Jede Waffe schwenkt auf ihr Ziel
    let nearest = null;
    let strongest = null;
    for (const z of run.zombies) {
      if (!nearest || z.x < nearest.x) nearest = z;
      if (!strongest || z.hp > strongest.hp) strongest = z;
    }
    run.slots.forEach((gun, slot) => {
      const f = floors[slot];
      const chosen = ui.slot === slot;
      f.plus.visible = !gun && !view.menu && run.phase !== 'lost';
      if (f.plus.visible) {
        f.plus.quaternion.copy(facing);
        f.plus.scale.setScalar(1 + Math.sin(clock * 3 + slot) * 0.08 + (chosen ? 0.35 : 0));
      }
      if (chosen) {
        const pulse = 1.1 + Math.sin(clock * 5) * 0.3;
        const [l, r, b, t] = [-TOWER_WIDTH - 0.1, 0.12, floorY(slot) - 0.02, floorY(slot) + FLOOR - 0.12];
        const corner = ([a, e], out) => (view.tall
          ? out.set(e === b ? 0.12 : -1.85, WALL_TOP + 0.06, slotAt(slot).z + (a === l ? -0.66 : 0.66))
          : out.set(a, e, 1.5));
        for (const [from, to] of [[[l, b], [r, b]], [[r, b], [r, t]], [[r, t], [l, t]], [[l, t], [l, b]]]) beams.line(corner(from, v), corner(to, v2), 0.035, MARK, pulse);
      }
      if (!gun || !f.model) return;
      f.kick = Math.max(0, f.kick - dt * 9);
      f.pop = Math.min(1, f.pop + dt * 2.6);
      const p = f.pop;
      f.group.scale.setScalar(f.scale * (p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2));
      let goal = -0.12;
      let turn = 0;
      const target = gun.kind === 'scharf' ? strongest : nearest;
      if (gun.kind === 'moerser') goal = 0;
      else if (target && run.phase === 'wave') {
        const reach = game.weaponStats(run, gun).range;
        const tx = gun.kind === 'flammen' ? Math.min(target.x, reach) : target.x;
        if (target.x < reach + 2) goal = Math.max(-1.15, Math.atan2(0.7 - slotAt(slot).y - f.model.pivot[1], tx - f.model.pivot[0]));
      }
      if (view.tall && target && run.phase === 'wave') turn = MathUtils.clamp(-Math.atan2(target.y - slotAt(slot).z, target.x + 0.8), -0.8, 0.8);
      f.tilt += (goal - f.tilt) * Math.min(1, dt * 7);
      f.yaw += (turn - f.yaw) * Math.min(1, dt * 7);
      drawCrew(f, slot, gun);
      if (!f.gun) return;
      f.gun.rotation.z = f.tilt;
      f.gun.rotation.y = f.yaw;
      const back = f.kick * (gun.kind === 'moerser' ? 0.12 : gun.kind === 'flammen' ? 0.01 : 0.05);
      f.gun.position.set(f.model.pivot[0] - Math.cos(f.tilt) * back, f.model.pivot[1] - Math.sin(f.tilt) * back, 0);
    });

    // Scheinwerfer: suchen die Straße ab, im Kampf den dichtesten Bereich
    const spots = shared.uSpots.value;
    const shining = 1 + run.base.licht;
    lamps.forEach((lamp, i) => {
      const on = i < Math.min(3, shining) && !collapse;
      lamp.head.visible = i < Math.min(3, shining);
      lamp.cone.visible = on;
      if (!on) { spots[i].w = 0; return; }
      const goal = nearest ? Math.min(9.5, nearest.x + 1.3 + i * 2.6) : 5.4 + i * 1.6 + Math.sin(clock * (0.35 + i * 0.13) + i * 2) * 3;
      lamp.aim += (goal - lamp.aim) * Math.min(1, dt * 1.4);
      const gz = Math.sin(clock * 0.5 + i * 2) * 0.6;
      const radius = 1.75 + run.base.licht * 0.18;
      v.set(lamp.aim - lamp.x, -lamp.y, gz - lamp.z);
      const length = v.length();
      v.divideScalar(length);
      lamp.head.quaternion.setFromUnitVectors(X, v);
      lamp.cone.quaternion.setFromUnitVectors(v2.set(0, -1, 0), v);
      lamp.cone.scale.set(radius, length, radius);
      lamp.cone.material.uniforms.uPower.value = act === 'nacht' ? 0.11 : 0.085;
      spots[i].set(lamp.aim, gz, radius * 1.4, 1.35);
    });

    const health = run.wall / game.wallMax(run);
    if (run.base.werkstatt && Math.random() < dt * 3 && !collapse) { sparks.burst(-1.6, 0.62, -0.5, 10, 1.6, 0.03, BLUE, 5, 0.35, 6, 0.3); sprites.play(FLASH, -1.6, 0.62, -0.4, 0.5, 0.08, { power: 2, tint: BLUE }); }
    if (health < 0.65 && Math.random() < dt * (1 - health) * 9) puff(...fortSpot(Math.random() * 0.6, Math.random() * 0.3), 1, 0.7, 2.4, 1.2, BLACK);
    if (health < 0.45) sprites.flame(0.1, 0.5, 1.3, 0.75, 1, 0.3);
    if (health < 0.25) {
      const [one, two] = view.tall ? [[-0.6, WALL_TOP + 0.6, WALL_HALF + 0.3], [0.2, 0.9, -2.2]] : [[-1.6, floorY(0) + 0.1, 1.5], [-0.3, floorY(1) + 0.1, 1.5]];
      sprites.flame(...one, 0.9, 1, 0.7);
      sprites.flame(...two, 0.7, 1, 0.5);
    }
    lampLight.intensity = collapse ? 0 : 8 + Math.sin(clock * 17) * 0.3;

    // Untergang: die Festung kippt und versinkt in Explosionen
    if (collapse) {
      collapse += dt;
      if (Math.random() < dt * 9 && collapse < 2.4) explode(...fortSpot(Math.random(), Math.random() * Math.max(0, 1 - collapse * 0.4)), 0.8 + Math.random() * 0.6);
      const t = Math.min(1, collapse / 2.6);
      fort.rotation.z = t ** 2 * (view.tall ? 0.1 : 0.32);
      fort.position.y = -(t ** 2) * (view.tall ? 2.2 : 8.6);
      if (collapse > 2.6 && Math.random() < dt * 12) puff(-1.2 + Math.random() * 2, 0.6, 1, 1.4, 0.5, 2.5, 1);
    } else if (fort.position.y) {
      fort.rotation.z = 0;
      fort.position.y = 0;
    }
  }

  // --- Horde zeichnen ---
  function lookOf(zombie) {
    const variants = BODIES[zombie.kind];
    const [figure, clip, , big = 1] = variants[zombie.id % variants.length];
    const r = ((zombie.id * 7919) % 101) / 101;
    const shade = 0.72 + (((zombie.id * 31) % 17) / 17) * 0.5;
    const warm = ((zombie.id * 13) % 7) / 7 - 0.5;
    return { figure, clip, yaw: -Math.PI / 2, size: ZOMBIE_SCALE * big * (zombie.type.boss ? 1 : 0.93 + r * 0.14), tint: new Color(shade * (1 + warm * 0.16), shade, shade * (1 - warm * 0.16)), bite: 0, burn: 0, offset: r };
  }
  const tinted = new Color();
  /** lean dreht den Körper um seine Mitte, für alles, was durch die Luft fliegt */
  function put(look, x, y, z, row, { lean = 0, other = 0, share = 0, hit = 0, heat = 0, dim = 1 } = {}) {
    const { size } = look;
    q.setFromAxisAngle(models.UP, look.yaw);
    if (lean) q.multiply(q2.setFromAxisAngle(X, -lean));
    m4.compose(v3.set(x, y, z), q, v2.setScalar(size));
    if (lean) {
      const half = 0.5 * size;
      v2.set(0, -half, 0).applyQuaternion(q);
      m4.setPosition(x + v2.x, y + half + v2.y, z + v2.z);
    }
    crowds[look.figure].put(m4, tinted.copy(look.tint).multiplyScalar(dim), row, other, share, hit, heat);
  }

  function drawHorde(run, alpha, dt) {
        for (const zombie of run.zombies) {
      const { type } = zombie;
      let look = looks.get(zombie.id);
      if (!look) {
        look = lookOf(zombie);
        looks.set(zombie.id, look);
      }
      const x = zombie.px + (zombie.x - zombie.px) * alpha;
      const z = zombie.py + (zombie.y - zombie.py) * alpha;
      const want = -Math.PI / 2 + MathUtils.clamp((zombie.y - zombie.py) * 8, -0.5, 0.5);
      look.yaw += (want - look.yaw) * Math.min(1, dt * 5);
      look.bite += ((zombie.attacking ? 1 : 0) - look.bite) * Math.min(1, dt * 7);
      look.burn += ((zombie.burnFor > 0 ? 1 : 0) - look.burn) * Math.min(1, dt * 5);
      const gait = ZOMBIE_ROWS[look.clip];
      const crawls = zombie.kind === 'kriecher';
      const step = (zombie.moved / (STEP_LENGTH[look.clip] * look.size) + look.offset + (crawls ? look.bite * clock : 0)) % 1;
      const bite = ZOMBIE_ROWS.beissen;
      put(look, x, 0, z, gait.start + step * (gait.length - 0.01), {
        other: bite.start + ((clock * (type.boss ? 0.6 : 1.25) + look.offset) % 1) * bite.length, share: crawls ? 0 : look.bite,
        hit: zombie.hit > 0 ? (type.boss ? 0.1 : 0.22) : 0, heat: look.burn * 0.62, lean: zombie.hit > 0 && !type.boss ? 0.07 : 0,
      });
      marks.add(SHADE, x + (crawls ? 0.2 : 0), z, 0.3 * look.size, quality.shadows ? 0.55 : 1, 0, 0, crawls ? 2 : 1.2);
      if (look.burn > 0.3 && zombie.id % 2 === 0) sprites.flame(x, 0.15, z + 0.1, type.boss ? 2 : 0.95, 1.1, zombie.id % 7);
      const tough = type.boss || type.value > 2;
      if (tough && (zombie.hp < zombie.max || type.boss)) {
        const ratio = Math.max(0, zombie.hp / zombie.max);
        bars.add(x, TALL[zombie.kind] * look.size + 0.2, z, type.boss ? 1.7 : 0.6, type.boss ? 0.16 : 0.085, ratio, facing, c.setRGB(0.95, 0.06 + ratio * 0.2, 0.08));
      }
      if (zombie.kind === 'speier' && Math.random() < dt * 4) sparks.add(x - 0.2, 0.95, z + 0.1, -0.3, 0.1, 0, 0.05, ACID, 1.1, 0.5, 5);
    }
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i];
      b.age += dt;
      const stay = b.boss ? 7 : 5.5 * quality.rich + 1;
      if (b.age > stay) { bodies.splice(i, 1); continue; }
      const flying = b.y > 0.001 || b.vy > 0;
      let row;
      if (flying) {
        b.vy -= 11 * dt;
        b.y += b.vy * dt;
        b.lean += b.spin * dt;
        const wild = ZOMBIE_ROWS.wirbeln;
        row = wild.start + ((b.age * 1.6) % 1) * (wild.length - 0.01);
        if (Math.random() < dt * 14 * quality.rich && b.heat > 0.3) puff(b.x, b.y + 0.4, b.z, 0.25, 0.5, 0.7, 0.2, BLACK);
        if (b.y <= 0) {
          Object.assign(b, { y: 0, vy: 0, lean: 0, clip: Math.sin(b.lean) > 0 ? 'rueckwaerts' : 'vorwaerts', since: b.age - 0.86, pace: 1, vx: b.vx * 0.25, vz: 0 });
          puff(b.x, 0.1, b.z, 0.5, 0.6, 0.8, 0.3, DUST);
        }
      }
      const fallen = b.since ?? 0;
      const t = Math.min(1, (b.age - fallen) * b.pace * 1.05);
      if (!flying) {
        const clip = ZOMBIE_ROWS[b.clip];
        row = b.clip === 'kriechen' ? b.frozen : clip.start + t * (clip.length - 0.01);
      }
      if (flying || t < 0.8) { b.x = Math.max(0.3, b.x + b.vx * dt); b.z += b.vz * dt; }
      const sink = Math.max(0, b.age - stay + 1.3) * 0.3;
      put(b, b.x, b.y - sink, b.z, row, { lean: flying ? b.lean : 0, heat: b.heat, dim: b.heat ? 0.7 : 0.85 });
      if (b.heat > 0.8 && b.age < 2.5 && i % 2 === 0) sprites.flame(b.x + 0.2, 0, b.z, 0.7 * (1 - b.age / 2.6), 1, i);
      if (!flying) marks.add(SHADE, b.x + 0.2, b.z, 0.34 * b.size, 0.6 * Math.min(1, (stay - b.age)), 0, 0, 1 + t);
    }
  }

  function drawShells(run, alpha, dt) {
    let orbCount = 0;
    let bombCount = 0;
    for (const shell of run.shells) {
      const t = (shell.age + alpha * game.STEP) / shell.flight;
      if (t < 0) continue;
      const u = Math.min(1, t);
      if (shell.kind === 'speichel') {
        v.set(shell.x * (1 - u), 0.8 + Math.sin(u * Math.PI) * 1.1 + u * 0.2, shell.y);
        if (orbCount < 40) {
          orbs.setMatrixAt(orbCount, m4.compose(v, q.identity(), v2.setScalar(0.1)));
          orbs.setColorAt(orbCount, ACID);
          orbCount += 1;
        }
        if (Math.random() < dt * 30) sparks.add(v.x, v.y, v.z, 0.5, 0, 0, 0.09, ACID, 1.2, 0.35, 4);
      } else if (shell.kind === 'bombe' || shell.kind === 'napalm') {
        v.set(shell.tx - (1 - u) * 5, 10.5 * (1 - u * u), shell.ty);
        if (bombCount < 12) {
          bombs.setMatrixAt(bombCount, m4.compose(v, q.setFromAxisAngle(Z, -0.3 - u * 0.9), v2.setScalar(shell.kind === 'napalm' ? 2 : 1.4)));
          bombCount += 1;
        }
        if (Math.random() < dt * 40) puff(v.x, v.y, v.z, 0.22, 0.4, 0.6, 0.1);
      } else {
        const from = floors[shell.slot]?.model ? muzzle(shell.slot) : v.set(0, 3, 0);
        const { x: fx, y: fy, z: fz } = from;
        const lift = shell.kind === 'moerser' ? 5 + shell.slot * 0.1 : 0.5;
        const place = (s, out) => out.set(fx + (shell.tx - fx) * s, fy * (1 - s) + Math.sin(s * Math.PI) * lift, fz + (shell.ty - fz) * s);
        place(u, v);
        if (orbCount < 40) {
          orbs.setMatrixAt(orbCount, m4.compose(v, q.identity(), v2.setScalar(0.055)));
          orbs.setColorAt(orbCount, shell.kind === 'rakete' ? WARM : c.setRGB(0.7, 0.3, 0.1));
          orbCount += 1;
        }
        if (shell.kind === 'rakete') {
          sprites.play(FLASH, v.x, v.y, v.z, 0.7, 0.06, { power: 1.6, tint: FIRE });
          sparks.add(v.x, v.y, v.z, -2, (Math.random() - 0.5), (Math.random() - 0.5), 0.05, WARM, 3, 0.3, 3);
          if (Math.random() < dt * 60) puff(v.x, v.y, v.z, 0.32, 0.7, 1.2, 0.15);
        } else if (Math.random() < dt * 40) sparks.add(v.x, v.y, v.z, 0, 0, 0, 0.12, TRACER, 1, 0.3);
      }
    }
    for (const [mesh, count] of [[orbs, orbCount], [bombs, bombCount]]) {
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    orbs.instanceColor.needsUpdate = true;
  }

  function drawEffects(run, dt) {
    for (let i = later.length - 1; i >= 0; i -= 1) if (clock >= later[i].at) explode(...later.splice(i, 1)[0].args);
    fires.forEach((fire, i) => {
      if (fire.off) return;
      const [x, y, z, size] = fire;
      sprites.flame(x, y, z, size, 1, i * 0.37);
      if (size > 1.1) sprites.flame(x + size * 0.28, y - 0.05, z + 0.12, size * 0.7, 1, i * 0.37 + 1.3);
      if (Math.random() < dt * (size > 1.1 ? 1.5 : 0.8) * quality.rich) puff(x, y + size, z, size * 0.75, 0.5, 3.4, 1.1, BLACK);
      if (Math.random() < dt * 3 * quality.rich) sparks.add(x, y + size * 0.4, z, (Math.random() - 0.3) * 0.7, 1.2 + Math.random(), 0, 0.03, FIRE, 3, 1.4, -0.4);
    });
    let hottest = 0;
    for (const f of run.fires) {
      const power = Math.min(1, f.left);
      const n = Math.round(21 * (0.55 + 0.45 * quality.rich));
      for (let i = 0; i < n; i += 1) {
        const fx = f.x + ((i + 0.5) / n - 0.5) * f.width * 2.1;
        sprites.flame(fx, -0.08, -2.1 + ((i * 1.7) % 4.2), (1.75 + (i % 4) * 0.5) * power, 0.8, i * 0.77);
      }
      decals.add(GLOW, f.x, 0.03, 0, f.width * 2, FIRE, 0.9 * power);
      if (power > 0.6 && Math.random() < dt * 11 * quality.rich) sprites.play(BOOM, f.x + (Math.random() - 0.5) * f.width * 1.9, 0.5, (Math.random() - 0.5) * 3.4, 1.5 + Math.random() * 0.9, 0.85, { vy: 1.7, grow: 0.5, power: 1.25, tint: 0.3, alpha: 0.9, spin: Math.random() - 0.5 });
      if (Math.random() < dt * 7 * quality.rich) puff(f.x + (Math.random() - 0.5) * f.width * 2, 1.7, (Math.random() - 0.5) * 3, 1.5, 0.8, 2.8, 1.7, BLACK);
      for (let i = 0; i < 2; i += 1) if (Math.random() < dt * 25 * quality.rich) sparks.add(f.x + (Math.random() - 0.5) * f.width * 2, 0.6 + Math.random(), (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.2, 1.8 + Math.random() * 1.8, 0, 0.04, FIRE, 4, 1.5, -0.5);
      if (power > hottest) { hottest = power; shared.uFire.value.set(f.x, 0, f.width * 2.4 + 2.5, power * (1.7 + Math.sin(clock * 19) * 0.2 + Math.sin(clock * 31) * 0.15)); }
    }
    if (!hottest) shared.uFire.value.w *= Math.max(0, 1 - dt * 5);
    for (let i = stains.length - 1; i >= 0; i -= 1) {
      const s = stains[i];
      s.age += dt;
      if (s.age > s.life) { stains.splice(i, 1); continue; }
      marks.add(s.kind, s.x, s.z, s.radius * Math.min(1, 0.55 + s.age * (s.kind === OOZE ? 0.4 : 9)), Math.min(1, (s.life - s.age) * 0.4), s.seed, s.ember * Math.max(0, 1 - s.age / 5), s.wide);
    }
    for (let i = tracers.length - 1; i >= 0; i -= 1) {
      const t = tracers[i];
      t.age += dt;
      if (t.age > t.life + 0.02) { tracers.splice(i, 1); continue; }
      const u = Math.min(1, t.age / t.life);
      // Kurzes leuchtendes Stück, das zum Ziel eilt
      v.lerpVectors(t.a, t.b, Math.max(0, u - 0.45));
      v2.lerpVectors(t.a, t.b, Math.min(1, u + 0.35));
      beams.line(v, v2, t.width, TRACER, t.strength);
    }
    for (let i = waves.length - 1; i >= 0; i -= 1) {
      const w = waves[i];
      w.age += dt;
      const t = w.age / w.life;
      if (t >= 1) waves.splice(i, 1);
      else {
        decals.add(GLOW, w.x, 0.04, w.z, w.radius * 1.5, w.tint, 2 * (1 - t) ** 2);
      }
    }
    chunks.forEach((s, i) => {
      s.age += dt;
      s.vy -= 12 * dt;
      s.y += s.vy * dt;
      if (s.y < 0.03) { s.y = 0.03; s.vy *= -0.3; s.vx *= 0.6; s.vz *= 0.6; s.spin *= 0.5; }
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const size = s.size * Math.min(1, (2.2 - s.age) * 2);
      debris.setMatrixAt(i, m4.compose(v.set(s.x, s.y, s.z), q.setFromAxisAngle(v3.set(0.6, 0.5, 0.6), s.age * s.spin), v2.setScalar(Math.max(0.001, size))));
      debris.setColorAt(i, s.hot ? c.setRGB(1 + Math.max(0, 2 - s.age * 2.5), 0.8, 0.6) : c.setScalar(0.8));
      if (s.hot && s.age < 0.9 && s.y > 0.05) { sparks.add(s.x, s.y, s.z, 0, 0.2, 0, 0.1, FIRE, 2.2, 0.16); if (Math.random() < dt * 26 * quality.rich) puff(s.x, s.y, s.z, 0.13, 0.75, 0.7, 0.2, BLACK); }
    });
    debris.count = chunks.length;
    debris.visible = chunks.length > 0;
    debris.instanceMatrix.needsUpdate = true;
    debris.instanceColor.needsUpdate = true;
    for (let i = chunks.length - 1; i >= 0; i -= 1) if (chunks[i].age > 2.2) chunks.splice(i, 1);

    shellsOut.forEach((s, i) => {
      s.age += dt;
      s.vy -= 9 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < s.floor && s.x > -2.6 && s.age < 0.7) { s.y = s.floor; s.vy *= -0.35; s.vx *= 0.6; s.vz *= 0.6; s.spin *= 0.6; }
      brass.setMatrixAt(i, m4.compose(v.set(s.x, s.y, s.z), q.setFromAxisAngle(v3.set(0.7, 0.2, 0.68), s.age * s.spin), v2.setScalar(0.021)));
      brass.setColorAt(i, BRASS);
    });
    brass.count = shellsOut.length;
    brass.visible = shellsOut.length > 0;
    brass.instanceMatrix.needsUpdate = true;
    brass.instanceColor.needsUpdate = true;
    for (let i = shellsOut.length - 1; i >= 0; i -= 1) if (shellsOut[i].age > 1.5) shellsOut.splice(i, 1);

    if (heliAt) {
      heliAt.age += dt;
      const fighting = run.heli !== null;
      const goal = fighting ? 3.6 + Math.sin(clock * 0.5) * 1.6 : 22;
      heliAt.x += MathUtils.clamp(goal - heliAt.x, -1, 1) * dt * (fighting && heliAt.x > 0 ? 2.5 : 10);
      heli.visible = true;
      // Hochkant kommt er von links herein und bleibt am Straßenrand
      if (view.tall) heli.position.set(2.6, 3.6 + Math.sin(clock * 1.7) * 0.15, fighting || heliAt.x < 5 ? Math.min(-1.9, heliAt.x - 5.5) : -1.9 - (heliAt.x - 5) * 0.6);
      else heli.position.set(heliAt.x, Math.min(heliAt.y, base.y * 1.5) + Math.sin(clock * 1.7) * 0.15, -1.2);
      heli.rotation.z = MathUtils.clamp((heliAt.x - goal) * 0.06, -0.24, 0.1) - (fighting ? 0.1 : 0);
      heli.children[1].rotation.y = clock * 27;
      if (Math.random() < dt * 10 * quality.rich) { const a = Math.random() * 6.3; sprites.play(SMOKE, heli.position.x + Math.cos(a) * 0.8, 0.15, heli.position.z + 1 + Math.sin(a) * 0.6, 0.7, 1.2, { vx: Math.cos(a) * 2.6, vz: Math.sin(a) * 1.4, vy: 0.2, grow: 1.6, alpha: 0.35, tint: DUST, from: 0.15 }); }
      if (heliAt.x > 20) { heliAt = null; heli.visible = false; }
    }
    if (jetAt) {
      jetAt.x += dt * 24;
      jet.visible = true;
      const high = view.tall ? 5.2 : GROUND_FLOOR + FLOOR * FLOORS + 0.7;
      const deep = view.tall ? -0.5 : -3.2;
      jet.position.set(jetAt.x, high, deep);
      jet.rotation.x = 0.16;
      for (const [dx, dz] of [[0, 0], [-2.2, -1.9], [-2.2, 1.9]]) { sprites.play(FLASH, jetAt.x + dx - 1.75, high, dz + deep, 0.9, 0.05, { power: 2, tint: FIRE }); if (Math.random() < 0.6) puff(jetAt.x + dx - 1.9, high, dz + deep, 0.35, 0.4, 0.9, 0); }
      view.shake = Math.max(view.shake, 0.55);
      if (jetAt.x > 30) { jetAt = null; jet.visible = false; }
    }
    for (let i = rockets.length - 1; i >= 0; i -= 1) {
      if (clock < rockets[i]) continue;
      rockets.splice(i, 1);
      const [fx, fy] = [1 + Math.random() * 8, (view.tall ? 4 : 6.5) + Math.random() * 3];
      sparks.burst(fx, fy, -2, 110, 5.5, 0.09, [WARM, RED, ACID, BLUE][i % 4], 4.5, 1.6, 2.2);
      sprites.play(FLASH, fx, fy, -2, 5, 0.2, { power: 1.6, tint: WARM });
    }
    mineMesh.count = Math.min(24, run.mines.length);
    mineMesh.visible = mineMesh.count > 0;
    run.mines.slice(0, 24).forEach((mine, i) => mineMesh.setMatrixAt(i, m4.makeTranslation(mine.x, 0, mine.y)));
    mineMesh.instanceMatrix.needsUpdate = true;
  }

  // --- Bild ---
  let shown = null;
  function render(run, dt, alpha = 1, ui = {}) {
    clock += dt;
    shared.uTime.value = clock;
    if (run !== shown) {
      // Anderer Einsatz: alles Alte weg
      shown = run;
      collapse = 0;
      bodies.length = 0;
      looks.clear();
      for (const pool of [stains, later, chunks, shellsOut, tracers, waves, sprites.list, sparks.list]) pool.length = 0;
      act = ACTS[game.actOf(run)].id;
      light(null);
    }
    act = ACTS[game.actOf(run)].id;
    nextStorm -= dt;
    storm = Math.max(0, storm - dt * 3.2);
    if (act === 'nacht' && nextStorm < 0 && !calm) {
      storm = 0.9;
      nextStorm = Math.random() < 0.3 ? 0.18 : 4 + Math.random() * 7;
    }
    light(dt);
    for (const batch of [decals, beams, marks, sprites, bars, ...Object.values(crowds)]) batch.begin();
    flash.intensity = Math.max(0, flash.intensity * (1 - Math.min(1, dt * 9)));
    punch = Math.max(0, punch - dt * 3);
    moveCamera(dt);
    facing.copy(camera.quaternion);
    syncFloors(run);
    for (const event of run.events) handle(event, run);
    run.events.length = 0;
    drawFort(run, dt, ui);
    drawHorde(run, alpha, dt);
    drawShells(run, alpha, dt);
    drawEffects(run, dt);
    if (ui.aim) {
      // Zielen für einen Spezialangriff: Vorschlag, bis der Spieler tippt
      const width = ui.aim === 'napalm' ? 1.9 : 2.6;
      const ax = 5 + Math.sin(clock * 1.2) * 2.6;
      decals.add(WAVE, ax, 0.06, 0, width, MARK, 0.9);
      decals.add(GLOW, ax, 0.05, 0, width * 1.3, MARK, 0.7);
      beams.line(v.set(ax, 0, 0), v2.set(ax, 3.4 + Math.sin(clock * 6) * 0.2, 0), 0.035, MARK, 1.4);
    }
    sparks.update(dt);
    for (const batch of [decals, beams, marks, bars, ...Object.values(crowds)]) batch.end();
    sprites.end(dt, camera);
    if (grade) {
      const u = grade.uniforms;
      u.uTime.value = clock;
      u.uExposure.value = mood.exposure * (1 + punch * 0.18);
      u.uPunch.value = calm ? 0 : punch;
      u.uShadow.value.copy(mood.shadow);
      u.uGain.value.copy(mood.gain);
      const bends = waves.filter((w) => w.bend).slice(-4);
      u.uWaves.value.forEach((slot, i) => {
        const w = bends[i];
        if (!w || calm) { slot.w = 0; return; }
        const t = w.age / w.life;
        v.set(w.x, w.y, w.z);
        const reach = v2.copy(v).applyMatrix4(camera.matrixWorldInverse).z;
        v.project(camera);
        slot.set((v.x + 1) / 2, (v.y + 1) / 2, ((1 - (1 - t) ** 2) * w.radius * 1.9 * camera.projectionMatrix.elements[5]) / Math.max(1, -reach) / 2, w.bend * (1 - t) ** 1.5);
      });
    }

    renderer.info.reset();
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  }

  // --- Vorschaubilder für die Bedienung ---
  function thumbnails(size = 144) {
    const stage = new Scene();
    const lit = new DirectionalLight('#fff0dc', 3.2);
    lit.position.set(2, 4, 4);
    stage.add(lit, new HemisphereLight('#b8c4d8', '#5a4a40', 2.2));
    stage.environment = surroundings[0];
    stage.environmentIntensity = 1.6;
    const lens = new PerspectiveCamera(20, 1, 0.1, 40);
    const shot = new WebGLRenderTarget(size, size, { samples: 4, type: HalfFloatType });
    const pixels = new Uint16Array(size * size * 4);
    const sheet = document.createElement('canvas');
    sheet.width = size;
    sheet.height = size;
    const pen = sheet.getContext('2d');
    const half = (h) => {
      const e = (h & 0x7c00) >> 10;
      const f = h & 0x03ff;
      if (h & 0x8000) return 0;
      return e === 0 ? 2 ** -14 * (f / 1024) : e === 31 ? 1 : 2 ** (e - 15) * (1 + f / 1024);
    };
    const tone = (x) => Math.round(255 * Math.min(1, (x / (1 + x * 0.35)) * 1.15) ** (1 / 2.2));
    const take = (group, x, y, high, turn = 0) => {
      stage.add(group);
      const distance = high / (2 * Math.tan(MathUtils.degToRad(10)));
      lens.position.set(x + Math.sin(turn) * distance, y + distance * 0.16, Math.cos(turn) * distance);
      lens.lookAt(x, y, 0);
      renderer.setRenderTarget(shot);
      renderer.setClearAlpha(0);
      renderer.clear();
      renderer.render(stage, lens);
      renderer.readRenderTargetPixels(shot, 0, 0, size, size, pixels);
      renderer.setRenderTarget(null);
      stage.remove(group);
      const image = pen.createImageData(size, size);
      for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
          const a = ((size - 1 - row) * size + col) * 4;
          const b = (row * size + col) * 4;
          for (let k = 0; k < 3; k += 1) image.data[b + k] = tone(half(pixels[a + k]));
          image.data[b + 3] = Math.min(255, half(pixels[a + 3]) * 255);
        }
      }
      pen.putImageData(image, 0, 0);
      return sheet.toDataURL();
    };
    const group = (...meshes) => new Group().add(...meshes);
    const mesh = (geometry, x = 0, y = 0, z = 0) => { const one = new Mesh(geometry, solid); one.position.set(x, y, z); return one; };
    const spotsBefore = shared.uSpots.value.map((s) => s.w);
    for (const s of shared.uSpots.value) s.w = 0;
    const farBefore = shared.uFar.value.clone();
    shared.uFar.value.set(0, 0, 900, 999);
    const wetBefore = shared.uWet.value;
    shared.uWet.value = 0;
    /** Eine Figur allein auf der Bühne. */
    const pose = (figure, gear, row, x = 0, z = 0, yaw = 0, size = 1, y = 0) => { const one = new Crowd(assets.figures[figure], 1, { gear }); one.begin(); one.put(m4.compose(v.set(x, y, z), q.setFromAxisAngle(models.UP, yaw), v2.setScalar(size)), WHITE, row); one.end(); for (const g of one.meshes) g.receiveShadow = false; return one.meshes; };
    const men = (list) => list.flatMap((one) => { const { start, length } = SOLDIER_ROWS[one.clip]; return pose('soldat', one.gear, start + (one.shoots || one.mans ? 0.7 : 0.2) * length, one.x, one.z, Math.PI / 2 + one.turn, 1, one.y); });
    const result = {};
    for (const { id } of WEAPONS) {
      const model = models.weaponModel(id, 1);
      const scharf = id === 'scharf';
      result[id] = take(group(mesh(model.base), ...(model.gun ? [mesh(model.gun, ...model.pivot)] : []), ...men(model.crew)), scharf ? -0.35 : -0.55, id === 'moerser' ? 0.6 : 0.62, scharf ? 1.55 : 1.5, 0.35);
    }
    for (const { id, boss } of ZOMBIES) {
      const [figure, clip, gear, big = 1] = BODIES[id][0];
      const low = id === 'kriecher';
      result[id] = take(group(...pose(figure, gear, ZOMBIE_ROWS[clip].start + 6, 0, 0, low ? -0.9 : -0.35, big)), 0, low ? 0.2 : TALL[id] * 0.44, low ? 1.3 : TALL[id] * (boss ? 1.05 : 1));
    }
    result.mauer = take(group(mesh(models.armor(4))), 0.15, 0.7, 1.9, 1.1);
    result.draht = take(group(mesh(models.wire(2))), 1, 0.3, 1.7, 0.9);
    result.minen = take(group(mesh(models.mine(), -0.12), mesh(models.mine(), 0.14, 0, 0.12)), 0, 0.05, 0.42, 0.3);
    result.werkstatt = take(group(mesh(models.workshop(3)), ...men(models.workers(3))), -1.35, 0.6, 1.75, 0.2);
    const head = mesh(models.lamp());
    head.rotation.z = -0.4;
    result.licht = take(group(head), 0, 0, 0.55, 0.9);
    const falling = mesh(models.bomb());
    falling.rotation.z = -0.9;
    result.luftschlag = take(group(falling), 0, 0, 0.75);
    const flame = mesh(models.barrel());
    result.napalm = take(group(flame), 0, 0.3, 0.8);
    result.heli = take(group(mesh(models.heli()), mesh(models.rotor(), 0.15, 0.56)), -0.3, 0.05, 2.7, 0.4);
    result.festung = take(group(mesh(models.tower(2)), mesh(models.room(1), 0, floorY(0)), mesh(models.room(2), 0, floorY(1)), mesh(models.armor(3))), -1.15, 2.4, 5.6, 0.45);
    shared.uSpots.value.forEach((s, i) => { s.w = spotsBefore[i]; });
    shared.uFar.value.copy(farBefore);
    shared.uWet.value = wetBefore;
    shot.dispose();
    renderer.setClearAlpha(1);
    return result;
  }

  return {
    render,
    resize,
    setQuality,
    thumbnails,
    /** Danach muss resize folgen, es richtet die Kamera neu ein. */
    setMenu(menu) { view.menu = menu; },
    /** Etage unter einem Bildschirmpunkt oder null. */
    pickFloor(px, py) {
      const ray = rayAt(px, py);
      if (view.tall) {
        const far = (WALL_TOP + 0.4 - ray.origin.y) / ray.direction.y;
        const along = ray.origin.x + ray.direction.x * far;
        const nest = Math.round((ray.origin.z + ray.direction.z * far) / NEST_GAP + (FLOORS - 1) / 2);
        return along > -2.6 && along < 0.5 && nest >= 0 && nest < FLOORS ? nest : null;
      }
      const t = (1.35 - ray.origin.z) / ray.direction.z;
      const x = ray.origin.x + ray.direction.x * t;
      const y = ray.origin.y + ray.direction.y * t;
      if (x < -TOWER_WIDTH - 0.5 || x > 0.5) return null;
      const slot = Math.floor((y - GROUND_FLOOR) / FLOOR);
      return slot >= 0 && slot < FLOORS ? slot : null;
    },
    /** Stelle auf der Straße unter einem Bildschirmpunkt. */
    pickRoad(px, py) {
      const ray = rayAt(px, py);
      const t = view.tall ? -ray.origin.y / ray.direction.y : -ray.origin.z / ray.direction.z;
      return MathUtils.clamp(ray.origin.x + ray.direction.x * t, 0, SPAWN_X);
    },
    screenOf(slot) {
      const { y, z } = slotAt(slot);
      if (view.tall) v.set(-0.8, y + 0.4, z).project(camera);
      else v.set(-TOWER_WIDTH / 2, y + FLOOR / 2, 1.35).project(camera);
      return { x: ((v.x + 1) / 2) * view.width, y: ((1 - v.y) / 2) * view.height };
    },
    get info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  };
}

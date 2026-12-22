// Zeigt den Spielstand in 3D. Liest nur aus dem Spiel, verändert es nie.
// Welt: x = Abstand zur Festung, y = Höhe, z = quer zur Straße. Im Querformat steht die Festung als Turm
// da und die Kamera schaut von der Seite; hochkant ist sie eine Bastion und die Horde kommt von oben.
import {
  ACESFilmicToneMapping, Color, DirectionalLight, EffectComposer, Group, HalfFloatType, HemisphereLight, InstancedBufferAttribute, InstancedMesh,
  DynamicDrawUsage, MathUtils, Matrix4, Mesh, OutputPass, PCFShadowMap, PerspectiveCamera, PointLight, Quaternion, Raycaster, RenderPass, Scene,
  UnrealBloomPass, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from '../../licht/vendor/three.js';
import { ACTS, FLOORS, HALF_DEPTH, MAX_ALIVE, SPAWN_X, WEAPONS, ZOMBIES } from './data.js';
import * as game from './game.js';
import * as models from './models.js';
import { Bars, Beams, createCone, createSky, createWeather, Decals, Flames, GLOW, Particles, WAVE } from './effects.js';

const { FLOOR, GROUND_FLOOR, NEST_GAP, NEST_SCALE, TOWER_WIDTH, WALL_HALF, WALL_TOP, shared } = models;
const color = (value) => new Color(value);
const WHITE = color('#ffffff');
const FIRE = color('#ff6a1e');
const WARM = color('#ffc26a');
const TRACER = color('#ffd98a');
const ACID = color('#b4ff3a');
const OOZE = color('#7f9f3a');
const RED = color('#ff3b2a');
const MARK = color('#ff8a2a');
const BLUE = color('#9fc4ff');
const floorY = (slot) => GROUND_FLOOR + slot * FLOOR;

const LOOKS = {
  abend: { top: '#241a38', middle: '#7a3a3f', low: '#e8803a', disc: '#ffb25a', cloud: '#5a2f3c', stars: 0.15, mist: '#7a4238', rim: '#ff9a5a', key: '#ffb98a', keyPower: 2.3, sky: '#8a6a8a', ground: '#3a2a2a', ambient: 1.35, weather: 0, drops: '#ffcf9a', wet: 0 },
  nacht: { top: '#04070f', middle: '#0f1a30', low: '#2a3e5c', disc: '#cfdcff', cloud: '#141d30', stars: 0.4, mist: '#1c2a42', rim: '#8fb0ff', key: '#a9c0ff', keyPower: 1.7, sky: '#5670a8', ground: '#1a2030', ambient: 1.25, weather: 1, drops: '#9fb8e0', wet: 1 },
  blut: { top: '#0d0408', middle: '#3a0c14', low: '#8a2418', disc: '#ff4a2a', cloud: '#2a0a10', stars: 0.3, mist: '#4a1616', rim: '#ff6a4a', key: '#ff9a80', keyPower: 1.9, sky: '#8a4a58', ground: '#2a1014', ambient: 1.3, weather: 2, drops: '#ff8a3a', wet: 0.3 },
};

export const QUALITY = {
  schoen: { ratio: 2, bloom: true, shadows: 2048, samples: 4 },
  mittel: { ratio: 1.5, bloom: true, shadows: 1024, samples: 2 },
  sparsam: { ratio: 1.25, bloom: false, shadows: 0, samples: 0 },
};
const ZOMBIE_SCALE = 1.12;
const TALL = { schlurfer: 1.25, laeufer: 1.2, kriecher: 0.6, speier: 1.3, panzer: 1.35, brocken: 1.75, boss: 3 };

export function createScene(canvas, { calm = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 1, 260);

  // --- Licht ---
  const key = new DirectionalLight('#ffffff', 2);
  key.position.set(13, 13, 9);
  key.target.position.set(4, 1, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -7, near: 1, far: 40 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.035;
  const ambient = new HemisphereLight('#ffffff', '#222222', 1.3);
  const flash = new PointLight('#ffb060', 0, 9, 1.4);
  const lampLight = new PointLight('#ffc070', 9, 6, 1.5);
  lampLight.position.set(-1.3, GROUND_FLOOR + FLOOR * 1.6, 1.4);
  scene.add(key, key.target, ambient, flash, lampLight);

  const solid = models.paintedMaterial();
  const inside = models.paintedMaterial({ rim: 0.12, warm: 0.45 });
  const zombieMaterial = models.paintedMaterial({ limbs: true, rim: 0.85, warm: 0.16 });
  const groundMaterial = models.paintedMaterial({ ground: true, flatShading: false });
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
  const sky = createSky();
  const weather = createWeather();
  const decals = new Decals();
  const beams = new Beams();
  const flames = new Flames();
  const bars = new Bars();
  const sparks = new Particles(1300);
  const smoke = new Particles(320, true);
  scene.add(sky, weather, decals.mesh, beams.mesh, flames.mesh, bars.mesh, sparks.points, smoke.points);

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
  {
    let x = -9;
    for (let i = 0; x < 26; i += 1) {
      const width = 3 + random() * 2.6;
      add(models.ruin(width, 3 + Math.floor(random() * 4), random, { color: ['#4f4a4a', '#5a4a40', '#454a52', '#554f46'][i % 4] }), x + width / 2, 0, -5.4 - random() * 1.2);
      x += width + 0.3 + random() * 1.3;
    }
    x = -16;
    for (let i = 0; x < 34; i += 1) {
      const width = 4 + random() * 4;
      add(models.ruin(width, 6 + Math.floor(random() * 5), random, { color: '#43424a', lit: 0.08, detail: false }), x + width / 2, 0, -13 - random() * 3, { shadow: false });
      x += width + 0.6 + random() * 2;
    }
    for (let i = 0; i < 26; i += 1) add(models.block(3 + random() * 5, 9 + random() ** 2 * 19, random), -26 + i * 3 + random() * 2, 0, -30 - random() * 24, { shadow: false });
  }
  // Gegenüberliegende Straßenseite und Straßenende, nur hochkant zu sehen
  const opposite = [];
  {
    let x = -2;
    for (let i = 0; x < 30; i += 1) {
      const width = 3 + random() * 2.6;
      opposite.push(add(models.ruin(width, 3 + Math.floor(random() * 4), random, { color: ['#54504a', '#4a4c55', '#5a4a40'][i % 3] }), x + width / 2, 0, 5.7 + random() * 1.2, { turn: Math.PI }));
      x += width + 0.3 + random() * 1.3;
    }
    for (let i = 0; i < 24; i += 1) opposite.push(add(models.block(3 + random() * 5, 8 + random() ** 2 * 16, random), 36 + random() * 34, 0, -46 + i * 4 + random() * 2, { shadow: false, turn: -Math.PI / 2 }));
  }
  for (const [x, z, turn, tint] of [[5.2, -3.7, 0.3, '#6a3f35'], [9.9, -3.9, -0.4, '#3f5a66'], [14, -3.6, 0.2, '#6b6650'], [2.4, 4.2, 2.9, '#4a4f58']]) add(models.car(tint), x, 0, z, { turn });
  for (const [x, z] of [[3.1, -3.5], [7.7, -3.6], [12.4, -3.3]]) {
    add(models.barrel(), x, 0, z);
    fires.push([x, 0.55, z, 0.62]);
  }
  fires.push([5.4, 0.7, -3.7, 0.9], [-6, 3.2, -6.4, 1.5], [12.5, 4.6, -7, 1.7]);
  for (const [x, lit] of [[1.6, true], [6.6, false], [11.2, true]]) add(models.streetlamp(lit), x, 0, -3.25, { turn: -Math.PI / 2 });
  for (const [x, z, t] of [[4.2, 3.6, 0.4], [6.4, 3.9, 1.3], [9.2, 3.7, 2.2], [-4.2, 3.4, 0.8]]) add(models.hedgehog(), x, 0, z, { turn: t });
  {
    const stones = 70;
    const mesh = new InstancedMesh(models.rubble(), solid, stones);
    for (let i = 0; i < stones; i += 1) {
      const s = 0.06 + random() ** 3 * 0.42;
      const side = random() < 0.45 ? 3.4 + random() * 1.4 : -3.2 - random() * 1.6;
      mesh.setMatrixAt(i, m4.compose(v.set(-5 + random() * 23, s * 0.25, side), q.setFromAxisAngle(models.UP, random() * 6), v2.set(s, s * 0.8, s)));
      mesh.setColorAt(i, c.set('#5b5753').multiplyScalar(0.7 + random() * 0.5));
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
    return { key: '', empty, plus, group: null, gun: null, model: null, kick: 0, pop: 1, tilt: -0.25, yaw: 0, barrel: 0 };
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
    shared.uFar.value.set(tall ? [1, 0, 10, 62] : [0, -1, 3.5, 46]);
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
  const kinds = Object.fromEntries(ZOMBIES.map(({ id }) => [id, models.ZOMBIE_MODELS[id].map((make) => {
    const geometry = make();
    const capacity = id === 'boss' ? 4 : MAX_ALIVE + 60;
    const mesh = new InstancedMesh(geometry, zombieMaterial, capacity);
    const anim = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('anim', anim);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = id === 'boss';
    mesh.frustumCulled = false;
    mesh.setColorAt(0, WHITE);
    scene.add(mesh);
    return { mesh, anim };
  })]));
  const looks = new Map(); // je Zombie: Blickrichtung und Größe
  const bodies = []; // Gefallene, fliegen und versinken
  const debris = new InstancedMesh(models.rubble(), solid, 70);
  debris.frustumCulled = false;
  debris.setColorAt(0, WHITE);
  const chunks = [];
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
  const jet = new Mesh(models.jet(), solid);
  jet.visible = false;
  scene.add(heli, jet);
  let heliAt = null;
  let jetAt = null;

  // --- Tageszeit, blendet weich über ---
  const now = Object.fromEntries(Object.entries(LOOKS.abend).map(([k, value]) => [k, typeof value === 'string' ? color(value) : value]));
  let act = 'abend';
  function light(dt) {
    const goal = LOOKS[act];
    const t = dt === null ? 1 : Math.min(1, dt * 0.9);
    for (const [k, value] of Object.entries(goal)) {
      if (typeof value === 'string') now[k].lerp(c.set(value), t);
      else now[k] += (value - now[k]) * t;
    }
    const u = sky.material.uniforms;
    u.uTop.value.copy(now.top); u.uMiddle.value.copy(now.middle); u.uLow.value.copy(now.low); u.uDisc.value.copy(now.disc); u.uCloud.value.copy(now.cloud); u.uStars.value = now.stars;
    shared.uMist.value.copy(now.mist);
    shared.uRim.value.copy(now.rim).multiplyScalar(0.7);
    shared.uWet.value = now.wet;
    key.color.copy(now.key);
    key.intensity = now.keyPower + storm * 5;
    ambient.color.copy(now.sky);
    ambient.groundColor.copy(now.ground);
    ambient.intensity = now.ambient + storm * 1.5;
    u.uFlash.value = storm;
    weather.material.uniforms.uKind.value = goal.weather;
    weather.material.uniforms.uColor.value.copy(now.drops);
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
      bloom = new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.4, 0.95);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }
    for (const material of [solid, inside, zombieMaterial, groundMaterial]) material.needsUpdate = true;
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
  function puff(x, y, z, size, strength, life, rise = 0.6) {
    smoke.add(x, y, z, (Math.random() - 0.5) * 0.4 + 0.15, rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 0.3, size, WHITE, strength, life);
  }
  function explode(x, y, z, radius, { tint = FIRE, stones = 8 } = {}) {
    sparks.burst(x, y + 0.2, z, 12 + radius * 10, radius * 2, radius * 0.5, tint, 2, 0.45, 1);
    sparks.burst(x, y + 0.2, z, 16, radius * 3.6, 0.09, WARM, 3, 0.8, 7);
    sparks.add(x, y + 0.4, z, 0, 0.3, 0, radius * 2.4, WARM, 1.6, 0.16);
    for (let i = 0; i < 4 + radius * 3; i += 1) puff(x + (Math.random() - 0.5) * radius, y + 0.3, z + (Math.random() - 0.5) * radius, 0.7 + radius * 0.5, 0.5, 1.6, 1);
    waves.push({ x, z, age: 0, life: 0.4, radius: radius * 1.25, tint });
    for (let i = 0; i < stones && chunks.length < 70; i += 1) {
      const a = Math.random() * 6.3;
      chunks.push({ x, y: y + 0.2, z, vx: Math.cos(a) * radius * 1.8, vy: 3 + Math.random() * 3.5, vz: Math.sin(a) * radius * 1.2, size: 0.05 + Math.random() * 0.13, spin: Math.random() * 9, age: 0 });
    }
    lightUp(x, y + 0.6, z, tint, 26 * radius);
    view.shake = Math.min(2, Math.max(view.shake, radius * 0.5));
  }

  function muzzle(slot, index = 0) {
    const f = floors[slot];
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
          for (let i = 0; i < 9; i += 1) {
            const far = event.x * (0.35 + Math.random() * 0.75);
            const life = 0.42 + Math.random() * 0.25;
            sparks.add(from.x, from.y, from.z, (far - from.x) / life, (0.1 - from.y) / life, (z + (Math.random() - 0.5) * 1.3 - from.z) / life, 0.42 + Math.random() * 0.35, FIRE, 1.25, life);
          }
          lightUp(1.4, 1, z, FIRE, 9);
          break;
        }
        const big = event.kind === 'moerser' || event.kind === 'rakete';
        const punch = event.kind === 'scharf' ? 1.7 : big ? 2.2 : 1;
        sparks.add(from.x + 0.08, from.y, from.z + 0.05, 1, 0, 0, 0.42 * punch, WARM, 2.4, 0.06 * Math.max(1, punch));
        if (big) for (let i = 0; i < 5; i += 1) puff(from.x - (event.kind === 'rakete' ? 0.9 : 0), from.y, from.z, 0.5, 0.45, 1);
        else {
          tracers.push({ a: from, b: new Vector3(x, 0.45 + Math.random() * 0.4, z), age: 0, life: event.kind === 'scharf' ? 0.16 : 0.055, width: event.kind === 'scharf' ? 0.028 : 0.014, strength: event.kind === 'scharf' ? 2.6 : 1.5 });
          if (event.miss) puff(x, 0.1, z, 0.25, 0.3, 0.5, 0.5);
          else sparks.burst(x, 0.6, z, 2, 1.4, 0.09, OOZE, 0.9, 0.3, 5);
        }
        lightUp(from.x + 0.3, from.y, from.z, WARM, 5 * punch);
        break;
      }
      case 'death': fall(event); break;
      case 'blast': explode(x, 0, z, event.radius, { stones: event.look === 'bombe' ? 10 : 6 }); break;
      case 'napalm':
        for (let i = -2; i <= 2; i += 1) explode(event.x + i * event.width * 0.42, 0, i % 2 ? 0.9 : -0.9, 0.9, { stones: 0 });
        break;
      case 'special':
        if (event.id === 'heli') heliAt = { x: -9, y: 9.5, age: 0 };
        else jetAt = { x: -12, target: event.x };
        break;
      case 'heliShot': {
        const from = v.set(heli.position.x + 0.7, heli.position.y - 0.45, heli.position.z + 0.6).clone();
        tracers.push({ a: from, b: new Vector3(x, 0.4, z), age: 0, life: 0.06, width: 0.02, strength: 2 });
        sparks.add(from.x, from.y, from.z, 0, 0, 0, 0.5, WARM, 2.2, 0.06);
        sparks.burst(x, 0.3, z, 3, 1.8, 0.09, WARM, 1.6, 0.3, 5);
        break;
      }
      case 'boss':
        view.shake = 1.4;
        break;
      case 'bite':
        sparks.burst(0.35, 0.5 + Math.random() * 0.6, z, event.big ? 9 : 2, 1.5, 0.08, WARM, 1.6, 0.3, 5);
        if (event.big) { view.shake = Math.max(view.shake, 0.7); puff(0.3, 0.6, z, 0.7, 0.45, 1); }
        break;
      case 'splat': sparks.burst(0.2, 1, z, 9, 1.6, 0.13, ACID, 1.3, 0.5, 5); break;
      case 'build': {
        syncFloors(run);
        floors[event.slot].pop = 0;
        const at = slotAt(event.slot);
        sparks.burst(-1, at.y + 0.6, at.z + (view.tall ? 0 : 1.2), 26, 2.2, 0.11, WARM, 2, 0.6, 4);
        break;
      }
      case 'sell':
        for (let i = 0; i < 6; i += 1) puff(-1.3 + Math.random(), slotAt(event.slot).y + 0.5, slotAt(event.slot).z + (view.tall ? 0 : 1), 0.8, 0.4, 1);
        break;
      case 'base':
        if (event.id === 'mauer' || event.id === 'draht') sparks.burst(event.id === 'mauer' ? 0.3 : 1.2, 0.6, 1, 26, 2, 0.11, WARM, 2, 0.6, 4);
        else sparks.burst(-1.3, event.id === 'licht' ? lamps[0].y : 0.6, 1.3, 26, 2, 0.11, WARM, 2, 0.6, 4);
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
    if (bodies.length > 90) bodies.shift();
    const boss = zombie.type.boss;
    const b = { kind: zombie.kind, variant: zombie.id, x: zombie.x, y: 0, z: zombie.y, yaw: look?.yaw ?? -Math.PI / 2, size: look?.size ?? 1, tint: look?.tint ?? 1, phase: zombie.moved * 9, lean: 0, spin: 3.4 + Math.random() * 2, vx: 0.5 + Math.random() * 0.8, vy: 0, vz: 0, age: 0, burnt: cause === 'fire' ? 0.5 : 0, boss };
    if (cause === 'blast' && from && !boss) {
      const dx = zombie.x - from.x;
      const dz = zombie.y - from.y;
      const d = Math.hypot(dx, dz) || 0.5;
      Object.assign(b, { vx: (dx / d) * 3 + (Math.random() - 0.5), vy: 3.5 + Math.random() * 3.5, vz: (dz / d) * 1.6, spin: 6 + Math.random() * 6 });
    }
    bodies.push(b);
    sparks.burst(zombie.x, TALL[zombie.kind] * 0.55, zombie.y, boss ? 60 : 5, boss ? 3 : 1.7, boss ? 0.22 : 0.11, OOZE, 0.8, 0.5, 6);
    if (boss) {
      view.shake = 1.8;
      explode(zombie.x, 0.6, zombie.y, 1.6);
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
      Object.assign(f, { group: null, gun: null, model: null });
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
      const arm = mesh(model.gun);
      arm.position.set(...model.pivot);
      arm.rotation.order = 'YZX';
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

  function drawFort(run, dt, ui) {
    syncFloors(run);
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
      if (!gun || !f.gun) return;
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
      f.gun.rotation.z = f.tilt;
      f.gun.rotation.y = f.yaw;
      const back = f.kick * (gun.kind === 'moerser' ? 0.12 : gun.kind === 'scharf' ? 0.12 : 0.05);
      f.gun.position.set(f.model.pivot[0] - Math.cos(f.tilt) * back, f.model.pivot[1] - Math.sin(f.tilt) * back, 0);
    });

    // Scheinwerfer: suchen die Straße ab, im Kampf den dichtesten Bereich
    const spots = shared.uSpots.value;
    const shining = 1 + run.base.licht;
    lamps.forEach((lamp, i) => {
      const on = i < Math.min(3, shining) && !collapse;
      lamp.head.visible = i < Math.min(3, shining);
      lamp.cone.visible = on;
      if (!on) { spots[i * 4 + 3] = 0; return; }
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
      lamp.cone.material.uniforms.uPower.value = 0.13;
      spots.set([lamp.aim, gz, radius * 1.35, 1.5], i * 4);
    });

    const health = run.wall / game.wallMax(run);
    if (run.base.werkstatt && Math.random() < dt * 3 && !collapse) sparks.burst(-1.6, 0.62, -0.5, 6, 1.1, 0.06, BLUE, 2.4, 0.3, 5);
    if (health < 0.65 && Math.random() < dt * (1 - health) * 9) puff(...fortSpot(Math.random() * 0.6, Math.random() * 0.3), 0.9, 0.5, 2.2, 1.2);
    if (health < 0.45) flames.add(0.1, 0.5, 1.3, 0.75, facing, FIRE, 1, 0.3);
    if (health < 0.25) {
      const [one, two] = view.tall ? [[-0.6, WALL_TOP + 0.6, WALL_HALF + 0.3], [0.2, 0.9, -2.2]] : [[-1.6, floorY(0) + 0.1, 1.5], [-0.3, floorY(1) + 0.1, 1.5]];
      flames.add(...one, 0.9, facing, FIRE, 1, 0.7);
      flames.add(...two, 0.7, facing, FIRE, 1, 0.5);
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
  function put(kind, variant, x, y, z, yaw, lean, size, tint, a, b2, c2, d) {
    const variants = kinds[kind];
    const { mesh, anim } = variants[variant % variants.length];
    const i = mesh.count;
    if (i >= anim.count) return;
    q.setFromAxisAngle(models.UP, yaw);
    if (lean) q.multiply(q2.setFromAxisAngle(X, -lean));
    mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q, v2.set(size, size, size)));
    mesh.setColorAt(i, c.setScalar(tint));
    anim.setXYZW(i, a, b2, c2, d);
    mesh.count = i + 1;
  }

  function drawHorde(run, alpha, dt) {
    for (const variants of Object.values(kinds)) for (const { mesh } of variants) mesh.count = 0;
    for (const zombie of run.zombies) {
      const { type } = zombie;
      let look = looks.get(zombie.id);
      if (!look) {
        const r = ((zombie.id * 7919) % 101) / 101;
        looks.set(zombie.id, look = { yaw: -Math.PI / 2, size: ZOMBIE_SCALE * (type.boss ? 1 : 0.9 + r * 0.2), tint: 0.78 + (((zombie.id * 31) % 17) / 17) * 0.5, bite: 0, burn: 0 });
      }
      const x = zombie.px + (zombie.x - zombie.px) * alpha;
      const z = zombie.py + (zombie.y - zombie.py) * alpha;
      const want = -Math.PI / 2 + MathUtils.clamp((zombie.y - zombie.py) * 8, -0.5, 0.5);
      look.yaw += (want - look.yaw) * Math.min(1, dt * 5);
      look.bite += ((zombie.attacking ? 1 : 0) - look.bite) * Math.min(1, dt * 7);
      look.burn += ((zombie.burnFor > 0 ? 1 : 0) - look.burn) * Math.min(1, dt * 5);
      const stride = zombie.moved * (type.boss ? 3.4 : zombie.kind === 'laeufer' ? 7 : zombie.kind === 'brocken' ? 6 : 9.5);
      const hop = Math.abs(Math.sin(stride)) * (type.boss ? 0.05 : 0.035);
      put(zombie.kind, zombie.id, x, hop, z, look.yaw, zombie.hit > 0 ? 0.13 : 0, look.size, look.tint, stride, look.bite, zombie.hit > 0 ? (type.boss ? 0.08 : 0.16) : 0, look.burn * 0.22);
      if (look.burn > 0.3 && zombie.id % 2 === 0) flames.add(x, 0.25, z + 0.1, type.boss ? 1.4 : 0.55, facing, FIRE, 0.9, zombie.id % 7);
      const tough = type.boss || type.value > 2;
      if (tough && (zombie.hp < zombie.max || type.boss)) {
        const ratio = Math.max(0, zombie.hp / zombie.max);
        bars.add(x, TALL[zombie.kind] * look.size + 0.2, z, type.boss ? 1.7 : 0.6, type.boss ? 0.16 : 0.085, ratio, facing, c.setRGB(0.95, 0.06 + ratio * 0.2, 0.08));
      }
      if (zombie.kind === 'speier' && Math.random() < dt * 4) sparks.add(x - 0.2, 0.9, z + 0.1, -0.2, 0.2, 0, 0.12, ACID, 0.8, 0.6);
    }
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i];
      b.age += dt;
      if (b.age > (b.boss ? 6 : 3.6)) { bodies.splice(i, 1); continue; }
      const flying = b.y > 0.001 || b.vy > 0;
      if (flying) {
        b.vy -= 11 * dt;
        b.y += b.vy * dt;
        b.lean += b.spin * dt;
        if (b.y <= 0) { b.y = 0; b.vy = 0; b.lean = Math.PI / 2; b.vx *= 0.2; b.vz = 0; }
      } else b.lean = Math.min(Math.PI / 2, b.lean + b.spin * dt * (b.boss ? 0.25 : 1));
      if (flying || b.lean < 1.5) { b.x = Math.max(0.3, b.x + b.vx * dt); b.z += b.vz * dt; }
      const sink = Math.max(0, b.age - (b.boss ? 4.4 : 2.3)) * 0.35;
      put(b.kind, b.variant, b.x, b.y + Math.sin(Math.min(b.lean, 1.57)) * 0.1 * b.size - sink, b.z, b.yaw, b.lean, b.size, b.tint * (b.burnt ? 0.35 : 0.75), b.phase, 0, 0, b.burnt * Math.max(0, 1 - b.age));
    }
    for (const variants of Object.values(kinds)) {
      for (const { mesh, anim } of variants) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        anim.needsUpdate = true;
      }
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
        if (Math.random() < dt * 30) sparks.add(v.x, v.y, v.z, 0, 0, 0, 0.14, ACID, 0.9, 0.3);
      } else if (shell.kind === 'bombe' || shell.kind === 'napalm') {
        v.set(shell.tx - (1 - u) * 5, 10.5 * (1 - u * u), shell.ty);
        if (bombCount < 12) {
          bombs.setMatrixAt(bombCount, m4.compose(v, q.setFromAxisAngle(Z, -0.3 - u * 0.9), v2.setScalar(shell.kind === 'napalm' ? 2 : 1.4)));
          bombCount += 1;
        }
        if (Math.random() < dt * 40) puff(v.x, v.y, v.z, 0.25, 0.25, 0.5, 0.1);
      } else {
        const from = floors[shell.slot]?.model ? muzzle(shell.slot) : v.set(0, 3, 0);
        const { x: fx, y: fy, z: fz } = from;
        const lift = shell.kind === 'moerser' ? 5 + shell.slot * 0.1 : 0.5;
        const place = (s, out) => out.set(fx + (shell.tx - fx) * s, fy * (1 - s) + Math.sin(s * Math.PI) * lift, fz + (shell.ty - fz) * s);
        place(u, v);
        if (orbCount < 40) {
          orbs.setMatrixAt(orbCount, m4.compose(v, q.identity(), v2.setScalar(0.075)));
          orbs.setColorAt(orbCount, shell.kind === 'rakete' ? WARM : TRACER);
          orbCount += 1;
        }
        if (shell.kind === 'rakete') {
          sparks.add(v.x, v.y, v.z, 0, 0, 0, 0.3, FIRE, 1.6, 0.14);
          if (Math.random() < dt * 60) puff(v.x, v.y, v.z, 0.4, 0.45, 1.1, 0.15);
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
    for (const [x, y, z, size] of fires) flames.add(x, y, z, size, facing, FIRE, 1, (x * 3.7) % 5);
    for (const [x, y, z, size] of fires) if (size > 0.8 && Math.random() < dt * 3) puff(x, y + size, z, size, 0.4, 3, 1);
    for (const f of run.fires) {
      const power = Math.min(1, f.left);
      for (let i = 0; i < 9; i += 1) {
        const fx = f.x + ((i + 0.5) / 9 - 0.5) * f.width * 2;
        flames.add(fx, 0, -1.9 + ((i * 1.7) % 3.9), (0.95 + (i % 3) * 0.25) * power, facing, FIRE, 1.1, i * 0.77);
      }
      decals.add(GLOW, f.x, 0.03, 0, f.width * 1.7, FIRE, 0.8 * power);
      if (Math.random() < dt * 12) puff(f.x + (Math.random() - 0.5) * f.width * 2, 0.8, (Math.random() - 0.5) * 3, 1, 0.4, 2, 1.4);
      lightUp(f.x, 1, 1, FIRE, 5);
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
        decals.add(WAVE, w.x, 0.05, w.z, w.radius * (1 - (1 - t) ** 2.5) * 1.2, w.tint, 1.1 * (1 - t));
        decals.add(GLOW, w.x, 0.04, w.z, w.radius * 1.8, w.tint, 1.2 * (1 - t));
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
      debris.setColorAt(i, c.set('#4d463f'));
    });
    debris.count = chunks.length;
    debris.visible = chunks.length > 0;
    debris.instanceMatrix.needsUpdate = true;
    debris.instanceColor.needsUpdate = true;
    for (let i = chunks.length - 1; i >= 0; i -= 1) if (chunks[i].age > 2.2) chunks.splice(i, 1);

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
      if (heliAt.x > 20) { heliAt = null; heli.visible = false; }
    }
    if (jetAt) {
      jetAt.x += dt * 24;
      jet.visible = true;
      jet.position.set(jetAt.x, 10.7, -0.5);
      if (Math.random() < 0.8) puff(jetAt.x - 1.4, 10.7, -0.5, 0.4, 0.25, 1, 0);
      if (jetAt.x > 30) { jetAt = null; jet.visible = false; }
    }
    for (let i = rockets.length - 1; i >= 0; i -= 1) {
      if (clock < rockets[i]) continue;
      rockets.splice(i, 1);
      sparks.burst(1 + Math.random() * 8, 7 + Math.random() * 4, -2, 70, 4.5, 0.16, [WARM, RED, ACID, BLUE][i % 4], 2.4, 1.3, 2);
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
    for (const batch of [decals, beams, flames, bars]) batch.begin();
    flash.intensity = Math.max(0, flash.intensity * (1 - Math.min(1, dt * 14)));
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
    smoke.update(dt);
    for (const batch of [decals, beams, flames, bars]) batch.end();

    renderer.info.reset();
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  }

  // --- Vorschaubilder für die Bedienung ---
  function thumbnails(size = 144) {
    const stage = new Scene();
    const lit = new DirectionalLight('#fff0dc', 3.2);
    lit.position.set(2, 4, 4);
    stage.add(lit, new HemisphereLight('#b8c4d8', '#5a4a40', 2.6));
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
    const spotsBefore = shared.uSpots.value.slice();
    shared.uSpots.value.fill(0);
    const result = {};
    for (const { id } of WEAPONS) {
      const model = models.weaponModel(id, 1);
      const scharf = id === 'scharf';
      result[id] = take(group(mesh(model.base), mesh(model.gun, ...model.pivot)), scharf ? -0.35 : -0.55, id === 'moerser' ? 0.6 : 0.62, scharf ? 1.55 : 1.5, 0.35);
    }
    for (const { id, boss } of ZOMBIES) {
      const geometry = models.ZOMBIE_MODELS[id][0]();
      const body = new Mesh(geometry, solid);
      body.rotation.y = -0.5;
      result[id] = take(group(body), 0, TALL[id] * 0.46, TALL[id] * (id === 'kriecher' ? 1.7 : boss ? 1.12 : 1.15));
    }
    result.mauer = take(group(mesh(models.armor(4))), 0.15, 0.7, 1.9, 1.1);
    result.draht = take(group(mesh(models.wire(2))), 1, 0.3, 1.7, 0.9);
    result.minen = take(group(mesh(models.mine(), -0.12), mesh(models.mine(), 0.14, 0, 0.12)), 0, 0.05, 0.42, 0.3);
    result.werkstatt = take(group(mesh(models.workshop(3))), -1.35, 0.6, 1.75, 0.2);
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
    shared.uSpots.value.set(spotsBefore);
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

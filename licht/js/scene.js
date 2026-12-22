// Zeigt den Spielstand in 3D. Liest nur aus dem Spiel, verändert es nie.
import {
  ACESFilmicToneMapping, Color, DirectionalLight, EffectComposer, Group, HalfFloatType, HemisphereLight, InstancedMesh, MathUtils, Matrix4,
  Mesh, OutputPass, PCFShadowMap, PerspectiveCamera, Plane, PointLight, Quaternion, Raycaster, RenderPass, Scene, UnrealBloomPass,
  Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from '../vendor/three.js';
import { ENEMIES, ISLANDS, MAP_HEIGHT as H, MAP_WIDTH as W, TOWERS } from './data.js';
import * as game from './game.js';
import { isBuildable, random, tileAt } from './map.js';
import * as models from './models.js';
import { Bars, Beams, createClouds, createMotes, createSky, createVortex, Decals, Flames, GLOW, Particles, RANGE, TILE, WAVE } from './effects.js';

const worldX = (x) => x - (W - 1) / 2;
const worldZ = (y) => y - (H - 1) / 2;
const color = (value) => new Color(value);
const WARM = color('#ffb454');
const RED = color('#ff3b3b');
const VIOLET = color('#a24dff');
const WHITE = color('#ffffff');
const FIRE = color('#ff6a1e');
const ICE = color('#7fd8ff');
const GOOD = color('#8dffb0');
const TOWER_TINT = Object.fromEntries(Object.entries(models.TOWER_COLOR).map(([id, c]) => [id, color(c)]));
const ENEMY = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));
const HEIGHT = { schatten: 0.72, huscher: 0.62, schwarm: 0.78, brocken: 0.86, geist: 0.98, boss: 1.95 };

export const QUALITY = {
  schoen: { ratio: 2, bloom: true, shadows: 2048, samples: 4 },
  mittel: { ratio: 1.5, bloom: true, shadows: 1024, samples: 2 },
  sparsam: { ratio: 1.25, bloom: false, shadows: 0, samples: 0 },
};

export function createScene(canvas, { calm = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false; // zählt so über alle Durchgänge eines Bildes

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.5, 320);

  // --- Licht ---
  const moonDirection = new Vector3(-0.3, 0.095, -0.86).normalize();
  const moon = new DirectionalLight('#cfdcff', 2.6);
  moon.position.set(-6.5, 12, -5.5);
  moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 1, far: 30 });
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 3;
  const ambient = new HemisphereLight('#6f8fdc', '#22304f', 1.5);
  const beaconLight = new PointLight('#ffa64d', 22, 9, 1.5);
  const flash = new PointLight('#ffffff', 0, 6, 1.6);
  scene.add(moon, ambient, beaconLight, flash);

  // --- Dauerhafte Bestandteile ---
  const sky = createSky(moonDirection);
  const clouds = createClouds();
  const motes = createMotes();
  const decals = new Decals();
  const beams = new Beams();
  const flames = new Flames();
  const bars = new Bars();
  const particles = new Particles();
  scene.add(sky, clouds, motes, decals.mesh, beams.mesh, flames.mesh, bars.mesh, particles.points);

  const solid = models.paintedMaterial();
  const swaying = models.paintedMaterial({ sway: true });
  const enemyMaterial = models.paintedMaterial({ rim: 1.5, roughness: 0.55 });
  const ghostMaterial = models.paintedMaterial({ rim: 1.2, transparent: true, opacity: 0.6 });

  const enemyMeshes = Object.fromEntries(ENEMIES.map(({ id, boss }) => {
    const mesh = new InstancedMesh(models.ENEMY_MODELS[id](), enemyMaterial, boss ? 4 : 90);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.setColorAt(0, WHITE);
    scene.add(mesh);
    return [id, mesh];
  }));
  const orbs = new InstancedMesh(models.orb('#ffffff'), solid, 90);
  orbs.frustumCulled = false;
  orbs.setColorAt(0, WHITE);
  scene.add(orbs);

  const beacon = new Mesh(models.beacon(), solid);
  const portal = new Mesh(models.portal(), solid);
  portal.add(createVortex());
  portal.children[0].position.y = 0.6;
  for (const mesh of [beacon, portal]) mesh.castShadow = true;
  beacon.receiveShadow = true;
  scene.add(beacon, portal);

  let island = null; // Group mit allem, was zur aktuellen Insel gehört
  let islandMap = null;
  let theme = null;
  let floating = [];
  let spots = []; // freie Bauplätze
  const towers = new Map();
  const ghost = new Group();
  scene.add(ghost);
  let ghostKey = '';

  const m4 = new Matrix4();
  const v = new Vector3();
  const v2 = new Vector3();
  const q = new Quaternion();
  const spin = new Quaternion();
  const facing = new Quaternion();
  const c = new Color();

  const surface = (x, y) => (tileAt(islandMap, x, y) === 'h' ? models.HILL_HEIGHT : 0);

  function instanced(geometry, items, material, { shadow = false } = {}) {
    if (!items.length) return null;
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      q.setFromAxisAngle(models.UP, item.turn ?? 0);
      const s = item.scale ?? 1;
      mesh.setMatrixAt(i, m4.compose(v.set(...item.at), q, Array.isArray(s) ? v2.set(...s) : v2.set(s, s, s)));
      if (item.color) mesh.setColorAt(i, item.color);
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    island.add(mesh);
    return mesh;
  }

  // --- Insel aufbauen ---

  function setIsland(run) {
    islandMap = run.map;
    const id = ISLANDS[run.island].id;
    theme = models.THEMES[id];
    const dice = { rng: 4711 + run.island * 97 + run.map.path[0][0] };
    const r = (min = 0, max = 1) => min + random(dice) * (max - min);

    if (island) {
      scene.remove(island);
      island.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); });
    }
    for (const t of towers.values()) scene.remove(t.group);
    towers.clear();
    island = new Group();
    scene.add(island);

    models.shared.uMist.value.set(theme.mist);
    models.shared.uRim.value.set(theme.moon).multiplyScalar(0.55);
    sky.material.uniforms.uTop.value.set(theme.sky[0]);
    sky.material.uniforms.uMiddle.value.set(theme.sky[1]);
    sky.material.uniforms.uLow.value.set(theme.sky[2]);
    sky.material.uniforms.uAurora.value.set(theme.aurora);
    sky.material.uniforms.uMoon.value.set(theme.moon);
    clouds.material.uniforms.uCloud.value.set(theme.cloud);
    clouds.material.uniforms.uFar.value.set(theme.sky[2]);
    clouds.material.uniforms.uMoon.value.set(theme.moon);
    motes.material.uniforms.uKind.value = run.island;
    motes.material.uniforms.uColor.value.set(theme.mote).multiplyScalar(id === 'wald' ? 2.4 : 1.3);
    moon.color.set(theme.moon);
    ambient.color.set(theme.cloud).lerp(WHITE, 0.25);
    ambient.groundColor.set(theme.ground);

    const tops = [];
    const soils = [];
    const rocks = [];
    const stones = [];
    const hills = [];
    const veins = [];
    const tufts = [];
    const treeKinds = [[], [], []];
    const grass = color(theme.grass);
    const grass2 = color(theme.grass2);
    spots = [];
    const isLand = (x, y) => tileAt(islandMap, x, y) !== ' ';
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const tile = tileAt(islandMap, x, y);
        if (tile === ' ') continue;
        const wx = worldX(x);
        const wz = worldZ(y);
        // Weiter innen reicht der Fels tiefer
        let depth = 3;
        for (let d = 1; d <= 3; d += 1) {
          if (![[d, 0], [-d, 0], [0, d], [0, -d]].every(([a, b]) => isLand(x + a, y + b))) { depth = d - 1; break; }
        }
        soils.push({ at: [wx, -0.24, wz], scale: [0.97, 1, 0.97], turn: 0, color: color(theme.soil).multiplyScalar(r(0.85, 1.1)) });
        rocks.push({ at: [wx, -0.45, wz], scale: [r(0.92, 1.15), 0.75 + depth * 1.05 + r(0, 0.8), r(0.92, 1.15)], turn: r(0, 6), color: color(theme.rock).multiplyScalar(r(0.8, 1.15)) });
        if (tile === 'p') {
          stones.push({ at: [wx, 0, wz], turn: Math.floor(r(0, 4)) * Math.PI / 2, color: color(theme.path).multiplyScalar(r(0.9, 1.08)) });
          continue;
        }
        tops.push({ at: [wx, r(-0.03, 0), wz], turn: Math.floor(r(0, 4)) * Math.PI / 2, color: grass.clone().lerp(grass2, r()) });
        if (tile === 't') treeKinds[Math.floor(r(0, 3))].push({ at: [wx + r(-0.06, 0.06), 0, wz + r(-0.06, 0.06)], turn: r(0, 6.3), scale: r(0.9, 1.2) });
        if (tile === 'h') hills.push({ at: [wx, 0, wz], turn: r(0, 6.3) });
        if (tile === 'c') veins.push({ at: [wx, 0, wz], turn: Math.floor(r(0, 4)) * Math.PI / 2 });
        if (isBuildable(islandMap, x, y)) spots.push({ x, y });
        for (let i = 0; i < 5; i += 1) {
          // Am Rand des Feldes, damit Türme nicht im Gras stecken
          const a = r(0, 6.3);
          const far = r(0.36, 0.5);
          tufts.push({ at: [wx + Math.max(-0.46, Math.min(0.46, Math.cos(a) * far * 1.2)), 0, wz + Math.max(-0.46, Math.min(0.46, Math.sin(a) * far * 1.2))], turn: r(0, 6.3), scale: r(0.6, 1.25), color: grass.clone().lerp(WHITE, r(0.03, 0.2)) });
        }
      }
    }
    instanced(models.tileTop(), tops, solid);
    instanced(models.tileTop(), soils, solid);
    instanced(models.tileRock(), rocks, solid);
    instanced(models.pathStones(), stones, solid);
    instanced(models.hill(theme), hills, solid, { shadow: true });
    instanced(models.vein(theme), veins, solid, { shadow: true });
    instanced(models.tuft(id), tufts, swaying);
    models.trees(id).forEach((geometry, i) => instanced(geometry, treeKinds[i], solid, { shadow: true }));
    veinSpots = veins.map((item) => item.at);

    // Kleine Brocken schweben um die Insel
    floating = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2 + r(-0.15, 0.15);
      const s = r(0.35, 1.1);
      return { x: Math.cos(a) * r(6, 8), y: r(-3, -0.4), z: Math.sin(a) * r(8, 10.5), scale: [s, s * r(0.8, 1.5), s], phase: r(0, 6), turn: r(0, 6) };
    });
    floatingMesh = instanced(models.rubble(), floating.map((f) => ({ at: [f.x, f.y, f.z], scale: f.scale, color: color(theme.rock).multiplyScalar(1.15) })), solid);

    const [sx, sy] = islandMap.path[0];
    portal.position.set(worldX(sx), 0, worldZ(sy) - 0.12);
    const [ex, ey] = islandMap.path.at(-1);
    beacon.position.set(worldX(ex), 0, worldZ(ey));
    beaconLight.position.set(worldX(ex), 2, worldZ(ey));
    particles.list.length = 0;
    waves.length = 0;
    bolts.length = 0;
    looks.clear();
  }
  let veinSpots = [];
  let floatingMesh = null;

  // --- Kamera ---

  const view = { width: 1, height: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 }, menu: true, zoom: 1, panX: 0, panZ: 0, intro: 0, shake: 0, distance: 20 };
  const target = new Vector3();
  const LENS = { play: 32, menu: 46 };
  let clock = 0;

  const landscape = () => {
    const { insets: i } = view;
    return (view.width - i.left - i.right) / (view.height - i.top - i.bottom) > 1.05;
  };

  function placeCamera(yaw, pitch, distance, x, y, z) {
    camera.position.set(
      x + Math.sin(yaw) * Math.cos(pitch) * distance,
      y + Math.sin(pitch) * distance,
      z + Math.cos(yaw) * Math.cos(pitch) * distance,
    );
    camera.lookAt(x, y, z);
    camera.updateMatrixWorld();
  }

  /** Kleinster Abstand, bei dem die ganze Insel ins freie Bildfeld passt; dazu der passende Mittelpunkt. */
  let fit = { distance: 20, shift: 0, pitch: 1 };
  function fitCamera() {
    const { width, height, insets: i } = view;
    const w = Math.max(80, width - i.left - i.right);
    const h = Math.max(80, height - i.top - i.bottom);
    camera.aspect = w / h;
    camera.fov = view.menu ? LENS.menu : LENS.play;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const yaw = landscape() ? -Math.PI / 2 : 0;
    const corners = [];
    for (const x of [-W / 2, W / 2]) for (const y of [-0.3, 1.1]) for (const z of [-H / 2, H / 2]) corners.push([x, y, z]);
    const extent = (distance, shift, pitch) => {
      placeCamera(yaw, pitch, distance, yaw ? shift : 0, 0, yaw ? 0 : shift);
      const e = { x: 0, top: -9, bottom: 9 };
      for (const corner of corners) {
        v.set(...corner).project(camera);
        e.x = Math.max(e.x, Math.abs(v.x));
        e.top = Math.max(e.top, v.y);
        e.bottom = Math.min(e.bottom, v.y);
      }
      return e;
    };
    const fitAt = (pitch) => {
      let shift = 0;
      let near = 6;
      let far = 80;
      for (let n = 0; n < 26; n += 1) {
        const distance = (near + far) / 2;
        const e = extent(distance, shift, pitch);
        // Oben und unten gleich viel Rand lassen
        shift += (yaw ? 1 : -1) * (e.top + e.bottom) * 0.25 * distance * Math.tan(MathUtils.degToRad(camera.fov / 2));
        if (e.x > 0.985 || (e.top - e.bottom) / 2 > 0.985) near = distance; else far = distance;
      }
      return { distance: far, shift, pitch };
    };
    // So schräg wie möglich, aber steiler, solange das ungenutzte Höhe füllt
    fit = fitAt(0.9);
    for (let pitch = 0.94; pitch < 1.18; pitch += 0.04) {
      const steeper = fitAt(pitch);
      if (steeper.distance > fit.distance * 1.004) break;
      fit = steeper;
    }
    camera.setViewOffset(w, h, -i.left, -i.top, width, height);
    camera.updateProjectionMatrix();
  }

  function moveCamera(dt) {
    const turned = landscape() ? -Math.PI / 2 : 0;
    const shake = calm ? 0 : view.shake * 0.1;
    view.shake = Math.max(0, view.shake - dt * 3);
    if (view.menu) {
      const wide = view.width > view.height;
      const yaw = 0.5 + (calm ? 0 : Math.sin(clock * 0.08) * 0.28);
      placeCamera(yaw, 0.1, wide ? 7 : 9.5, beacon.position.x + (wide ? -1.2 : 0), wide ? 1.7 : 2, beacon.position.z - 0.6);
      return;
    }
    view.intro = Math.max(0, view.intro - dt / 2.4);
    const t = view.intro ** 3;
    const distance = fit.distance / view.zoom;
    target.set((turned ? fit.shift : 0) + view.panX, 0, (turned ? 0 : fit.shift) + view.panZ);
    placeCamera(turned + t * 1.1, fit.pitch - t * 0.6, distance * (1 + t * 0.25), target.x + (Math.random() - 0.5) * shake, 0, target.z + (Math.random() - 0.5) * shake);
  }

  function limitPan() {
    const room = 1 - 1 / view.zoom;
    view.panX = MathUtils.clamp(view.panX, -room * 4.5, room * 4.5);
    view.panZ = MathUtils.clamp(view.panZ, -room * 6.5, room * 6.5);
  }

  const raycaster = new Raycaster();
  const ground = new Plane(models.UP, 0);
  const pointer = new Vector2();
  function groundAt(px, py) {
    pointer.set((px / view.width) * 2 - 1, 1 - (py / view.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(ground, new Vector3());
  }

  // --- Bildqualität ---

  let quality = null;
  let composer = null;
  let bloom = null;

  function setQuality(name) {
    quality = QUALITY[name];
    renderer.shadowMap.enabled = quality.shadows > 0;
    moon.castShadow = quality.shadows > 0;
    if (quality.shadows) {
      moon.shadow.mapSize.set(quality.shadows, quality.shadows);
      moon.shadow.map?.dispose();
      moon.shadow.map = null;
    }
    composer?.dispose();
    composer = null;
    if (quality.bloom) {
      composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: quality.samples }));
      bloom = new UnrealBloomPass(new Vector2(256, 256), 0.32, 0.35, 1);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }
    for (const material of [solid, swaying, enemyMaterial, ghostMaterial]) material.needsUpdate = true;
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
    models.shared.uHeight.value = height * ratio;
    fitCamera();
  }

  // --- Ereignisse aus dem Spiel ---

  const waves = []; // Druckwellen: { x, z, age, life, radius, color }
  const bolts = []; // Blitze: { points, age }
  const looks = new Map(); // je Schatten: Blickrichtung und Versatz
  let hurtFlash = 0;

  function lightUp(x, y, z, tint, power) {
    flash.position.set(x, y + 0.5, z);
    flash.color.copy(tint);
    flash.intensity = power;
  }

  function handle(event) {
    const x = worldX(event.x ?? 0);
    const z = worldZ(event.y ?? 0);
    switch (event.type) {
      case 'spawn':
        particles.burst(portal.position.x, 0.6, portal.position.z + 0.15, event.enemy.kind === 'boss' ? 50 : 7, 1.2, 0.16, VIOLET, 1.4, 0.7);
        if (event.enemy.kind === 'boss') view.shake = 1.6;
        break;
      case 'death': {
        const boss = event.enemy.kind === 'boss';
        particles.burst(x, HEIGHT[event.enemy.kind] * 0.5, z, boss ? 120 : 13, boss ? 3.4 : 1.7, boss ? 0.26 : 0.15, VIOLET, 1.7, boss ? 1.4 : 0.6, 0.6);
        particles.burst(x, 0.4, z, boss ? 40 : 4, 1.4, 0.1, WARM, 2.2, 0.8, -0.8);
        if (boss) {
          view.shake = 2;
          waves.push({ x, z, age: 0, life: 0.9, radius: 3.6, color: VIOLET });
          lightUp(x, 1, z, VIOLET, 60);
        }
        looks.delete(event.enemy.id);
        break;
      }
      case 'hit':
        particles.burst(x, 0.35, z, event.strong ? 12 : 4, event.strong ? 2.2 : 1.3, event.strong ? 0.16 : 0.1, TOWER_TINT.funke, 2, 0.3);
        break;
      case 'explosion': {
        const tint = event.moon ? TOWER_TINT.moerser : FIRE;
        waves.push({ x, z, age: 0, life: 0.45, radius: event.radius * 1.15, color: tint });
        particles.burst(x, 0.2, z, 26, 2.9, 0.2, tint, 1.8, 0.55, 2.5);
        lightUp(x, 0.4, z, tint, 26);
        view.shake = Math.max(view.shake, 0.35);
        break;
      }
      case 'lightning': {
        const t = event.tower;
        const start = new Vector3(worldX(t.x), surface(t.x, t.y) + models.towerModel(t.kind, t.level).muzzle, worldZ(t.y));
        const points = [start, ...event.points.map((p) => new Vector3(worldX(p.x), 0.38, worldZ(p.y)))];
        bolts.push({ points, age: 0 });
        for (const p of points.slice(1)) particles.burst(p.x, p.y, p.z, 5, 1.6, 0.11, TOWER_TINT.donner, 2.2, 0.3);
        lightUp(points[1].x, 0.6, points[1].z, TOWER_TINT.donner, 18);
        break;
      }
      case 'fire': {
        const look = towers.get(event.tower.id);
        if (look) look.kick = 1;
        break;
      }
      case 'build':
      case 'upgrade': {
        const t = event.tower;
        const look = syncTower(t);
        look.pop = 0;
        const tint = TOWER_TINT[t.kind];
        waves.push({ x: worldX(t.x), z: worldZ(t.y), age: 0, life: 0.6, radius: 1.1, color: tint });
        for (let i = 0; i < 18; i += 1) {
          const a = (i / 18) * Math.PI * 2;
          particles.add(worldX(t.x) + Math.cos(a) * 0.42, 0.1, worldZ(t.y) + Math.sin(a) * 0.42, 0, 1 + Math.random() * 1.6, 0, 0.12, tint, 1.8, 0.8);
        }
        break;
      }
      case 'sell':
        particles.burst(worldX(event.tower.x), 0.4, worldZ(event.tower.y), 18, 1.4, 0.14, WARM, 1.4, 0.7, 1);
        break;
      case 'breach':
        hurtFlash = 1;
        view.shake = Math.min(2.2, 0.8 + event.harm * 0.2);
        particles.burst(beacon.position.x, 0.9, beacon.position.z, 30, 2.6, 0.2, RED, 1.8, 0.7, 1);
        waves.push({ x: beacon.position.x, z: beacon.position.z, age: 0, life: 0.6, radius: 2, color: RED });
        break;
      case 'cleared':
      case 'won':
        waves.push({ x: beacon.position.x, z: beacon.position.z, age: 0, life: 1.5, radius: 9, color: WARM });
        particles.burst(beacon.position.x, 1.6, beacon.position.z, 60, 2.8, 0.16, WARM, 2.2, 1.4, -0.5);
        break;
      default:
    }
  }

  // --- Türme ---

  function syncTower(tower) {
    let look = towers.get(tower.id);
    if (look?.level === tower.level) return look;
    if (look) scene.remove(look.group);
    const model = models.towerModel(tower.kind, tower.level);
    const group = new Group();
    const base = new Mesh(model.base, solid);
    base.castShadow = true;
    base.receiveShadow = true;
    const head = new Mesh(model.head ?? model.base, solid);
    head.castShadow = true;
    head.visible = Boolean(model.head);
    head.position.y = model.headAt;
    group.add(base, head);
    group.position.set(worldX(tower.x), surface(tower.x, tower.y), worldZ(tower.y));
    scene.add(group);
    look = { group, head, model, level: tower.level, pop: look ? 0.5 : 0, kick: 0, yaw: look?.yaw ?? 0, tower };
    towers.set(tower.id, look);
    return look;
  }

  function nearest(run, tower, range) {
    let best = null;
    for (const e of run.enemies) {
      if ((e.x - tower.x) ** 2 + (e.y - tower.y) ** 2 <= range * range && (!best || e.distance > best.distance)) best = e;
    }
    return best;
  }

  function drawTowers(run, dt) {
    const alive = new Set(run.towers.map((t) => t.id));
    for (const [id, look] of towers) {
      if (!alive.has(id)) {
        scene.remove(look.group);
        towers.delete(id);
      }
    }
    for (const tower of run.towers) {
      const look = syncTower(tower);
      look.tower = tower;
      const { group, head, model } = look;
      const x = group.position.x;
      const z = group.position.z;
      const tint = TOWER_TINT[tower.kind];
      look.pop = Math.min(1, look.pop + dt * 2.2);
      look.kick = Math.max(0, look.kick - dt * 5);
      // Federndes Aufploppen
      const p = look.pop;
      const s = p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
      group.scale.set(2 - s > 1.6 ? 1.6 : 2 - s, Math.max(0.05, s), 2 - s > 1.6 ? 1.6 : 2 - s);
      const stats = game.towerStats(run, tower);
      decals.add(GLOW, x, group.position.y + 0.03, z, 0.85, tint, 0.3 + look.kick * 0.35);

      if (model.aim) {
        const foe = run.phase === 'wave' ? nearest(run, tower, stats.range) : null;
        const want = foe ? Math.atan2(foe.x - tower.x, foe.y - tower.y) : look.yaw;
        const gap = Math.atan2(Math.sin(want - look.yaw), Math.cos(want - look.yaw));
        look.yaw += gap * Math.min(1, dt * 9);
        head.rotation.y = look.yaw;
        head.position.y = model.headAt - (tower.kind === 'moerser' ? look.kick * 0.09 : 0);
      } else if (model.spin) {
        head.rotation.y += dt * model.spin;
        head.position.y = model.headAt + Math.sin(clock * 2 + tower.id) * 0.03;
        head.scale.setScalar(1 + look.kick * 0.35);
      }

      const top = group.position.y + model.muzzle;
      if (tower.kind === 'flamme') {
        const busy = run.phase === 'wave' && nearest(run, tower, stats.range);
        flames.add(x, group.position.y + 0.56, z, 0.52 + tower.level * 0.07 + (busy ? 0.16 : 0), facing, FIRE, 1.5, tower.id % 7);
        if (busy) {
          decals.add(WAVE, x, 0.04, z, stats.range * (0.35 + ((clock * 1.4 + tower.id * 0.3) % 1) * 0.75), FIRE, 0.55 * (1 - ((clock * 1.4 + tower.id * 0.3) % 1)));
          decals.add(GLOW, x, 0.035, z, stats.range * 1.2, FIRE, 0.5);
          if (Math.random() < dt * 40) {
            const a = Math.random() * 6.3;
            const far = Math.sqrt(Math.random()) * stats.range;
            particles.add(x + Math.cos(a) * far, 0.05, z + Math.sin(a) * far, 0, 0.9, 0, 0.15, FIRE, 1.7, 0.7);
          }
        }
      } else if (tower.kind === 'frost') {
        const busy = run.phase === 'wave' && nearest(run, tower, stats.range);
        const wave = (clock * 0.5 + tower.id * 0.37) % 1;
        if (busy) {
          decals.add(WAVE, x, 0.045, z, stats.range * wave * 1.15, ICE, 0.5 * (1 - wave));
          decals.add(GLOW, x, 0.035, z, stats.range * 1.15, ICE, 0.35);
        }
        if (Math.random() < dt * 5) particles.add(x + (Math.random() - 0.5) * 0.6, 0.9, z + (Math.random() - 0.5) * 0.6, 0, -0.25, 0, 0.09, ICE, 1.4, 1.4);
      } else if (tower.kind === 'linse') {
        for (const { id, time } of tower.heat) {
          const foe = run.enemies.find((e) => e.id === id);
          if (!foe) continue;
          const heat = Math.min(1, time / 2.5);
          v.set(x, top, z);
          v2.set(worldX(foe.x), HEIGHT[foe.kind] * 0.5, worldZ(foe.y));
          c.copy(TOWER_TINT.linse).lerp(FIRE, heat * 0.55);
          beams.line(v, v2, (0.03 + heat * 0.035) * (1 + Math.sin(clock * 40) * 0.12), c, 0.9 + heat * 1.4);
          if (Math.random() < dt * (10 + heat * 30)) particles.burst(v2.x, v2.y, v2.z, 1, 1.4, 0.12, c, 2, 0.35, 1);
        }
      } else if (tower.kind === 'donner' && Math.random() < dt * 3) {
        const a = Math.random() * 6.3;
        bolts.push({ points: [new Vector3(x, top, z), new Vector3(x + Math.cos(a) * 0.3, top - 0.3, z + Math.sin(a) * 0.3)], age: 0.08, faint: true });
      }
    }
  }

  // --- Schatten ---

  function drawEnemies(run, alpha, dt) {
    for (const mesh of Object.values(enemyMeshes)) mesh.count = 0;
    for (const e of run.enemies) {
      const type = ENEMY[e.kind];
      const mesh = enemyMeshes[e.kind];
      const i = mesh.count;
      if (i >= mesh.instanceMatrix.count) continue;
      const ahead = game.pathAt(run, e.distance);
      let look = looks.get(e.id);
      if (!look) looks.set(e.id, look = { yaw: Math.atan2(ahead.dx, ahead.dy), phase: (e.id * 1.7) % 6.3, age: 0, off: type.boss ? 0 : (((e.id * 37) % 11) / 11 - 0.5) * 0.36 });
      look.age += dt;
      const want = Math.atan2(ahead.dx, ahead.dy);
      look.yaw += Math.atan2(Math.sin(want - look.yaw), Math.cos(want - look.yaw)) * Math.min(1, dt * 7);
      // Zwischen zwei Rechenschritten weich überblenden, leicht seitlich versetzt laufen
      const fx = (e.px ?? e.x) + (e.x - (e.px ?? e.x)) * alpha;
      const fy = (e.py ?? e.y) + (e.y - (e.py ?? e.y)) * alpha;
      const x = worldX(fx) + Math.cos(look.yaw) * look.off;
      const z = worldZ(fy) - Math.sin(look.yaw) * look.off;
      const pace = clock * type.speed * 9 * (1 - e.slow) + look.phase;
      const hop = e.kind === 'geist' ? Math.sin(clock * 2 + look.phase) * 0.06 + 0.04 : Math.abs(Math.sin(pace * 0.5)) * (type.boss ? 0.05 : e.kind === 'brocken' ? 0.05 : 0.1);
      const squash = 1 + Math.sin(pace) * 0.06;
      const grow = Math.min(1, look.age * 3);
      q.setFromAxisAngle(models.UP, look.yaw);
      const roll = e.kind === 'schwarm' ? Math.sin(clock * 22 + look.phase) * 0.35 : Math.sin(pace * 0.5) * 0.09;
      q.multiply(spin.setFromAxisAngle(v.set(0, 0, 1), roll));
      const y = hop - 0.02;
      mesh.setMatrixAt(i, m4.compose(v.set(x, y, z), q, v2.set(grow / squash, grow * squash, grow / squash)));
      if (e.hit > 0) c.setRGB(2.6, 2.2, 2.9);
      else if (e.slow > 0) c.setRGB(0.6, 1.35, 2.1);
      else c.setRGB(1, 1, 1);
      mesh.setColorAt(i, c);
      mesh.count = i + 1;

      decals.add(GLOW, x, 0.025, z, type.boss ? 1.3 : 0.5, e.kind === 'geist' ? ICE : VIOLET, type.boss ? 0.8 : 0.35);
      if (e.burnFor > 0) flames.add(x, 0.12, z, 0.42, facing, FIRE, 1.1, e.id % 7);
      if (Math.random() < dt * (type.boss ? 22 : 3)) {
        particles.add(x + (Math.random() - 0.5) * 0.3, 0.2 + Math.random() * HEIGHT[e.kind] * 0.6, z + (Math.random() - 0.5) * 0.3, 0, 0.35, 0, type.boss ? 0.24 : 0.14, VIOLET, 0.7, 0.9);
      }
      if (e.hp < e.max || type.boss) {
        const ratio = Math.max(0, e.hp / e.max);
        bars.add(x, y + HEIGHT[e.kind] + 0.1, z, type.boss ? 1.1 : 0.5, type.boss ? 0.13 : 0.085, ratio, facing, c.setRGB(0.95, 0.05 + ratio * 0.22, 0.09));
      }
    }
    for (const mesh of Object.values(enemyMeshes)) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  function drawShots(run, alpha, dt) {
    let n = 0;
    for (const shot of run.shots) {
      let x;
      let y;
      let z;
      let size;
      const tint = TOWER_TINT[shot.kind];
      if (shot.kind === 'moerser') {
        const t = Math.min(1, (shot.age + alpha * game.STEP) / shot.flight);
        x = worldX(shot.x + (shot.tx - shot.x) * t);
        z = worldZ(shot.y + (shot.ty - shot.y) * t);
        y = 0.75 * (1 - t) + Math.sin(t * Math.PI) * 2.3 + 0.1;
        size = 0.12;
        decals.add(RANGE, worldX(shot.tx), 0.05, worldZ(shot.ty), shot.splash, tint, 0.55 * t);
      } else {
        x = worldX(shot.x);
        z = worldZ(shot.y);
        y = 0.35 + 0.7 * Math.max(0, 1 - shot.age * 5); // von der Turmspitze zum Ziel absinken
        size = shot.strong ? 0.1 : 0.06;
        decals.add(GLOW, x, 0.04, z, 0.4, tint, 0.4);
      }
      orbs.setMatrixAt(n, m4.compose(v.set(x, y, z), q.identity(), v2.set(size, size, size)));
      orbs.setColorAt(n, tint);
      n += 1;
      if (Math.random() < dt * 50) particles.add(x, y, z, 0, 0, 0, size * 2, tint, 1.2, 0.28);
      if (n >= 90) break;
    }
    orbs.count = n;
    orbs.visible = n > 0;
    orbs.instanceMatrix.needsUpdate = true;
    orbs.instanceColor.needsUpdate = true;
  }

  // --- Auswahl ---

  function drawSelection(run, ui) {
    const { tile, kind, tower } = ui;
    if (ui.places) {
      const pulse = 0.5 + Math.sin(clock * 3) * 0.12;
      for (const s of spots) {
        if (run.towers.some((t) => t.x === s.x && t.y === s.y)) continue;
        decals.add(TILE, worldX(s.x), surface(s.x, s.y) + 0.03, worldZ(s.y), 0.47, GOOD, pulse * 0.6);
      }
    }
    const key = tile && kind && !tower ? `${kind}` : '';
    if (key !== ghostKey) {
      ghostKey = key;
      ghost.clear();
      if (key) {
        const model = models.towerModel(kind, 1);
        ghost.add(new Mesh(model.base, ghostMaterial));
        if (model.head) {
          const head = new Mesh(model.head, ghostMaterial);
          head.position.y = model.headAt;
          ghost.add(head);
        }
      }
    }
    if (!tile) return;
    const x = worldX(tile.x);
    const z = worldZ(tile.y);
    const y = surface(tile.x, tile.y);
    ghost.position.set(x, y + 0.02 + Math.sin(clock * 3) * 0.03, z);
    decals.add(TILE, x, y + 0.045, z, 0.52, WARM, 1.5);
    const shown = tower ?? (kind && { kind, level: 1, ...tile });
    if (shown) decals.add(RANGE, x, 0.06, z, game.towerStats(run, shown).range, TOWER_TINT[shown.kind], 0.95);
  }

  // --- Bild ---

  function render(run, dt, alpha = 1, ui = {}) {
    clock += dt;
    models.shared.uTime.value = clock;
    if (run.map !== islandMap) {
      setIsland(run);
      if (!view.menu) view.intro = calm ? 0 : 1;
    }
    for (const batch of [decals, beams, flames, bars]) batch.begin();
    for (const event of run.events) handle(event);
    run.events.length = 0;

    moveCamera(dt);
    facing.copy(camera.quaternion);

    drawTowers(run, dt);
    drawEnemies(run, alpha, dt);
    drawShots(run, alpha, dt);
    drawSelection(run, ui);

    // Leuchtfeuer: Größe zeigt die verbliebenen Leben
    const life = MathUtils.clamp(run.lives / 15, 0, 1.3);
    hurtFlash = Math.max(0, hurtFlash - dt * 2);
    const flicker = 0.92 + Math.sin(clock * 11) * 0.05 + Math.sin(clock * 23.7) * 0.03;
    const b = beacon.position;
    c.copy(FIRE).lerp(RED, hurtFlash);
    if (life > 0) {
      const size = 0.65 + life * 0.75;
      flames.add(b.x, 1.36, b.z, size, facing, c, 1.05, 0.1);
      flames.add(b.x, 1.38, b.z, size * 0.7, facing, WARM, 0.6, 0.6);
      decals.add(GLOW, b.x, 0.05, b.z, 3.2 * flicker, hurtFlash ? RED : WARM, 0.22 * life);
      v.set(b.x, 2.1, b.z);
      v2.set(b.x, 16, b.z);
      beams.line(v, v2, 0.1 * life + 0.03, WARM, 0.05 + hurtFlash * 0.3);
      if (Math.random() < dt * 14) particles.add(b.x + (Math.random() - 0.5) * 0.4, 1.7, b.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, 1.1, (Math.random() - 0.5) * 0.3, 0.09, WARM, 2, 1.7);
    }
    beaconLight.intensity = theme.beacon * life * flicker + hurtFlash * 20;
    beaconLight.color.copy(WARM).lerp(RED, hurtFlash);
    flash.intensity = Math.max(0, flash.intensity - flash.intensity * dt * 9);

    // Lichter wandern den Weg entlang und zeigen die Laufrichtung
    if (run.phase === 'build' && !view.menu) {
      const end = islandMap.path.length - 1;
      for (let i = 0; i < 4; i += 1) {
        const at = game.pathAt(run, ((clock * 1.7 + (i * end) / 4) % end));
        decals.add(GLOW, worldX(at.x), 0.05, worldZ(at.y), 0.42, VIOLET, 1.1);
      }
    }
    const portalGlow = run.phase === 'wave' ? 1 : 0.55;
    decals.add(GLOW, portal.position.x, 0.03, portal.position.z + 0.3, 1.5, VIOLET, portalGlow);
    c.set(theme.crystal);
    for (const [x, , z] of veinSpots) decals.add(GLOW, x, 0.03, z, 0.8, c, 0.4 + Math.sin(clock * 1.6 + x) * 0.1);

    floating.forEach((f, i) => {
      q.setFromAxisAngle(models.UP, f.turn + clock * 0.04);
      floatingMesh.setMatrixAt(i, m4.compose(v.set(f.x, f.y + Math.sin(clock * 0.5 + f.phase) * 0.18, f.z), q, v2.set(...f.scale)));
    });
    floatingMesh.instanceMatrix.needsUpdate = true;

    for (let i = waves.length - 1; i >= 0; i -= 1) {
      const w = waves[i];
      w.age += dt;
      const t = w.age / w.life;
      if (t >= 1) waves.splice(i, 1);
      else decals.add(WAVE, w.x, 0.07, w.z, w.radius * (1 - (1 - t) ** 2.5) * 1.2, w.color, 1.5 * (1 - t));
    }
    for (let i = bolts.length - 1; i >= 0; i -= 1) {
      const bolt = bolts[i];
      bolt.age += dt;
      if (bolt.age > 0.2) { bolts.splice(i, 1); continue; }
      for (let p = 1; p < bolt.points.length; p += 1) beams.bolt(bolt.points[p - 1], bolt.points[p], TOWER_TINT.donner, (bolt.faint ? 0.5 : 2) * (1 - bolt.age / 0.2));
    }
    particles.update(dt);
    for (const batch of [decals, beams, flames, bars]) batch.end();

    renderer.info.reset();
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  }

  // --- Vorschaubilder für die Bedienung ---

  /** Kleine Bilder aller Türme und Schatten: { funke: 'data:...', ... } */
  function thumbnails(size = 144) {
    const stage = new Scene();
    const key = new DirectionalLight('#fff2dd', 3);
    key.position.set(-2, 4, 3);
    stage.add(key, new HemisphereLight('#a9bcff', '#4a3a6a', 2.4));
    const lens = new PerspectiveCamera(24, 1, 0.1, 20);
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
    const tone = (x) => Math.round(255 * Math.min(1, (x / (1 + x * 0.35)) * 1.1) ** (1 / 2.2));
    const oldClear = renderer.getClearAlpha();
    const take = (group, middle, distance) => {
      stage.add(group);
      lens.position.set(distance * 0.42, middle + distance * 0.42, distance * 0.8);
      lens.lookAt(0, middle, 0);
      renderer.setRenderTarget(shot);
      renderer.setClearAlpha(0);
      renderer.clear();
      renderer.render(stage, lens);
      renderer.readRenderTargetPixels(shot, 0, 0, size, size, pixels);
      renderer.setRenderTarget(null);
      stage.remove(group);
      const image = pen.createImageData(size, size);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const a = ((size - 1 - y) * size + x) * 4;
          const b = (y * size + x) * 4;
          for (let k = 0; k < 3; k += 1) image.data[b + k] = tone(half(pixels[a + k]));
          image.data[b + 3] = Math.min(255, half(pixels[a + 3]) * 255);
        }
      }
      pen.putImageData(image, 0, 0);
      return sheet.toDataURL();
    };
    const result = {};
    for (const { id } of TOWERS) {
      const model = models.towerModel(id, 2);
      const group = new Group();
      const head = new Mesh(model.head ?? model.base, solid);
      head.position.y = model.head ? model.headAt : 0;
      head.rotation.y = 0.5;
      group.add(new Mesh(model.base, solid), head);
      result[id] = take(group, 0.64, 4);
    }
    for (const { id, boss } of ENEMIES) {
      result[id] = take(new Group().add(new Mesh(enemyMeshes[id].geometry, enemyMaterial)), HEIGHT[id] * (id === 'schwarm' ? 0.65 : 0.48), boss ? 5.4 : id === 'schwarm' ? 1.7 : 2.4);
    }
    result.beacon = take(new Group().add(new Mesh(beacon.geometry, solid)), 0.8, 4.6);
    shot.dispose();
    renderer.setClearAlpha(oldClear);
    return result;
  }

  return {
    render,
    resize,
    setQuality,
    thumbnails,
    setMenu(menu) {
      // Danach muss resize folgen, es richtet die Kamera neu ein
      if (view.menu && !menu) view.intro = calm ? 0 : 1;
      Object.assign(view, { menu, zoom: 1, panX: 0, panZ: 0 });
    },
    /** Brauchbares Feld, das einem Bildschirmpunkt am nächsten liegt; knapp daneben zählt auch. */
    pick(px, py, usable) {
      const hit = groundAt(px, py);
      if (!hit) return null;
      const hx = hit.x + (W - 1) / 2;
      const hy = hit.z + (H - 1) / 2;
      let best = null;
      let least = 0.95;
      for (let y = Math.round(hy) - 1; y <= Math.round(hy) + 1; y += 1) {
        for (let x = Math.round(hx) - 1; x <= Math.round(hx) + 1; x += 1) {
          const gap = Math.max(Math.abs(x - hx), Math.abs(y - hy));
          if (gap < least && usable(x, y)) {
            least = gap;
            best = { x, y };
          }
        }
      }
      return best;
    },
    screenOf(x, y) {
      v.set(worldX(x), 0, worldZ(y)).project(camera);
      return { x: ((v.x + 1) / 2) * view.width, y: ((1 - v.y) / 2) * view.height };
    },
    /** Verschiebt die Karte so, dass der Boden unter dem Finger bleibt. */
    drag(fromX, fromY, toX, toY) {
      const a = groundAt(fromX, fromY);
      const b = groundAt(toX, toY);
      if (!a || !b) return;
      view.panX += a.x - b.x;
      view.panZ += a.z - b.z;
      limitPan();
    },
    zoom(factor) {
      view.zoom = MathUtils.clamp(view.zoom * factor, 1, 2.6);
      limitPan();
    },
    get zoomed() { return view.zoom > 1.01; },
    get info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  };
}

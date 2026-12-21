import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EPOCHS, clamp, distance2D, nextEpoch, makeRng, getUpgrades, formatTime } from './logic.js';
import './style.css';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070d);
scene.fog = new THREE.FogExp2(0x05070d, 0.025);

const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
const cameraBase = new THREE.Vector3(12, 14, 12);
camera.position.copy(cameraBase);
camera.lookAt(0, 0, 0);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.65, 0.5, 0.85);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const hemisphere = new THREE.HemisphereLight(0xbfdbfe, 0x1f2937, 1.1);
scene.add(hemisphere);
const ambient = new THREE.AmbientLight(0xffffff, 0.25);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -16;
sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16;
sun.shadow.camera.bottom = -16;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 50;
scene.add(sun);

const worldGroup = new THREE.Group();
scene.add(worldGroup);

const ui = {
  overlay: document.getElementById('overlay'),
  title: document.getElementById('overlay-title'),
  subtitle: document.getElementById('overlay-subtitle'),
  text: document.getElementById('overlay-text'),
  content: document.getElementById('overlay-content'),
  primary: document.getElementById('primary-button'),
  hud: document.getElementById('hud'),
  hearts: document.getElementById('hearts'),
  epochLabel: document.getElementById('epoch-label'),
  objectiveText: document.getElementById('objective-text'),
  photosLabel: document.getElementById('photos-label'),
  seedLabel: document.getElementById('seed-label'),
  sleepBar: document.getElementById('sleep-bar'),
  hungerBar: document.getElementById('hunger-bar'),
  diaperBar: document.getElementById('diaper-bar'),
  timeBar: document.getElementById('time-bar'),
  toolsLabel: document.getElementById('tools-label'),
  message: document.getElementById('message')
};

const META_KEY = 'bobo-zeitreise-meta-v1';

function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { photos: Array.isArray(parsed.photos) ? parsed.photos : [] };
    }
  } catch (error) {
    return { photos: [] };
  }
  return { photos: [] };
}

const state = {
  mode: 'start',
  meta: loadMeta(),
  player: null,
  bobo: null,
  boboVisual: null,
  epochIndex: 0,
  epoch: EPOCHS[0],
  obstacles: [],
  enemies: [],
  particles: [],
  keys: {},
  time: 0,
  lastTime: 0,
  runTime: 0,
  health: 3,
  maxHealth: 3,
  bobo: {
    sleep: 20,
    hunger: 20,
    diaper: 20,
    stress: 10,
    timeCharge: 0
  },
  tools: { pacifier: 3, bottle: 2, diaper: 2, toy: 2 },
  noise: 0,
  seed: 1,
  rng: makeRng(1),
  objective: null,
  objectiveMesh: null,
  distraction: null,
  messageTimer: 0,
  shake: 0,
  hitStop: 0,
  audioCtx: null
};

function saveMeta() {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(state.meta));
  } catch (error) {
    return;
  }
}

function showOverlay(title, subtitle, text, primaryLabel, primaryAction, extraButtons = []) {
  ui.title.textContent = title;
  ui.subtitle.textContent = subtitle;
  ui.text.textContent = text;
  ui.content.innerHTML = '';
  ui.primary.textContent = primaryLabel || '';
  ui.primary.style.display = primaryLabel ? '' : 'none';
  ui.primary.onclick = primaryAction || null;
  for (const button of extraButtons) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = button.label;
    element.onclick = button.action;
    ui.content.appendChild(element);
  }
  ui.overlay.classList.remove('hidden');
}

function hideOverlay() {
  ui.overlay.classList.add('hidden');
}

function showMessage(text, seconds = 2.5) {
  ui.message.textContent = text;
  ui.message.classList.remove('hidden');
  state.messageTimer = seconds;
}

function ensureAudio() {
  if (!state.audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) state.audioCtx = new AudioContextClass();
  }
}

function playTone(frequency, duration = 0.15, type = 'sine', volume = 0.04) {
  if (!state.audioCtx) return;
  const oscillator = state.audioCtx.createOscillator();
  const gain = state.audioCtx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, state.audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, state.audioCtx.currentTime + duration);
  oscillator.connect(gain);
  gain.connect(state.audioCtx.destination);
  oscillator.start();
  oscillator.stop(state.audioCtx.currentTime + duration);
}

function makeNoiseTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 110 + Math.floor(Math.random() * 80);
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  return texture;
}

const noiseTexture = makeNoiseTexture();

function disposeGroup(group) {
  group.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
      else object.material.dispose();
    }
  });
  group.clear();
}

function clearWorld() {
  for (const particle of state.particles) {
    scene.remove(particle.mesh);
    particle.mesh.geometry.dispose();
    particle.mesh.material.dispose();
  }
  state.particles = [];
  disposeGroup(worldGroup);
  state.obstacles = [];
  state.enemies = [];
  state.distraction = null;
  state.objective = null;
  state.objectiveMesh = null;
}

function addObstacle(mesh) {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  state.obstacles.push({
    minX: box.min.x,
    maxX: box.max.x,
    minZ: box.min.z,
    maxZ: box.max.z
  });
}

function randomPosition(rng, minDistanceFromPlayer = 3) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const x = (rng() - 0.5) * 18;
    const z = (rng() - 0.5) * 18;
    if (state.player && Math.hypot(x - state.player.position.x, z - state.player.position.z) < minDistanceFromPlayer) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(4, 0, -4);
}

function isPositionFree(position, radius = 0.8) {
  return !state.obstacles.some((obstacle) =>
    position.x > obstacle.minX - radius &&
    position.x < obstacle.maxX + radius &&
    position.z > obstacle.minZ - radius &&
    position.z < obstacle.maxZ + radius
  );
}

function createGround(epoch) {
  const geometry = new THREE.PlaneGeometry(30, 30, 1, 1);
  const material = new THREE.MeshStandardMaterial({
    color: epoch.ground,
    roughness: 0.88,
    metalness: 0.05,
    bumpMap: noiseTexture,
    bumpScale: 0.035,
    roughnessMap: noiseTexture
  });
  const ground = new THREE.Mesh(geometry, material);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  worldGroup.add(ground);
}

function createRock(position, color = 0x6b7280, scale = 1) {
  const geometry = new THREE.DodecahedronGeometry(0.7 * scale, 0);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.05, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.position.y = 0.45 * scale;
  mesh.rotation.set(Math.random(), Math.random(), Math.random());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  worldGroup.add(mesh);
  addObstacle(mesh);
}

function createTree(position) {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.24, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x5b3a29, roughness: 0.9 })
  );
  trunk.position.y = 0.9;
  const leaves = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85, flatShading: true })
  );
  leaves.position.y = 2.4;
  group.add(trunk, leaves);
  group.position.copy(position);
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  worldGroup.add(group);
  addObstacle(group);
}

function createColumn(position) {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xd6c7a1, roughness: 0.75, metalness: 0.05 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 1.1), material);
  base.position.y = 0.125;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 3.2, 12), material);
  column.position.y = 1.85;
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 1.1), material);
  top.position.y = 3.55;
  group.add(base, column, top);
  group.position.copy(position);
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  worldGroup.add(group);
  addObstacle(group);
}

function createLunarLander(position) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.1, 1.8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.75 })
  );
  body.position.y = 1.2;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 })
  );
  dome.position.y = 2.0;
  group.add(body, dome);
  for (const x of [-0.8, 0.8]) {
    for (const z of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.8 })
      );
      leg.position.set(x, 0.55, z);
      leg.rotation.z = x > 0 ? -0.25 : 0.25;
      group.add(leg);
    }
  }
  group.position.copy(position);
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  worldGroup.add(group);
  addObstacle(group);
}

function createProps(epoch, rng) {
  const count = 12;
  for (let i = 0; i < count; i += 1) {
    const position = randomPosition(rng, 3);
    if (epoch.id === 'stone-age') {
      if (i % 3 === 0) createTree(position);
      else createRock(position, 0x6b5847, 0.8 + rng() * 0.7);
    } else if (epoch.id === 'rome') {
      if (i % 4 === 0) createRock(position, 0x8a8175, 0.7 + rng() * 0.5);
      else createColumn(position);
    } else {
      if (i % 5 === 0) createLunarLander(position);
      else createRock(position, 0x64748b, 0.7 + rng() * 0.8);
    }
  }
}

function createObjective(epoch, rng) {
  let position = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const candidate = randomPosition(rng, 4);
    if (isPositionFree(candidate)) {
      position = candidate;
      break;
    }
  }
  if (!position) position = new THREE.Vector3(0, 0, 0);
  position.y = 0.06;
  const material = new THREE.MeshStandardMaterial({
    color: epoch.accent,
    emissive: epoch.accent,
    emissiveIntensity: 2.2,
    roughness: 0.3,
    metalness: 0.2
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.09, 8, 32), material);
  ring.rotation.x = Math.PI / 2;
  ring.position.copy(position);
  worldGroup.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 3.2, 8),
    new THREE.MeshBasicMaterial({ color: epoch.accent, transparent: true, opacity: 0.28 })
  );
  beam.position.copy(position);
  beam.position.y = 1.6;
  worldGroup.add(beam);
  const light = new THREE.PointLight(epoch.accent, 3, 7);
  light.position.copy(position);
  light.position.y = 1.2;
  worldGroup.add(light);
  state.objective = position;
  state.objectiveMesh = ring;
}

function createPlayer() {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55, metalness: 0.05 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.72, 4, 10), cloth);
  body.position.y = 1.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 18), skin);
  head.position.y = 1.85;
  const legLeft = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 4, 8), dark);
  legLeft.position.set(-0.18, 0.45, 0);
  const legRight = legLeft.clone();
  legRight.position.x = 0.18;
  const armLeft = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.55, 4, 8), skin);
  armLeft.position.set(-0.45, 1.15, 0.1);
  armLeft.rotation.z = -0.35;
  const armRight = armLeft.clone();
  armRight.position.x = 0.45;
  armRight.rotation.z = 0.35;

  group.add(body, head, legLeft, legRight, armLeft, armRight);
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  group.userData.legs = [legLeft, legRight];
  group.userData.arms = [armLeft, armRight];
  scene.add(group);
  return group;
}

function createBobo() {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.65 });
  const onesie = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.28, 4, 10), onesie);
  body.position.y = 0.28;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 18), skin);
  head.position.y = 0.68;
  const eyeLeft = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), dark);
  eyeLeft.position.set(-0.09, 0.72, 0.24);
  const eyeRight = eyeLeft.clone();
  eyeRight.position.x = 0.09;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x5b3a29, roughness: 0.9 })
  );
  hair.position.set(0.05, 0.94, 0);

  group.add(body, head, eyeLeft, eyeRight, hair);
  group.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });

  const light = new THREE.PointLight(0xf472b6, 0.6, 4);
  light.position.y = 0.8;
  group.add(light);
  group.userData.light = light;
  group.userData.head = head;
  group.userData.body = body;
  return group;
}

function attachBobo() {
  if (state.boboVisual) {
    state.player.remove(state.boboVisual);
  }
  const bobo = createBobo();
  bobo.position.set(0.38, 0.95, 0.28);
  bobo.rotation.y = -0.4;
  state.player.add(bobo);
  state.boboVisual = bobo;
}

function createEnemy(type, position) {
  const group = new THREE.Group();
  if (type === 'Raubtier') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.9, flatShading: true });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.8, 4, 8), fur);
    body.rotation.z = Math.PI / 2;
    body.position.y = 0.55;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), fur);
    head.position.set(0.75, 0.65, 0);
    group.add(body, head);
  } else if (type === 'Kultist') {
    const robe = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 10), robe);
    body.position.y = 0.9;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), robe);
    hood.position.y = 1.85;
    group.add(body, hood);
  } else {
    const suit = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.25 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.75, 4, 10), suit);
    body.position.y = 1.0;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 16), suit);
    helmet.position.y = 1.75;
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.9 })
    );
    visor.position.set(0, 1.75, 0.22);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.3), suit);
    pack.position.set(0, 1.1, -0.35);
    group.add(body, helmet, visor, pack);
  }
  group.position.copy(position);
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  worldGroup.add(group);
  return {
    type,
    group,
    speed: type === 'Astronaut' ? 2.2 : type === 'Kultist' ? 1.8 : 2.0,
    state: 'patrol',
    target: randomPosition(state.rng, 0),
    think: 2 + Math.random() * 2,
    cooldown: 0
  };
}

function spawnEnemies(epoch) {
  const count = epoch.id === 'moon' ? 3 : 2;
  for (let i = 0; i < count; i += 1) {
    const position = randomPosition(state.rng, 5);
    state.enemies.push(createEnemy(epoch.enemy, position));
  }
}

function loadEpoch(index) {
  clearWorld();
  state.epochIndex = index;
  state.epoch = EPOCHS[index];
  state.rng = makeRng((state.seed + index * 7919) >>> 0);
  scene.background = new THREE.Color(state.epoch.fog);
  scene.fog.color.set(state.epoch.fog);
  scene.fog.density = state.epoch.id === 'moon' ? 0.014 : 0.024;
  sun.color.set(state.epoch.accent);
  createGround(state.epoch);
  createProps(state.epoch, state.rng);
  createObjective(state.epoch, state.rng);
  spawnEnemies(state.epoch);
  if (state.player) state.player.position.set(0, 0, 6);
  showMessage(`Epoche: ${state.epoch.name}`, 3);
  updateHUD();
}

function createRunState() {
  const upgrades = getUpgrades(state.meta.photos);
  state.maxHealth = upgrades.extraHeart ? 4 : 3;
  state.health = state.maxHealth;
  state.tools = {
    pacifier: upgrades.extraPacifier ? 4 : 3,
    bottle: 2,
    diaper: 2,
    toy: 2
  };
  state.bobo = { sleep: 20, hunger: 20, diaper: 20, stress: 10, timeCharge: 0 };
  state.noise = 0;
  state.runTime = 0;
  state.shake = 0;
  state.hitStop = 0;
}

function startRun() {
  ensureAudio();
  hideOverlay();
  ui.hud.classList.remove('hidden');
  state.seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  createRunState();
  if (state.player) scene.remove(state.player);
  state.player = createPlayer();
  state.player.position.set(0, 0, 6);
  attachBobo();
  loadEpoch(0);
  state.mode = 'playing';
  state.lastTime = performance.now();
  showMessage('Bringe Bobo zu dem leuchtenden Schlafplatz.', 4);
}

function showStart() {
  state.mode = 'start';
  ui.hud.classList.add('hidden');
  const text = `Passe auf Bobo auf, während er durch die Zeit springt.\n\nBeruhige Bobo, nutze die Tools und bringe ihn zu den leuchtenden Schlafplätzen. Jedes secured Foto bleibt als Progress gespeichert.\n\nGesicherte Fotos: ${state.meta.photos.length}`;
  showOverlay('BOBO', 'Zeitreise-Babysitter', text, 'Run starten', startRun);
}

function completeRun() {
  if (state.mode !== 'playing') return;
  if (!state.meta.photos.includes(state.epoch.id)) state.meta.photos.push(state.epoch.id);
  saveMeta();
  state.mode = 'victory';
  playTone(660, 0.25, 'sine', 0.06);
  showOverlay(
    'Erinnerungsfoto gesichert',
    state.epoch.name,
    `Bobo ist sicher. Das Foto von ${state.epoch.name} ist jetzt in deiner Sammlung.\n\nGesicherte Fotos: ${state.meta.photos.length}`,
    'Nochn Run',
    startRun
  );
}

function gameOver() {
  if (state.mode !== 'playing') return;
  state.mode = 'gameover';
  playTone(110, 0.4, 'sawtooth', 0.05);
  showOverlay(
    'Bobo ist überreizt',
    'Der Zeitsprung geht schief',
    'Du wachst im Kinderzimmer auf. Bobo schläft jetzt endlich.\n\nGesicherte Fotos: ' + state.meta.photos.length,
    'Nochn Run',
    startRun
  );
}

function pause() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  showOverlay('Pause', 'Bobo wartet', 'Der Zeitfluss ist angehalten.', 'Weiter', resume);
}

function resume() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  hideOverlay();
  state.lastTime = performance.now();
}

function usePacifier() {
  if (state.mode !== 'playing' || state.tools.pacifier <= 0) return;
  state.tools.pacifier -= 1;
  state.bobo.stress = clamp(state.bobo.stress - 35, 0, 100);
  state.bobo.timeCharge = clamp(state.bobo.timeCharge - 25, 0, 100);
  showMessage('Schnuller: Bobo beruhigt sich.', 2);
  playTone(440, 0.12, 'sine', 0.04);
}

function useBottle() {
  if (state.mode !== 'playing' || state.tools.bottle <= 0) return;
  state.tools.bottle -= 1;
  state.bobo.hunger = 0;
  state.bobo.stress = clamp(state.bobo.stress - 15, 0, 100);
  showMessage('Flasche: Bobo ist satt.', 2);
  playTone(520, 0.12, 'sine', 0.04);
}

function useDiaper() {
  if (state.mode !== 'playing' || state.tools.diaper <= 0) return;
  state.tools.diaper -= 1;
  state.bobo.diaper = 0;
  state.bobo.stress = clamp(state.bobo.stress - 10, 0, 100);
  showMessage('Windel gewechselt. Nächster Notfall wird vorher angezeigt.', 2.5);
  playTone(480, 0.12, 'sine', 0.04);
}

function useToyCar() {
  if (state.mode !== 'playing' || state.tools.toy <= 0) return;
  state.tools.toy -= 1;
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(state.player.quaternion);
  const position = state.player.position.clone().add(direction.multiplyScalar(2));
  position.y = 0.12;
  const car = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.18, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.4 })
  );
  car.position.copy(position);
  car.castShadow = true;
  worldGroup.add(car);
  state.distraction = { position: position.clone(), life: 5, mesh: car };
  state.noise = clamp(state.noise + 25, 0, 100);
  showMessage('Spielzeugauto: Ablenkung für 5 Sekunden.', 2);
  playTone(600, 0.1, 'square', 0.03);
}

function triggerTimeJump() {
  if (state.mode !== 'playing') return;
  const next = nextEpoch(state.epochIndex);
  state.shake = 0.8;
  state.hitStop = 0.12;
  spawnParticles(state.player.position.clone().setY(1), state.epoch.accent, 28);
  playTone(180, 0.35, 'sawtooth', 0.05);
  state.bobo.timeCharge = 0;
  state.bobo.stress = clamp(state.bobo.stress + 15, 0, 100);
  loadEpoch(next);
}

function spawnParticles(position, color, count = 18) {
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.05 + Math.random() * 0.05, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
    );
    mesh.position.copy(position);
    scene.add(mesh);
    state.particles.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3 + 1, (Math.random() - 0.5) * 4),
      life: 0.8 + Math.random() * 0.6,
      maxLife: 1.4
    });
  }
}

function updateParticles(dt) {
  for (const particle of state.particles) {
    particle.life -= dt;
    particle.velocity.y -= 4 * dt;
    particle.mesh.position.addScaledVector(particle.velocity, dt);
    particle.mesh.material.opacity = Math.max(0, particle.life / particle.maxLife);
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      particle.mesh.geometry.dispose();
      particle.mesh.material.dispose();
    }
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
}

function resolveCollisions(position, radius = 0.35) {
  for (const obstacle of state.obstacles) {
    const closestX = clamp(position.x, obstacle.minX, obstacle.maxX);
    const closestZ = clamp(position.z, obstacle.minZ, obstacle.maxZ);
    const dx = position.x - closestX;
    const dz = position.z - closestZ;
    const dist = Math.hypot(dx, dz);
    if (dist < radius) {
      if (dist === 0) {
        const left = position.x - obstacle.minX;
        const right = obstacle.maxX - position.x;
        const top = position.z - obstacle.minZ;
        const bottom = obstacle.maxZ - position.z;
        const min = Math.min(left, right, top, bottom);
        if (min === left) position.x = obstacle.minX - radius;
        else if (min === right) position.x = obstacle.maxX + radius;
        else if (min === top) position.z = obstacle.minZ - radius;
        else position.z = obstacle.maxZ + radius;
      } else {
        position.x = closestX + (dx / dist) * radius;
        position.z = closestZ + (dz / dist) * radius;
      }
    }
  }
  position.x = clamp(position.x, -11, 11);
  position.z = clamp(position.z, -11, 11);
}

function updatePlayer(dt) {
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const move = new THREE.Vector3();
  if (state.keys.w || state.keys.arrowup) move.add(forward);
  if (state.keys.s || state.keys.arrowdown) move.sub(forward);
  if (state.keys.d || state.keys.arrowright) move.add(right);
  if (state.keys.a || state.keys.arrowleft) move.sub(right);
  const moving = move.lengthSq() > 0;
  if (moving) {
    move.normalize();
    const speed = 3.2;
    state.player.position.addScaledVector(move, speed * dt);
    resolveCollisions(state.player.position);
    state.player.rotation.y = Math.atan2(move.x, move.z);
    const legs = state.player.userData.legs || [];
    legs.forEach((leg, index) => {
      leg.rotation.x = Math.sin(state.time * 10 + index * Math.PI) * 0.45;
    });
  } else {
    const legs = state.player.userData.legs || [];
    legs.forEach((leg) => {
      leg.rotation.x *= 0.85;
    });
  }
}

function updateBobo(dt) {
  const bobo = state.bobo;
  bobo.sleep = clamp(bobo.sleep + dt * 1.1, 0, 100);
  bobo.hunger = clamp(bobo.hunger + dt * 0.8, 0, 100);
  bobo.diaper = clamp(bobo.diaper + dt * 0.6, 0, 100);
  const needPressure = Math.max(bobo.sleep, bobo.hunger, bobo.diaper);
  if (needPressure > 70) bobo.stress = clamp(bobo.stress + dt * 4, 0, 100);
  else bobo.stress = clamp(bobo.stress - dt * 1.5, 0, 100);
  bobo.timeCharge = clamp(bobo.timeCharge + dt * (1.5 + bobo.stress * 0.045), 0, 100);
  if (bobo.timeCharge >= 100) triggerTimeJump();
  if (bobo.stress >= 100) gameOver();

  if (state.boboVisual) {
    const visual = state.boboVisual;
    visual.userData.light.intensity = 0.4 + (bobo.timeCharge / 100) * 2.2;
    visual.rotation.z = Math.sin(state.time * 8) * 0.06 * (bobo.stress / 100);
    visual.position.y = 0.95 + (bobo.stress > 70 ? Math.abs(Math.sin(state.time * 12)) * 0.06 : 0);
  }
}

function updateEnemies(dt) {
  for (const enemy of state.enemies) {
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    const playerDistance = distance2D(enemy.group.position, state.player.position);
    const detection = 3.5 + state.noise * 0.04;

    if (state.distraction && state.distraction.life > 0) {
      enemy.state = 'investigate';
      enemy.target = state.distraction.position;
    } else if (playerDistance < detection || (enemy.type === 'Astronaut' && state.bobo.stress > 60)) {
      enemy.state = 'chase';
      enemy.target = state.player.position;
    } else {
      enemy.think -= dt;
      if (enemy.state === 'chase') enemy.state = 'patrol';
      if (!enemy.target || enemy.think <= 0 || distance2D(enemy.group.position, enemy.target) < 0.5) {
        enemy.target = randomPosition(state.rng, 0);
        enemy.think = 2 + Math.random() * 3;
      }
    }

    if (enemy.target) {
      const dx = enemy.target.x - enemy.group.position.x;
      const dz = enemy.target.z - enemy.group.position.z;
      const length = Math.hypot(dx, dz);
      if (length > 0.1) {
        const speed = enemy.speed * (enemy.state === 'chase' ? 1 : 0.55);
        enemy.group.position.x += (dx / length) * speed * dt;
        enemy.group.position.z += (dz / length) * speed * dt;
        resolveCollisions(enemy.group.position, 0.4);
        enemy.group.rotation.y = Math.atan2(dx, dz);
      }
    }

    if (playerDistance < 0.85 && enemy.cooldown <= 0) {
      enemy.cooldown = 1.4;
      state.health -= 1;
      state.bobo.stress = clamp(state.bobo.stress + 18, 0, 100);
      state.shake = 0.35;
      state.hitStop = 0.06;
      playTone(90, 0.18, 'square', 0.05);
      showMessage(`${enemy.type} hat dich erwischt.`, 2);
      const dx = state.player.position.x - enemy.group.position.x;
      const dz = state.player.position.z - enemy.group.position.z;
      const length = Math.hypot(dx, dz) || 1;
      state.player.position.x += (dx / length) * 0.8;
      state.player.position.z += (dz / length) * 0.8;
      resolveCollisions(state.player.position);
      if (state.health <= 0) gameOver();
    }
  }
}

function updateDistraction(dt) {
  if (!state.distraction) return;
  state.distraction.life -= dt;
  if (state.distraction.life <= 0) {
    worldGroup.remove(state.distraction.mesh);
    state.distraction.mesh.geometry.dispose();
    state.distraction.mesh.material.dispose();
    state.distraction = null;
  }
}

function interact() {
  if (state.mode !== 'playing' || !state.objective) return;
  const d = distance2D(state.player.position, state.objective);
  if (d > 1.6) {
    showMessage('Du bist nicht am Schlafplatz.', 2);
    return;
  }
  if (state.bobo.stress > 40) {
    showMessage('Bobo muss erst beruhigt werden.', 2.5);
    return;
  }
  completeRun();
}

function updateObjective(dt) {
  if (!state.objectiveMesh) return;
  const pulse = 1 + Math.sin(state.time * 4) * 0.08;
  state.objectiveMesh.scale.setScalar(pulse);
  state.objectiveMesh.rotation.z += dt * 0.8;
}

function updateHUD() {
  if (!state.player) return;
  ui.hearts.textContent = '♥'.repeat(Math.max(0, state.health)) + '♡'.repeat(Math.max(0, state.maxHealth - state.health));
  ui.epochLabel.textContent = state.epoch.name;
  ui.objectiveText.textContent = `${state.epoch.rule}\nZiel: Schlafplatz mit ruhigem Bobo erreichen.`;
  ui.photosLabel.textContent = `FOTOS: ${state.meta.photos.length}`;
  ui.seedLabel.textContent = `SEED ${state.seed}`;
  ui.sleepBar.style.width = `${state.bobo.sleep}%`;
  ui.hungerBar.style.width = `${state.bobo.hunger}%`;
  ui.diaperBar.style.width = `${state.bobo.diaper}%`;
  ui.timeBar.style.width = `${state.bobo.timeCharge}%`;
  ui.toolsLabel.innerHTML = `Space Schnuller (${state.tools.pacifier})<br>F Flasche (${state.tools.bottle})<br>C Windel (${state.tools.diaper})<br>T Spielzeugauto (${state.tools.toy})`;
}

function update(dt) {
  state.runTime += dt;
  state.noise = Math.max(0, state.noise - dt * 5);
  if (state.messageTimer > 0) {
    state.messageTimer -= dt;
    if (state.messageTimer <= 0) ui.message.classList.add('hidden');
  }
  updatePlayer(dt);
  updateBobo(dt);
  updateEnemies(dt);
  updateDistraction(dt);
  updateObjective(dt);
  updateHUD();
}

function animate(timestamp) {
  const rawDt = Math.min((timestamp - state.lastTime) / 1000 || 0, 0.05);
  state.lastTime = timestamp;
  state.time += rawDt;
  let dt = rawDt;
  if (state.hitStop > 0) {
    state.hitStop -= rawDt;
    dt *= 0.15;
  }
  if (state.mode === 'playing') update(dt);
  updateParticles(rawDt);

  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - rawDt * 1.8);
    camera.position.set(
      cameraBase.x + (Math.random() - 0.5) * state.shake,
      cameraBase.y + (Math.random() - 0.5) * state.shake,
      cameraBase.z + (Math.random() - 0.5) * state.shake
    );
  } else {
    camera.position.copy(cameraBase);
  }
  camera.lookAt(0, 0, 0);
  composer.render();
  requestAnimationFrame(animate);
}

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = width / height;
  const frustum = 11;
  camera.left = -frustum * aspect;
  camera.right = frustum * aspect;
  camera.top = frustum;
  camera.bottom = -frustum;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  composer.setSize(width, height);
}

window.addEventListener('resize', onResize);
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  state.keys[key] = true;
  if (key === ' ') usePacifier();
  if (key === 'f') useBottle();
  if (key === 'c') useDiaper();
  if (key === 't') useToyCar();
  if (key === 'e') interact();
  if (key === 'escape') {
    if (state.mode === 'playing') pause();
    else if (state.mode === 'paused') resume();
  }
});
window.addEventListener('keyup', (event) => {
  state.keys[event.key.toLowerCase()] = false;
});

onResize();
showStart();
state.lastTime = performance.now();
requestAnimationFrame(animate);

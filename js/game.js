import * as THREE from 'three';
import { PEER_PREFIX, makeRoomCode } from './shared.js';

// ---------------------------------------------------------------------------
// Scene setup
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const SKY = 0x87b8e8;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 400, 2600);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.5, 6000);

scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a6b3a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(300, 500, 200);
scene.add(sun);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Ground: a big plane with a tiled checker texture so motion is easy to read.
function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5f9a45';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#578f3f';
  g.fillRect(0, 0, 128, 128);
  g.fillRect(128, 128, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(400, 400);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WORLD_SIZE = 20000;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
  new THREE.MeshLambertMaterial({ map: makeGroundTexture() })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Runway at the spawn point.
const runway = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 600),
  new THREE.MeshLambertMaterial({ color: 0x3b3b40 })
);
runway.rotation.x = -Math.PI / 2;
runway.position.set(0, 0.05, -200);
scene.add(runway);
for (let z = 60; z > -460; z -= 40) {
  const stripe = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 18),
    new THREE.MeshBasicMaterial({ color: 0xf2f2f2 })
  );
  stripe.rotation.x = -Math.PI / 2;
  stripe.position.set(0, 0.1, z);
  scene.add(stripe);
}

// Scatter buildings and trees with instancing (cheap to draw).
function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const rand = seededRandom(42);
const dummy = new THREE.Object3D();
const SPREAD = 6000;

function nearRunway(x, z) {
  return Math.abs(x) < 80 && z < 200 && z > -600;
}

const BUILDINGS = 500;
const buildings = new THREE.InstancedMesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshLambertMaterial({ color: 0xffffff }),
  BUILDINGS
);
const buildingColors = [0xd9d4c7, 0xb8c4cf, 0xcfb79b, 0x9aa7b3, 0xe8e2d0];
const colliders = []; // axis-aligned boxes for crash detection
for (let i = 0; i < BUILDINGS; i++) {
  let x, z;
  do {
    x = (rand() - 0.5) * SPREAD;
    z = (rand() - 0.5) * SPREAD;
  } while (nearRunway(x, z));
  const w = 15 + rand() * 35;
  const d = 15 + rand() * 35;
  const h = 20 + Math.pow(rand(), 2) * 160;
  dummy.position.set(x, h / 2, z);
  dummy.scale.set(w, h, d);
  dummy.rotation.set(0, 0, 0);
  dummy.updateMatrix();
  buildings.setMatrixAt(i, dummy.matrix);
  buildings.setColorAt(i, new THREE.Color(buildingColors[i % buildingColors.length]));
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h });
}
scene.add(buildings);

const TREES = 1500;
const trees = new THREE.InstancedMesh(
  new THREE.ConeGeometry(1, 1, 7),
  new THREE.MeshLambertMaterial({ color: 0x2f6b2f }),
  TREES
);
for (let i = 0; i < TREES; i++) {
  let x, z;
  do {
    x = (rand() - 0.5) * SPREAD;
    z = (rand() - 0.5) * SPREAD;
  } while (nearRunway(x, z));
  const s = 4 + rand() * 6;
  dummy.position.set(x, s * 1.2, z);
  dummy.scale.set(s, s * 2.4, s);
  dummy.updateMatrix();
  trees.setMatrixAt(i, dummy.matrix);
}
scene.add(trees);

// A few clouds for altitude reference.
const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
for (let i = 0; i < 60; i++) {
  const cloud = new THREE.Group();
  const puffs = 3 + Math.floor(rand() * 4);
  for (let p = 0; p < puffs; p++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(20 + rand() * 25, 10, 8), cloudMat);
    puff.position.set(p * 30 - puffs * 15, rand() * 10, rand() * 20);
    cloud.add(puff);
  }
  cloud.position.set((rand() - 0.5) * SPREAD, 250 + rand() * 250, (rand() - 0.5) * SPREAD);
  scene.add(cloud);
}

// ---------------------------------------------------------------------------
// The plane (simple low-poly model, nose points to -Z)
// ---------------------------------------------------------------------------
function buildPlane() {
  const plane = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: 0xe8453c });
  const trim = new THREE.MeshLambertMaterial({ color: 0xf5f5f5 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x222222 });

  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 8), body);
  plane.add(fuselage);

  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 1, 10), trim);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = -4.4;
  plane.add(nose);

  const cockpit = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.8, 1.8),
    new THREE.MeshLambertMaterial({ color: 0x6fb7ff, transparent: true, opacity: 0.8 })
  );
  cockpit.position.set(0, 1.1, -1);
  plane.add(cockpit);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.25, 2.2), trim);
  wing.position.set(0, 0.2, -0.8);
  plane.add(wing);

  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 1.2), trim);
  tailWing.position.set(0, 0.3, 3.6);
  plane.add(tailWing);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.8, 1.4), body);
  fin.position.set(0, 1.4, 3.6);
  plane.add(fin);

  const prop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.1), dark);
  prop.position.z = -5;
  plane.add(prop);
  plane.userData.prop = prop;

  return plane;
}

const plane = buildPlane();
scene.add(plane);

// ---------------------------------------------------------------------------
// Flight model (arcade): phone roll sets the bank angle, phone pitch sets the
// climb/dive rate, bank angle turns the plane, throttle sets the speed.
// ---------------------------------------------------------------------------
const MIN_SPEED = 18;   // m/s at zero throttle (gliding)
const MAX_SPEED = 75;   // m/s at full throttle
const STALL_SPEED = 25;
const MAX_BANK = THREE.MathUtils.degToRad(65);
const MAX_PITCH = THREE.MathUtils.degToRad(70);
const PITCH_RATE = 1.0; // rad/s at full stick
const TURN_RATE = 0.9;  // rad/s at full bank

const flight = {
  pos: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 0,
  throttle: 0.6,
  crashedUntil: 0,
};

function respawn() {
  flight.pos.set(0, 120, 300);
  flight.yaw = 0;
  flight.pitch = 0;
  flight.roll = 0;
  flight.speed = 40;
  flight.crashedUntil = 0;
}
respawn();

// Inputs from the phone (already normalized to -1..1 / 0..1 by controller.js).
const phone = { connected: false, roll: 0, pitch: 0, throttle: null, lastSeen: 0 };

// Keyboard fallback for testing without a phone.
const keys = new Set();
window.addEventListener('keydown', (e) => keys.add(e.code));
window.addEventListener('keyup', (e) => keys.delete(e.code));

function keyboardAxis(neg, pos) {
  let v = 0;
  if (neg.some((k) => keys.has(k))) v -= 1;
  if (pos.some((k) => keys.has(k))) v += 1;
  return v;
}

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const forward = new THREE.Vector3();

function hitsBuilding(p) {
  for (const b of colliders) {
    if (p.y < b.h && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ) return true;
  }
  return false;
}

function crash(now) {
  flight.crashedUntil = now + 2000;
  flight.speed = 0;
  document.getElementById('crash').classList.remove('hidden');
}

function updateFlight(dt, now) {
  if (flight.crashedUntil) {
    if (now > flight.crashedUntil) {
      document.getElementById('crash').classList.add('hidden');
      respawn();
    }
    return;
  }

  const phoneFresh = phone.connected && now - phone.lastSeen < 1000;
  const kbRoll = keyboardAxis(['ArrowLeft', 'KeyA'], ['ArrowRight', 'KeyD']);
  const kbPitch = keyboardAxis(['ArrowDown', 'KeyS'], ['ArrowUp', 'KeyW']);
  // Up arrow / W = nose down (like pushing a stick forward).
  const rollIn = THREE.MathUtils.clamp((phoneFresh ? phone.roll : 0) + kbRoll, -1, 1);
  const pitchIn = THREE.MathUtils.clamp((phoneFresh ? phone.pitch : 0) - kbPitch, -1, 1);

  if (phoneFresh && phone.throttle !== null) flight.throttle = phone.throttle;
  const kbThr = keyboardAxis(['ControlLeft', 'ControlRight'], ['ShiftLeft', 'ShiftRight']);
  flight.throttle = THREE.MathUtils.clamp(flight.throttle + kbThr * dt * 0.5, 0, 1);

  // Bank toward the angle the phone is tilted to (smoothed).
  const targetRoll = -rollIn * MAX_BANK;
  flight.roll += (targetRoll - flight.roll) * Math.min(1, dt * 3);

  // Pitch: rate-based, so holding the phone tilted keeps climbing/diving.
  flight.pitch += pitchIn * PITCH_RATE * dt;

  // Below stall speed the nose drops on its own.
  const stall = THREE.MathUtils.clamp((STALL_SPEED - flight.speed) / STALL_SPEED, 0, 1);
  flight.pitch -= stall * 0.8 * dt;
  flight.pitch = THREE.MathUtils.clamp(flight.pitch, -MAX_PITCH, MAX_PITCH);

  // Banking turns the plane.
  flight.yaw += Math.sin(flight.roll) * TURN_RATE * dt;

  // Speed: throttle sets the target, climbing slows you down, diving speeds up.
  const targetSpeed = MIN_SPEED + flight.throttle * (MAX_SPEED - MIN_SPEED);
  flight.speed += (targetSpeed - flight.speed) * Math.min(1, dt * 0.6);
  flight.speed -= Math.sin(flight.pitch) * 9.8 * dt * 0.6;
  flight.speed = Math.max(0, flight.speed);

  euler.set(flight.pitch, flight.yaw, flight.roll, 'YXZ');
  forward.set(0, 0, -1).applyEuler(euler);
  flight.pos.addScaledVector(forward, flight.speed * dt);
  flight.pos.y -= stall * 12 * dt; // sink when too slow

  // Ground contact: a gentle, level touch is a landing; anything else is a crash.
  const GEAR = 1.2;
  if (flight.pos.y < GEAR) {
    const gentle = flight.pitch > -0.2 && Math.abs(flight.roll) < 0.35;
    if (!gentle) return crash(now);
    flight.pos.y = GEAR;
    flight.pitch = Math.max(flight.pitch, 0);
  }
  if (hitsBuilding(flight.pos)) return crash(now);

  // Keep the plane inside the world.
  const LIMIT = WORLD_SIZE / 2 - 500;
  flight.pos.x = THREE.MathUtils.clamp(flight.pos.x, -LIMIT, LIMIT);
  flight.pos.z = THREE.MathUtils.clamp(flight.pos.z, -LIMIT, LIMIT);
  flight.pos.y = Math.min(flight.pos.y, 2000);
}

// Chase camera that follows the plane's heading but not its roll.
const camOffset = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
function updateCamera(dt) {
  const back = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), flight.yaw);
  camOffset.copy(back).multiplyScalar(24);
  camOffset.y = 7 + Math.sin(flight.pitch) * -10;
  camTarget.copy(flight.pos).add(camOffset);
  camTarget.y = Math.max(camTarget.y, 2);
  camera.position.lerp(camTarget, Math.min(1, dt * 4));
  lookTarget.copy(flight.pos).addScaledVector(forward, 10);
  camera.lookAt(lookTarget);
}

const hud = {
  speed: document.getElementById('hud-speed'),
  alt: document.getElementById('hud-alt'),
  thr: document.getElementById('hud-thr'),
  link: document.getElementById('hud-link'),
};

function updateHud(now) {
  hud.speed.textContent = Math.round(flight.speed * 3.6);
  hud.alt.textContent = Math.round(flight.pos.y);
  hud.thr.textContent = Math.round(flight.throttle * 100);
  const live = phone.connected && now - phone.lastSeen < 1000;
  hud.link.textContent = live ? 'Phone: connected' : phone.connected ? 'Phone: no signal' : 'Phone: not connected';
  hud.link.className = live ? 'on' : 'off';
}

// ---------------------------------------------------------------------------
// Pairing: open a PeerJS peer with a short room code, show it as a QR code.
// ---------------------------------------------------------------------------
const pairPanel = document.getElementById('pair');
const peerStatus = document.getElementById('peer-status');
document.getElementById('hide-pair').addEventListener('click', () => pairPanel.classList.add('mini'));

function showRoom(code) {
  const url = new URL('controller.html', window.location.href);
  url.search = '?room=' + code;
  document.getElementById('room-code').textContent = code;
  document.getElementById('controller-url').textContent = url.origin + url.pathname;
  const qr = qrcode(0, 'M');
  qr.addData(url.toString());
  qr.make();
  document.getElementById('qr').innerHTML = qr.createImgTag(5, 0);
}

function openRoom(attempt = 0) {
  const code = makeRoomCode();
  const peer = new Peer(PEER_PREFIX + code);

  peer.on('open', () => {
    showRoom(code);
    peerStatus.textContent = 'Waiting for phone…';
  });

  peer.on('connection', (conn) => {
    conn.on('open', () => {
      phone.connected = true;
      phone.lastSeen = performance.now();
      peerStatus.textContent = 'Phone connected!';
      pairPanel.classList.add('mini');
    });
    conn.on('data', (msg) => {
      if (!msg || msg.type !== 'input') return;
      phone.roll = THREE.MathUtils.clamp(+msg.roll || 0, -1, 1);
      phone.pitch = THREE.MathUtils.clamp(+msg.pitch || 0, -1, 1);
      phone.throttle = typeof msg.throttle === 'number' ? THREE.MathUtils.clamp(msg.throttle, 0, 1) : null;
      phone.lastSeen = performance.now();
      if (msg.reset) respawn();
    });
    conn.on('close', () => {
      phone.connected = false;
      peerStatus.textContent = 'Phone disconnected. Scan again to reconnect.';
      pairPanel.classList.remove('mini');
    });
  });

  peer.on('disconnected', () => {
    // Lost the signaling server; existing phone links keep working.
    // Retry after a pause so a flaky network doesn't cause a reconnect storm.
    setTimeout(() => {
      if (!peer.destroyed && peer.disconnected) peer.reconnect();
    }, 3000);
  });

  peer.on('error', (err) => {
    if (err.type === 'unavailable-id' && attempt < 5) {
      peer.destroy();
      openRoom(attempt + 1);
      return;
    }
    peerStatus.textContent = 'Connection error: ' + err.type + '. Reload the page to retry.';
    console.error(err);
  });
}

if (typeof Peer === 'undefined' || typeof qrcode === 'undefined') {
  peerStatus.textContent = 'Could not load PeerJS/QR libraries. Check your internet connection.';
} else {
  openRoom();
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
camera.position.set(flight.pos.x, flight.pos.y + 7, flight.pos.z + 24);
camera.lookAt(flight.pos);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  updateFlight(dt, now);

  plane.position.copy(flight.pos);
  plane.rotation.set(flight.pitch, flight.yaw, flight.roll, 'YXZ');
  plane.userData.prop.rotation.z += dt * (10 + flight.throttle * 50);

  updateCamera(dt);
  updateHud(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for debugging in the browser console.
window.__flight = { flight, phone, respawn };

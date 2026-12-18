import { PEER_PREFIX, normalizeRoomCode } from './shared.js';

// How far (degrees) you tilt the phone for full input.
const ROLL_RANGE = 40;
const PITCH_RANGE = 30;
const DEAD_ZONE = 0.04;
const SEND_HZ = 30;

const $ = (id) => document.getElementById(id);
const startScreen = $('start-screen');
const flyScreen = $('fly-screen');
const roomInput = $('room-input');
const startStatus = $('start-status');

const params = new URLSearchParams(location.search);
roomInput.value = normalizeRoomCode(params.get('room'));

const state = {
  rollDeg: 0,       // left/right tilt relative to the screen, degrees
  pitchDeg: 0,      // forward/back tilt, degrees (0 = flat, 90 = upright)
  neutralPitch: null,
  neutralRoll: 0,
  throttle: 0.6,
  gotSensor: false,
  resetRequested: false,
};

// ---------------------------------------------------------------------------
// Orientation: turn alpha/beta/gamma into "which way is up" in *screen*
// coordinates, so it works the same in portrait and landscape.
// ---------------------------------------------------------------------------
function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  if (typeof window.orientation === 'number') return window.orientation; // older iOS
  return 0;
}

function onOrientation(e) {
  if (e.beta === null || e.gamma === null) return;
  state.gotSensor = true;
  const b = (e.beta * Math.PI) / 180;
  const g = (e.gamma * Math.PI) / 180;
  // World "up" expressed in device coordinates (x right, y top, z out of screen).
  const ux = -Math.cos(b) * Math.sin(g);
  const uy = Math.sin(b);
  const uz = Math.cos(b) * Math.cos(g);
  // Rotate into screen coordinates for the current screen rotation.
  const a = (screenAngle() * Math.PI) / 180;
  const sx = ux * Math.cos(a) - uy * Math.sin(a);
  const sy = ux * Math.sin(a) + uy * Math.cos(a);
  // Tilting the right edge down moves "up" towards the left edge (sx < 0).
  state.rollDeg = (Math.asin(Math.max(-1, Math.min(1, -sx))) * 180) / Math.PI;
  state.pitchDeg = (Math.atan2(sy, uz) * 180) / Math.PI;
  if (state.neutralPitch === null) calibrate();
}

function calibrate() {
  state.neutralPitch = state.pitchDeg;
  state.neutralRoll = state.rollDeg;
}

function shape(v) {
  const c = Math.max(-1, Math.min(1, v));
  if (Math.abs(c) < DEAD_ZONE) return 0;
  return Math.sign(c) * (Math.abs(c) - DEAD_ZONE) / (1 - DEAD_ZONE);
}

function currentInput() {
  const roll = shape((state.rollDeg - state.neutralRoll) / ROLL_RANGE);
  // Tilting the top towards you (more upright) = pull back = climb.
  const pitch = shape((state.pitchDeg - (state.neutralPitch ?? state.pitchDeg)) / PITCH_RANGE);
  return { roll, pitch };
}

async function requestMotionPermission() {
  // iOS 13+ needs an explicit permission prompt, triggered from a tap.
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    const result = await DOE.requestPermission();
    if (result !== 'granted') throw new Error('Motion access was denied. Allow motion & orientation access for this site (on iPhone: close the tab, open the link again and tap Allow), then try again.');
  }
  if (!DOE) throw new Error('This browser has no motion sensor support.');
  window.addEventListener('deviceorientation', onOrientation);
}

// ---------------------------------------------------------------------------
// Peer-to-peer link to the game
// ---------------------------------------------------------------------------
let conn = null;
let peer = null;

function setLink(on, text) {
  $('link-dot').className = on ? 'on' : '';
  $('link-text').textContent = text;
}

function connect(code) {
  return new Promise((resolve, reject) => {
    if (typeof Peer === 'undefined') return reject(new Error('Could not load PeerJS. Check your internet connection.'));
    peer = new Peer();
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error('Timed out connecting. Is the game page open and is the code right?')); }
    }, 15000);

    peer.on('open', () => {
      conn = peer.connect(PEER_PREFIX + code, { serialization: 'json' });
      conn.on('open', () => {
        settled = true;
        clearTimeout(timeout);
        resolve();
      });
      conn.on('close', () => setLink(false, 'Disconnected from game'));
      conn.on('error', (err) => console.error(err));
    });
    peer.on('error', (err) => {
      console.error(err);
      const msg = err.type === 'peer-unavailable'
        ? 'No game found with that code. Check the code on the game screen.'
        : 'Connection error: ' + err.type;
      if (!settled) { settled = true; clearTimeout(timeout); reject(new Error(msg)); }
      else setLink(false, msg);
    });
  });
}

function startSending() {
  setInterval(() => {
    if (!conn || !conn.open) return;
    const { roll, pitch } = currentInput();
    conn.send({
      type: 'input',
      roll: +roll.toFixed(3),
      pitch: +pitch.toFixed(3),
      throttle: +state.throttle.toFixed(3),
      reset: state.resetRequested,
    });
    state.resetRequested = false;
  }, 1000 / SEND_HZ);
}

// Keep the screen on while flying (where supported).
async function keepAwake() {
  try {
    if ('wakeLock' in navigator) {
      let lock = await navigator.wakeLock.request('screen');
      document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
      });
    }
  } catch (e) {
    console.warn('Wake lock unavailable', e);
  }
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------
$('start-btn').addEventListener('click', async () => {
  const code = normalizeRoomCode(roomInput.value);
  if (!code) { startStatus.textContent = 'Type the room code from the game screen.'; return; }
  startStatus.textContent = 'Starting…';
  $('start-btn').disabled = true;
  try {
    await requestMotionPermission();
    startStatus.textContent = 'Connecting to game…';
    await connect(code);
    startScreen.classList.add('hidden');
    flyScreen.classList.remove('hidden');
    setLink(true, 'Connected · room ' + code);
    keepAwake();
    startSending();
    requestAnimationFrame(drawLoop);
    setTimeout(() => {
      if (!state.gotSensor) setLink(true, 'Connected, but no tilt data. Does this device have a gyroscope?');
    }, 2000);
  } catch (err) {
    startStatus.textContent = err.message;
    $('start-btn').disabled = false;
    if (peer) { peer.destroy(); peer = null; }
  }
});

$('calibrate-btn').addEventListener('click', calibrate);
$('reset-btn').addEventListener('click', () => { state.resetRequested = true; });

// Throttle: drag anywhere on the bar.
const bar = $('throttle');
function setThrottleFromTouch(clientY) {
  const r = bar.getBoundingClientRect();
  state.throttle = Math.max(0, Math.min(1, 1 - (clientY - r.top) / r.height));
}
bar.addEventListener('pointerdown', (e) => {
  bar.setPointerCapture(e.pointerId);
  setThrottleFromTouch(e.clientY);
});
bar.addEventListener('pointermove', (e) => {
  if (bar.hasPointerCapture(e.pointerId)) setThrottleFromTouch(e.clientY);
});

function drawLoop() {
  const { roll, pitch } = currentInput();
  // Artificial horizon preview: shows what the plane will do.
  $('horizon').style.transform = `translateY(${pitch * 30}%) rotate(${-roll * 45}deg)`;
  $('roll-val').textContent = (roll >= 0 ? '+' : '') + roll.toFixed(2);
  $('pitch-val').textContent = (pitch >= 0 ? '+' : '') + pitch.toFixed(2);
  const pct = Math.round(state.throttle * 100);
  $('thr-val').textContent = pct;
  $('throttle-fill').style.height = pct + '%';
  $('throttle-knob').style.top = 100 - pct + '%';
  requestAnimationFrame(drawLoop);
}

// Exposed for debugging / automated tests.
window.__controller = { state, currentInput, onOrientation };

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGuitar, DIM } from './model.js';
import { PARTS, HOTSPOTS, VIEWS, PART_VIEW } from './content.js';
import { GuitarAudio, STRING_AUDIO } from './audio.js';
import { createDestruction } from './destroy.js';
import { CHORDS, SONGS, getChord, chordSVG } from './chords.js';
import { createChordViz } from './chordviz.js';
import { applyHandedness, convertLegacyPoint, RIGHT_HAND, CHORD_POSE } from './handed.js';

const $ = (sel) => document.querySelector(sel);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const stage = $('#stage');
const canvasHost = $('#canvas-host');
const hotspotsLayer = $('#hotspots');

// ---------------------------------------------------------------------------
// Renderer / scene
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
canvasHost.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x100d0a);
scene.fog = new THREE.FogExp2(0x100d0a, 0.00016);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 5, 12000);
camera.position.set(610, 30, 1560);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.75;
controls.panSpeed = 0.7;
controls.minDistance = 330;
controls.maxDistance = 2900;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.target.set(0, 0, 0);
controls.autoRotate = false;
controls.autoRotateSpeed = 0.55;

// Lighting --------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0xfff1dc, 0x2a1b10, 0.42);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff0d8, 1.75);
key.position.set(950, 1200, 1700);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 200;
key.shadow.camera.far = 4200;
key.shadow.camera.left = -900;
key.shadow.camera.right = 900;
key.shadow.camera.top = 1100;
key.shadow.camera.bottom = -1100;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 1.2;
scene.add(key);

const fill = new THREE.DirectionalLight(0xffd9b0, 0.7);
fill.position.set(-1200, 420, 900);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xffe4c4, 1.5);
rim.position.set(-500, -300, -1400);
scene.add(rim);

const rim2 = new THREE.DirectionalLight(0xc9d6ff, 0.35);
rim2.position.set(1100, -900, -700);
scene.add(rim2);

// Camera-following soft key so close-ups from any side stay readable
const camLight = new THREE.DirectionalLight(0xfff2e0, 1.45);
scene.add(camLight);
scene.add(camLight.target);

// Interior fill used in cutaway mode
const insideLight = new THREE.PointLight(0xffd8a0, 0, 900, 1.5);
insideLight.position.set(0, -220, 560);
insideLight.position.set(0, -220, 520);
scene.add(insideLight);

const spot = new THREE.SpotLight(0xffe7c8, 420, 5000, Math.PI / 5, 0.6, 1.5);
spot.position.set(0, 1150, 1300);
spot.target.position.set(0, 0, 0);
scene.add(spot);
scene.add(spot.target);

// Soft floor glow (fake contact shadow under guitar)
{
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 10, 256, 256, 250);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 });
  const floorBlob = new THREE.Mesh(new THREE.PlaneGeometry(1500, 420), mat);
  floorBlob.rotation.x = -Math.PI / 2;
  floorBlob.position.set(0, -540, 0);
  floorBlob.renderOrder = -5;
  scene.add(floorBlob);
  // real shadow catcher
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.34 });
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), shadowMat);
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = -540;
  catcher.receiveShadow = true;
  scene.add(catcher);
}

// ---------------------------------------------------------------------------
// Guitar model
// ---------------------------------------------------------------------------
const guitar = buildGuitar();
applyHandedness(guitar, { right: true });   // right-handed: neck to the left, body to the right
scene.add(guitar);

// Camera views in content.js were authored for the old vertical pose; map them
// into the right-handed layout so every preset frames the same part.
for (const v of Object.values(VIEWS)) {
  v.pos = convertLegacyPoint(v.pos);
  v.target = convertLegacyPoint(v.target);
}
for (const v of Object.values(PART_VIEW)) {
  if (typeof v === 'string' || !Array.isArray(v.pos)) continue;
  v.pos = convertLegacyPoint(v.pos);
  v.target = convertLegacyPoint(v.target);
}
guitar.updateMatrixWorld(true);
const P = guitar.userData.parts;
const D = guitar.userData.dims;
const rootOffsetY = guitar.position.y;

// Apply layer separation to transparent/fading pieces & cutaway hooks
const fadeMats = {
  top: P.matTop, topEdge: P.matTopEdge || P.matTop, rosette: P.matRosette,
  binding: P.matBinding, bridge: P.matBridge, hole: P.matHole, holeWall: P.matHoleWall,
};
Object.values(fadeMats).forEach((m) => { /* keep original transparent flags below */ });
fadeMats.top.transparent = true;
fadeMats.rosette.transparent = true;
fadeMats.binding.transparent = true;
fadeMats.bridge.transparent = true;

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------
const audio = new GuitarAudio();

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  selected: 'overview',
  cutaway: false,
  autoRotate: true,
  cutT: 0, cutFrom: 0, cutStart: 0, // animated 0..1 cutaway amount
  topVisible: 1,
  tuningCents: [0, 0, 0, 0, 0, 0],  // per-string offset from the tuner
  broken: [false, false, false, false, false, false],
  tunerAngle: [0, 0, 0, 0, 0, 0],    // accumulated visual rotation of each tuner
  destroyed: false,
  smash: 0,
  chord: null,
  chordsOpen: false,
  chordTilt: 0, chordTiltFrom: 0, chordTiltStart: 0, // 0..1 guitar rolled toward the player
};
const SNAP_CENTS = 650;             // overstretch threshold at which a string snaps
const TUNER_CENTS_PER_TURN = 160;   // one full paddle turn ~ +1.6 semitones

// UV helpers to restore fading after texture clone quirks
fadeMats.top.uvTransform = undefined;

// ---------------------------------------------------------------------------
// Camera tween
// ---------------------------------------------------------------------------
const tween = {
  active: false, t: 0, dur: 1.1,
  fromPos: new THREE.Vector3(), toPos: new THREE.Vector3(),
  fromTarget: new THREE.Vector3(), toTarget: new THREE.Vector3(),
};
const _v = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _invGuitar = new THREE.Matrix4();
guitar.updateMatrixWorld(true);
_invGuitar.copy(guitar.matrixWorld).invert();

const _up = new THREE.Vector3(0, 1, 0);
function applyLayoutOffset(pos, target) {
  const w = window.innerWidth, h = window.innerHeight;
  const dist = pos.distanceTo(target);
  const pxPerUnit = h / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  if (w <= 1180) {
    // narrow / mobile: lift the subject into the free area above the info panel
    const upShift = (h > w ? 0.17 : 0.1) * h / pxPerUnit;
    pos.y -= upShift; target.y -= upShift;
    return;
  }
  // desktop: centre the subject in the free area to the right of the info panel
  const dir = pos.clone().sub(target).normalize();
  const right = new THREE.Vector3().crossVectors(dir, _up).normalize();
  const shift = 110 / pxPerUnit;
  const lift = 26 / pxPerUnit;
  pos.addScaledVector(right, shift);
  target.addScaledVector(right, shift);
  pos.y += lift; target.y += lift;
}

function goToView(id, { instant = false, dur = 1.15 } = {}) {
  let v = VIEWS[id];
  if (!v) return;
  const aspect = window.innerWidth / window.innerHeight;
  const distScale = aspect < 1.0 ? clamp(1.0 / aspect, 1, 1.85) : 1;
  const target = new THREE.Vector3(...v.target);
  const pos = new THREE.Vector3(...v.pos);
  const dir = pos.clone().sub(target);
  pos.copy(target).add(dir.multiplyScalar(distScale));
  setCamera(pos, target, { instant, dur });
}

function setCamera(pos, target, { instant = false, dur = 1.1, noOffset = false } = {}) {
  if (!noOffset) applyLayoutOffset(pos, target);
  if (instant) {
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.update();
    tween.active = false;
    return;
  }
  tween.fromPos.copy(camera.position);
  tween.toPos.copy(pos);
  tween.fromTarget.copy(controls.target);
  tween.toTarget.copy(target);
  tween.t = 0;
  tween.dur = dur;
  tween.startMs = performance.now();
  tween.active = true;
}

controls.addEventListener('start', () => {
  tween.active = false;
  if (state.autoRotate) setAutoRotate(false);
});

// ---------------------------------------------------------------------------
// UI: hotspots
// ---------------------------------------------------------------------------
const hotspotEls = new Map();
for (const h of HOTSPOTS) {
  const el = document.createElement('button');
  el.className = `hotspot side-${h.side}`;
  el.type = 'button';
  el.setAttribute('aria-label', PARTS[h.id]?.title || h.id);
  el.innerHTML = `<span class="pulse"></span><span class="tag">${PARTS[h.id]?.title || h.id}</span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    selectPart(h.id);
  });
  // anchor slightly outside the surface along normal so it reads in front of the model
  const anchor = new THREE.Vector3(...h.pos);
  if (h.n) anchor.add(new THREE.Vector3(...h.n).multiplyScalar(22));
  else anchor.z += 22;
  hotspotEls.set(h.id, { el, def: h, anchor, side: h.side });
  hotspotsLayer.appendChild(el);
}

const _proj = new THREE.Vector3();
function updateHotspots() {
  const w = window.innerWidth, h = window.innerHeight;
  const camPos = camera.position;
  for (const [id, { el, def, anchor }] of hotspotEls) {
    const world = _v.copy(anchor).applyMatrix4(guitar.matrixWorld);
    world.project(camera);
    const x = (world.x * 0.5 + 0.5) * w;
    const y = (-world.y * 0.5 + 0.5) * h;
    const inFront = world.z < 1 && world.z > -1;
    let visible = inFront;
    if (def.show) visible = visible && def.show(camera, state);
    // hide hotspots that anchor on the far side
    if (id === 'back' && state.cutaway) visible = false;
    if (id === 'top' && state.cutT > 0.5) visible = false;
    if (id === 'rosette' && state.cutT > 0.5) visible = false;
    if (id === 'soundhole' && state.cutT > 0.5) visible = false;
    if (id === 'bridge' && state.cutT > 0.5) visible = false;
    if (destruction.isHotspotHidden(id)) visible = false;
    if (state.chordsOpen) visible = false;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    el.classList.toggle('hidden', !visible);
    el.classList.toggle('active', state.selected === id);
    el.style.pointerEvents = visible ? 'auto' : 'none';
  }
}

// ---------------------------------------------------------------------------
// UI: info panel
// ---------------------------------------------------------------------------
const panel = $('#panel');
const panelEyebrow = $('#panel-eyebrow');
const panelIndex = $('#panel-index');
const panelTitle = $('#panel-title');
const panelText = $('#panel-text');
const panelFacts = $('#panel-facts');
let order = ['overview', ...HOTSPOTS.map((h) => h.id)];

function renderPanel(id, { animate = true } = {}) {
  const data = PARTS[id] || PARTS.overview;
  const apply = () => {
    panelEyebrow.textContent = data.eyebrow;
    panelTitle.textContent = data.title;
    panelText.textContent = data.text;
    panelFacts.innerHTML = data.facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join('');
    const idx = order.indexOf(id);
    panelIndex.textContent = id === 'overview' ? 'Гид' : `${String(idx).padStart(2, '0')} / ${String(order.length - 1).padStart(2, '0')}`;
    panel.classList.remove('swap');
  };
  if (!animate) { apply(); return; }
  panel.classList.add('swap');
  setTimeout(apply, 160);
}

// Update bottom string buttons
const stringsUi = $('#strings-ui');
STRING_AUDIO.forEach((s, i) => {
  const wrap = document.createElement('div');
  wrap.className = 'str-slot';
  const b = document.createElement('button');
  b.className = 'str-btn' + (i < 3 ? ' wound' : '');
  b.type = 'button';
  b.dataset.idx = String(i);
  b.setAttribute('aria-label', `Сыграть струну ${s.label}`);
  b.innerHTML = `<span class="line"></span><b>${s.label}</b><small>${s.octave}</small>`;
  b.addEventListener('click', () => {
    if (state.broken[i]) { restringString(i); return; }
    pluckString(i);
  });
  wrap.appendChild(b);
  stringsUi.appendChild(wrap);
});
const strBtns = [...stringsUi.querySelectorAll('.str-btn')];
const strSlots = [...stringsUi.querySelectorAll('.str-slot')];

// Small per-string "snap" control that appears on hover / when the strings panel is open
strSlots.forEach((slot, i) => {
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'str-snap';
  x.title = 'Оборвать струну';
  x.setAttribute('aria-label', `Оборвать струну ${STRING_AUDIO[i].label}`);
  x.innerHTML = '×';
  x.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.broken[i]) restringString(i);
    else breakString(i);
  });
  slot.appendChild(x);
});

// ---------------------------------------------------------------------------
// Tuners: drag vertically on a paddle to turn it, which bends the string
// ---------------------------------------------------------------------------
const tunerState = Object.fromEntries(P.tunerButtons.map((t) => [t.strIdx, t]));
const tunerCentsEl = document.getElementById('tuner-cents');
let tunerDrag = null;

function setTunerCents(strIdx, cents) {
  state.tuningCents[strIdx] = cents;
  const span = Math.round(cents);
  strBtns[strIdx].classList.toggle('off', Math.abs(span) > 40);
  if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
}

function updateTunerCentsReadout() {
  if (!tunerCentsEl) return;
  const parts = [];
  for (let i = 0; i < 6; i++) {
    if (state.broken[i]) parts.push(`${STRING_AUDIO[i].label}: —`);
    else parts.push(`${STRING_AUDIO[i].label}: ${state.tuningCents[i] > 0 ? '+' : ''}${Math.round(state.tuningCents[i])}¢`);
  }
  tunerCentsEl.textContent = parts.join('   ');
}

// ---------------------------------------------------------------------------
// String plucking: audio + visual vibration
// ---------------------------------------------------------------------------
const vibrations = new Array(6).fill(0);
const vibrAmp = new Array(6).fill(0);

function pluckString(i, { fret = 0, velocity = 0.9 } = {}) {
  if (state.broken[i] || state.destroyed) return;
  // A pressed chord overrides fretting: muted strings stay silent, open ones sound open.
  if (state.chord && state.chord.frets) {
    const cf = state.chord.frets[i];
    if (cf < 0) return;
    fret = cf;
  }
  audio.pluck(i, { fret, velocity, cents: state.tuningCents[i] });
  vibrAmp[i] = Math.min(1.2, vibrAmp[i] + 1);
  vibrations[i] = 1;
  const btn = strBtns[i];
  btn.classList.add('plucked');
  setTimeout(() => btn.classList.remove('plucked'), 220);
}

function breakString(i, { silent = false } = {}) {
  if (state.broken[i]) return;
  state.broken[i] = true;
  vibrAmp[i] = 0;
  const mesh = P.strings[i];
  if (mesh) {
    mesh.visible = false;
    const pos = mesh.geometry.attributes.position;
    const base = mesh.userData.basePos;
    if (base) pos.array.set(base);
    pos.needsUpdate = true;
  }
  if (P.stringTails && P.stringTails[i]) P.stringTails[i].visible = false;
  if (P.stringHeads && P.stringHeads[i]) P.stringHeads[i].visible = false;
  // the hit proxy stays enabled: tapping the empty spot restrings the string
  const dg = P.stringDangles && P.stringDangles[i];
  if (dg) { dg.nut.visible = true; dg.saddle.visible = true; dangleT[i] = 0.0001; }
  strSlots[i].classList.add('broken');
  strBtns[i].classList.remove('off');
  if (!silent) { audio.snap(i); toast(`Струна ${STRING_AUDIO[i].label} оборвана`); }
  if (typeof chordViz !== 'undefined') chordViz.setBroken(state.broken);
  if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
}

function restringString(i) {
  if (!state.broken[i] || state.destroyed) return;
  state.broken[i] = false;
  state.tuningCents[i] = 0;
  // unwind the paddle back to its neutral orientation (same angle modulo a full turn)
  state.tunerAngle[i] = Math.round(state.tunerAngle[i] / (Math.PI * 2)) * Math.PI * 2;
  const mesh = P.strings[i];
  if (mesh) mesh.visible = true;
  if (P.stringTails && P.stringTails[i]) P.stringTails[i].visible = true;
  if (P.stringHeads && P.stringHeads[i]) P.stringHeads[i].visible = true;
  const dg = P.stringDangles && P.stringDangles[i];
  if (dg) { dg.nut.visible = false; dg.saddle.visible = false; }
  dangleT[i] = 0;
  strSlots[i].classList.remove('broken');
  toast(`Новая струна ${STRING_AUDIO[i].label} натянута`);
  if (typeof chordViz !== 'undefined') chordViz.setBroken(state.broken);
  pluckString(i, { velocity: 0.7 });
  if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
}

// Small transient message above the dock
let toastTimer = 0;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.getElementById('app').appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

const dangleT = new Array(6).fill(0);

function updateStrings(dt, time) {
  for (let i = 0; i < 6; i++) {
    // springy swing of the broken ends
    const dg = P.stringDangles && P.stringDangles[i];
    if (dg && dangleT[i] > 0 && dangleT[i] < 2.2) {
      dangleT[i] += dt;
      const k = dangleT[i];
      const swing = Math.exp(-k * 3.0) * Math.sin(k * 15) * 0.5;
      dg.nut.rotation.z = swing;
      dg.nut.rotation.x = swing * 0.35;
      dg.saddle.rotation.z = -swing * 0.8;
    } else if (dg && dangleT[i] >= 2.2) {
      dangleT[i] = 0;
      dg.nut.rotation.set(0, 0, 0);
      dg.saddle.rotation.set(0, 0, 0);
    }

    const mesh = P.strings[i];
    if (!mesh || state.broken[i]) continue;
    let amp = vibrAmp[i];
    if (amp <= 0.0005) continue;
    vibrAmp[i] *= Math.exp(-dt * 3.0);
    if (vibrAmp[i] < 0.0005) { vibrAmp[i] = 0; amp = 0; }
    const pos = mesh.geometry.attributes.position;
    const base = mesh.userData.basePos;
    const arr = pos.array;
    const omega = 2 * Math.PI * (2.4 + i * 0.28);
    for (let k = 0; k < pos.count; k++) {
      const bx = base[k * 3], by = base[k * 3 + 1], bz = base[k * 3 + 2];
      const t = clamp((by - 0) / 650, 0, 1);
      const env = Math.sin(Math.PI * t);
      const disp = amp * 5.5 * env * Math.sin(omega * time) * Math.sin(omega * 0.5 * time + i);
      arr[k * 3] = bx + disp * 0.12 * env;
      arr[k * 3 + 2] = bz + disp;
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
  // tuners spin smoothly toward their target angle
  for (let i = 0; i < 6; i++) {
    const t = tunerState[i];
    if (!t) continue;
    const target = state.tunerAngle[i];
    const cur = t.wheel ? t.wheel.rotation.x : 0;
    if (Math.abs(target - cur) > 0.0005) {
      const next = cur + (target - cur) * Math.min(1, dt * 10);
      if (t.wheel) t.wheel.rotation.x = next;
      if (t.roller) t.roller.rotation.x = next;
    }
  }
}

// Body "breathing" resonance on pluck (very subtle)
const bodyRes = { amp: 0 };
function pulseBody(strength = 0.5) {
  bodyRes.amp = Math.min(1, bodyRes.amp + strength);
}

// ---------------------------------------------------------------------------
// Selection & view logic
// ---------------------------------------------------------------------------
function selectPart(id, { fromView = false, dur = 1.2, instant = false } = {}) {
  if (!PARTS[id]) id = 'overview';
  state.selected = id;
  renderPanel(id, { animate: !instant });
  const dockEl = $('#dock');
  const showCents = id === 'strings' || id === 'tuners';
  dockEl.classList.toggle('show-strings', showCents);
  if (tunerCentsEl) {
    tunerCentsEl.classList.toggle('show', showCents);
    if (showCents) updateTunerCentsReadout();
  }
  if (id === 'overview') {
    goToView('overview', { dur, instant });
  } else if (PART_VIEW[id]) {
    const pv = PART_VIEW[id];
    if (typeof pv === 'string') goToView(pv, { dur, instant });
    else {
      const target = new THREE.Vector3(...pv.target);
      const pos = new THREE.Vector3(...pv.pos);
      setCamera(pos, target, { dur, instant });
    }
  }
  syncViewButtons();
}

const viewButtons = [...document.querySelectorAll('.view-btn')];
function syncViewButtons() {
  viewButtons.forEach((b) => b.classList.toggle('active', b.dataset.view === state.selected || (b.dataset.view === 'overview' && state.selected === 'overview')));
}
viewButtons.forEach((b) => b.addEventListener('click', () => {
  const id = b.dataset.view;
  if (id === 'cutaway') { toggleCutaway(); return; }
  if (state.cutaway) toggleCutaway(false, { instant: false });
  if (id === 'front') {
    setAutoRotate(false);
    state.selected = 'front';
    renderPanel('overview');
    goToView('front', { dur: 1.2 });
    syncViewButtons();
    return;
  }
  if (id === 'head') { selectPart('headstock', { dur: 1.25 }); return; }
  if (PARTS[id]) selectPart(id, { dur: 1.25 });
}));

// ---------------------------------------------------------------------------
// Cutaway (top layer fading out)
// ---------------------------------------------------------------------------
function toggleCutaway(force, { instant = false } = {}) {
  state.cutaway = force !== undefined ? force : !state.cutaway;
  state.cutFrom = state.cutT;
  state.cutStart = performance.now();
  document.querySelectorAll('[data-action="cutaway"]').forEach((b) => b.setAttribute('aria-pressed', String(state.cutaway)));
  viewButtons.forEach((b) => { if (b.dataset.view === 'cutaway') b.classList.toggle('active', state.cutaway); });
  if (state.cutaway) {
    if (!state.autoRotateTouched) setAutoRotate(false);
    goToView('brace', { dur: 1.4, instant });
    renderPanel('bracing', { animate: !instant });
    if (instant) { state.cutT = 1; state.cutFrom = 1; state.cutStart = 0; fadeMaterialsTo(0); }
    state.selected = 'bracing';
    syncViewButtons();
  } else {
    fadeMaterialsTo(1);
    if (instant) { state.cutT = 0; state.cutFrom = 0; state.cutStart = 0; }
    selectPart('overview', { dur: 1.2, instant });
  }
}

function fadeMaterialsTo(v) {
  const setAll = (mat, val, base = 1) => {
    if (!mat) return;
    mat.opacity = val;
    mat.transparent = val < 0.999 || base < 0.999;
    mat.depthWrite = val > 0.72;
  };
  setAll(fadeMats.top, v);
  setAll(fadeMats.topEdge, v);
  setAll(fadeMats.rosette, v);
  setAll(fadeMats.binding, v);
  setAll(fadeMats.bridge, v);
  setAll(fadeMats.hole, v);
  setAll(fadeMats.holeWall, v);
  // holes/strings stay; bridge wings part of bridge material
  P.bridgeGroup.children.forEach((c) => {
    if (c.material && c.material !== fadeMats.bridge) {
      // leave saddle/tie/beads: saddle is bone, tie uses bridge mat already
    }
  });
  P.top.visible = v > 0.02;
  P.rosette.visible = v > 0.02;
  P.binding.visible = v > 0.02;
  P.soundhole.visible = v > 0.02;
  P.bridgeGroup.visible = v > 0.02;
}

// ---------------------------------------------------------------------------
// Auto-rotate toggle
// ---------------------------------------------------------------------------
function setAutoRotate(on) {
  state.autoRotate = on;
  state.autoRotateTouched = true;
  controls.autoRotate = on;
  document.querySelectorAll('[data-action="rotate"]').forEach((b) => b.setAttribute('aria-pressed', String(on)));
}

// ---------------------------------------------------------------------------
// Pointer interactions: pick parts, hover cursor
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pickMeshes = [];
const meshToId = new Map();
for (const p of guitar.userData.pickables) {
  if (p.objects) {
    p.objects.forEach((o) => {
      if (o && o.isMesh) { pickMeshes.push(o); meshToId.set(o, p.id); }
    });
  } else if (p.mesh) {
    pickMeshes.push(p.mesh);
    meshToId.set(p.mesh, p.id);
  }
}
// strings: dedicated hit proxies
P.stringHits.forEach((h) => {
  pickMeshes.push(h);
  meshToId.set(h, 'string');
  h.userData.isStringHit = true;
});

function toNDC(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}

let downInfo = null;
let lastPluck = { idx: -1, t: 0 };

function pickAt(e) {
  toNDC(e);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(pickMeshes, false);
}

function tunerFromHits(hits) {
  for (const h of hits) {
    const s = h.object.userData.tunerString;
    if (s !== undefined) return tunerState[s];
  }
  return null;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  downInfo = { x: e.clientX, y: e.clientY, t: performance.now() };
  const hits = pickAt(e);
  const t = tunerFromHits(hits);
  if (t && !state.cutaway) {
    // start turning a tuner: drag up = tighten (pitch up), drag down = loosen
    tunerDrag = {
      strIdx: t.strIdx,
      startY: e.clientY,
      startCents: state.tuningCents[t.strIdx],
      startAngle: state.tunerAngle[t.strIdx],
      moved: false,
    };
    controls.enabled = false;
    renderer.domElement.setPointerCapture?.(e.pointerId);
    stage.classList.add('is-turning');
    e.preventDefault();
  }
});

window.addEventListener('pointermove', (e) => {
  if (!tunerDrag) return;
  const dy = tunerDrag.startY - e.clientY;
  if (Math.abs(dy) > 3) tunerDrag.moved = true;
  const cents = clamp(tunerDrag.startCents + dy * 4.2, -500, SNAP_CENTS + 40);
  const strIdx = tunerDrag.strIdx;
  state.tunerAngle[strIdx] = tunerDrag.startAngle + (cents - tunerDrag.startCents) / TUNER_CENTS_PER_TURN * Math.PI * 2;
  setTunerCents(strIdx, cents);
  if (cents >= SNAP_CENTS && !state.broken[strIdx]) {
    breakString(strIdx);
    state.tuningCents[strIdx] = 0;
    strBtns[strIdx].classList.remove('off');
    updateTunerCentsReadout();
    tunerDrag.cents = 0;
  } else if (!state.broken[strIdx]) {
    tunerDrag.cents = cents;
  }
});

function endTunerDrag(e) {
  if (!tunerDrag) return;
  const d = tunerDrag;
  tunerDrag = null;
  controls.enabled = true;
  stage.classList.remove('is-turning');
  try { renderer.domElement.releasePointerCapture?.(e.pointerId); } catch (err) {}
  const totalDx = e.clientX - downInfo.x, totalDy = e.clientY - downInfo.y;
  const wasTap = !d.moved && Math.hypot(totalDx, totalDy) < 6;
  downInfo = null;
  if (wasTap) {
    selectPart('tuners');
  } else if (!state.broken[d.strIdx]) {
    // settle the pitch: play the string briefly so the new tuning is audible
    pluckString(d.strIdx, { velocity: 0.55 });
  }
}

window.addEventListener('pointerup', (e) => {
  if (tunerDrag) { endTunerDrag(e); return; }
  if (e.target !== renderer.domElement || !downInfo) return;
  const dx = e.clientX - downInfo.x, dy = e.clientY - downInfo.y;
  const dt = performance.now() - downInfo.t;
  downInfo = null;
  if (Math.hypot(dx, dy) > 7 || dt > 450) return; // it was a drag
  const hits = pickAt(e);
  // Prefer string hit proxies if present near cursor
  const stringHit = hits.find((h) => h.object.userData.isStringHit);
  if (stringHit) {
    const idx = stringHit.object.userData.stringIndex;
    const now = performance.now();
    if (state.broken[idx]) {
      restringString(idx);
      return;
    }
    if (lastPluck.idx === idx && now - lastPluck.t < 450) {
      // double click on a string snaps it
      breakString(idx);
      lastPluck = { idx: -1, t: 0 };
      return;
    }
    lastPluck = { idx, t: now };
    guitar.updateMatrixWorld(true);
    _invGuitar.copy(guitar.matrixWorld).invert();
    const local = stringHit.point.clone().applyMatrix4(_invGuitar);
    const fret = fretFromY(local.y);
    pluckString(idx, { fret });
    pulseBody(0.4);
    return;
  }
  for (const h of hits) {
    const id = meshToId.get(h.object);
    if (id) {
      if (state.cutaway && ['top', 'rosette', 'bridge'].includes(id)) continue;
      if (state.destroyed && id !== 'overview') continue;
      selectPart(id);
      return;
    }
  }
});

function fretFromY(localY) {
  if (localY <= 0) return 0;
  const n = Math.floor(12 * Math.log2(DIM.scale / Math.max(1, DIM.scale - localY)));
  return clamp(n, 0, 19);
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (tunerDrag) return;
  const hits = pickAt(e);
  const hoverString = hits.some((h) => h.object.userData.isStringHit && !state.broken[h.object.userData.stringIndex]);
  const hoverTuner = hits.some((h) => h.object.userData.tunerString !== undefined);
  const hoverPart = !state.destroyed && hits.some((h) => meshToId.has(h.object) && meshToId.get(h.object) !== 'string');
  stage.classList.toggle('is-pointing', hoverString || hoverPart || hoverTuner);
  stage.classList.toggle('is-tuner', hoverTuner);
});

// Hovering the string hit proxy shouldn't block orbit; pointermove is passive.

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.code === 'KeyL' && e.shiftKey) return;
  if (e.key === 'Escape') {
    if (state.chordsOpen) { closeChordPanel(); return; }
    if (state.cutaway) toggleCutaway(false);
    else selectPart('overview');
    return;
  }
  if (e.key >= '1' && e.key <= '6') {
    const i = parseInt(e.key, 10) - 1;
    pluckString(i);
    return;
  }
  if (KEY_TO_CHORD[e.code] && !e.repeat) {
    audio.ensure?.();
    if (state.destroyed) return;
    const chord = getChord(KEY_TO_CHORD[e.code]);
    if (state.chordsOpen && state.chord && state.chord.id === chord.id) {
      strumChord(chord, { velocity: 0.9, spread: 24 });
    } else {
      setChord(chord.id, { strum: true });
    }
    return;
  }
  if (e.key.toLowerCase() === 'c') { toggleCutaway(); return; }
  if (e.key.toLowerCase() === 'r') { setAutoRotate(!state.autoRotate); return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const list = order;
    let idx = list.indexOf(state.selected);
    idx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length;
    selectPart(list[idx]);
  }
});

// ---------------------------------------------------------------------------
// Wire top buttons
// ---------------------------------------------------------------------------
document.querySelectorAll('[data-action="cutaway"]').forEach((b) => b.addEventListener('click', () => toggleCutaway()));
document.querySelectorAll('[data-action="rotate"]').forEach((b) => b.addEventListener('click', () => {
  setAutoRotate(!state.autoRotate);
  if (state.autoRotate && !tween.active) controls.autoRotate = true;
}));

// ---------------------------------------------------------------------------
// Resize
// ---------------------------------------------------------------------------
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  layoutDock();
  if (state.chordsOpen && state.chordAutoFrame) {
    requestAnimationFrame(() => {
      if (!state.chordsOpen || !state.chordAutoFrame) return;
      const v = computeChordView();
      setCamera(v.pos, v.target, { dur: 0.4, noOffset: true });
    });
  }
}
window.addEventListener('resize', onResize);

function layoutDock() {
  const dock = $('#dock');
  const wide = window.innerWidth > 1180;
  dock.classList.toggle('dock-shift', wide);
  // On desktop, shift the camera target subtly so subject centers in free area right of panel
}
layoutDock();

// ---------------------------------------------------------------------------
// Chords: 3D fingering markers, panel, strumming and songs
// ---------------------------------------------------------------------------
const chordViz = createChordViz({ guitar, D, P });
const chordsPanel = $('#chords-panel');
const cpChips = $('#cp-chips');
const cpName = $('#cp-name');
const cpFull = $('#cp-full');
const cpDiagram = $('#cp-diagram');
const cpDesc = $('#cp-desc');
const cpFacts = $('#cp-facts');
const cpStrBtn = $('#cp-strum');
const cpSongsEl = $('#cp-songs');
const chordsToggleBtn = document.querySelector('[data-action="chords"]');
const KEY_TO_CHORD = Object.fromEntries(CHORDS.map((c) => [c.key, c.id]));

CHORDS.forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-chip';
  b.dataset.chord = c.id;
  b.setAttribute('role', 'tab');
  b.innerHTML = `<span>${c.name}</span><kbd>${c.keyLabel}</kbd>`;
  b.title = `${c.title} — клавиша ${c.keyLabel}`;
  b.addEventListener('click', () => {
    audio.ensure?.();
    setChord(c.id, { strum: true });
  });
  cpChips.appendChild(b);
});
const chipEls = [...cpChips.querySelectorAll('.cp-chip')];

SONGS.forEach((song) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-song';
  b.dataset.song = song.id;
  b.innerHTML = `<span>▶</span><span>${song.title}</span><small>${song.subtitle}</small>`;
  b.title = `Проиграть: ${song.title} (${song.subtitle})`;
  b.addEventListener('click', () => {
    audio.ensure?.();
    toggleSong(song);
  });
  cpSongsEl.appendChild(b);
});
const songEls = [...cpSongsEl.querySelectorAll('.cp-song')];

let strumTimers = [];
function vibrateString(i, strength = 0.8) {
  vibrAmp[i] = Math.min(1.2, vibrAmp[i] + strength);
  vibrations[i] = 1;
  if (strBtns[i]) {
    strBtns[i].classList.add('plucked');
    setTimeout(() => strBtns[i] && strBtns[i].classList.remove('plucked'), 200);
  }
}

// Strum all sounding strings of the pressed chord: low E -> high E for down-strokes.
function strumChord(chord, { up = false, velocity = 0.85, spread = 22 } = {}) {
  if (!chord || state.destroyed) return;
  const order = [];
  for (let k = 0; k < 6; k++) {
    const i = up ? 5 - k : k;
    const f = chord.frets[i];
    if (f < 0 || state.broken[i]) continue;
    order.push(i);
  }
  order.forEach((i, k) => {
    const delay = k * spread;
    const timer = setTimeout(() => {
      if (state.destroyed || state.chord !== chord || state.broken[i]) return;
      pluckString(i, { fret: chord.frets[i], velocity: velocity * (0.92 + Math.random() * 0.12) });
      vibrateString(i, 0.65);
    }, delay);
    strumTimers.push(timer);
  });
  pulseBody(0.6);
  const total = order.length ? (order.length - 1) * spread + 60 : 0;
  if (cpStrBtn) {
    cpStrBtn.classList.add('plucked');
    setTimeout(() => cpStrBtn && cpStrBtn.classList.remove('plucked'), 180);
  }
  if (chordsToggleBtn) {
    chordsToggleBtn.classList.add('strummed');
    setTimeout(() => chordsToggleBtn && chordsToggleBtn.classList.remove('strummed'), 180);
  }
  return { total, count: order.length };
}

function clearStrumTimers() {
  for (const t of strumTimers) clearTimeout(t);
  strumTimers = [];
}

function syncChordUI() {
  const chord = state.chord;
  chipEls.forEach((b) => {
    const on = chord && b.dataset.chord === chord.id;
    b.classList.toggle('active', !!on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (chord) {
    cpName.textContent = chord.name;
    cpFull.textContent = chord.title;
    cpDiagram.innerHTML = chordSVG(chord);
    cpDesc.textContent = chord.desc;
    cpFacts.innerHTML = chord.facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join('');
  } else {
    cpName.textContent = '';
    cpFull.textContent = '';
    cpDiagram.innerHTML = '';
    cpDesc.textContent = '';
    cpFacts.innerHTML = '';
  }
}

function setChord(id, { strum = false, up = false, quiet = false } = {}) {
  if (!state.chordsOpen) openChordPanel(true);
  const chord = id ? getChord(id) : null;
  state.chord = chord;
  chordViz.setChord(chord, state.broken);
  syncChordUI();
  if (chord && strum) strumChord(chord, { up });
  if (chord && !quiet) toast(`${chord.title} · ${chord.grade || `пальцы ${chord.fingers.filter((f) => f > 0).length}`}`);
  return chord;
}

function openChordPanel(focusView = true) {
  if (state.destroyed) {
    toast('Гитара сломана — сначала соберите её заново');
    return;
  }
  state.chordsOpen = true;
  document.body.classList.add('chords-open');
  chordsPanel.classList.add('open');
  chordsPanel.setAttribute('aria-hidden', 'false');
  if (chordsToggleBtn) chordsToggleBtn.setAttribute('aria-pressed', 'true');
  if (!state.chord) {
    state.chord = CHORDS[0];
    chordViz.setChord(state.chord, state.broken);
    syncChordUI();
  }
  setChordTilt(1);
  state.chordAutoFrame = !!focusView;
  if (focusView) {
    if (state.cutaway) toggleCutaway(false);
    if (!state.autoRotateTouched) setAutoRotate(false);
    if (!savedCam) savedCam = { pos: camera.position.clone(), target: controls.target.clone() };
    // Mobile/portrait framing needs to pull back beyond the default orbit limit
    if (!savedMaxDist) { savedMaxDist = controls.maxDistance; controls.maxDistance = 9000; }
    // Player's-eye view: looking down over the guitar, neck on the left, body on the right.
    const v = computeChordView();
    setCamera(v.pos, v.target, { dur: 1.05, noOffset: true });
  }
}

// In chords mode the guitar turns on its pivot and tips its top toward the
// camera so it reads like an instrument in the player's hands.
function applyChordPose(t) {
  const d = CHORD_POSE.deltaZ * t;
  guitar.rotation.z = RIGHT_HAND.rotationZ + d;
  guitar.rotation.x = CHORD_POSE.tiltX * t;
  // keep the pivot at a fixed world point so the instrument swings rather than slides
  guitar.position.x = CHORD_POSE.pivot[0] - CHORD_POSE.pivotLocalY * Math.cos(d);
  guitar.position.y = CHORD_POSE.pivot[1] - CHORD_POSE.pivotLocalY * Math.sin(d);
  guitar.position.z = CHORD_POSE.pivot[2];
}
function setChordTilt(v) {
  state.chordTiltFrom = state.chordTilt;
  state.chordTiltTarget = v;
  state.chordTiltStart = performance.now();
}
let savedCam = null;
let savedMaxDist = 0;

// Free screen area not covered by the chords panel / dock, in CSS pixels.
function getChordFreeRect() {
  const W = window.innerWidth, H = window.innerHeight;
  const pl = chordsPanel.offsetLeft, pt = chordsPanel.offsetTop;
  const pr = pl + chordsPanel.offsetWidth, pb = pt + chordsPanel.offsetHeight;
  if (H <= 520 && W <= 1000) return { l: Math.min(W - 160, pr + 12), r: W - 10, t: 26, b: H - 8 };
  if (W <= 860) return { l: 8, r: W - 8, t: 92, b: Math.max(160, pt - 10) };
  return { l: pr + 20, r: W - 24, t: 72, b: H - 84 };
}

// Frames the tilted guitar inside the free screen rect. Camera orientation is
// fixed, so each corner gives a linear constraint on the camera offset for a
// given distance; the smallest feasible distance is found by bisection.
function computeChordView() {
  const W = window.innerWidth, H = window.innerHeight;
  const free = getChordFreeRect();
  const nx0 = (free.l / W) * 2 - 1, nx1 = (free.r / W) * 2 - 1;
  const nyTop = 1 - (free.t / H) * 2, nyBot = 1 - (free.b / H) * 2;

  const d = CHORD_POSE.deltaZ;
  const dummy = new THREE.Object3D();
  dummy.rotation.set(CHORD_POSE.tiltX, 0, RIGHT_HAND.rotationZ + d);
  dummy.position.set(
    CHORD_POSE.pivot[0] - CHORD_POSE.pivotLocalY * Math.cos(d),
    CHORD_POSE.pivot[1] - CHORD_POSE.pivotLocalY * Math.sin(d),
    CHORD_POSE.pivot[2]
  );
  dummy.updateMatrixWorld(true);
  const corners = [];
  for (const x of [-162, 162]) for (const y of [-198, 824]) for (const z of [-56, 74]) {
    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(dummy.matrixWorld));
  }
  const center = new THREE.Vector3();
  for (const c of corners) center.add(c);
  center.multiplyScalar(1 / corners.length);

  // Fixed "over the player's shoulder" view direction.
  const fwd = new THREE.Vector3(-0.08, -0.60, -0.79).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const pts = corners.map((c) => {
    const v = c.clone().sub(center);
    return { x: v.dot(right), y: v.dot(up), z: v.dot(fwd) };
  });

  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanX = tanHalf * (W / H), tanY = tanHalf;

  function boundsAt(dist) {
    let txLow = -Infinity, txHigh = Infinity, tyLow = -Infinity, tyHigh = Infinity;
    for (const p of pts) {
      const dz = p.z + dist;
      txLow = Math.max(txLow, p.x - nx1 * dz * tanX);
      txHigh = Math.min(txHigh, p.x - nx0 * dz * tanX);
      tyLow = Math.max(tyLow, p.y - nyTop * dz * tanY);
      tyHigh = Math.min(tyHigh, p.y - nyBot * dz * tanY);
    }
    return { txLow, txHigh, tyLow, tyHigh, ok: txLow <= txHigh && tyLow <= tyHigh };
  }
  let lo = 10, hi = 200;
  while (!boundsAt(hi).ok && hi < 1e6) hi *= 1.6;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (boundsAt(mid).ok) hi = mid; else lo = mid;
  }
  const dist = hi * 1.02;
  const b = boundsAt(dist);
  const tx = (b.txLow + b.txHigh) / 2;
  const ty = (b.tyLow + b.tyHigh) / 2;
  const target = center.clone().addScaledVector(right, tx).addScaledVector(up, ty);
  return { pos: target.clone().addScaledVector(fwd, -dist), target };
}

function closeChordPanel({ restoreCamera = true } = {}) {
  if (!state.chordsOpen) return;
  state.chordsOpen = false;
  state.chordAutoFrame = false;
  setChordTilt(0);
  stopSong();
  state.chord = null;
  if (savedMaxDist) { controls.maxDistance = savedMaxDist; savedMaxDist = 0; }
  if (savedCam) {
    if (restoreCamera) setCamera(savedCam.pos.clone(), savedCam.target.clone(), { dur: 1.0, noOffset: true });
    savedCam = null;
  }
  chordViz.clear();
  clearStrumTimers();
  syncChordUI();
  document.body.classList.remove('chords-open');
  chordsPanel.classList.remove('open');
  chordsPanel.setAttribute('aria-hidden', 'true');
  if (chordsToggleBtn) chordsToggleBtn.setAttribute('aria-pressed', 'false');
}

function toggleChordPanel() {
  if (state.chordsOpen) closeChordPanel();
  else openChordPanel(true);
}

// --- Songs: a small auto-accompaniment so the page can actually play a tune ---
let songRun = null;
function stopSong() {
  if (!songRun) return;
  clearTimeout(songRun.timer);
  songRun = null;
  songEls.forEach((b) => b.classList.remove('playing'));
}
function toggleSong(song) {
  if (songRun && songRun.song.id === song.id) { stopSong(); return; }
  stopSong();
  if (state.destroyed) { toast('Гитара сломана — сначала соберите её заново'); return; }
  if (!state.chordsOpen) openChordPanel(true);
  if (state.cutaway) toggleCutaway(false);
  songRun = { song, idx: 0, timer: 0 };
  const el = songEls.find((b) => b.dataset.song === song.id);
  if (el) el.classList.add('playing');
  const step = () => {
    if (!songRun || songRun.song.id !== song.id) return;
    const [cid, dur] = song.steps[songRun.idx % song.steps.length];
    const chord = getChord(cid);
    if (chord) {
      state.chord = chord;
      chordViz.setChord(chord, state.broken);
      syncChordUI();
      strumChord(chord, { velocity: 0.82, spread: 24 });
      // light up the matching chip while the chord rings
      const chip = chipEls.find((b) => b.dataset.chord === cid);
      if (chip) { chip.classList.add('hit'); setTimeout(() => chip.classList.remove('hit'), 260); }
    }
    songRun.idx++;
    songRun.timer = setTimeout(step, dur);
  };
  step();
}

if (chordsToggleBtn) chordsToggleBtn.addEventListener('click', () => { audio.ensure?.(); toggleChordPanel(); });
$('#cp-close')?.addEventListener('click', () => closeChordPanel());
cpStrBtn?.addEventListener('click', () => {
  if (!state.chord) return;
  audio.ensure?.();
  strumChord(state.chord, { velocity: 0.9, spread: 26 });
});

// ---------------------------------------------------------------------------
// Destruction mechanic
// ---------------------------------------------------------------------------
let shake = { t: 0, dur: 0, amp: 0 };
function cameraShake(strength = 0.5) {
  shake.t = 0;
  shake.dur = 0.45;
  shake.amp = 9 * strength;
}

const destruction = createDestruction({
  guitar, P, D, scene, audio,
  hooks: {
    shake: cameraShake,
    isCutaway: () => state.cutaway || state.cutT > 0.3,
    forceCutawayOff: () => { if (state.cutaway) toggleCutaway(false, { instant: true }); },
    onDestroyStrings: () => {
      state.destroyed = true;
      stopSong();
      chordViz.clear();
      if (state.chord) { state.chord = null; syncChordUI(); }
      if (state.chordsOpen) closeChordPanel({ restoreCamera: false });
      for (let i = 0; i < 6; i++) {
        if (!state.broken[i]) breakString(i, { silent: true });
        const dg = P.stringDangles && P.stringDangles[i];
        if (dg) { dg.nut.visible = false; dg.saddle.visible = false; }
        dangleT[i] = 0;
      }
      if (P.stringHits) P.stringHits.forEach((h) => { h.visible = false; });
    },
    onRestoreStrings: () => {
      state.destroyed = false;
      for (let i = 0; i < 6; i++) {
        state.broken[i] = false;
        state.tuningCents[i] = 0;
        const mesh = P.strings[i];
        if (mesh) mesh.visible = true;
        if (P.stringTails && P.stringTails[i]) P.stringTails[i].visible = true;
        if (P.stringHeads && P.stringHeads[i]) P.stringHeads[i].visible = true;
        const dg = P.stringDangles && P.stringDangles[i];
        if (dg) { dg.nut.visible = false; dg.saddle.visible = false; }
        dangleT[i] = 0;
        if (strSlots[i]) strSlots[i].classList.remove('broken');
        if (strBtns[i]) strBtns[i].classList.remove('off');
      }
      if (P.stringHits) P.stringHits.forEach((h) => { h.visible = true; });
      if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
    },
    onSmash: (n) => {
      state.smash = n;
      if (state.selected !== 'overview' && (n >= 3 || ['top', 'rosette', 'soundhole', 'bridge', 'strings'].includes(state.selected))) {
        state.selected = 'overview';
        applyChordPose(0);
renderPanel('overview', { animate: false });
        if (state.autoRotate) setAutoRotate(true);
      }
      const labels = { 1: 'По деке пошли трещины', 2: 'Дека разбита, подставка сорвана', 3: 'Гитара разнесена в щепки' };
      toast(labels[n]);
      syncSmashButtons();
    },
    onStateChange: () => { syncSmashButtons(); },
  },
});

const smashButtons = [...document.querySelectorAll('[data-smash]')];
function syncSmashButtons() {
  smashButtons.forEach((b) => {
    const n = Number(b.dataset.smash);
    b.classList.toggle('active', n === destruction.stage && n > 0);
    if (n === 0) b.classList.toggle('show', destruction.stage > 0);
  });
  document.body.classList.toggle('is-smashed', destruction.stage > 0);
}
function applySmash(n) {
  if (n === destruction.stage && n > 0) { destruction.setStage(0); return; }
  destruction.setStage(n);
  if (n > 0) {
    if (state.autoRotateTouched) setAutoRotate(false);
    if (n >= 2) goToView('overview', { dur: 0.9 });
  }
}
smashButtons.forEach((b) => b.addEventListener('click', () => { audio.ensure?.(); applySmash(Number(b.dataset.smash)); }));
syncSmashButtons();

// ---------------------------------------------------------------------------
// Animation loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let started = false;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  // camera tween
  if (tween.active) {
    tween.t = clamp((performance.now() - tween.startMs) / (tween.dur * 1000), 0, 1);
    const k = easeInOut(clamp(tween.t, 0, 1));
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
    if (tween.t >= 1) tween.active = false;
  }

  // cutaway transition (wall-clock based so slow devices finish on schedule)
  const target = state.cutaway ? 1 : 0;
  if (state.cutT !== target) {
    const now = performance.now();
    if (!state.cutStart) state.cutStart = now;
    const k = clamp((now - state.cutStart) / 620, 0, 1);
    state.cutT = state.cutFrom + (target - state.cutFrom) * k;
    if (k >= 1) { state.cutT = target; state.cutStart = 0; state.cutFrom = target; }
    fadeMaterialsTo(1 - state.cutT);
  }

  // chord-mode pose: guitar swings on its pivot and rolls its top toward the player
  const tiltTarget = state.chordTiltTarget || 0;
  if (state.chordTilt !== tiltTarget) {
    const now = performance.now();
    if (!state.chordTiltStart) state.chordTiltStart = now;
    const k = clamp((now - state.chordTiltStart) / 780, 0, 1);
    const e = easeInOut(k);
    state.chordTilt = state.chordTiltFrom + (tiltTarget - state.chordTiltFrom) * e;
    if (k >= 1) { state.chordTilt = tiltTarget; state.chordTiltStart = 0; state.chordTiltFrom = tiltTarget; }
  }
  applyChordPose(state.chordTilt);

  controls.autoRotate = state.autoRotate && !tween.active && !state.cutaway;
  controls.update();

  // keep the soft camera light slightly above-right of the viewer
  _camDir.copy(camera.position).sub(controls.target).normalize();
  camLight.position.copy(camera.position).addScaledVector(_camDir, -50);
  camLight.position.y += 180;
  camLight.target.position.copy(controls.target);
  insideLight.intensity = 2.1 * state.cutT;

  // adaptive: rotate a bit faster than orbit default for pleasant showcase
  if (controls.autoRotate) controls.autoRotateSpeed = 0.55;

  updateStrings(dt, time);
  chordViz.update(dt, time, camera);
  destruction.update(dt);
  updateHotspots();

  // camera shake on impacts (applied only for the render, controls keep stable state)
  let shakeActive = false;
  if (shake.t < shake.dur) {
    shake.t += dt;
    const k = Math.max(0, 1 - shake.t / shake.dur);
    const a = shake.amp * k * k;
    _v.set(Math.sin(time * 87) * a, Math.sin(time * 113 + 1.3) * a, 0);
    camera.position.add(_v);
    shakeActive = true;
  }
  renderer.render(scene, camera);
  if (shakeActive) camera.position.sub(_v);

  if (!started) {
    started = true;
    setTimeout(() => {
      $('#loader').classList.add('done');
      goToView('overview', { instant: true });
    }, 180);
  }
}

// Initial render
renderPanel('overview', { animate: false });
fadeMaterialsTo(1);
setAutoRotate(true);
goToView('overview', { instant: true });
animate();

// Expose debug hooks
window.__guitar = { scene, camera, controls, guitar, selectPart, toggleCutaway, pluckString, breakString, restringString, setTunerCents, tunerState, state, audio, destruction, applySmash, chordViz, setChord, strumChord, openChordPanel, closeChordPanel, toggleChordPanel, toggleSong, stopSong, CHORDS, SONGS, computeChordView };

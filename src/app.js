import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGuitar, DIM } from './model.js';
import { PARTS, HOTSPOTS, VIEWS, PART_VIEW } from './content.js';
import { GuitarAudio, STRING_AUDIO } from './audio.js';
import { createDestruction } from './destroy.js';
import { CHORDS, BASIC_CHORDS, SONGS, getChord, chordSVG } from './chords.js';
import { ROOTS, CHORD_CATEGORIES, CHORD_FUNCTIONS, CHORD_QUALITIES, chordMeta, parseChordId, qualitiesFor, bucketCounts, chordBucket, recognizeChord, recognizeChordVariants, assignFingers } from './chordgen.js';
import { APP_VERSION } from './version.js';
import { createChordViz } from './chordviz.js';
import { applyBasePose, chordPoseAt, CHORD_POSE, FRET_POSE } from './handed.js';
import { createFretViz } from './fretviz.js';
import ru from './locales/ru.js';
import en from './locales/en.js';

const LOCALES = { ru, en };
let lang = 'ru';
const uiLocale = () => LOCALES[lang].ui;
function t(key, vars) {
  let str = uiLocale()[key];
  if (str == null) str = LOCALES.ru.ui[key] ?? key;
  if (str === key && !uiLocale()[key]) str = key;
  if (vars) for (const [k, v] of Object.entries(vars)) str = str.replaceAll(`{${k}}`, String(v));
  return str;
}
function locParts(id) {
  const l = LOCALES[lang].parts[id];
  return l || PARTS[id] || PARTS.overview;
}
function locChord(chord) {
  if (!chord) return null;
  const l = LOCALES[lang].chords[chord.id];
  return l ? { ...chord, ...l } : chord;
}
function locCategory(id) {
  return LOCALES[lang].categories[id] || LOCALES.ru.categories[id] || { label: id, tip: '' };
}
function locFunction(id) {
  return LOCALES[lang].functions[id] || LOCALES.ru.functions[id] || { label: id, tip: '' };
}
function locQuality(id) {
  return LOCALES[lang].qualities[id] || LOCALES.ru.qualities[id] || { title: id, desc: '' };
}
function locExamples(chord) {
  const src = LOCALES[lang].examples || LOCALES.ru.examples;
  if (chord.generated) return src[chord.quality] || [];
  return src[chord.id] || [];
}
function locTonic(id) {
  if (lang !== 'ru') return id;
  return (LOCALES.ru.tonics && LOCALES.ru.tonics[id]) || id;
}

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
applyBasePose(guitar);   // upright study pose: neck up, right-handed string order
scene.add(guitar);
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
  chordsExtended: false,
  customMode: false,
  customFrets: [-1, -1, -1, -1, -1, -1],
  customMatch: null,
  customVariants: [],
  customViewStart: null,
  customReturnId: null,
  chordRoot: 'C',
  chordCategory: 'major',
  chordFunction: 'all',
  chordVoicing: 0,
  fretsOpen: false,
  playerPose: 'chords',             // 'chords' | 'frets' → which horizontal pose to use
  lastFret: null,                   // { stringIdx, fret, note } in fret-play mode
  chordTilt: 0, chordTiltFrom: 0, chordTiltStart: 0, // 0..1 guitar rolled toward the player
  autoRotateBeforeMode: null,       // auto-rotate saved while chords/frets mode is open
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

// ---------------------------------------------------------------------------
// Render-on-demand
// ---------------------------------------------------------------------------
// The scene renders only when something changed: idle frames do zero GPU work.
// requestRender() marks the current frame dirty until the next render.
let renderDirty = true;
let idleClass = '';
function requestRender() {
  renderDirty = true;
}
const _lastCamPos = new THREE.Vector3();
const _lastCamQuat = new THREE.Quaternion();
const _prevCamPos = new THREE.Vector3();
const _prevCamQuat = new THREE.Quaternion();
let _lastCamFov = camera.fov;
let _lastCamAspect = camera.aspect;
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
    requestRender();
    return;
  }
  requestRender();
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
  requestRender();
});
controls.addEventListener('change', () => requestRender());
// OrbitControls' damping leaves a long exponential tail; once the user has
// stopped interacting (and auto-rotate is off) flush it so the scene can go idle.
let controlsSettleAt = 0;
let controlsInteracting = false;
let prevAutoRotOn = false;
controls.addEventListener('start', () => { controlsInteracting = true; controlsSettleAt = 0; });
controls.addEventListener('end', () => { controlsInteracting = false; controlsSettleAt = performance.now() + 600; });

// ---------------------------------------------------------------------------
// UI: hotspots
// ---------------------------------------------------------------------------
const hotspotEls = new Map();
for (const h of HOTSPOTS) {
  const el = document.createElement('button');
  el.className = `hotspot side-${h.side}`;
  el.type = 'button';
  const hTitle = locParts(h.id)?.title || h.id;
  el.setAttribute('aria-label', hTitle);
  el.innerHTML = `<span class="pulse"></span><span class="tag">${hTitle}</span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    selectPart(h.id);
  });
  // anchor slightly outside the surface along normal so it reads in front of the model
  const anchor = new THREE.Vector3(...h.pos);
  if (h.n) anchor.add(new THREE.Vector3(...h.n).multiplyScalar(22));
  else anchor.z += 22;
  hotspotEls.set(h.id, { el, def: h, anchor, side: h.side, tf: '', visible: null, active: null });
  hotspotsLayer.appendChild(el);
}

const _proj = new THREE.Vector3();
function updateHotspots() {
  const w = window.innerWidth, h = window.innerHeight;
  for (const [id, rec] of hotspotEls) {
    const { el, def, anchor } = rec;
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
    if (state.chordsOpen || state.fretsOpen) visible = false;
    const tf = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    const active = state.selected === id;
    if (rec.tf !== tf) { rec.tf = tf; el.style.transform = tf; }
    if (rec.visible !== visible) {
      rec.visible = visible;
      el.classList.toggle('hidden', !visible);
      el.style.pointerEvents = visible ? 'auto' : 'none';
    }
    if (rec.active !== active) {
      rec.active = active;
      el.classList.toggle('active', active);
    }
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

function renderPanel(id, {
animate = true } = {}) {
  requestRender();
  const data = locParts(id) || locParts('overview');
  const apply = () => {
    panelEyebrow.textContent = data.eyebrow;
    panelTitle.textContent = data.title;
    panelText.textContent = data.text;
    panelFacts.innerHTML = data.facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join('');
    const idx = order.indexOf(id);
    panelIndex.textContent = id === 'overview' ? t('panel.guide') : `${String(idx).padStart(2, '0')} / ${String(order.length - 1).padStart(2, '0')}`;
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
  b.setAttribute('aria-label', t('dock.stringAria', { label: s.label }));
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
  x.title = t('dock.snapTitle');
  x.setAttribute('aria-label', t('dock.snapAria', { label: STRING_AUDIO[i].label }));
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
let lastTunerTap = { strIdx: -1, t: 0 };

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

function retuneString(strIdx) {
  if (state.broken[strIdx] || state.destroyed) return;
  setTunerCents(strIdx, 0);
  state.tunerAngle[strIdx] = Math.round(state.tunerAngle[strIdx] / (Math.PI * 2)) * Math.PI * 2;
  updateTunerCentsReadout();
  pluckString(strIdx, { velocity: 0.72 });
  toast(t('toast.tuned', { label: STRING_AUDIO[strIdx].label }));
}

// ---------------------------------------------------------------------------
// String plucking: audio + visual vibration
// ---------------------------------------------------------------------------
const vibrations = new Array(6).fill(0);
const vibrAmp = new Array(6).fill(0);

function pluckString(i, {
fret = 0, velocity = 0.9 } = {}) {
  requestRender();
  if (state.broken[i] || state.destroyed) return;
  // A pressed chord overrides fretting: muted strings stay silent, open ones sound open.
  if (state.chord && state.chord.frets) {
    const cf = state.chord.frets[i];
    if (cf < 0) return;
    fret = cf;
  }
  if (state.fretsOpen) {
    const f = clamp(fret, 0, 19);
    showFretMark(i, f);
  }
  audio.pluck(i, { fret, velocity, cents: state.tuningCents[i] });
  vibrAmp[i] = Math.min(1.2, vibrAmp[i] + 1);
  vibrations[i] = 1;
  const btn = strBtns[i];
  btn.classList.add('plucked');
  setTimeout(() => btn.classList.remove('plucked'), 220);
}

function breakString(i, {
silent = false } = {}) {
  requestRender();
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
  if (!silent) { audio.snap(i); toast(t('toast.broken', { label: STRING_AUDIO[i].label })); }
  if (typeof chordViz !== 'undefined') chordViz.setBroken(state.broken);
  if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
}

function restringString(i) {
  requestRender();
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
  toast(t('toast.restrung', { label: STRING_AUDIO[i].label }));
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
  let active = false;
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
      active = true;
    } else if (dg && dangleT[i] >= 2.2) {
      dangleT[i] = 0;
      dg.nut.rotation.set(0, 0, 0);
      dg.saddle.rotation.set(0, 0, 0);
      active = true;
    }

    const mesh = P.strings[i];
    if (!mesh || state.broken[i]) continue;
    let amp = vibrAmp[i];
    if (amp <= 0.0005) continue;
    vibrAmp[i] *= Math.exp(-dt * 3.0);
    if (vibrAmp[i] < 0.0005) { vibrAmp[i] = 0; amp = 0; }
    active = true;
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
    if (!active) active = amp > 0;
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
      active = true;
    }
  }
  return active;
}

// Body "breathing" resonance on pluck (very subtle)
const bodyRes = { amp: 0 };
function pulseBody(strength = 0.5) {
  bodyRes.amp = Math.min(1, bodyRes.amp + strength);
}

// ---------------------------------------------------------------------------
// Selection & view logic
// ---------------------------------------------------------------------------
function selectPart(id, {
fromView = false, dur = 1.2, instant = false } = {}) {
  requestRender();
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
function toggleCutaway(force, {
instant = false } = {}) {
  requestRender();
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
  requestRender();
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
function isAutoRotateLocked() {
  return !!(state.chordsOpen || state.fretsOpen);
}
function syncRotateButtons() {
  const locked = isAutoRotateLocked();
  const pressed = state.autoRotate && !locked;
  document.querySelectorAll('[data-action="rotate"]').forEach((b) => {
    b.setAttribute('aria-pressed', String(pressed));
    b.disabled = locked;
    b.setAttribute('aria-disabled', String(locked));
    b.title = t(locked ? 'actions.rotateLocked' : 'actions.rotateTitle');
  });
}
function setAutoRotate(on) {
  requestRender();
  if (on && isAutoRotateLocked()) on = false;
  state.autoRotate = on;
  state.autoRotateTouched = true;
  controls.autoRotate = on && !isAutoRotateLocked();
  syncRotateButtons();
}
function lockAutoRotateForMode() {
  if (state.autoRotateBeforeMode === null) state.autoRotateBeforeMode = state.autoRotate;
  state.autoRotate = false;
  controls.autoRotate = false;
  syncRotateButtons();
}
function unlockAutoRotateForMode() {
  if (isAutoRotateLocked() || state.autoRotateBeforeMode === null) return;
  const wasOn = state.autoRotateBeforeMode;
  state.autoRotateBeforeMode = null;
  state.autoRotate = wasOn;
  controls.autoRotate = wasOn && !tween.active && !state.cutaway;
  syncRotateButtons();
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
    try { renderer.domElement.setPointerCapture?.(e.pointerId); } catch (err) {}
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
    const now = performance.now();
    const doubleTap = lastTunerTap.strIdx === d.strIdx && now - lastTunerTap.t < 380;
    if (doubleTap) {
      lastTunerTap = { strIdx: -1, t: 0 };
      retuneString(d.strIdx);
    } else {
      lastTunerTap = { strIdx: d.strIdx, t: now };
      if (!state.chordsOpen && !state.fretsOpen) selectPart('tuners');
    }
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
  if (state.customMode && state.chordsOpen) {
    const cell = pickCustomCell(e);
    if (cell) {
      audio.ensure?.();
      if (cell.cell && cell.cell.head) toggleCustomHead(cell.string);
      else if (cell.cell) editCustomFret(cell.string, cell.cell.fret);
      else if (cell.fret && cell.fret > 0) editCustomFret(cell.string, cell.fret);
      else toggleCustomHead(cell.string);
      pulseBody(0.3);
      return;
    }
  }
  const hits = pickAt(e);
  if (state.fretsOpen) {
    guitar.updateMatrixWorld(true);
    _invGuitar.copy(guitar.matrixWorld).invert();
    let fretHit = null, local = null, hitId = null;
    for (const h of hits) {
      const id = h.object.userData.isStringHit ? 'string' : meshToId.get(h.object);
      if (!id || !['string', 'fretboard', 'nut', 'headstock'].includes(id)) continue;
      const p = h.point.clone().applyMatrix4(_invGuitar);
      if (id === 'headstock' && p.y < FRET_OPEN_HEAD_MIN_Y) continue;
      fretHit = h; local = p; hitId = id;
      break;
    }
    if (fretHit) {
      const open = hitId === 'nut' || local.y <= FRET_OPEN_ZONE_MAX_Y;
      const fret = open ? 0 : fretFromY(local.y);
      const tY = clamp(local.y / DIM.saddleY, 0, 1);
      let best = 0, bestD = Infinity;
      for (let i = 0; i < 6; i++) {
        const xi = P.nutXs[i] + (P.saddleXs[i] - P.nutXs[i]) * tY;
        const dd = Math.abs(local.x - xi);
        if (dd < bestD) { bestD = dd; best = i; }
      }
      pluckString(best, { fret, velocity: 0.9 });
      pulseBody(0.35);
      return;
    }
  }
  // Prefer string hit proxies if present near cursor
  const stringHit = hits.find((h) => h.object.userData.isStringHit);
  if (stringHit) {
    const idx = stringHit.object.userData.stringIndex;
    const now = performance.now();
    if (state.broken[idx]) {
      restringString(idx);
      return;
    }
    guitar.updateMatrixWorld(true);
    _invGuitar.copy(guitar.matrixWorld).invert();
    const local = stringHit.point.clone().applyMatrix4(_invGuitar);
    const fret = fretFromY(local.y);
    pluckString(idx, { fret });
    pulseBody(0.4);
    return;
  }
  // In chords/frets player modes the camera is framed for the mode: clicking
  // the neck or body must not select a part and tween the camera away.
  if (state.chordsOpen || state.fretsOpen) return;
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

// Open-string click zone: the nut, a few mm of headstock behind it and a tiny
// strip in front of it (fret 1 starts ~36 mm from the nut).
const FRET_OPEN_ZONE_MAX_Y = 2.5;
const FRET_OPEN_HEAD_MIN_Y = -14;
function fretFromY(localY) {
  if (localY <= FRET_OPEN_ZONE_MAX_Y) return 0;
  // The continuous fret number grows from 0 at the nut to 19 at the last fret;
  // the region between wires k-1 and k belongs to fret k, hence ceil.
  const n = Math.ceil(12 * Math.log2(DIM.scale / Math.max(1, DIM.scale - localY)));
  return clamp(n, 0, 19);
}

// Hover picking is a full raycast; coalesce pointermove events to one pick per
// animation frame so moving the mouse never does redundant work.
let hoverEvent = null;
let hoverRaf = 0;
function updateHover() {
  hoverRaf = 0;
  const e = hoverEvent;
  hoverEvent = null;
  if (!e || tunerDrag) return;
  const hits = pickAt(e);
  const hoverString = hits.some((h) => h.object.userData.isStringHit && !state.broken[h.object.userData.stringIndex]);
  const hoverTuner = hits.some((h) => h.object.userData.tunerString !== undefined);
  const hoverFret = state.fretsOpen && hits.some((h) => h.object.userData.isStringHit || meshToId.get(h.object) === 'fretboard' || meshToId.get(h.object) === 'nut');
  const hoverCustom = state.customMode && !!pickCustomCell(e);
  const hoverPart = !state.destroyed && hits.some((h) => meshToId.has(h.object) && meshToId.get(h.object) !== 'string');
  stage.classList.toggle('is-pointing', hoverString || hoverPart || hoverTuner || hoverFret || hoverCustom);
  stage.classList.toggle('is-tuner', hoverTuner);
}
renderer.domElement.addEventListener('pointermove', (e) => {
  if (tunerDrag) return;
  hoverEvent = e;
  if (!hoverRaf) hoverRaf = requestAnimationFrame(updateHover);
});

// Hovering the string hit proxy shouldn't block orbit; pointermove is passive.

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.code === 'KeyL' && e.shiftKey) return;
  if (e.key === 'Escape') {
    if (state.fretsOpen) { closeFretPlay(); return; }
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
  if (e.key.toLowerCase() === 't') { toggleFretPlay(); return; }
  if (e.key.toLowerCase() === 'r') { if (!isAutoRotateLocked()) setAutoRotate(!state.autoRotate); return; }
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
  if (isAutoRotateLocked() || b.disabled) return;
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
  requestRender();
  layoutDock();
  if ((state.chordsOpen || state.fretsOpen) && state.chordAutoFrame) {
    requestAnimationFrame(() => {
      if ((!state.chordsOpen && !state.fretsOpen) || !state.chordAutoFrame) return;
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
const cpExtToggle = $('#cp-ext-toggle');
const cpExt = $('#cp-ext');
const cpTonEl = $('#cp-tonics');
const cpCatEl = $('#cp-categories');
const cpFnEl = $('#cp-functions');
const cpExtChips = $('#cp-ext-chips');
const cpExamples = $('#cp-examples');
const cpCustomToggle = $('#cp-custom-toggle');
const cpCustom = $('#cp-custom');
const cpCustomResult = $('#cp-custom-result');
const cpCustomClear = $('#cp-custom-clear');
const cpCustomMatch = $('#cp-custom-match');
const cpCustomPrev = $('#cp-custom-prev');
const cpCustomNext = $('#cp-custom-next');
const cpCustomWindow = $('#cp-custom-window');
const cpCustomVariants = $('#cp-custom-variants');
const chordsToggleBtn = document.querySelector('[data-action="chords"]');
const KEY_TO_CHORD = Object.fromEntries(BASIC_CHORDS.map((c) => [c.key, c.id]));

function makeChip(c) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-chip';
  b.dataset.chord = c.id;
  b.setAttribute('role', 'tab');
  b.innerHTML = `<span>${c.name}</span>${c.keyLabel ? `<kbd>${c.keyLabel}</kbd>` : ''}`;
  const chipTitle = c.generated ? locQuality(c.quality).title : locChord(c).title;
  b.title = `${chipTitle}${c.keyLabel ? ` — ${c.keyLabel}` : ''}`;
  b.addEventListener('click', () => {
    audio.ensure?.();
    setChord(c.id, { strum: true });
  });
  return b;
}
BASIC_CHORDS.forEach((c) => cpChips.appendChild(makeChip(c)));
const chipEls = [...cpChips.querySelectorAll('.cp-chip')];
const allChipEls = () => [...chordsPanel.querySelectorAll('.cp-chip')];

// --- Extended mode: chord system with 3 filters (tonic → category → function) ---
ROOTS.forEach((r) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-tonic';
  b.dataset.root = r.id;
  b.setAttribute('role', 'tab');
  b.textContent = r.id;
  b.addEventListener('click', () => {
    audio.ensure?.();
    state.chordRoot = r.id;
    renderBuilder();
  });
  cpTonEl.appendChild(b);
});
const tonicEls = [...cpTonEl.querySelectorAll('.cp-tonic')];

CHORD_CATEGORIES.forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-type cp-category';
  b.dataset.category = c.id;
  b.setAttribute('role', 'tab');
  b.addEventListener('click', () => {
    audio.ensure?.();
    state.chordCategory = c.id;
    const valid = qualitiesFor(state.chordRoot, state.chordCategory, state.chordFunction);
    if (!valid.length) state.chordFunction = 'all';
    renderBuilder();
  });
  cpCatEl.appendChild(b);
});
const catEls = [...cpCatEl.querySelectorAll('.cp-category')];

const ALL_FUNCTIONS = [{ id: 'all' }, ...CHORD_FUNCTIONS];
ALL_FUNCTIONS.forEach((f) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cp-type cp-function';
  b.dataset.function = f.id;
  b.setAttribute('role', 'tab');
  b.addEventListener('click', () => {
    audio.ensure?.();
    state.chordFunction = f.id;
    renderBuilder();
  });
  cpFnEl.appendChild(b);
});
const fnEls = [...cpFnEl.querySelectorAll('.cp-function')];

function chordTheory(chord) {
  const parsed = parseChordId(chord.id);
  const quality = chord.quality || (parsed ? parsed.qualityId : null);
  const meta = parsed ? chordMeta(parsed.rootId, parsed.qualityId) : null;
  return {
    quality,
    formula: chord.formula || (meta ? meta.formula : null),
    tones: (chord.tones && chord.tones.length ? chord.tones : null) || (meta ? meta.tones : []),
  };
}

function activeQualityOf(chord) {
  if (!chord) return null;
  if (chord.quality) return chord.quality;
  const parsed = parseChordId(chord.id);
  return parsed ? parsed.qualityId : null;
}
function activeRootOf(chord) {
  if (!chord) return null;
  if (chord.root) return chord.root;
  const parsed = parseChordId(chord.id);
  return parsed ? parsed.rootId : null;
}

function functionCounts() {
  const counts = bucketCounts(state.chordCategory);
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0);
  return counts;
}

function renderBuilder() {
  tonicEls.forEach((b) => {
    const on = b.dataset.root === state.chordRoot;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  catEls.forEach((b) => {
    const on = b.dataset.category === state.chordCategory;
    const d = locCategory(b.dataset.category);
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.textContent = d.label;
    b.title = d.tip;
  });
  const counts = functionCounts();
  fnEls.forEach((b) => {
    const id = b.dataset.function;
    const on = id === state.chordFunction;
    const d = id === 'all'
      ? { label: t('chords.allFunctions'), tip: t('chords.allFunctionsTip') }
      : locFunction(id);
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.textContent = `${d.label} · ${counts[id] || 0}`;
    b.title = d.tip;
    b.classList.toggle('empty', !counts[id]);
  });
  const qids = qualitiesFor(state.chordRoot, state.chordCategory, state.chordFunction);
  cpExtChips.innerHTML = '';
  if (qids.length) {
    qids.forEach((qid) => cpExtChips.appendChild(makeChip(chordMeta(state.chordRoot, qid))));
  } else {
    // empty bucket: show a hint chip instead of a dead tab
    const hint = document.createElement('span');
    hint.className = 'cp-empty-hint';
    hint.textContent = t('chords.emptyBucket');
    cpExtChips.appendChild(hint);
  }
  syncChordUI();
}

cpExtChips?.addEventListener('click', (e) => {
  const chip = e.target.closest('.cp-chip');
  if (!chip) return;
  audio.ensure?.();
  const meta = parseChordId(chip.dataset.chord);
  if (meta) state.chordRoot = meta.rootId;
  setChord(chip.dataset.chord, { strum: true });
});

function setExtendedMode(on, { reframe = true } = {}) {
  requestRender();
  if (on && state.customMode) exitCustomMode();
  state.chordsExtended = !!on;
  chordsPanel.classList.toggle('extended', state.chordsExtended);
  cpExt.hidden = !state.chordsExtended;
  document.body.classList.toggle('chords-extended', state.chordsExtended);
  if (cpExtToggle) cpExtToggle.setAttribute('aria-pressed', state.chordsExtended ? 'true' : 'false');
  if (state.chordsExtended) renderBuilder();
  else syncChordUI();
  if (reframe) reframeChordPanel();
}
function reframeChordPanel() {
  if (!state.chordsOpen || !state.chordAutoFrame) return;
  requestAnimationFrame(() => {
    if (!state.chordsOpen || !state.chordAutoFrame) return;
    if (state.fretsOpen || document.getElementById('frets-panel').classList.contains('open')) return;
    const v = computeChordView();
    setCamera(v.pos, v.target, { dur: 0.45, noOffset: true });
  });
}
cpExtToggle?.addEventListener('click', () => {
  audio.ensure?.();
  setExtendedMode(!state.chordsExtended);
});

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

// A generated chord carries several movable shapes; pick the selected one.
function withVoicing(chord, idx) {
  if (!chord || !chord.voicings || !chord.voicings.length) return chord;
  const i = clamp(idx | 0, 0, chord.voicings.length - 1);
  const v = chord.voicings[i];
  return {
    ...chord,
    frets: v.frets.slice(),
    fingers: v.fingers.slice(),
    barre: v.barre || 0,
    barreSpan: v.barreSpan || null,
    bassString: v.frets.findIndex((f) => f >= 0),
    voicingIndex: i,
  };
}
function fretsLabel(frets) {
  return frets.map((f) => (f < 0 ? 'x' : String(f))).join(' ');
}
function voicingRangeLabel(v) {
  if (v.open) return t('chords.voicingOpenShort');
  const minF = v.minFret || 0, maxF = v.maxFret || minF;
  return minF === maxF ? String(minF) : `${minF}–${maxF}`;
}
function voicingButtonsHTML(chord) {
  const cur = chord.voicingIndex || 0;
  return chord.voicings.map((v, i) => {
    const range = voicingRangeLabel(v);
    const kind = v.open ? t('chords.voicingOpen') : t('chords.voicingClosed');
    const tip = `${t('chords.voicingTitle', { range: t('chords.fretsRange', { a: v.minFret || 0, b: v.maxFret || 0 }), frets: fretsLabel(v.frets) })} · ${kind}`;
    return `<button type="button" class="cp-voicing-btn ${v.open ? 'open' : 'closed'}${i === cur ? ' active' : ''}" data-voicing="${i}" role="tab" aria-selected="${i === cur ? 'true' : 'false'}" title="${tip}" aria-label="${tip}">${range}</button>`;
  }).join('');
}
function selectVoicing(idx, {
strum = false, quiet = true } = {}) {
  requestRender();
  const chord = state.chord;
  if (!chord || !chord.voicings || !chord.voicings.length) return null;
  const base = getChord(chord.id);
  state.chordVoicing = clamp(idx | 0, 0, base.voicings.length - 1);
  const next = withVoicing(base, state.chordVoicing);
  state.chord = next;
  chordViz.setChord(next, state.broken);
  syncChordUI();
  if (strum) strumChord(next, { velocity: 0.85, spread: 22 });
  if (!quiet) {
    const v = base.voicings[state.chordVoicing];
    toast(`${next.name} · ${v.open ? t('chords.voicingOpen') : t('chords.fretsRange', { a: v.minFret, b: v.maxFret })}`);
  }
  return next;
}

function syncChordUI() {
  const chord = state.chord;
  allChipEls().forEach((b) => {
    const on = chord && b.dataset.chord === chord.id;
    b.classList.toggle('active', !!on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (chord && state.customMode) {
    renderCustomEditorUI(chord);
  } else if (chord) {
    const lc = locChord(chord);
    const generated = !!chord.generated;
    const theory = chordTheory(chord);
    cpName.textContent = chord.name;
    cpFull.textContent = generated ? locQuality(theory.quality).title : lc.title;
    cpDiagram.innerHTML = chordSVG(chord).replace('aria-label="Аппликатура', `aria-label="${t('chords.diagramAria', { name: chord.name })}"`);
    const desc = theory.quality ? locQuality(theory.quality).desc : '';
    const tones = theory.tones.join(' ');
    cpDesc.textContent = [
      theory.formula ? `${t('chords.formula')} ${theory.formula}.` : '',
      tones ? `${t('chords.tones')}: ${tones}.` : '',
      desc,
    ].filter(Boolean).join(' ');
    cpFull.title = generated ? t('chords.voicingAuto') : '';
    const activeV = chord.voicings && chord.voicings.length ? chord.voicings[chord.voicingIndex || 0] : null;
    const kindLabel = activeV ? (activeV.open ? t('chords.voicingOpen') : t('chords.voicingClosed')) : t('chords.movable');
    const voicingFact = chord.voicings && chord.voicings.length
      ? `<div class="fact fact-voicing"><span>${t('chords.voicing')} · ${kindLabel}</span><div class="cp-voicings" id="cp-voicings" role="tablist" aria-label="${t('chords.voicingAria')}">${voicingButtonsHTML(chord)}</div>${chord.openAvailable === false ? `<small class="cp-no-open">${t('chords.noOpen')}</small>` : ''}</div>`
      : '';
    const facts = [];
    if (theory.formula) facts.push([t('chords.formula'), theory.formula]);
    if (tones) facts.push([t('chords.tones'), tones]);
    cpFacts.innerHTML = facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join('') + voicingFact;
    if (cpExamples) {
      const ex = locExamples(chord);
      cpExamples.innerHTML = ex.length
        ? `<span class="cp-ex-label">${t('chords.examples')}</span>` + ex.map((e) => `<span class="cp-ex">${e}</span>`).join('')
        : '';
      cpExamples.hidden = !ex.length;
    }
  } else {
    cpName.textContent = '';
    cpFull.textContent = '';
    cpDiagram.innerHTML = '';
    cpDesc.textContent = '';
    cpFacts.innerHTML = '';
    if (cpExamples) { cpExamples.innerHTML = ''; cpExamples.hidden = true; }
  }
}

function setChord(id, {
strum = false, up = false, quiet = false } = {}) {
  requestRender();
  if (state.fretsOpen) closeFretPlay({ restoreCamera: false, skipPose: true });
  if (state.customMode) exitCustomMode({ silent: true });
  if (!state.chordsOpen) openChordPanel(true);
  const base = id ? getChord(id) : null;
  const same = base && state.chord && state.chord.id === base.id;
  if (!same) state.chordVoicing = 0;
  const chord = base ? withVoicing(base, state.chordVoicing) : null;
  state.chord = chord;
  chordViz.setChord(chord, state.broken);
  syncChordUI();
  if (chord && strum) strumChord(chord, { up });
  if (chord && !quiet) {
    const lc = locChord(chord);
    const title = chord.generated ? locQuality(chord.quality).title : lc.title;
    const v = chord.voicings ? chord.voicings[chord.voicingIndex || 0] : null;
    const rangeTxt = v ? ` · ${v.open ? t('chords.voicingOpen') : t('chords.fretsRange', { a: v.minFret, b: v.maxFret })}` : '';
    toast(`${title}${rangeTxt} · ${chord.grade || t('chords.fingers', { n: chord.fingers.filter((f) => f > 0).length })}`);
  }
  return chord;
}

function openChordPanel(focusView = true) {
  if (state.destroyed) {
    toast(t('toast.destroyed'));
    return;
  }
  if (state.fretsOpen) closeFretPlay({ restoreCamera: false, skipPose: true });
  state.playerPose = 'chords';
  state.chordsOpen = true;
  lockAutoRotateForMode();
  document.body.classList.add('chords-open');
  chordsPanel.classList.add('open');
  chordsPanel.setAttribute('aria-hidden', 'false');
  if (chordsToggleBtn) chordsToggleBtn.setAttribute('aria-pressed', 'true');
  if (!state.chord) {
    state.chord = getChord(CHORDS[0].id) || CHORDS[0];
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
function activePlayerPose() {
  return state.playerPose === 'frets' ? FRET_POSE : CHORD_POSE;
}
function applyChordPose(t) {
  const p = chordPoseAt(t, activePlayerPose());
  guitar.rotation.z = p.rz;
  guitar.rotation.x = p.rx;
  guitar.position.set(p.px, p.py, p.pz);
}
function setChordTilt(v) {
  requestRender();
  state.chordTiltFrom = state.chordTilt;
  state.chordTiltTarget = v;
  state.chordTiltStart = performance.now();
}
let savedCam = null;
let savedMaxDist = 0;

// Free screen area not covered by a side panel / dock, in CSS pixels.
function getPanelFreeRect(panelEl) {
  const W = window.innerWidth, H = window.innerHeight;
  const pl = panelEl.offsetLeft, pt = panelEl.offsetTop;
  const pr = pl + panelEl.offsetWidth;
  if (H <= 520 && W <= 1000) return { l: Math.min(W - 152, pr + 8), r: W - 6, t: 22, b: H - 6 };
  if (W <= 860) return { l: 5, r: W - 5, t: 88, b: Math.max(160, pt - 8) };
  return { l: pr + 14, r: W - 14, t: 64, b: H - 76 };
}
function getChordFreeRect() {
  return getPanelFreeRect(chordsPanel);
}

// Frames the tilted guitar inside the free screen rect. Camera orientation is
// fixed, so each corner gives a linear constraint on the camera offset for a
// given distance; the smallest feasible distance is found by bisection.
function computeChordView(poseOverride, freeOverride) {
  const W = window.innerWidth, H = window.innerHeight;
  const free = freeOverride || (poseOverride ? getFretFreeRect() : getChordFreeRect());
  const nx0 = (free.l / W) * 2 - 1, nx1 = (free.r / W) * 2 - 1;
  const nyTop = 1 - (free.t / H) * 2, nyBot = 1 - (free.b / H) * 2;

  const pose = chordPoseAt(1, poseOverride || CHORD_POSE);
  const dummy = new THREE.Object3D();
  dummy.rotation.set(pose.rx, 0, pose.rz);
  dummy.position.set(pose.px, pose.py, pose.pz);
  dummy.updateMatrixWorld(true);
  const corners = [];
  for (const x of [-158, 158]) for (const y of [-158, 820]) for (const z of [-50, 64]) {
    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(dummy.matrixWorld));
  }
  const center = new THREE.Vector3();
  for (const c of corners) center.add(c);
  center.multiplyScalar(1 / corners.length);

  // Fixed "looking down at the guitar lying in front of you" view direction.
  const fwd = new THREE.Vector3(-0.04, -0.74, -0.67).normalize();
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

function closeChordPanel({ restoreCamera = true, skipPose = false } = {}) {
  if (!state.chordsOpen) return;
  if (state.customMode) exitCustomMode({ silent: true });
  state.chordsOpen = false;
  unlockAutoRotateForMode();
  state.chordAutoFrame = false;
  if (!skipPose) setChordTilt(0);
  stopSong();
  state.chord = null;
  if (!skipPose) {
    if (savedMaxDist) { controls.maxDistance = savedMaxDist; savedMaxDist = 0; }
    if (savedCam) {
      if (restoreCamera) setCamera(savedCam.pos.clone(), savedCam.target.clone(), { dur: 1.0, noOffset: true });
      savedCam = null;
    }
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
  requestRender();
  if (state.chordsOpen) closeChordPanel();
  else openChordPanel(true);
}

// --- Songs: a small auto-accompaniment so the page can actually play a tune ---
let songRun = null;
function stopSong() {
  if (!songRun) return;
  clearTimeout(songRun.timer);
  songRun = null;
}
function toggleSong(song) {
  if (songRun && songRun.song.id === song.id) { stopSong(); return; }
  stopSong();
  if (state.destroyed) { toast(t('toast.destroyed')); return; }
  if (state.customMode) exitCustomMode({ silent: true });
  if (!state.chordsOpen) openChordPanel(true);
  if (state.cutaway) toggleCutaway(false);
  songRun = { song, idx: 0, timer: 0 };
  const step = () => {
    if (!songRun || songRun.song.id !== song.id) return;
    const [cid, dur] = song.steps[songRun.idx % song.steps.length];
    const baseChord = getChord(cid);
    if (baseChord) {
      if (!state.chord || state.chord.id !== baseChord.id) state.chordVoicing = 0;
      const chord = withVoicing(baseChord, state.chordVoicing);
      state.chord = chord;
      chordViz.setChord(chord, state.broken);
      syncChordUI();
      strumChord(chord, { velocity: 0.82, spread: 24 });
      // light up the matching chip while the chord rings
      if (state.chordsExtended) {
        const qid = activeQualityOf(chord);
        const bucket = qid ? chordBucket(qid) : null;
        const newRoot = chord.root || activeRootOf(chord) || state.chordRoot;
        let changed = state.chordRoot !== newRoot;
        state.chordRoot = newRoot;
        if (bucket) {
          if (state.chordCategory !== bucket.category) { state.chordCategory = bucket.category; changed = true; }
          const keepAll = state.chordFunction === 'all';
          const inBucket = qualitiesFor(state.chordRoot, state.chordCategory, state.chordFunction).includes(qid);
          if (!keepAll && !inBucket) { state.chordFunction = bucket.function; changed = true; }
        }
        if (changed) renderBuilder();
      }
      const chip = allChipEls().find((b) => b.dataset.chord === cid);
      if (chip) { chip.classList.add('hit'); setTimeout(() => chip.classList.remove('hit'), 260); }
    }
    songRun.idx++;
    songRun.timer = setTimeout(step, dur);
  };
  step();
}

if (chordsToggleBtn) chordsToggleBtn.addEventListener('click', () => { audio.ensure?.(); toggleChordPanel(); });
$('#cp-close')?.addEventListener('click', () => closeChordPanel());
cpFacts?.addEventListener('click', (e) => {
  const btn = e.target.closest('.cp-voicing-btn');
  if (!btn) return;
  audio.ensure?.();
  selectVoicing(parseInt(btn.dataset.voicing, 10), { strum: true });
});
cpStrBtn?.addEventListener('click', () => {
  if (!state.chord) return;
  audio.ensure?.();
  strumChord(state.chord, { velocity: 0.9, spread: 26 });
});

// ---------------------------------------------------------------------------
// Custom chord editor: build a fingering on the 3D neck or the SVG diagram
// ---------------------------------------------------------------------------
const BASIC_CHORD_IDS = new Set(BASIC_CHORDS.map((c) => c.id));
const CUSTOM_STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
const NOTE_PC_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_PC_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function customFretsCopy(frets = state.customFrets) {
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const v = Number(frets[i]);
    return Number.isFinite(v) ? clamp(Math.round(v), -1, 19) : -1;
  });
}

function customFingers(frets) {
  const idx = [];
  for (let i = 0; i < 6; i++) if (frets[i] > 0) idx.push(i);
  idx.sort((a, b) => frets[a] - frets[b] || a - b);
  const fingers = frets.map((f) => (f < 0 ? -1 : 0));
  idx.forEach((s, k) => { fingers[s] = Math.min(4, k + 1); });
  return fingers;
}

function customSoundPcs(frets) {
  const list = [];
  for (let i = 0; i < 6; i++) {
    if (frets[i] < 0) continue;
    const pc = (OPEN_MIDI[i] + frets[i]) % 12;
    if (!list.includes(pc)) list.push(pc);
  }
  return list;
}

function chordToneNames(pcs, rootPc) {
  if (!pcs.length) return [];
  const ordered = rootPc == null ? pcs : [rootPc, ...pcs.filter((pc) => pc !== rootPc)];
  const useFlat = rootPc === 1 || rootPc === 3 || rootPc === 8 || rootPc === 10;
  const names = useFlat ? NOTE_PC_NAMES_FLAT : NOTE_PC_NAMES_SHARP;
  return ordered.map((pc) => names[pc]);
}

// The editor always works on a full chord object; when the fingering matches
// a library chord we borrow its metadata (root, quality, tones, name).
function buildCustomChord(frets = state.customFrets) {
  const f = customFretsCopy(frets);
  const variants = recognizeChordVariants(f, { basicIds: BASIC_CHORD_IDS });
  const match = variants ? variants.best : null;
  state.customMatch = match;
  state.customVariants = variants ? variants.alternatives : [];
  const fa = assignFingers(f);
  const base = {
    id: '__custom__',
    custom: true,
    frets: f,
    fingers: fa ? fa.fingers : customFingers(f),
    barre: fa ? fa.barre : 0,
    barreSpan: fa ? fa.span : null,
    voicings: [],
    bassString: f.findIndex((v) => v >= 0),
    name: match ? match.name : t('chords.customUnknown'),
    root: match ? match.rootId : null,
    rootPc: match ? match.rootPc : null,
    quality: match ? match.qualityId : null,
    generated: false,
    matchedAlternatives: state.customVariants,
  };
  if (match) {
    const lib = getChord(match.id);
    base.matchedId = match.id;
    base.matchedName = match.name;
    base.matchedChord = lib;
    if (lib) {
      base.title = lib.generated ? locQuality(match.qualityId).title : (locChord(lib).title || lib.title);
      base.formula = lib.formula;
      base.tones = lib.tones;
      base.category = lib.category;
      base.function = lib.function;
    }
    const pcs = customSoundPcs(f);
    base.soundNotes = chordToneNames(pcs, match.rootPc);
  } else {
    base.matchedId = null;
    base.matchedName = null;
    base.matchedChord = null;
    base.soundNotes = chordToneNames(customSoundPcs(f), null);
  }
  base.notes = base.soundNotes.join(' · ');
  return base;
}

function activeCustomStart(chord) {
  if (state.customViewStart != null) return clamp(state.customViewStart, 1, 16);
  const pos = chord.frets.filter((f) => f > 0);
  const maxFret = pos.length ? Math.max(...pos) : 1;
  return maxFret > 4 ? Math.max(1, maxFret - 3) : 1;
}

function renderCustomEditorUI(chord) {
  const start = activeCustomStart(chord);
  state.customViewStart = start;
  const svgChord = {
    ...chord,
    name: chord.name,
    ariaLabel: t('chords.customDiagramAria', { name: chord.name }),
  };
  cpDiagram.innerHTML = chordSVG(svgChord, { interactive: true, start });
  if (cpName) cpName.textContent = chord.matchedId ? chord.matchedName : t('chords.custom');
  if (cpFull) {
    cpFull.textContent = chord.matchedId ? (chord.title || locQuality(chord.quality).title) : t('chords.customUnknown');
    cpFull.title = '';
  }
  const isEmpty = chord.frets.every((f) => f < 0);
  if (cpDesc) {
    const notes = (chord.tones && chord.tones.length ? chord.tones : chord.soundNotes).join(' ');
    const desc = chord.quality ? locQuality(chord.quality).desc : '';
    cpDesc.textContent = isEmpty
      ? t('chords.customUnknown')
      : [
          chord.formula ? `${t('chords.formula')} ${chord.formula}.` : '',
          notes ? `${t('chords.tones')}: ${notes}.` : '',
          chord.matchedId ? desc : t('chords.customUnknown'),
        ].filter(Boolean).join(' ');
  }
  if (cpExamples) { cpExamples.innerHTML = ''; cpExamples.hidden = true; }
  if (cpFacts) {
    const fretsTxt = chord.frets.map((f) => (f < 0 ? 'x' : String(f))).join(' ');
    const formulaFact = chord.formula ? [[t('chords.formula'), chord.formula]] : [];
    const facts = [...formulaFact, [t('chords.customFretsTitle'), fretsTxt]];
    cpFacts.innerHTML = facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join('');
  }
  // Status line + action buttons
  if (cpCustomResult) {
    cpCustomResult.classList.toggle('unknown', !chord.matchedId);
    cpCustomResult.classList.toggle('empty', isEmpty);
    cpCustomResult.textContent = !isEmpty && chord.matchedId ? chord.matchedName : t('chords.customUnknown');
  }
  if (cpCustomMatch) {
    cpCustomMatch.hidden = !chord.matchedId;
    cpCustomMatch.disabled = !chord.matchedId;
  }
  if (cpCustomWindow) cpCustomWindow.textContent = t('chords.customWindow', { a: start, b: start + 3 });
  if (cpCustomPrev) cpCustomPrev.disabled = start <= 1;
  if (cpCustomNext) cpCustomNext.disabled = start >= 16;
  renderCustomVariants(chord, isEmpty);
}

function variantNoteText(v) {
  const missing = (v.missingDegrees || []).map((m) => m.degree);
  return missing.length ? t('chords.customMissingDegrees', { degrees: missing.join(', ') }) : '';
}

function renderCustomVariants(chord, isEmpty) {
  if (!cpCustomVariants) return;
  cpCustomVariants.innerHTML = '';
  const variants = !isEmpty && chord.matchedId ? (chord.matchedAlternatives || []) : [];
  cpCustomVariants.hidden = !variants.length;
  if (!variants.length) return;
  const label = document.createElement('span');
  label.className = 'cp-custom-variants-label';
  label.textContent = t('chords.customAlsoFits');
  cpCustomVariants.appendChild(label);
  variants.forEach((v) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-custom-variant';
    btn.dataset.chord = v.id;
    const name = document.createElement('b');
    name.textContent = v.name;
    btn.appendChild(name);
    const note = variantNoteText(v);
    if (note) {
      const small = document.createElement('small');
      small.textContent = note;
      btn.appendChild(small);
    }
    btn.title = note ? t('chords.customVariantTitle', { name: v.name, note }) : v.name;
    btn.addEventListener('click', () => pickCustomChordId(v.id));
    cpCustomVariants.appendChild(btn);
  });
}

function applyCustomFrets(frets, {
quiet = false, animate = false } = {}) {
  requestRender();
  const f = customFretsCopy(frets);
  state.customFrets = f;
  if (state.customViewStart != null) {
    const maxFret = Math.max(1, ...f.filter((v) => v > 0));
    if (maxFret > state.customViewStart + 3) state.customViewStart = Math.max(1, maxFret - 3);
  }
  const chord = buildCustomChord(f);
  state.chord = chord;
  chordViz.setChord(chord, state.broken, { animate });
  syncChordUI();
  if (!quiet) {
    // pluck the edited string when the caller knows which one (see edit helpers)
  }
  return chord;
}

function setCustomFret(stringIdx, fret, { quiet = false, pluck = true } = {}) {
  const i = clamp(Number(stringIdx) | 0, 0, 5);
  const f = customFretsCopy();
  const v = Number(fret);
  f[i] = v < 0 ? -1 : clamp(Math.round(v), 0, 19);
  const chord = applyCustomFrets(f, { quiet, animate: false });
  if (pluck) {
    if (f[i] >= 0) pluckString(i, { fret: f[i], velocity: 0.55 });
  }
  return chord;
}

// Toggle-like editing on the neck: clicking the same fret removes the finger
// (back to open), clicking another fret moves the finger there.
function editCustomFret(stringIdx, fret) {
  const i = clamp(Number(stringIdx) | 0, 0, 5);
  const f = customFretsCopy();
  const v = clamp(Math.round(Number(fret)), 0, 19);
  const next = f[i] === v ? 0 : v;
  return setCustomFret(i, next);
}

// Head zone (nut): cycles muted (-1) -> open (0) -> muted (-1).
function toggleCustomHead(stringIdx, { quiet = false } = {}) {
  const i = clamp(Number(stringIdx) | 0, 0, 5);
  const f = customFretsCopy();
  f[i] = f[i] === 0 ? -1 : 0;
  const chord = applyCustomFrets(f, { quiet, animate: false });
  if (f[i] === 0) pluckString(i, { fret: 0, velocity: 0.5 });
  return chord;
}

function clearCustomChord() {
  return applyCustomFrets([-1, -1, -1, -1, -1, -1], { animate: false });
}

function shiftCustomWindow(delta) {
  const cur = state.customViewStart || 1;
  const next = clamp(cur + delta, 1, 16);
  if (next === cur) return;
  state.customViewStart = next;
  if (state.chord && state.customMode) renderCustomEditorUI(state.chord);
}

function enterCustomMode() {
  requestRender();
  if (state.destroyed) { toast(t('toast.destroyed')); return; }
  if (!state.chordsOpen) openChordPanel(true);
  if (state.chordsExtended) setExtendedMode(false, { reframe: false });
  stopSong();
  state.customMode = true;
  state.customReturnId = state.chord && !state.chord.custom ? state.chord.id : null;
  // Seed the editor from the chord currently shown (or C major as a start).
  const seed = state.chord && state.chord.frets && state.chord.frets.length === 6
    ? state.chord.frets
    : (getChord('C') || CHORDS[0]).frets;
  state.customFrets = customFretsCopy(seed);
  state.customViewStart = null;
  document.body.classList.add('chords-custom');
  chordsPanel.classList.add('custom');
  if (!cpCustom) { /* noop */ }
  if (cpCustom) cpCustom.hidden = false;
  if (cpCustomToggle) cpCustomToggle.setAttribute('aria-pressed', 'true');
  chordViz.setEditable(true);
  applyCustomFrets(state.customFrets, { animate: false });
  reframeChordPanel();
}

function exitCustomMode({
silent = false } = {}) {
  requestRender();
  if (!state.customMode) return;
  state.customMode = false;
  document.body.classList.remove('chords-custom');
  chordsPanel.classList.remove('custom');
  if (cpCustom) cpCustom.hidden = true;
  if (cpCustomToggle) cpCustomToggle.setAttribute('aria-pressed', 'false');
  chordViz.setEditable(false);
  state.customMatch = null;
  state.customVariants = [];
  state.customViewStart = null;
  const backId = state.customReturnId && getChord(state.customReturnId) ? state.customReturnId : CHORDS[0].id;
  state.customReturnId = null;
  if (!silent) {
    // restore a regular library chord when leaving the editor
    if (state.chord && state.chord.custom) {
      const chord = getChord(backId);
      if (chord) {
        state.chord = withVoicing(chord, state.chordVoicing);
        chordViz.setChord(state.chord, state.broken);
        syncChordUI();
      }
    }
  }
}

function toggleCustomMode() {
  audio.ensure?.();
  if (state.customMode) exitCustomMode();
  else enterCustomMode();
}

function playCustomChord() {
  if (!state.customMode || !state.chord) return null;
  audio.ensure?.();
  return strumChord(state.chord, { velocity: 0.9, spread: 26 });
}

function pickCustomChordId(id) {
  if (!id) return null;
  audio.ensure?.();
  if (state.customMode) exitCustomMode({ silent: true });
  return setChord(id, { strum: true });
}

function pickMatchedCustomChord() {
  const match = state.customMatch;
  if (!match) return null;
  return pickCustomChordId(match.id);
}

if (cpCustomToggle) cpCustomToggle.addEventListener('click', () => toggleCustomMode());
cpCustomClear?.addEventListener('click', () => { audio.ensure?.(); clearCustomChord(); });
cpCustomMatch?.addEventListener('click', () => pickMatchedCustomChord());
cpCustomPrev?.addEventListener('click', () => shiftCustomWindow(-1));
cpCustomNext?.addEventListener('click', () => shiftCustomWindow(1));
cpDiagram?.addEventListener('click', (e) => {
  if (!state.customMode) return;
  const hit = e.target.closest('.hit');
  if (!hit) return;
  audio.ensure?.();
  const s = parseInt(hit.dataset.string, 10);
  if (hit.dataset.kind === 'head') {
    toggleCustomHead(s);
  } else {
    const fr = parseInt(hit.dataset.fret, 10);
    editCustomFret(s, fr);
  }
});

// 3D neck picking in custom mode: click a string/fret cell to place a finger,
// click the head zone behind the nut to toggle open/muted.
function customStringFromLocal(local) {
  const tY = clamp(Math.max(0, local.y) / DIM.saddleY, 0, 1);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < 6; i++) {
    const xi = P.nutXs[i] + (P.saddleXs[i] - P.nutXs[i]) * tY;
    const dd = Math.abs(local.x - xi);
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return best;
}

function pickCustomCell(e) {
  guitar.updateMatrixWorld(true);
  _invGuitar.copy(guitar.matrixWorld).invert();
  toNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const ghost = chordViz.group.children.find((c) => c.name === 'customGhost');
  const ghits = ghost ? raycaster.intersectObjects(ghost.children, false) : [];
  if (ghits.length) {
    const p = ghits[0].point.clone().applyMatrix4(_invGuitar);
    return {
      cell: ghits[0].object.userData.ghost || null,
      point: p,
      string: customStringFromLocal(p),
    };
  }
  const hits = raycaster.intersectObjects(pickMeshes, false);
  const surface = hits.find((h) => h.object.userData.isStringHit || meshToId.get(h.object) === 'fretboard' || meshToId.get(h.object) === 'nut');
  if (surface) {
    const local = surface.point.clone().applyMatrix4(_invGuitar);
    const onNut = meshToId.get(surface.object) === 'nut' || local.y <= 0;
    if (onNut) {
      const s0 = customStringFromLocal({ x: local.x, y: 0 });
      return { cell: null, point: local, string: s0, fret: 0 };
    }
    return { cell: null, point: local, string: customStringFromLocal(local), fret: fretFromY(local.y) };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fret-play mode: horizontal pose, click any fret/string, highlight it
// ---------------------------------------------------------------------------
const fretViz = createFretViz({ guitar, D, P });
const fretsPanel = $('#frets-panel');
const fpReadout = $('#fp-readout');
const fretsToggleBtn = document.querySelector('[data-action="frets"]');
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // low E2, A2, D3, G3, B3, E4
function noteAt(stringIdx, fret) {
  const midi = OPEN_MIDI[stringIdx] + fret;
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}
function showFretMark(stringIdx, fret) {
  const note = noteAt(stringIdx, fret);
  state.lastFret = { stringIdx, fret, note };
  fretViz.setMark(stringIdx, fret, note);
  if (fpReadout) {
    const fretTxt = fret === 0 ? t('frets.open') : t('frets.fret', { n: fret });
    fpReadout.textContent = t('frets.note', { string: STRING_AUDIO[stringIdx].label, fret: fretTxt, note });
  }
}

function getFretFreeRect() {
  return getPanelFreeRect(fretsPanel);
}
function computeFretView() {
  return computeChordView(FRET_POSE, getFretFreeRect());
}

function openFretPlay(focusView = true) {
  if (state.destroyed) { toast(t('toast.destroyed')); return; }
  stopSong();
  if (state.chordsOpen) closeChordPanel({ restoreCamera: false, skipPose: true });
  state.fretsOpen = true;
  state.playerPose = 'frets';
  lockAutoRotateForMode();
  state.lastFret = null;
  document.body.classList.add('frets-open');
  fretsPanel.classList.add('open');
  fretsPanel.setAttribute('aria-hidden', 'false');
  if (fretsToggleBtn) fretsToggleBtn.setAttribute('aria-pressed', 'true');
  if (fpReadout) fpReadout.textContent = t('frets.empty');
  fretViz.clear();
  setChordTilt(1);
  state.chordAutoFrame = !!focusView;
  if (focusView) {
    if (state.cutaway) toggleCutaway(false);
    if (!state.autoRotateTouched) setAutoRotate(false);
    if (!savedCam) savedCam = { pos: camera.position.clone(), target: controls.target.clone() };
    if (!savedMaxDist) { savedMaxDist = controls.maxDistance; controls.maxDistance = 9000; }
    const v = computeFretView();
    setCamera(v.pos, v.target, { dur: 1.05, noOffset: true });
  }
}
function closeFretPlay({ restoreCamera = true, skipPose = false } = {}) {
  if (!state.fretsOpen) return;
  state.fretsOpen = false;
  unlockAutoRotateForMode();
  state.chordAutoFrame = false;
  fretViz.clear();
  state.lastFret = null;
  if (!skipPose) {
    setChordTilt(0);
    if (savedMaxDist) { controls.maxDistance = savedMaxDist; savedMaxDist = 0; }
    if (savedCam) {
      if (restoreCamera) setCamera(savedCam.pos.clone(), savedCam.target.clone(), { dur: 1.0, noOffset: true });
      savedCam = null;
    }
  }
  document.body.classList.remove('frets-open');
  fretsPanel.classList.remove('open');
  fretsPanel.setAttribute('aria-hidden', 'true');
  if (fretsToggleBtn) fretsToggleBtn.setAttribute('aria-pressed', 'false');
}
function toggleFretPlay() {
  audio.ensure?.();
  if (state.fretsOpen) closeFretPlay();
  else openFretPlay(true);
}
if (fretsToggleBtn) fretsToggleBtn.addEventListener('click', () => toggleFretPlay());
$('#fp-close')?.addEventListener('click', () => closeFretPlay());

// ---------------------------------------------------------------------------
// Language switch (RU default, EN)
// ---------------------------------------------------------------------------
const langButtons = [...document.querySelectorAll('.lang-btn')];
function setLang(code) {
  requestRender();
  if (!LOCALES[code]) return;
  lang = code;
  document.documentElement.lang = code;
  document.title = t('meta.title');
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t('meta.desc'));
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('[data-action]').forEach((el) => {
    const map = {
      rotate: 'actions.rotateTitle', cutaway: 'actions.cutawayTitle',
      chords: 'actions.chordsTitle', frets: 'actions.fretsTitle',
    };
    if (map[el.dataset.action]) el.title = t(map[el.dataset.action]);
  });
  syncRotateButtons();
  langButtons.forEach((b) => b.classList.toggle('active', b.dataset.lang === code));
  // hotspots
  for (const [id, { el }] of hotspotEls) {
    const title = locParts(id)?.title || id;
    el.setAttribute('aria-label', title);
    const tag = el.querySelector('.tag');
    if (tag) tag.textContent = title;
  }
  // info panel (re-render in place)
  renderPanel(state.selected, { animate: false });
  // chords panel chips/songs/current chord
  BASIC_CHORDS.forEach((c) => {
    const chip = cpChips.querySelector(`.cp-chip[data-chord="${c.id}"]`);
    if (chip) chip.title = `${locChord(c).title} — ${c.keyLabel}`;
  });
  if (state.chordsExtended) renderBuilder();
  else {
    catEls.forEach((b) => {
      const d = locCategory(b.dataset.category);
      b.textContent = d.label;
      b.title = d.tip;
    });
  }
  if (state.chord) syncChordUI();
  if (state.fretsOpen && state.lastFret) showFretMark(state.lastFret.stringIdx, state.lastFret.fret);
  else if (fpReadout) fpReadout.textContent = t('frets.empty');
  if (state.selected === 'strings' || state.selected === 'tuners') updateTunerCentsReadout();
}
langButtons.forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
{
  const verEl = $('#app-version');
  if (verEl) {
    verEl.textContent = `v${APP_VERSION}`;
    verEl.title = APP_VERSION;
  }
}
setLang('ru');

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
      if (state.fretsOpen) closeFretPlay({ restoreCamera: false, skipPose: true });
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
      const labels = { 1: t('toast.smash1'), 2: t('toast.smash2'), 3: t('toast.smash3') };
      toast(labels[n]);
      syncSmashButtons();
    },
    onStateChange: () => { syncSmashButtons(); },
    requestRender: () => { requestRender(); },
  },
});

const smashButtons = [...document.querySelectorAll('[data-smash]')];
function syncSmashButtons() {
  requestRender();
  smashButtons.forEach((b) => {
    const n = Number(b.dataset.smash);
    b.classList.toggle('active', n === destruction.stage && n > 0);
    if (n === 0) b.classList.toggle('show', destruction.stage > 0);
  });
  document.body.classList.toggle('is-smashed', destruction.stage > 0);
}
function applySmash(n) {
  requestRender();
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

const _lastGtr = new Float32Array(16);
let gtrInit = false;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  let busy = false;

  // camera tween
  if (tween.active) {
    tween.t = clamp((performance.now() - tween.startMs) / (tween.dur * 1000), 0, 1);
    const k = easeInOut(clamp(tween.t, 0, 1));
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
    if (tween.t >= 1) tween.active = false;
    busy = true;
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
    busy = true;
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
    busy = true;
  }
  applyChordPose(state.chordTilt);

  const autoRotOn = state.autoRotate && !tween.active && !state.cutaway && !isAutoRotateLocked();
  if (prevAutoRotOn && !autoRotOn) controlsSettleAt = performance.now() + 450;
  prevAutoRotOn = autoRotOn;
  controls.autoRotate = autoRotOn;
  if (!autoRotOn && !controlsInteracting && controlsSettleAt && performance.now() >= controlsSettleAt) {
    controlsSettleAt = 0;
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = wasDamping;
  }
  // OrbitControls' damping leaves an infinitesimal residual that decays forever;
  // treat sub-visible camera drift as settled so idle frames do zero GPU work.
  _prevCamPos.copy(camera.position);
  _prevCamQuat.copy(camera.quaternion);
  controls.update();
  if (camera.position.distanceToSquared(_prevCamPos) > 0.01 ||
      8 * (1 - Math.abs(camera.quaternion.dot(_prevCamQuat))) > 1e-8) {
    busy = true;
  }

  // keep the soft camera light slightly above-right of the viewer
  _camDir.copy(camera.position).sub(controls.target).normalize();
  camLight.position.copy(camera.position).addScaledVector(_camDir, -50);
  camLight.position.y += 180;
  camLight.target.position.copy(controls.target);
  insideLight.intensity = 2.1 * state.cutT;

  // adaptive: rotate a bit faster than orbit default for pleasant showcase
  if (controls.autoRotate) controls.autoRotateSpeed = 0.55;

  if (updateStrings(dt, time)) busy = true;
  if (chordViz.update(dt, time, camera)) busy = true;
  if (fretViz.update(dt, time, camera)) busy = true;
  if (destruction.update(dt)) busy = true;

  // Safety net: detect camera or guitar changes that bypassed requestRender()
  // (debug API, tests writing camera/guitar transforms directly).
  camera.updateMatrixWorld();
  if (_lastCamPos.distanceToSquared(camera.position) > 0.01 ||
      8 * (1 - Math.abs(camera.quaternion.dot(_lastCamQuat))) > 1e-8 ||
      camera.fov !== _lastCamFov || camera.aspect !== _lastCamAspect) {
    _lastCamPos.copy(camera.position);
    _lastCamQuat.copy(camera.quaternion);
    _lastCamFov = camera.fov;
    _lastCamAspect = camera.aspect;
    renderDirty = true;
  }
  guitar.updateMatrixWorld();
  if (!gtrInit) {
    gtrInit = true;
    _lastGtr.set(guitar.matrixWorld.elements);
  } else {
    const el = guitar.matrixWorld.elements;
    for (let i = 0; i < 16; i++) {
      if (el[i] !== _lastGtr[i]) {
        _lastGtr.set(el);
          break;
      }
    }
  }

  // camera shake on impacts (applied only for the render, controls keep stable state)
  let shakeActive = false;
  if (shake.t < shake.dur) {
    shake.t += dt;
    const k = Math.max(0, 1 - shake.t / shake.dur);
    const a = shake.amp * k * k;
    _v.set(Math.sin(time * 87) * a, Math.sin(time * 113 + 1.3) * a, 0);
    camera.position.add(_v);
    shakeActive = true;
    busy = true;
  }

  const needRender = renderDirty || busy;
  if (needRender) {
    updateHotspots();
    renderer.render(scene, camera);
    renderDirty = false;
  }
  if (shakeActive) camera.position.sub(_v);

  const idleNow = !needRender && !busy;
  const nextIdle = idleNow && !tween.active && shake.t >= shake.dur;
  if (idleClass !== String(nextIdle)) {
    idleClass = String(nextIdle);
    document.body.classList.toggle('gpu-idle', nextIdle);
  }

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
syncRotateButtons();
goToView('overview', { instant: true });
animate();

// Expose debug hooks
window.__guitar = { scene, camera, controls, renderer, requestRender, guitar, selectPart, toggleCutaway, pluckString, breakString, restringString, setTunerCents, tunerState, state, audio, destruction, applySmash, chordViz, fretViz, setChord, strumChord, openChordPanel, closeChordPanel, toggleChordPanel, openFretPlay, closeFretPlay, toggleFretPlay, noteAt, toggleSong, stopSong, CHORDS, BASIC_CHORDS, SONGS, ROOTS, computeChordView, computeFretView, setLang, setExtendedMode, setVoicing: selectVoicing, getChord, recognizeChord, openCustomChord: () => { if (!state.customMode) enterCustomMode(); return state.chord; }, closeCustomChord: () => { if (state.customMode) exitCustomMode(); return state.chord; }, toggleCustomMode, setCustomFret: (s, f, opts) => setCustomFret(s, f, opts), editCustomFret: (s, f) => editCustomFret(s, f), toggleCustomHead: (s) => toggleCustomHead(s), setCustomFrets: (frets) => applyCustomFrets(frets, { animate: false }), clearCustomChord: () => clearCustomChord(), getCustomChord: () => (state.customMode ? state.chord : null), getCustomMatch: () => state.customMatch, getCustomVariants: () => state.customVariants, playCustomChord: () => playCustomChord(), pickCustomChord: () => pickMatchedCustomChord(), pickCustomVariant: (id) => pickCustomChordId(id), recognizeChordVariants, setBuilder: (root, category, fn) => { if (root) state.chordRoot = root; if (category) state.chordCategory = category; if (fn) state.chordFunction = fn; renderBuilder(); }, APP_VERSION, CHORD_CATEGORIES, CHORD_FUNCTIONS, CHORD_QUALITIES, get lang() { return lang; } };

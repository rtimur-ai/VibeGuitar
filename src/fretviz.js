import * as THREE from 'three';
import { fretboardWidth } from './model.js';

// 3D highlight for the fret-play mode: the pressed fret cell lights up on the
// fretboard, the pressed string gets a glowing dot/ring and a note label that
// billboards to the camera. Coordinates are guitar-local mm, same as chordviz.

function makeNoteTexture(note) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = '#e2b06a';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fff0d6';
  ctx.stroke();
  ctx.fillStyle = '#2a1809';
  ctx.font = '700 54px Manrope, "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(note), 64, 67);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function createFretViz({ guitar, D, P }) {
  const zTop = D.bodyDepth / 2;
  const scale = D.scale;
  const saddleY = D.saddleY;
  const nutXs = P.nutXs;
  const saddleXs = P.saddleXs;
  const radii = P.strings.map((m) => (m.userData.spec ? m.userData.spec.r : 0.6));
  const fbTop = guitar.userData.fretboardTopZ || (zTop + 4 + 0.6);

  const group = new THREE.Group();
  group.name = 'fretViz';
  guitar.add(group);

  const matCell = new THREE.MeshBasicMaterial({
    color: 0xe2b06a, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide,
  });
  const matDot = new THREE.MeshPhysicalMaterial({
    color: 0xe2b06a, roughness: 0.3, metalness: 0.15, clearcoat: 0.7,
    emissive: 0x7a4a16, emissiveIntensity: 0.55,
  });
  const matRing = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.8, depthWrite: false,
  });
  const dotGeo = new THREE.SphereGeometry(5.2, 20, 14);
  dotGeo.scale(1, 1, 0.6);
  const ringGeo = new THREE.TorusGeometry(8.4, 0.9, 8, 24);
  const labelGeo = new THREE.PlaneGeometry(14, 14);

  const texCache = new Map();
  function noteMat(note) {
    if (!texCache.has(note)) {
      texCache.set(note, new THREE.MeshBasicMaterial({
        map: makeNoteTexture(note), transparent: true, depthWrite: false,
      }));
    }
    return texCache.get(note);
  }

  function fretY(n) {
    return scale * (1 - Math.pow(2, -n / 12));
  }
  function cellFor(fret) {
    if (fret <= 0) return null;
    const f = fret;
    const y1 = fretY(f);
    const y0 = f <= 1 ? 0 : fretY(f - 1);
    return { y0, y1, cy: (y0 + y1) / 2, h: Math.max(6, y1 - y0 - 2) };
  }
  function stringPoint(i, y) {
    const t = Math.max(0, Math.min(1, y / saddleY));
    const x = nutXs[i] + (saddleXs[i] - nutXs[i]) * t;
    const zNut = zTop + 4 + 0.6 + 6.2 / 2 + radii[i] + 0.55;
    const zSad = zTop + 9 + 1.2 + 2.5 + radii[i] + 0.25;
    const z = zNut + (zSad - zNut) * t - Math.sin(t * Math.PI) * 0.6;
    return new THREE.Vector3(x, y, z);
  }

  let current = null;

  function clear() {
    for (const child of [...group.children]) group.remove(child);
    current = null;
  }

  const OPEN_MARKER_Y = -12;

  function setMark(stringIdx, fret, note) {
    clear();
    const open = fret === 0;
    const cell = cellFor(fret);
    const g = new THREE.Group();
    let bar = null;
    if (cell) {
      const w = fretboardWidth(cell.cy) * 0.98;
      bar = new THREE.Mesh(new THREE.PlaneGeometry(w, cell.h), matCell);
      bar.position.set(0, cell.cy, fbTop + 0.35);
      g.add(bar);
    }
    const py = open ? OPEN_MARKER_Y : cell.cy;
    const p = stringPoint(stringIdx, py);
    const dot = new THREE.Mesh(dotGeo, matDot);
    dot.position.set(p.x, py, p.z + 3.6);
    const ring = new THREE.Mesh(ringGeo, matRing);
    if (open) ring.position.set(p.x, py, p.z + 2.2);
    else ring.position.set(p.x, py, fbTop + 1.1);
    const label = new THREE.Mesh(labelGeo, noteMat(note));
    label.position.set(p.x, py, p.z + 8.2);
    label.renderOrder = 5;
    g.add(dot, ring, label);
    group.add(g);
    current = {
      group: g, stringIdx, fret, note, dot, ring, label, t: 0,
      open, cell, bar, settleAt: performance.now() + 2400,
    };
    dot.scale.setScalar(0.001);
    label.scale.setScalar(0.001);
  }

  const _qInv = new THREE.Quaternion();
  const _qCam = new THREE.Quaternion();
  function update(dt, time, camera) {
    if (!current) return false;
    if (camera) {
      guitar.getWorldQuaternion(_qInv).invert();
      camera.getWorldQuaternion(_qCam);
      _qInv.multiply(_qCam);
      current.label.quaternion.copy(_qInv);
    }
    if (current.t < 1) {
      current.t = Math.min(1, current.t + dt / 0.22);
      const e = 1 - Math.pow(1 - current.t, 3);
      current.dot.scale.setScalar(Math.max(0.001, e));
      current.label.scale.setScalar(Math.max(0.001, e));
      return true;
    }
    // The dot pulses gently for a moment after the mark appears, then settles
    // so an idle fret-play view can stop re-rendering.
    if (performance.now() < current.settleAt) {
      current.dot.scale.setScalar(1 + Math.sin(time * 4.2) * 0.05);
      return true;
    }
    if (current.dot.scale.x !== 1) current.dot.scale.setScalar(1);
    return false;
  }

  return {
    group,
    setMark,
    clear,
    update,
    get current() { return current; },
    stringPoint,
    cellFor,
  };
}

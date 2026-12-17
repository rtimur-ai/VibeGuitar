import * as THREE from 'three';

// 3D fingering markers laid directly on the guitar fretboard in guitar-local mm.
// Strings: 0 = low E ... 5 = high E. Pressed with a chord, the model shows where
// each finger goes: dots with finger numbers, the barre bar, open rings, mutes.

const _fretYCache = new Map();

function makeDigitTexture(digit) {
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
  ctx.font = '700 66px Manrope, "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(digit), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function createChordViz({ guitar, D, P }) {
  const zTop = D.bodyDepth / 2;
  const scale = D.scale;
  const saddleY = D.saddleY;
  const nutXs = P.nutXs;
  const saddleXs = P.saddleXs;
  const radii = P.strings.map((m) => (m.userData.spec ? m.userData.spec.r : 0.6));

  const group = new THREE.Group();
  group.name = 'chordViz';
  guitar.add(group);

  const matDot = new THREE.MeshPhysicalMaterial({
    color: 0xd9a35f, roughness: 0.32, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.25,
    emissive: 0x6a4318, emissiveIntensity: 0.35,
  });
  const matBarre = new THREE.MeshPhysicalMaterial({
    color: 0xd9a35f, roughness: 0.34, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.3,
    emissive: 0x6a4318, emissiveIntensity: 0.3,
  });
  const matRing = new THREE.MeshStandardMaterial({
    color: 0xe8c48f, roughness: 0.4, metalness: 0.1, emissive: 0x4a3214, emissiveIntensity: 0.25,
  });
  const matMute = new THREE.MeshStandardMaterial({ color: 0xb57352, roughness: 0.6, metalness: 0.1 });
  const matLine = new THREE.MeshStandardMaterial({ color: 0x140d08, roughness: 0.9 });
  // ghost cells shown while the custom chord editor is on
  const matGhost = new THREE.MeshBasicMaterial({ color: 0xe8c48f, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  const matGhostHead = new THREE.MeshBasicMaterial({ color: 0xe8c48f, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  const ghostGeo = new THREE.PlaneGeometry(1, 1);

  let editable = false;
  let ghostGroup = null;

  function buildGhost() {
    ghostGroup = new THREE.Group();
    ghostGroup.name = 'customGhost';
    const t = 0.78; // plane half-height: the local quad spans -t..t of the cell
    for (let i = 0; i < 6; i++) {
      // head zone right behind the nut: open / muted toggle
      {
        const len = 12;
        const y0 = -len;
        const w = 7.2;
        const p0 = stringPoint(i, y0);
        const p1 = stringPoint(i, -0.5);
        const g = new THREE.Mesh(ghostGeo, matGhostHead);
        g.position.set((p0.x + p1.x) / 2, (y0 - 0.5) / 2, Math.max(p0.z, p1.z) + 1.2);
        const dx = p1.x - p0.x, dy = p1.y - p0.y;
        g.scale.set(Math.hypot(dx, dy), w, 1);
        g.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
        g.userData.ghost = { string: i, head: true };
        ghostGroup.add(g);
      }
      for (let f = 1; f <= 19; f++) {
        const a = stringPoint(i, f <= 1 ? 0 : fretY(f - 1));
        const b = stringPoint(i, fretY(f));
        const g = new THREE.Mesh(ghostGeo, matGhost);
        g.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 + 1.2);
        const dx = b.x - a.x, dy = b.y - a.y;
        g.scale.set(Math.hypot(dx, dy) * t, 7.2, 1);
        g.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
        g.userData.ghost = { string: i, fret: f };
        ghostGroup.add(g);
      }
    }
    group.add(ghostGroup);
  }

  const texCache = new Map();
  function digitMat(d) {
    if (!texCache.has(d)) {
      texCache.set(d, new THREE.MeshBasicMaterial({
        map: makeDigitTexture(d), transparent: true, depthWrite: false, opacity: 0.95,
      }));
    }
    return texCache.get(d);
  }

  const dotGeo = new THREE.SphereGeometry(4.5, 20, 14);
  dotGeo.scale(1, 1, 0.62);
  const ringGeo = new THREE.TorusGeometry(3.8, 0.85, 8, 20);
  const labelGeo = new THREE.PlaneGeometry(10.5, 10.5);
  const barMicro = new THREE.BoxGeometry(7.0, 1.1, 1.1);

  let anim = [];
  let current = null;
  let brokenArr = [false, false, false, false, false, false];
  const markerByString = new Map();
  const labels = [];

  function fretY(n) {
    return scale * (1 - Math.pow(2, -n / 12));
  }
  function fretCenterY(f) {
    const key = f;
    if (!_fretYCache.has(key)) {
      const y0 = f <= 1 ? 0 : fretY(f - 1);
      _fretYCache.set(key, (y0 + fretY(f)) / 2);
    }
    return _fretYCache.get(key);
  }
  function stringPoint(i, y) {
    const t = Math.max(0, Math.min(1, y / saddleY));
    const x = nutXs[i] + (saddleXs[i] - nutXs[i]) * t;
    const zNut = zTop + 4 + 0.6 + 6.2 / 2 + radii[i] + 0.55;
    const zSad = zTop + 9 + 1.2 + 2.5 + radii[i] + 0.25;
    const z = zNut + (zSad - zNut) * t - Math.sin(t * Math.PI) * 0.6;
    return new THREE.Vector3(x, y, z);
  }

  function clear() {
    for (const child of [...group.children]) group.remove(child);
    ghostGroup = null;
    markerByString.clear();
    labels.length = 0;
    anim = [];
    current = null;
  }

  function setEditable(on) {
    editable = !!on;
    if (editable && !ghostGroup) buildGhost();
    if (!editable && ghostGroup) { group.remove(ghostGroup); ghostGroup = null; }
    if (ghostGroup) ghostGroup.visible = editable;
  }

  // Finger numbers are billboarded to the camera so they stay readable no
  // matter how the instrument is posed or orbited.
  const _qInv = new THREE.Quaternion();
  const _qCam = new THREE.Quaternion();
  function faceCamera(camera) {
    if (!camera || !labels.length) return;
    guitar.getWorldQuaternion(_qInv).invert();
    camera.getWorldQuaternion(_qCam);
    _qInv.multiply(_qCam);
    for (const l of labels) l.quaternion.copy(_qInv);
  }

  function setChord(chord, broken = brokenArr, opts = {}) {
    clear();
    brokenArr = broken;
    if (!chord) return;
    current = chord;
    const animate = opts.animate !== false;
    for (let i = 0; i < 6; i++) {
      const f = chord.frets[i];
      const marker = new THREE.Group();
      marker.visible = !broken[i];
      markerByString.set(i, marker);

      if (f < 0) {
        // muted string: small cross just above the nut
        const p = stringPoint(i, -13);
        const a = new THREE.Mesh(barMicro, matMute);
        const b = new THREE.Mesh(barMicro, matMute);
        a.rotation.z = Math.PI / 4;
        b.rotation.z = -Math.PI / 4;
        marker.add(a, b);
        marker.position.copy(p);
        marker.position.z += 1.6;
      } else if (f === 0) {
        // open string: ring sitting at the nut
        const p = stringPoint(i, -12);
        const ring = new THREE.Mesh(ringGeo, matRing);
        marker.add(ring);
        marker.position.copy(p);
        marker.position.z += 2.4;
      } else {
        const y = fretCenterY(f);
        const p = stringPoint(i, y);
        const finger = chord.fingers ? chord.fingers[i] : 0;
        const isBarre = chord.barre && f === chord.barre;
        const dot = new THREE.Mesh(dotGeo, matDot);
        dot.position.set(p.x, y, p.z + 3.4);
        marker.add(dot);
        if (finger > 0 && !isBarre) {
          const label = new THREE.Mesh(labelGeo, digitMat(finger));
          label.position.set(p.x, y, p.z + 7.4);
          label.renderOrder = 5;
          marker.add(label);
          labels.push(label);
        }
      }
      group.add(marker);
      if (animate) {
        anim.push({ marker, delay: i * 0.035, t: 0, groupScale: false });
        for (const ch of marker.children) ch.scale.setScalar(0.001);
      }
    }

    if (chord.barre) {
      const y = fretCenterY(chord.barre);
      const span = [];
      if (chord.barreSpan) span.push(chord.barreSpan[0], chord.barreSpan[1]);
      else for (let i = 0; i < 6; i++) if (chord.frets[i] >= chord.barre) span.push(i);
      const i0 = span.length ? Math.min(...span) : 0;
      const i1 = span.length ? Math.max(...span) : 5;
      const a = stringPoint(i0, y);
      const b = stringPoint(i1, y);
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const len = x1 - x0 - 3;
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(4.3, len, 6, 16), matBarre);
      bar.rotation.z = Math.PI / 2;
      bar.position.set((x0 + x1) / 2, y, (a.z + b.z) / 2 + 4.2);
      // The barre digit is the finger on the barred strings, not whatever
      // finger sits on string 0 (which may be muted or fretted elsewhere).
      let barreFinger = 1;
      if (chord.fingers) {
        for (let i = i0; i <= i1; i++) {
          if (chord.frets[i] === chord.barre && chord.fingers[i] > 0) { barreFinger = chord.fingers[i]; break; }
        }
      }
      const label = new THREE.Mesh(labelGeo, digitMat(barreFinger));
      label.position.set((x0 + x1) / 2, y, bar.position.z + 6.2);
      label.renderOrder = 5;
      const barGroup = new THREE.Group();
      barGroup.userData.barre = chord.barre;
      barGroup.userData.barreFinger = barreFinger;
      barGroup.add(bar, label);
      labels.push(label);
      group.add(barGroup);
      if (animate) {
        anim.push({ marker: barGroup, delay: 0.12, t: 0, groupScale: true });
        barGroup.scale.setScalar(0.001);
      }
    }
    if (editable) buildGhost();
  }

  function setBroken(broken) {
    brokenArr = broken;
    for (const [i, marker] of markerByString) marker.visible = !broken[i];
  }

  function update(dt, time, camera) {
    faceCamera(camera);
    if (!anim.length) return false;
    let allDone = true;
    for (const a of anim) {
      if (a.t >= 1) continue;
      allDone = false;
      a.t = Math.min(1, a.t + dt / 0.3);
      const lt = Math.max(0, Math.min(1, (a.t * 0.3 - a.delay) / 0.24));
      const ease = lt <= 0 ? 0.001 : Math.max(0.001, 1 + 2.2 * Math.pow(lt - 1, 3) + 1.2 * Math.pow(lt - 1, 2));
      if (a.groupScale) a.marker.scale.setScalar(ease);
      else for (const ch of a.marker.children) ch.scale.setScalar(ease);
    }
    if (allDone) {
      for (const a of anim) {
        if (a.groupScale) a.marker.scale.setScalar(1);
        else for (const ch of a.marker.children) ch.scale.setScalar(1);
      }
      anim = [];
      return true;
    }
    return true;
  }

  return {
    group,
    setChord,
    clear,
    setBroken,
    setEditable,
    update,
    get chord() { return current; },
    stringPoint,
    fretCenterY,
  };
}

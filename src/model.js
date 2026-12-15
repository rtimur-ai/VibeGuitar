import * as THREE from 'three';

// All dimensions in millimetres.
// X = across the body, Y = along the neck (0 = nut, + = toward bridge), Z = depth (top faces +Z).
export const DIM = {
  scale: 650,
  nutY: 0,
  bodyJoinY: 325,
  bodyEndY: 815,
  soundholeY: 473,
  soundholeR: 50,
  saddleY: 650,
  bodyDepth: 98,
  topThickness: 2.8,
};

// Body outline as four cubic Bezier segments for the right half (+X),
// mirrored to the left. Proportions follow a classical (Torres-style) guitar:
// body length 495 mm (y 322..817), lower bout 366 mm (max at y ~670),
// waist 238 mm (y ~560), upper bout 290 mm (max at y ~420). Mirroring a
// single smooth half gives a symmetric silhouette with exactly two inflection
// points per side (upper bout -> waist -> lower bout) and no flat facets.
const BODY_SEGMENTS = [
  [[0, 322], [85, 322], [145, 358], [145, 420]],       // upper bout shoulder -> widest point
  [[145, 420], [145, 478], [119, 515], [119, 560]],    // upper bout -> waist
  [[119, 560], [119, 600], [183, 622], [183, 670]],    // waist -> lower bout
  [[183, 670], [183, 740], [95, 817], [0, 817]],       // lower bout -> bottom centre
];

let _bodyCurve = null;
function bodyCurve() {
  if (_bodyCurve) return _bodyCurve;
  const path = new THREE.CurvePath();
  const vec = ([x, y]) => new THREE.Vector3(x, y, 0);
  for (const seg of BODY_SEGMENTS) {
    path.add(new THREE.CubicBezierCurve3(...seg.map(vec)));
  }
  for (let i = BODY_SEGMENTS.length - 1; i >= 0; i--) {
    const seg = BODY_SEGMENTS[i];
    path.add(new THREE.CubicBezierCurve3(
      vec([-seg[3][0], seg[3][1]]),
      vec([-seg[2][0], seg[2][1]]),
      vec([-seg[1][0], seg[1][1]]),
      vec([-seg[0][0], seg[0][1]]),
    ));
  }
  _bodyCurve = path;
  return path;
}

let _halfTable = null;
function halfTable() {
  if (_halfTable) return _halfTable;
  const pts = bodyCurve().getSpacedPoints(600);
  const rows = [];
  for (const p of pts) if (p.x >= -1e-6) rows.push([p.y, Math.abs(p.x)]);
  rows.sort((a, b) => a[0] - b[0]);
  _halfTable = rows;
  return rows;
}

export function bodyHalfWidth(y) {
  const rows = halfTable();
  if (y <= rows[0][0]) return rows[0][1];
  const last = rows[rows.length - 1];
  if (y >= last[0]) return last[1];
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][0] <= y) lo = mid; else hi = mid;
  }
  const [y0, x0] = rows[lo], [y1, x1] = rows[hi];
  const t = (y - y0) / Math.max(1e-6, y1 - y0);
  return x0 + (x1 - x0) * t;
}

export function fretboardWidth(y) {
  if (y <= 325) return 52 + (60 - 52) * Math.max(0, y) / 325;
  return 60 + (63.5 - 60) * Math.min(1, (y - 325) / (446 - 325));
}

export function bodyContour(n = 160) {
  // n segments along the full closed outline -> n points in clockwise order,
  // starting at the top centre and going down the right side first.
  const pts = bodyCurve().getSpacedPoints(n);
  const out = [];
  for (let i = 0; i < n; i++) out.push([pts[i].x, pts[i].y]);
  return out;
}

function contourShape(pts) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

export function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------
function canvasTex(c, aniso = 8) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = aniso;
  return tex;
}

export function makeRosewoodTexture(seed = 21) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, '#2a120c');
  g.addColorStop(0.5, '#3e1e13');
  g.addColorStop(1, '#260f0a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = rnd() * size;
    ctx.strokeStyle = rnd() > 0.4 ? '#5a2c1a' : '#100705';
    ctx.globalAlpha = 0.22 + rnd() * 0.3;
    ctx.lineWidth = 0.8 + rnd() * 3.2;
    ctx.beginPath();
    for (let k = 0; k <= 30; k++) {
      const t = k / 30;
      const xx = x + Math.sin(t * 7 + i) * 6 + Math.sin(t * 19 + i * 2.1) * 2.2;
      if (k === 0) ctx.moveTo(xx, t * size); else ctx.lineTo(xx, t * size);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvasTex(c);
}

export function makeSpruceTexture(seed = 7) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, '#c58d50');
  g.addColorStop(0.5, '#ddab6b');
  g.addColorStop(1, '#bb8145');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * size;
    ctx.strokeStyle = rnd() > 0.5 ? '#7d4f22' : '#f2d09a';
    ctx.globalAlpha = 0.05 + rnd() * 0.16;
    ctx.lineWidth = 0.5 + rnd() * 1.2;
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      const xx = x + Math.sin(t * 5 + i) * 2.0 + Math.sin(t * 17 + i) * 0.7;
      if (k === 0) ctx.moveTo(xx, t * size); else ctx.lineTo(xx, t * size);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const x = rnd() * size, y = rnd() * size, r = 50 + rnd() * 120;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,242,214,0.11)');
    rg.addColorStop(1, 'rgba(255,242,214,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
  return canvasTex(c);
}

export function makeNeckTexture(seed = 11) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, '#8c5129');
  g.addColorStop(0.5, '#b27243');
  g.addColorStop(1, '#7d4724');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    const x = rnd() * size;
    ctx.strokeStyle = rnd() > 0.45 ? '#4c2410' : '#d29a68';
    ctx.globalAlpha = 0.08 + rnd() * 0.22;
    ctx.lineWidth = 0.7 + rnd() * 2.6;
    ctx.beginPath();
    for (let k = 0; k <= 28; k++) {
      const t = k / 28;
      const xx = x + Math.sin(t * 6 + i) * 5 + Math.sin(t * 15 + i * 1.6) * 2;
      if (k === 0) ctx.moveTo(xx, t * size); else ctx.lineTo(xx, t * size);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvasTex(c);
}

export function makeEbonyTexture(seed = 31) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#19120e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 180; i++) {
    const x = rnd() * size;
    ctx.strokeStyle = rnd() > 0.5 ? '#2e221a' : '#0a0706';
    ctx.globalAlpha = 0.16 + rnd() * 0.22;
    ctx.lineWidth = 0.6 + rnd() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 6, size * 0.3, x - 6, size * 0.7, x + rnd() * 4, size);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvasTex(c, 4);
}

// Rosette: radial mosaic disc, transparent center. Mapped radially on a ring.
export function makeRosetteTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#3a2415';
  ctx.fillRect(0, 0, size, size);

  const ring = (r, w, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w * size;
    ctx.beginPath();
    ctx.arc(cx, cy, r * size, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(0.492, 0.014, '#d9b277');
  ring(0.470, 0.010, '#25160e');
  ring(0.445, 0.030, '#e8c792');
  // mosaic tile ring
  const N = 34;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 0.72) / N) * Math.PI * 2;
    const rOut = 0.432 * size, rIn = 0.383 * size;
    const col = ['#2f1c11', '#c9975a', '#1c110b', '#e6c48c', '#3e2617'][i % 5];
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, a0, a1);
    ctx.arc(cx, cy, rIn, a1, a0, true);
    ctx.closePath();
    ctx.fill();
  }
  // small diamond inlays
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    const rr = 0.347 * size;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 ? '#f0d29d' : '#2b1a10';
    ctx.beginPath();
    ctx.moveTo(-7, 0); ctx.lineTo(0, -13); ctx.lineTo(7, 0); ctx.lineTo(0, 13);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ring(0.310, 0.026, '#d7ae73');
  ring(0.292, 0.012, '#24150d');
  ring(0.275, 0.022, '#1f120b');
  // herringbone-like checker
  const M = 120;
  for (let i = 0; i < M; i++) {
    const a = (i / M) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 0.258 * size, cy + Math.sin(a) * 0.258 * size);
    ctx.rotate(a + Math.PI / 4);
    ctx.fillStyle = i % 2 ? '#e3bd83' : '#3a2415';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }
  ring(0.240, 0.010, '#d4a86a');
  // transparent center for the soundhole
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, 0.222 * size, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return canvasTex(c);
}

const TUNER_YS = [-60, -90, -120];

// ---------------------------------------------------------------------------
// Model builder
// ---------------------------------------------------------------------------
export function buildGuitar() {
  const root = new THREE.Group();
  root.name = 'guitar';
  const parts = {};
  const pickables = [];

  const zTop = DIM.bodyDepth / 2;      // 49
  const zBack = -DIM.bodyDepth / 2;    // -49

  const texSpruce = makeSpruceTexture();
  texSpruce.repeat.set(0.0052, 0.0052);
  const texRosewood = makeRosewoodTexture();
  texRosewood.repeat.set(0.006, 0.006);
  const texEbony = makeEbonyTexture();
  texEbony.repeat.set(0.007, 0.007);
  const texNeck = makeNeckTexture();
  texNeck.repeat.set(0.005, 0.005);

  const matTop = new THREE.MeshPhysicalMaterial({
    map: texSpruce, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3,
  });
  const matBack = new THREE.MeshPhysicalMaterial({
    map: texRosewood, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.28,
  });
  const matSide = new THREE.MeshPhysicalMaterial({
    map: texRosewood, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3,
  });
  const matNeck = new THREE.MeshPhysicalMaterial({
    map: texNeck, roughness: 0.46, clearcoat: 0.28, clearcoatRoughness: 0.4,
  });
  const matFretboard = new THREE.MeshStandardMaterial({ map: texEbony, roughness: 0.48, metalness: 0.05 });
  const matBridge = new THREE.MeshPhysicalMaterial({ map: texEbony, color: 0x3a261b, roughness: 0.4, clearcoat: 0.3 });
  const matFret = new THREE.MeshStandardMaterial({ color: 0xded6c2, roughness: 0.26, metalness: 0.95 });
  const matNut = new THREE.MeshStandardMaterial({ color: 0xf2ead4, roughness: 0.35 });
  const matGold = new THREE.MeshStandardMaterial({ color: 0xd6b06a, roughness: 0.24, metalness: 1.0 });
  const matPearl = new THREE.MeshPhysicalMaterial({ color: 0xf2ead8, roughness: 0.15, clearcoat: 0.9, iridescence: 0.5, iridescenceIOR: 1.4 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x1c130d, roughness: 0.75 });
  const matBtn = new THREE.MeshStandardMaterial({ color: 0xe8dcc2, roughness: 0.32 });

  // --- Top plate with soundhole ---
  {
    const shape = contourShape(bodyContour(110));
    const hole = new THREE.Path();
    hole.absarc(0, DIM.soundholeY, DIM.soundholeR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: DIM.topThickness, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, zTop - DIM.topThickness);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
    uv.needsUpdate = true;
    const matTopEdge = matSide.clone();
    const plate = new THREE.Mesh(geo, [matTop, matTopEdge]);
    plate.name = 'top';
    parts.matTopEdge = matTopEdge;
    plate.castShadow = true; plate.receiveShadow = true;
    root.add(plate);
    parts.top = plate;
    pickables.push({ mesh: plate, id: 'top' });
  }

  // --- Back plate ---
  {
    const shape = contourShape(bodyContour(110));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, zBack - 1.0);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
    uv.needsUpdate = true;
    const back = new THREE.Mesh(geo, [matBack, matSide]);
    back.name = 'back';
    back.castShadow = true; back.receiveShadow = true;
    root.add(back);
    parts.back = back;
    pickables.push({ mesh: back, id: 'back' });
  }

  // --- Sides (ribbon loft: outer wall, inner wall, top & bottom rims) ---
  {
    const pts = bodyContour(150);
    const n = pts.length;
    const positions = [], indices = [], uvs = [];
    const thickness = 3.0;
    const outer = [], inner = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = pts[(i + 1) % n];
      const [px, py] = pts[(i - 1 + n) % n];
      const tx = nx - px, ty = ny - py;
      const len = Math.hypot(tx, ty) || 1;
      let ox = ty / len, oy = -tx / len;
      // ensure outward relative to body center (0, 570)
      if (ox * x + oy * (y - 570) < 0) { ox = -ox; oy = -oy; }
      outer.push([x, y]);
      inner.push([x - ox * thickness, y - oy * thickness]);
    }
    const addStrip = (a, b, zA1, zB1, zA2, zB2, flip) => {
      const base = positions.length / 3;
      for (let i = 0; i < n; i++) {
        positions.push(a[i][0], a[i][1], zA1);
        positions.push(b[i][0], b[i][1], zA2);
        uvs.push(0.02, i * 0.02, 0.92, i * 0.02);
      }
      for (let i = 0; i < n - 1; i++) {
        const p = base + i * 2, q = p + 1, r = p + 2, s = p + 3;
        if (flip) indices.push(p, q, r, q, s, r); else indices.push(p, r, q, q, r, s);
      }
    };
    // outer wall
    addStrip(outer, outer, zTop, zBack, zTop, zBack, false);
    // inner wall
    addStrip(inner, inner, zTop, zBack, zTop, zBack, true);
    // rims
    addStrip(outer, inner, zTop, zTop, 0, 0, false);
    addStrip(outer, inner, zBack, zBack, 0, 0, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const matSideDouble = matSide.clone();
    matSideDouble.side = THREE.DoubleSide;
    const sides = new THREE.Mesh(geo, matSideDouble);
    sides.name = 'sides';
    sides.castShadow = true; sides.receiveShadow = true;
    root.add(sides);
    parts.sides = sides;
    pickables.push({ mesh: sides, id: 'sides' });
  }

  // Interior blocks
  {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(26, 20, DIM.bodyDepth - 10), matDark);
    tail.position.set(0, 800, 0);
    root.add(tail);
    parts.tail = tail;
    const neckBlock = new THREE.Mesh(new THREE.BoxGeometry(56, 44, DIM.bodyDepth - 14), matDark);
    neckBlock.position.set(0, 360, 0);
    root.add(neckBlock);
    parts.neckBlock = neckBlock;
  }

  // Binding along the top rim
  {
    const pts = bodyContour(160).map(([x, y]) => new THREE.Vector3(x * 0.997, y, zTop + 0.25));
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const binding = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 380, 1.1, 6, true),
      new THREE.MeshStandardMaterial({ color: 0xead7ae, roughness: 0.4 })
    );
    binding.name = 'binding';
    root.add(binding);
    parts.binding = binding;
  }

  // Rosette (radial UV mapping on ring)
  {
    const outerR = 88, innerR = 54;
    const geo = new THREE.RingGeometry(innerR, outerR, 128, 1);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const r = Math.hypot(x, y) || 1e-5;
      const t = Math.min(1, Math.max(0, (r - innerR) / (outerR - innerR)));
      const rc = 0.242 + t * 0.25;
      uv.setXY(i, 0.5 + (x / r) * rc, 0.5 + (y / r) * rc);
    }
    const matRos = new THREE.MeshStandardMaterial({
      map: makeRosetteTexture(), transparent: true, roughness: 0.5, metalness: 0.05,
      alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const ros = new THREE.Mesh(geo, matRos);
    ros.position.set(0, DIM.soundholeY, zTop + 0.06);
    ros.name = 'rosette';
    root.add(ros);
    parts.rosette = ros;
    pickables.push({ mesh: ros, id: 'rosette' });
  }

  // Soundhole interior
  {
    const holeGroup = new THREE.Group();
    const matHole = new THREE.MeshBasicMaterial({ color: 0x0b0705 });
    const interior = new THREE.Mesh(new THREE.CircleGeometry(DIM.soundholeR - 0.4, 48), matHole);
    interior.position.set(0, DIM.soundholeY, zTop - 50);
    holeGroup.add(interior);
    const matHoleWall = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.8, side: THREE.BackSide });
    const holeWall = new THREE.Mesh(
      new THREE.CylinderGeometry(DIM.soundholeR, DIM.soundholeR, DIM.topThickness, 48, 1, true),
      matHoleWall
    );
    holeWall.rotation.x = Math.PI / 2;
    holeWall.position.set(0, DIM.soundholeY, zTop - DIM.topThickness / 2);
    holeGroup.add(holeWall);
    root.add(holeGroup);
    parts.soundhole = holeGroup;
    parts.matHole = matHole;
    parts.matHoleWall = matHoleWall;
  }

  // --- Fan bracing under the top ---
  {
    const braces = new THREE.Group();
    const braceMat = new THREE.MeshStandardMaterial({ color: 0xd9b47a, roughness: 0.75 });
    const fanCount = 7;
    for (let i = 0; i < fanCount; i++) {
      const t = (i / (fanCount - 1)) * 2 - 1;
      const xBottom = t * 92, xTop = t * 28;
      const yA = (i === 3) ? 458 : 518;
      const yB = 700 - Math.abs(t) * 34;
      const len = Math.hypot(xBottom - xTop, yB - yA);
      const m = new THREE.Mesh(new THREE.BoxGeometry(4.5, len, 7), braceMat);
      m.position.set((xBottom + xTop) / 2, (yA + yB) / 2, zTop - DIM.topThickness - 3.5);
      m.rotation.z = Math.atan2(xBottom - xTop, yB - yA);
      braces.add(m);
    }
    const bp = new THREE.Mesh(new THREE.BoxGeometry(82, 30, 3), braceMat);
    bp.position.set(0, 636, zTop - DIM.topThickness - 1.5);
    braces.add(bp);
    for (const [yy, w] of [[365, 46], [420, 18], [735, 30], [775, 26]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 2, 9, 6), braceMat);
      bar.position.set(0, yy, zTop - DIM.topThickness - 3);
      braces.add(bar);
    }
    braces.name = 'bracing';
    root.add(braces);
    parts.bracing = braces;
  }

  // --- Neck shaft (D-profile loft) ---
  {
    const stations = [
      { y: 0, w: 52, h: 17 },
      { y: 60, w: 53, h: 17.5 },
      { y: 180, w: 56, h: 19 },
      { y: 325, w: 58, h: 21 },
      { y: 380, w: 58, h: 22 },
    ];
    const N = 14;
    const positions = [], indices = [], uvs = [];
    const rows = stations.length, cols = N + 1;
    const topZ = zTop + 3.0;
    const pt = (s, k) => {
      const theta = (k / N) * Math.PI;
      const x = Math.cos(theta) * s.w / 2;
      const z = topZ - s.h * Math.pow(Math.sin(theta), 0.72);
      return [x, s.y, z];
    };
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k <= N; k++) {
        const [x, y, z] = pt(stations[r], k);
        positions.push(x, y, z);
        uvs.push(k / N * 0.5, y * 0.01);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let k = 0; k < N; k++) {
        const a = r * cols + k, b = a + 1, c = a + cols, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const topBase = positions.length / 3;
    for (let r = 0; r < rows; r++) {
      const s = stations[r];
      positions.push(s.w / 2, s.y, topZ);
      positions.push(-s.w / 2, s.y, topZ);
      uvs.push(0, s.y * 0.01, 1, s.y * 0.01);
    }
    for (let r = 0; r < rows - 1; r++) {
      const a = topBase + r * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const matNeckDS = matNeck.clone();
    matNeckDS.side = THREE.DoubleSide;
    const neck = new THREE.Mesh(geo, matNeckDS);
    neck.name = 'neck';
    neck.castShadow = true; neck.receiveShadow = true;
    root.add(neck);
    parts.neck = neck;
    pickables.push({ mesh: neck, id: 'neck' });

    // Heel
    const hx = 29, yb = 327, yf = 392;
    const sh = new THREE.Shape();
    sh.moveTo(-hx, yb);
    sh.lineTo(hx, yb);
    sh.bezierCurveTo(hx, 362, hx * 0.55, yf, 0, yf);
    sh.bezierCurveTo(-hx * 0.55, yf, -hx, 362, -hx, yb);
    const heelGeo = new THREE.ExtrudeGeometry(sh, { depth: 66, bevelEnabled: true, bevelThickness: 4, bevelSize: 5, bevelSegments: 3, curveSegments: 20 });
    heelGeo.translate(0, 0, zTop - 68);
    const heel = new THREE.Mesh(heelGeo, matNeck);
    heel.name = 'heel';
    heel.castShadow = true; heel.receiveShadow = true;
    root.add(heel);
    parts.heel = heel;
    pickables.push({ mesh: heel, id: 'heel' });
  }

  // --- Headstock + tuners ---
  {
    const head = new THREE.Group();
    const hw = 36, hLen = 190;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.bezierCurveTo(hw + 10, -40, hw + 13, -120, hw + 4, -hLen + 8);
    shape.quadraticCurveTo(hw, -hLen, hw - 16, -hLen);
    shape.lineTo(-hw + 16, -hLen);
    shape.quadraticCurveTo(-hw, -hLen, -hw - 4, -hLen + 8);
    shape.bezierCurveTo(-hw - 13, -120, -hw - 10, -40, -hw, 0);
    for (const sx of [-15, 15]) {
      const slot = new THREE.Path();
      const sw = 8.5, sy0 = -38, sy1 = -142;
      slot.absarc(sx, sy1 + sw, sw, Math.PI, 0, true);
      slot.lineTo(sx + sw, sy0 + sw);
      slot.absarc(sx, sy0 + sw, sw, 0, Math.PI, true);
      slot.lineTo(sx - sw, sy1 + sw);
      shape.holes.push(slot);
    }
    const geoHead = new THREE.ExtrudeGeometry(shape, { depth: 16, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2, curveSegments: 16 });
    const headPlate = new THREE.Mesh(geoHead, matNeck);
    headPlate.position.set(0, DIM.nutY - 3, zTop - 9.5);
    const headTilt = THREE.MathUtils.degToRad(13);
    headPlate.rotation.x = -headTilt;
    headPlate.name = 'headstock';
    headPlate.castShadow = true; headPlate.receiveShadow = true;
    head.add(headPlate);

    const tunerButtons = [];
    const matCoil = new THREE.MeshStandardMaterial({ color: 0xd9c39a, roughness: 0.4, metalness: 0.55 });
    const matTunerHit = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const ly = TUNER_YS[i];
        // Roller (string post) spins around its own X axis
        const rollerGroup = new THREE.Group();
        rollerGroup.position.set(side * 15, ly, -8);
        headPlate.add(rollerGroup);
        const roller = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 55, 16), matGold);
        roller.rotation.z = Math.PI / 2;
        rollerGroup.add(roller);
        for (let k = -3; k <= 3; k++) {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.55, 6, 20), matCoil);
          coil.rotation.y = Math.PI / 2;
          coil.position.x = k * 3.4;
          rollerGroup.add(coil);
        }

        const housing = new THREE.Mesh(new THREE.BoxGeometry(11, 17, 6), matGold);
        housing.position.set(side * 35, ly, -15);
        headPlate.add(housing);

        // Worm shaft + button: whole assembly spins around the shaft axis (X)
        const shaftGroup = new THREE.Group();
        shaftGroup.position.set(side * 35, ly, -15);
        headPlate.add(shaftGroup);
        const worm = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 17, 12), matGold);
        worm.rotation.z = Math.PI / 2;
        shaftGroup.add(worm);
        // worm thread ridges make the rotation readable
        for (let k = -3; k <= 3; k++) {
          const ridge = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.55, 6, 16), matGold);
          ridge.rotation.y = Math.PI / 2;
          ridge.position.x = k * 2.2;
          shaftGroup.add(ridge);
        }
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 16, 12), matGold);
        shaft.rotation.z = Math.PI / 2;
        shaft.position.x = side * 12;
        shaftGroup.add(shaft);

        const btn = new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), matBtn);
        btn.scale.set(0.62, 1.0, 0.28);
        btn.position.x = side * 25;
        shaftGroup.add(btn);
        const btnRing = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.2, 8, 24), matGold);
        btnRing.scale.set(0.62, 1.0, 1);
        btnRing.position.x = side * 23;
        shaftGroup.add(btnRing);
        // small marker dot on the paddle so its angle is visible
        const mark = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), matDark);
        mark.position.set(side * 30.2, 6.5, 0);
        shaftGroup.add(mark);

        // Mirror of the old handedness: low E (string 0) anchors on the +X side.
        const strIdx = side > 0 ? i : 3 + i;
        // fat invisible hit proxy around the paddle so the tuner is easy to grab
        const hit = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 10), matTunerHit);
        hit.position.set(side * 60, ly, -15);
        hit.userData.tunerString = strIdx;
        hit.renderOrder = -1;
        headPlate.add(hit);
        for (const m of [btn, btnRing, mark, hit]) m.userData.tunerString = strIdx;
        tunerButtons.push({ side, i, strIdx, mesh: btn, wheel: shaftGroup, roller: rollerGroup, btnRing, mark, hit });
      }
    }
    root.add(head);
    parts.headstock = head;
    parts.headPlate = headPlate;
    parts.tunerButtons = tunerButtons;
    pickables.push({ mesh: headPlate, id: 'headstock' });
    pickables.push({ mesh: undefined, id: 'tuners', objects: tunerButtons.flatMap((t) => [t.mesh, t.btnRing, t.mark, t.hit]) });
  }

  // --- Fretboard ---
  const topZ = zTop + 4.0; // fretboard top surface base
  let fretboardGeoTopZ = topZ + 0.6;
  {
    const fbEnd = 446;
    const ys = [0, 3, 200, 325, fbEnd];
    const thick = 6.0;
    const tz = topZ + 0.6;
    fretboardGeoTopZ = tz;
    const pos = [], uv = [], idx = [];
    const widthAt = fretboardWidth;
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i], w = widthAt(y);
      pos.push(-w / 2, y, tz);
      pos.push(w / 2, y, tz);
      uv.push(0, y * 0.01, 1, y * 0.01);
    }
    for (let i = 0; i < ys.length - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const bottomBase = pos.length / 3;
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i], w = widthAt(y);
      pos.push(-w / 2, y, tz - thick);
      pos.push(w / 2, y, tz - thick);
      uv.push(0, y * 0.01, 1, y * 0.01);
    }
    for (let i = 0; i < ys.length - 1; i++) {
      const a = bottomBase + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    for (const side of [-1, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i < ys.length; i++) {
        const y = ys[i], w = widthAt(y);
        pos.push(side * w / 2, y, tz);
        pos.push(side * w / 2, y, tz - thick);
        uv.push(0, y * 0.01, 1, y * 0.01);
      }
      for (let i = 0; i < ys.length - 1; i++) {
        const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    {
      const y = fbEnd, w = widthAt(y);
      const base = pos.length / 3;
      pos.push(-w / 2, y, tz);
      pos.push(w / 2, y, tz);
      pos.push(w / 2, y, tz - thick);
      pos.push(-w / 2, y, tz - thick);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const fb = new THREE.Mesh(geo, matFretboard);
    fb.name = 'fretboard';
    fb.castShadow = true; fb.receiveShadow = true;
    root.add(fb);
    parts.fretboard = fb;
    pickables.push({ mesh: fb, id: 'fretboard' });

    // Frets
    const fretGroup = new THREE.Group();
    const fretYs = [];
    for (let n = 1; n <= 19; n++) {
      const y = DIM.scale * (1 - Math.pow(2, -n / 12));
      fretYs.push(y);
      const w = fretboardWidth(y) + 0.6;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, w, 10, 1), matFret);
      crown.rotation.z = Math.PI / 2;
      crown.scale.set(1, 1, 0.75);
      crown.position.set(0, y, tz + 0.62);
      crown.castShadow = true;
      fretGroup.add(crown);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 1.6), matFret);
      foot.position.set(0, y, tz - 0.5);
      fretGroup.add(foot);
    }
    root.add(fretGroup);
    parts.frets = fretGroup;
    parts.fretYs = fretYs;

    // Position dots
    const dots = new THREE.Group();
    for (const n of [5, 7, 9, 12, 15, 17]) {
      const yPos = (fretYs[n - 2] + fretYs[n - 1]) / 2;
      const w = fretboardWidth(yPos);
      const xs = n === 12 ? [-w * 0.2, w * 0.2] : [0];
      for (const x of xs) {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), matPearl);
        dot.position.set(x, yPos, tz + 0.07);
        dots.add(dot);
      }
    }
    root.add(dots);
    parts.dots = dots;

    // Nut
    const nut = new THREE.Mesh(new THREE.BoxGeometry(53.5, 6.2, 7.0), matNut);
    nut.position.set(0, -1.2, tz - 0.6);
    nut.castShadow = true;
    root.add(nut);
    parts.nut = nut;
    pickables.push({ mesh: nut, id: 'nut' });
  }

  // --- Bridge assembly ---
  const saddleTopZ = zTop + 9 + 1.2 + 2.5;
  {
    const BY = DIM.saddleY;
    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = 'bridgeGroup';
    const shape = new THREE.Shape();
    shape.moveTo(-92, BY + 2);
    shape.quadraticCurveTo(-92, BY - 6, -80, BY - 6);
    shape.lineTo(-46, BY - 8);
    shape.lineTo(-43, BY - 10);
    shape.lineTo(43, BY - 10);
    shape.lineTo(46, BY - 8);
    shape.lineTo(80, BY - 6);
    shape.quadraticCurveTo(92, BY - 6, 92, BY + 2);
    shape.quadraticCurveTo(92, BY + 10, 80, BY + 10);
    shape.lineTo(46, BY + 12);
    shape.lineTo(43, BY + 24);
    shape.lineTo(-43, BY + 24);
    shape.lineTo(-46, BY + 12);
    shape.lineTo(-80, BY + 10);
    shape.quadraticCurveTo(-92, BY + 10, -92, BY + 2);
    shape.closePath();
    const geoB = new THREE.ExtrudeGeometry(shape, { depth: 9.5, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 2, curveSegments: 16 });
    geoB.translate(0, 0, zTop - 0.5);
    const posB = geoB.attributes.position, uvB = geoB.attributes.uv;
    for (let i = 0; i < posB.count; i++) uvB.setXY(i, posB.getX(i), posB.getY(i));
    uvB.needsUpdate = true;
    const bridge = new THREE.Mesh(geoB, matBridge);
    bridge.name = 'bridge';
    bridge.castShadow = true; bridge.receiveShadow = true;
    bridgeGroup.add(bridge);
    parts.bridge = bridge;
    pickables.push({ mesh: bridge, id: 'bridge' });

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(76, 3.4, 5.0), matNut);
    saddle.position.set(0, BY, zTop + 9 + 1.2);
    saddle.castShadow = true;
    bridgeGroup.add(saddle);
    parts.saddle = saddle;

    const tie = new THREE.Mesh(new THREE.BoxGeometry(76, 9, 3), matBridge);
    tie.position.set(0, BY + 11.5, zTop + 9 + 1.2);
    bridgeGroup.add(tie);

    for (let i = 0; i < 6; i++) {
      const x = (2.5 - i) * 10.6;
      const bead = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 9.2, 10), matNut);
      bead.rotation.x = Math.PI / 2;
      bead.position.set(x, BY + 12.2, zTop + 10.3);
      bridgeGroup.add(bead);
    }
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(30, 3.2, 1.0), matPearl);
      bar.position.set(sx * 62, BY + 2, zTop + 9.7);
      bar.rotation.z = sx * -0.1;
      bridgeGroup.add(bar);
    }
    root.add(bridgeGroup);
    parts.bridgeGroup = bridgeGroup;
  }

  // --- Strings ---
  // low E .. high E (string 0 = low E). Low E sits at +X locally so that in
  // the upright base pose (rotation.z = PI) it appears on the viewer's left.
  const nutXs = [21.5, 13.2, 4.8, -4.8, -13.2, -21.5];
  const saddleXs = [29.5, 17.7, 5.9, -5.9, -17.7, -29.5];
  const stringSpecs = [
    { label: 'E', freq: 82.407, r: 0.95, wound: true },
    { label: 'A', freq: 110.0, r: 0.82, wound: true },
    { label: 'D', freq: 146.832, r: 0.68, wound: true },
    { label: 'G', freq: 195.998, r: 0.56, wound: false },
    { label: 'B', freq: 246.94, r: 0.51, wound: false },
    { label: 'E', freq: 329.63, r: 0.46, wound: false },
  ];
  const stringGroup = new THREE.Group();
  const strings = [];
  const stringTails = [];
  const stringHeads = [];
  const matWound = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.34, metalness: 0.95 });
  const matNylon = new THREE.MeshPhysicalMaterial({ color: 0xece4d2, roughness: 0.32, clearcoat: 0.4 });

  for (let i = 0; i < 6; i++) {
    const spec = stringSpecs[i];
    const xNut = nutXs[i], xSad = saddleXs[i];
    const zNut = topZ + 0.6 + 6.2 / 2 + spec.r + 0.55;
    const zSad = saddleTopZ + spec.r + 0.25;
    const start = new THREE.Vector3(xNut, 0, zNut);
    const end = new THREE.Vector3(xSad, DIM.saddleY, zSad);
    const curvePts = [];
    const segs = 24;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const p = start.clone().lerp(end, t);
      p.z -= Math.sin(t * Math.PI) * 0.6;
      curvePts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const tubGeo = new THREE.TubeGeometry(curve, 48, spec.r, 8, false);
    const mat = (spec.wound ? matWound : matNylon).clone();
    const mesh = new THREE.Mesh(tubGeo, mat);
    mesh.name = 'string' + i;
    mesh.castShadow = true;
    const posAttr = mesh.geometry.attributes.position;
    mesh.userData = { spec, idx: i, basePos: new Float32Array(posAttr.array), idx0: i };
    stringGroup.add(mesh);
    strings.push(mesh);

    // Tail: saddle -> tie block
    const tailEnd = new THREE.Vector3(xSad * 0.93, DIM.saddleY + 12.2, zTop + 10.6);
    const tailCurve = new THREE.CatmullRomCurve3([
      end.clone(),
      new THREE.Vector3(xSad, DIM.saddleY + 2.5, zSad - 0.4),
      new THREE.Vector3(xSad * 0.97, DIM.saddleY + 7.5, zTop + 12.2),
      tailEnd,
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, spec.r, 8, false), mat);
    stringGroup.add(tailMesh);
    stringTails.push(tailMesh);
  }

  root.updateMatrixWorld(true);
  // Headstock string runs: nut -> rollers
  {
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1;
      const local = new THREE.Vector3(side * 15, TUNER_YS[i % 3], -8);
      const rollerWorld = local.clone().applyMatrix4(parts.headPlate.matrixWorld);
      const start = new THREE.Vector3(nutXs[i], 0, topZ + 0.6 + 6.2 / 2 + stringSpecs[i].r + 0.55);
      const mat = strings[i].material;
      const midPts = [];
      const N = 16;
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const p = start.clone().lerp(rollerWorld, t);
        p.z += Math.sin(t * Math.PI) * 2.0;
        midPts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(midPts);
      const headMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, stringSpecs[i].r, 8, false), mat);
      stringGroup.add(headMesh);
      stringHeads.push(headMesh);
    }
  }
  // Invisible fat tubes for easier pointer picking of strings
  const stringHits = [];
  {
    const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 });
    for (let i = 0; i < 6; i++) {
      const spec = stringSpecs[i];
      const start = new THREE.Vector3(nutXs[i], 0, topZ + 0.6 + 6.2 / 2 + spec.r + 0.55);
      const end = new THREE.Vector3(saddleXs[i], DIM.saddleY, saddleTopZ + spec.r + 0.25);
      const mid = start.clone().lerp(end, 0.5);
      mid.z -= 0.5;
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 6.5, 6, false), hitMat);
      hit.name = 'stringHit' + i;
      hit.userData.stringIndex = i;
      hit.renderOrder = -1;
      stringGroup.add(hit);
      stringHits.push(hit);
    }
  }
  // Broken-string remnants: slack ends hanging from the nut and lying from the saddle
  const stringDangles = [];
  {
    for (let i = 0; i < 6; i++) {
      const spec = stringSpecs[i];
      const xNut = nutXs[i], xSad = saddleXs[i];
      const zNut = topZ + 0.6 + 6.2 / 2 + spec.r + 0.55;
      const zSad = saddleTopZ + spec.r + 0.25;
      const mat = strings[i].material;
      const sN = Math.sign(xNut) || 1;
      const sS = Math.sign(xSad) || 1;
      const startN = new THREE.Vector3(xNut, 0, zNut);
      const nutCurve = new THREE.CatmullRomCurve3([
        startN.clone(),
        new THREE.Vector3(xNut + sN * 1.5, 42, zNut - 0.5),
        new THREE.Vector3(xNut + sN * 12, 80, zNut - 4),
        new THREE.Vector3(xNut + sN * 25, 116, zNut - 14),
        new THREE.Vector3(xNut + sN * 39, 150, zTop + 4),
        new THREE.Vector3(xNut + sN * 47, 186, zTop + 2.4),
        new THREE.Vector3(xNut + sN * 50, 216, zTop + 2.2),
      ]);
      const nutGeo = new THREE.TubeGeometry(nutCurve, 40, spec.r, 8, false);
      nutGeo.translate(-startN.x, -startN.y, -startN.z);
      const nutDangle = new THREE.Mesh(nutGeo, mat);
      nutDangle.position.copy(startN);
      nutDangle.castShadow = true;
      nutDangle.visible = false;
      stringGroup.add(nutDangle);

      const endS = new THREE.Vector3(xSad, DIM.saddleY, zSad);
      const sadCurve = new THREE.CatmullRomCurve3([
        endS.clone(),
        new THREE.Vector3(xSad + sS * 5, DIM.saddleY - 34, zSad - 1),
        new THREE.Vector3(xSad + sS * 20, DIM.saddleY - 66, zSad - 5),
        new THREE.Vector3(xSad + sS * 38, DIM.saddleY - 94, zTop + 3.4),
        new THREE.Vector3(xSad + sS * 56, DIM.saddleY - 112, zTop + 2.3),
        new THREE.Vector3(xSad + sS * 72, DIM.saddleY - 122, zTop + 2.3),
      ]);
      const sadGeo = new THREE.TubeGeometry(sadCurve, 40, spec.r, 8, false);
      sadGeo.translate(-endS.x, -endS.y, -endS.z);
      const sadDangle = new THREE.Mesh(sadGeo, mat);
      sadDangle.position.copy(endS);
      sadDangle.castShadow = true;
      sadDangle.visible = false;
      stringGroup.add(sadDangle);

      stringDangles.push({ nut: nutDangle, saddle: sadDangle });
    }
  }
  root.add(stringGroup);

  // Center the whole model so the visual middle is around origin
  const centerY = 336;
  root.position.set(0, -centerY, 0);
  // Keep a wrapper to offset coordinates used by hotspots. Hotspots will be added to the same root.
  parts.strings = strings;
  parts.stringHits = stringHits;
  parts.stringDangles = stringDangles;
  parts.stringTails = stringTails;
  parts.stringHeads = stringHeads;
  parts.stringGroup = stringGroup;
  parts.stringSpecs = stringSpecs;
  parts.nutXs = nutXs;
  parts.saddleXs = saddleXs;

  parts.matTop = matTop;
  parts.matRosette = parts.rosette.material;
  parts.matBinding = parts.binding.material;
  parts.matBridge = matBridge;
  parts.fretGroup = parts.frets;

  root.userData = {
    parts, pickables, dims: DIM, centerY, zTop,
    fretboardTopZ: fretboardGeoTopZ,
    saddleTopZ,
  };
  return root;
}

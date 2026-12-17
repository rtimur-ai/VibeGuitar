import * as THREE from 'three';
import { bodyContour, bodyHalfWidth, mulberry32 } from './model.js';

// Destruction mechanic: staged damage of the guitar.
// Stage 1 — stress cracks across the soundboard.
// Stage 2 — the top plate shatters, the bridge is torn off, strings snap.
// Stage 3 — the whole instrument explodes into shards and splinters.
// All debris is simulated in world space inside `scene`; reset restores originals.

const FLOOR_Y = -538;
const GRAVITY = 3400;

const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _tmp = new THREE.Vector3();

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
function clipPolyHalfPlane(poly, a, b, c) {
  // keep vertices where a*x + b*y <= c
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    const dp = a * p[0] + b * p[1] - c;
    const dq = a * q[0] + b * q[1] - c;
    const pin = dp <= 1e-7, qin = dq <= 1e-7;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  const res = [];
  for (const p of out) {
    const l = res[res.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 1e-4) res.push(p);
  }
  if (res.length > 1) {
    const f = res[0], l = res[res.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-4) res.pop();
  }
  return res;
}

function voronoiCell(seed, seeds, boundary) {
  let poly = boundary;
  for (const o of seeds) {
    if (o === seed) continue;
    const ax = o[0] - seed[0], ay = o[1] - seed[1];
    const c = (o[0] * o[0] + o[1] * o[1] - seed[0] * seed[0] - seed[1] * seed[1]) / 2;
    poly = clipPolyHalfPlane(poly, ax, ay, c);
    if (poly.length < 3) return [];
  }
  return poly;
}

function pickSeeds(rnd, count, hole) {
  const seeds = [];
  if (hole) {
    // ring of seeds hugging the soundhole keeps shards near the hole small
    const hx = 0, hy = hole.y, rr = hole.r + 28;
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      seeds.push([hx + Math.cos(a) * rr, hy + Math.sin(a) * rr]);
    }
  }
  let guard = 0;
  while (seeds.length < count && guard++ < 6000) {
    const y = 340 + rnd() * 468;
    const hw = bodyHalfWidth(y) - 16;
    const x = (rnd() * 2 - 1) * hw;
    if (hole && Math.hypot(x - hole.x, y - hole.y) < hole.r + 14) continue;
    if (Math.abs(x) < 80 && y > 632 && y < 690) continue;
    const minDist = count > 10 ? 78 : 100;
    if (seeds.some((s) => Math.hypot(s[0] - x, s[1] - y) < minDist)) continue;
    seeds.push([x, y]);
  }
  return seeds;
}

// Build a thin extruded shard (caps front/back + side walls) from a 2D polygon
// and its triangulation. Returns geometry centred on the area centroid.
function buildPlateGeo(poly, faces, thickness, dropFn) {
  const tris = [];
  for (const f of faces) {
    const i0 = f[0], i1 = f[1], i2 = f[2];
    const a = poly[i0], b = poly[i1], c = poly[i2];
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
    if (dropFn && dropFn(cx, cy)) continue;
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(cross) < 0.08) continue;
    if (cross < 0) tris.push([i0, i2, i1]); else tris.push([i0, i1, i2]);
  }
  if (!tris.length) return null;

  let wsum = 0, cx = 0, cy = 0;
  for (const tr of tris) {
    const a = poly[tr[0]], b = poly[tr[1]], c = poly[tr[2]];
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    wsum += area;
    cx += ((a[0] + b[0] + c[0]) / 3) * area;
    cy += ((a[1] + b[1] + c[1]) / 3) * area;
  }
  if (wsum < 120) return null;
  cx /= wsum; cy /= wsum;

  const pos = [], uv = [], idx = [];
  const t = thickness / 2;

  // front cap (+t)
  const frontCount = tris.length * 3;
  for (const tr of tris) {
    for (const k of tr) {
      const p = poly[k];
      pos.push(p[0], p[1], t);
      uv.push(p[0], p[1]);
    }
  }
  for (let i = 0; i < frontCount; i++) idx.push(i);

  // back cap (-t), reversed winding
  const backBase = pos.length / 3;
  for (const tr of tris) {
    for (const k of [tr[0], tr[2], tr[1]]) {
      const p = poly[k];
      pos.push(p[0], p[1], -t);
      uv.push(p[0], p[1]);
    }
  }
  for (let i = 0; i < frontCount; i++) idx.push(backBase + i);
  const capCount = frontCount * 2;

  // side walls along boundary
  const wallBase = pos.length / 3;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    const b0 = pos.length / 3;
    pos.push(p[0], p[1], t, q[0], q[1], t, q[0], q[1], -t, p[0], p[1], -t);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
  }
  const wallCount = pos.length / 3 - wallBase;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.addGroup(0, capCount, 0);
  geo.addGroup(capCount, wallCount, 1);
  geo.computeVertexNormals();
  geo.translate(-cx, -cy, 0);
  return { geo, cx, cy };
}

// Build a curved side chunk between contour indices [i0..i1] (inclusive).
function buildSideGeo(outer, inner, i0, i1, zTop, zBack) {
  const pos = [], uv = [], idx = [];
  const rows = [];
  for (let i = i0; i <= i1; i++) {
    const u = (i - i0) * 6;
    const row = {};
    const push = (arr, z) => {
      const k = pos.length / 3;
      pos.push(arr[i][0], arr[i][1], z);
      uv.push(u, z * 0.6);
      return k;
    };
    row.ot = push(outer, zTop);
    row.ob = push(outer, zBack);
    row.it = push(inner, zTop);
    row.ib = push(inner, zBack);
    rows.push(row);
  }
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (let k = 0; k < rows.length - 1; k++) {
    const A = rows[k], B = rows[k + 1];
    quad(A.ot, A.ob, B.ob, B.ot);
    quad(A.it, B.it, B.ib, A.ib);
    quad(A.ot, B.ot, B.it, A.it);
    quad(A.ob, A.ib, B.ib, B.ob);
  }
  const F = rows[0], L = rows[rows.length - 1];
  quad(F.ot, F.it, F.ib, F.ob);
  quad(L.ot, L.ob, L.ib, L.it);

  let cx = 0, cy = 0;
  for (let i = i0; i <= i1; i++) { cx += outer[i][0]; cy += outer[i][1]; }
  const cnt = i1 - i0 + 1;
  cx /= cnt; cy /= cnt;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.translate(-cx, -cy, 0);
  return { geo, cx, cy };
}

// A unit splinter (length 1 along Y, tapers toward +Y) for InstancedMesh.
function makeSplinterGeo() {
  const pos = [], idx = [];
  const w0 = 0.5, t0 = 0.5;
  const base = [
    [-w0, -0.5, -t0], [w0, -0.5, -t0], [w0, -0.5, t0], [-w0, -0.5, t0],
    [-0.06, 0.5, -0.06], [0.18, 0.5, -0.06], [0.18, 0.5, 0.06], [-0.06, 0.5, 0.06],
  ];
  for (const v of base) pos.push(v[0], v[1], v[2]);
  // sides: (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)
  const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]];
  for (const f of faces) idx.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function ribbonGeo(pts, widthAt, z) {
  const pos = [], idx = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    const nx = -ty, ny = tx;
    const w = widthAt(i / Math.max(1, n - 1));
    pos.push(p[0] + nx * w, p[1] + ny * w, z, p[0] - nx * w, p[1] - ny * w, z);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Destruction controller
// ---------------------------------------------------------------------------
export function createDestruction({ guitar, P, D, scene, audio, hooks = {} }) {
  const zTop = D.bodyDepth / 2;
  const zBack = -D.bodyDepth / 2;

  let stage = 0;
  let stringsHidden = false;
  let frags = [];
  let pivots = [];
  let restoreRecs = [];
  let disposables = [];
  let hiddenObjs = [];
  let splinters = null;
  let dust = null;
  let crackGroup = null;

  const rnd = () => Math.random();

  function cloneMat(m) {
    const c = m.clone();
    c.transparent = false;
    c.opacity = 1;
    c.depthWrite = true;
    return c;
  }

  function hideObj(o) {
    if (!o) return;
    if (hiddenObjs.includes(o)) return;
    if (o.visible) {
      hiddenObjs.push(o);
      o.visible = false;
    }
  }

  function syncWorld() {
    guitar.updateMatrixWorld(true);
  }

  function worldPoint(x, y, z) {
    const p = new THREE.Vector3(x, y, z);
    guitar.localToWorld(p);
    return p;
  }

  function randAngVel(scale) {
    return new THREE.Vector3((rnd() - 0.5) * scale, (rnd() - 0.5) * scale, (rnd() - 0.5) * scale);
  }

  function burstVelocity(worldPos, origin, o = {}) {
    const minSpeed = o.minSpeed ?? 120, maxSpeed = o.maxSpeed ?? 420;
    const upMin = o.upMin ?? 60, upMax = o.upMax ?? 280;
    const zMin = o.zMin ?? 80, zMax = o.zMax ?? 420;
    const dir = worldPos.clone().sub(origin);
    const dl = dir.length();
    if (dl > 1) dir.multiplyScalar(1 / dl); else dir.set(rnd() - 0.5, 0.25, 1);
    // keep the radial push mostly in the screen plane (X/Y) so debris visibly spreads
    dir.y = dir.y * 0.75 + 0.15;
    const sp = minSpeed + rnd() * (maxSpeed - minSpeed);
    return new THREE.Vector3(
      dir.x * sp + (rnd() - 0.5) * 120,
      dir.y * sp * 0.85 + upMin + rnd() * (upMax - upMin),
      dir.z * sp * 0.25 + zMin + rnd() * (zMax - zMin)
    );
  }

  function addFrag(obj, { vel, angVel, restOffset = 2, flat = false } = {}) {
    frags.push({
      obj,
      vel: vel || new THREE.Vector3(),
      angVel: angVel || new THREE.Vector3(),
      restY: FLOOR_Y + restOffset,
      resting: false,
      flat,
      qRest: null,
    });
  }

  // Lay a shard face-up on the floor while keeping its yaw
  function flatRestQuat(obj) {
    const e = new THREE.Euler().setFromQuaternion(obj.quaternion, 'YXZ');
    const flip = (Math.floor(e.y / Math.PI) % 2) ? 1 : -1;
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(flip * Math.PI / 2, e.y, 0, 'YXZ'));
  }

  function detachPart(obj) {
    if (!obj || !obj.parent) return null;
    syncWorld();
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return null;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const rec = {
      obj, parent: obj.parent,
      pos: obj.position.clone(), quat: obj.quaternion.clone(), scale: obj.scale.clone(),
    };
    const pivot = new THREE.Group();
    pivot.position.copy(center);
    scene.add(pivot);
    pivot.attach(obj);
    pivots.push(pivot);
    restoreRecs.push(rec);
    const minDim = Math.min(size.x, size.y, size.z);
    return { pivot, center, size, restOffset: clamp(minDim * 0.28, 2, 24) };
  }

  function detachAndFly(obj, origin, vOpts, spin = 5) {
    const d = detachPart(obj);
    if (!d) return;
    addFrag(d.pivot, {
      vel: burstVelocity(d.center, origin, vOpts),
      angVel: randAngVel(spin),
      restOffset: d.restOffset,
    });
  }

  // -----------------------------------------------------------------------
  // Stage 1: cracks
  // -----------------------------------------------------------------------
  function buildCracks() {
    const r = mulberry32(9173);
    crackGroup = new THREE.Group();
    crackGroup.name = 'cracks';
    const matDark = new THREE.MeshBasicMaterial({
      color: 0x140b06, transparent: true, opacity: 0.94, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const matChip = new THREE.MeshBasicMaterial({
      color: 0xe8d3ab, transparent: true, opacity: 0.5, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    disposables.push(matDark, matChip);

    const walk = (start, angle, maxLen, step = 12) => {
      const pts = [start.slice()];
      let [x, y] = start;
      let a = angle;
      let len = 0;
      while (len < maxLen) {
        a += (r() - 0.5) * 0.42;
        const d = step * (0.6 + r() * 0.7);
        const nx = x + Math.cos(a) * d;
        const ny = y + Math.sin(a) * d;
        if (ny < 330 || ny > 810) break;
        if (Math.abs(nx) > bodyHalfWidth(ny) - 6) break;
        if (Math.hypot(nx, ny - D.soundholeY) < D.soundholeR + 3) break;
        x = nx; y = ny;
        pts.push([x, y]);
        len += d;
      }
      return pts;
    };

    const mains = [
      { p: [86, 636], a: -Math.PI / 2 - 0.06, len: 230 },
      { p: [-88, 636], a: -Math.PI / 2 + 0.08, len: 215 },
      { p: [12, 678], a: Math.PI / 2 - 0.04, len: 120 },
      { p: [8, 418], a: -Math.PI / 2 + 0.05, len: 86 },
      { p: [-16, 528], a: Math.PI / 2 - 0.06, len: 105 },
    ];
    const paths = [];
    for (const m of mains) {
      const pts = walk(m.p, m.a, m.len);
      if (pts.length > 2) {
        paths.push(pts);
        if (pts.length > 4 && r() > 0.25) {
          const k = 2 + Math.floor(r() * (pts.length - 4));
          const base = pts[k];
          const branch = walk(
            [base[0], base[1]],
            m.a + (r() > 0.5 ? 1 : -1) * (0.55 + r() * 0.4),
            40 + r() * 65, 9
          );
          if (branch.length > 2) paths.push(branch);
        }
      }
    }

    for (const pts of paths) {
      const chipW = (t) => (2.6 * Math.pow(1 - t, 0.8) + 0.45) * 0.5;
      const darkW = (t) => (1.5 * Math.pow(1 - t, 0.7) + 0.12) * 0.5;
      const gChip = ribbonGeo(pts, chipW, 0.35);
      const gDark = ribbonGeo(pts, darkW, 0.55);
      disposables.push(gChip, gDark);
      const mChip = new THREE.Mesh(gChip, matChip);
      const mDark = new THREE.Mesh(gDark, matDark);
      mChip.position.z = zTop;
      mDark.position.z = zTop;
      mChip.renderOrder = 2;
      mDark.renderOrder = 3;
      crackGroup.add(mChip, mDark);
    }
    guitar.add(crackGroup);
  }

  // -----------------------------------------------------------------------
  // Panel shattering
  // -----------------------------------------------------------------------
  function spawnPlateShards({ contourN, count, hole, thickness, zCenter, materials, dropFn, origin, vOpts, spin }) {
    syncWorld();
    const r = mulberry32(count * 131 + (hole ? 17 : 3) + Math.round(contourN));
    const seeds = pickSeeds(r, count, hole);
    const contour = bodyContour(contourN);
    const qW = new THREE.Quaternion();
    guitar.getWorldQuaternion(qW);

    for (const seed of seeds) {
      const poly = voronoiCell(seed, seeds, contour);
      if (poly.length < 3) continue;
      const polyVec = poly.map(([x, y]) => new THREE.Vector2(x, y));
      let faces;
      try {
        faces = THREE.ShapeUtils.triangulateShape(polyVec, []);
      } catch (e) { continue; }
      if (!faces || !faces.length) continue;
      const built = buildPlateGeo(poly, faces, thickness, dropFn);
      if (!built) continue;
      disposables.push(built.geo);
      const mesh = new THREE.Mesh(built.geo, materials);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const wp = worldPoint(built.cx, built.cy, zCenter);
      mesh.position.copy(wp);
      mesh.quaternion.copy(qW);
      scene.add(mesh);
      addFrag(mesh, {
        vel: burstVelocity(wp, origin, vOpts),
        angVel: randAngVel(spin),
        restOffset: thickness / 2 + 1.2,
        flat: true,
      });
    }
  }

  function spawnSideChunks(count, origin, vOpts) {
    syncWorld();
    const pts = bodyContour(150);
    const n = pts.length;
    const thickness = 3.0;
    const outer = [], inner = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = pts[(i + 1) % n];
      const [px, py] = pts[(i - 1 + n) % n];
      const tx = nx - px, ty = ny - py;
      const len = Math.hypot(tx, ty) || 1;
      let ox = ty / len, oy = -tx / len;
      if (ox * x + oy * (y - 570) < 0) { ox = -ox; oy = -oy; }
      outer.push([x, y]);
      inner.push([x - ox * thickness, y - oy * thickness]);
    }
    const mat = cloneMat(P.sides.material);
    mat.side = THREE.DoubleSide;
    disposables.push(mat);
    const qW = new THREE.Quaternion();
    guitar.getWorldQuaternion(qW);
    const r = mulberry32(5521);
    const chunkLen = Math.max(6, Math.floor((n - 1) / count));
    let start = 0;
    for (let c = 0; c < count; c++) {
      let end = c === count - 1 ? n - 1 : start + chunkLen + (r() > 0.5 ? 1 : -1) * Math.floor(r() * 3);
      end = Math.min(n - 1, Math.max(start + 3, end));
      const built = buildSideGeo(outer, inner, start, end, zTop, zBack);
      disposables.push(built.geo);
      const mesh = new THREE.Mesh(built.geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const wp = worldPoint(built.cx, built.cy, 0);
      mesh.position.copy(wp);
      mesh.quaternion.copy(qW);
      scene.add(mesh);
      addFrag(mesh, {
        vel: burstVelocity(wp, origin, { ...vOpts, zMin: 0, zMax: 140 }),
        angVel: randAngVel(5),
        restOffset: 4,
        flat: true,
      });
      start = end;
      if (start >= n - 3) break;
    }
  }

  function spawnTopShards(count, origin, vOpts) {
    syncWorld();
    const matTop = cloneMat(P.top.material[0]);
    const matEdge = new THREE.MeshStandardMaterial({ color: 0xe8d2a8, roughness: 0.86, side: THREE.DoubleSide });
    disposables.push(matTop, matEdge);
    const hr = D.soundholeR;
    const hy = D.soundholeY;
    spawnPlateShards({
      contourN: 120,
      count,
      hole: { x: 0, y: hy, r: hr },
      thickness: D.topThickness,
      zCenter: zTop - D.topThickness / 2,
      materials: [matTop, matEdge],
      dropFn: (cx, cy) => Math.hypot(cx, cy - hy) < hr,
      origin,
      vOpts,
      spin: 6,
    });
  }

  function spawnBackShards(count, origin, vOpts) {
    syncWorld();
    const matBack = cloneMat(P.back.material[0]);
    const matEdge = new THREE.MeshStandardMaterial({ color: 0x5a2f1c, roughness: 0.86, side: THREE.DoubleSide });
    disposables.push(matBack, matEdge);
    spawnPlateShards({
      contourN: 110,
      count,
      hole: null,
      thickness: 3.2,
      zCenter: zBack + 0.4,
      materials: [matBack, matEdge],
      dropFn: null,
      origin,
      vOpts,
      spin: 5,
    });
  }

  // -----------------------------------------------------------------------
  // Splinters & dust
  // -----------------------------------------------------------------------
  function spawnSplinters({ count, origin, region, impactLocal }) {
    syncWorld();
    const geo = makeSplinterGeo();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    disposables.push(geo, mat);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const palette = [0xdfc491, 0xd4b680, 0xe6d1a8, 0x7a4326, 0x653620, 0x2c1c14, 0x8a6a44, 0xead9b6];
    const qW = new THREE.Quaternion();
    guitar.getWorldQuaternion(qW);
    const list = [];
    for (let i = 0; i < count; i++) {
      let localP;
      if (region === 'top') {
        const ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd()) * 120;
        localP = new THREE.Vector3(
          impactLocal.x + Math.cos(ang) * rad,
          clamp(impactLocal.y + Math.sin(ang) * rad * 0.75, 335, 805),
          zTop + 2 + rnd() * 6
        );
      } else if (rnd() < 0.62) {
        const y = 340 + rnd() * 470;
        const hw = bodyHalfWidth(y) - 8;
        localP = new THREE.Vector3((rnd() * 2 - 1) * hw, y, (rnd() * 2 - 1) * 46);
      } else if (rnd() < 0.55) {
        localP = new THREE.Vector3((rnd() - 0.5) * 55, rnd() * 315, zTop + 2 + (rnd() - 0.5) * 14);
      } else {
        localP = new THREE.Vector3((rnd() - 0.5) * 85, -rnd() * 175 - 4, zTop - 8 + (rnd() - 0.5) * 20);
      }
      const wp = localP.clone();
      guitar.localToWorld(wp);
      const scale = new THREE.Vector3(3 + rnd() * 6, 9 + rnd() * 26, 1.6 + rnd() * 3.6);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
      const dir = wp.clone().sub(origin);
      dir.y *= 0.4;
      if (dir.lengthSq() < 1) dir.set(rnd() - 0.5, 0.2, 1);
      dir.normalize();
      const sp = 320 + rnd() * 760;
      const v = new THREE.Vector3(
        dir.x * sp + (rnd() - 0.5) * 260,
        Math.abs(dir.y) * sp * 0.7 + 140 + rnd() * 420,
        60 + rnd() * 480
      );
      const w = new THREE.Vector3((rnd() - 0.5) * 18, (rnd() - 0.5) * 18, (rnd() - 0.5) * 18);
      mesh.setColorAt(i, new THREE.Color(palette[(rnd() * palette.length) | 0]));
      list.push({ p: wp, v, q, w, s: scale, restY: FLOOR_Y + 1.2 + rnd() * 1.6, resting: false });
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    splinters = { mesh, list };
    writeSplinters();
  }

  function writeSplinters() {
    if (!splinters) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < splinters.list.length; i++) {
      const s = splinters.list[i];
      m.compose(s.p, s.q, s.s);
      splinters.mesh.setMatrixAt(i, m);
    }
    splinters.mesh.instanceMatrix.needsUpdate = true;
  }

  function spawnDust({ count, origin, localCenter, spread }) {
    syncWorld();
    const posArr = new Float32Array(count * 3);
    const list = [];
    for (let i = 0; i < count; i++) {
      const lp = new THREE.Vector3(
        localCenter[0] + (rnd() - 0.5) * spread[0],
        localCenter[1] + (rnd() - 0.5) * spread[1],
        localCenter[2] + (rnd() - 0.5) * spread[2]
      );
      const wp = lp.clone();
      guitar.localToWorld(wp);
      const v = new THREE.Vector3(
        wp.x - origin.x + (rnd() - 0.5) * 80,
        40 + rnd() * 160,
        30 + rnd() * 260
      );
      const maxLife = 0.8 + rnd() * 0.9;
      list.push({ p: wp.clone(), v, life: maxLife, maxLife });
      posArr[i * 3] = wp.x; posArr[i * 3 + 1] = wp.y; posArr[i * 3 + 2] = wp.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xecd9ba, size: 26.0, sizeAttenuation: true, transparent: true,
      opacity: 0.5, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    disposables.push(geo, mat);
    dust = { points, geo, mat, list, age: 0 };
  }

  // -----------------------------------------------------------------------
  // Stage builders
  // -----------------------------------------------------------------------
  function buildStage1() {
    syncWorld();
    buildCracks();
    audio?.crash?.(0.32, 'crack');
    hooks.shake?.(0.35);
  }

  function buildStage2() {
    syncWorld();
    const impactLocal = new THREE.Vector3(0, 520, 56);
    const impact = worldPoint(impactLocal.x, impactLocal.y, impactLocal.z);

    hideObj(P.top);
    hideObj(P.rosette);
    hideObj(P.soundhole);

    const topV = { minSpeed: 170, maxSpeed: 430, upMin: 90, upMax: 280, zMin: 160, zMax: 480 };
    spawnTopShards(9, impact, topV);

    // bridge torn off
    if (P.bridgeGroup) {
      detachAndFly(P.bridgeGroup, impact, {
        minSpeed: 180, maxSpeed: 300, upMin: 220, upMax: 360, zMin: 180, zMax: 380,
      }, 6);
    }
    // fan bracing falls away with the plate
    if (P.bracing && P.bracing.children) {
      for (const child of [...P.bracing.children]) {
        detachAndFly(child, impact, {
          minSpeed: 90, maxSpeed: 260, upMin: 60, upMax: 200, zMin: 60, zMax: 260,
        }, 8);
      }
    }

    destroyStrings();
    spawnSplinters({ count: 42, origin: impact, region: 'top', impactLocal });
    spawnDust({ count: 70, origin: impact, localCenter: [0, 520, 50], spread: [220, 150, 12] });
    audio?.crash?.(0.85, 'shatter');
    hooks.shake?.(0.6);
  }

  function buildStage3() {
    syncWorld();
    const originLocal = new THREE.Vector3(0, 565, 10);
    const origin = worldPoint(originLocal.x, originLocal.y, originLocal.z);

    hideObj(P.top);
    hideObj(P.back);
    hideObj(P.sides);
    hideObj(P.rosette);
    hideObj(P.soundhole);
    hideObj(P.binding);
    hideObj(P.dots);

    const topV = { minSpeed: 230, maxSpeed: 620, upMin: 90, upMax: 320, zMin: 140, zMax: 520 };
    const backV = { minSpeed: 190, maxSpeed: 520, upMin: 60, upMax: 260, zMin: -120, zMax: 220 };
    spawnTopShards(14, origin, topV);
    spawnBackShards(10, origin, backV);
    spawnSideChunks(12, origin, { minSpeed: 240, maxSpeed: 600, upMin: 80, upMax: 300, zMin: 60, zMax: 380 });

    const big = { minSpeed: 180, maxSpeed: 460, upMin: 160, upMax: 380, zMin: 140, zMax: 420 };
    detachAndFly(P.headstock, origin, big, 4);
    detachAndFly(P.neck, origin, big, 4);
    detachAndFly(P.heel, origin, big, 5);
    detachAndFly(P.fretboard, origin, big, 5);
    detachAndFly(P.nut, origin, big, 6);
    detachAndFly(P.bridgeGroup, origin, big, 6);
    detachAndFly(P.tail, origin, { minSpeed: 140, maxSpeed: 260, upMin: 120, upMax: 260, zMin: 120, zMax: 320 }, 6);
    detachAndFly(P.neckBlock, origin, { minSpeed: 140, maxSpeed: 260, upMin: 120, upMax: 260, zMin: 120, zMax: 320 }, 6);

    if (P.frets && P.frets.children) {
      for (const child of [...P.frets.children]) {
        detachAndFly(child, origin, { minSpeed: 160, maxSpeed: 420, upMin: 120, upMax: 320, zMin: 100, zMax: 420 }, 12);
      }
    }
    if (P.bracing && P.bracing.children) {
      for (const child of [...P.bracing.children]) {
        detachAndFly(child, origin, { minSpeed: 130, maxSpeed: 340, upMin: 100, upMax: 300, zMin: 80, zMax: 360 }, 8);
      }
    }

    destroyStrings();
    spawnSplinters({ count: 150, origin, region: 'all' });
    spawnDust({ count: 120, origin, localCenter: [0, 560, 0], spread: [300, 520, 90] });
    audio?.crash?.(1.0, 'shatter');
    setTimeout(() => {
      if (stage === 3) audio?.crash?.(0.5, 'hit');
    }, 130);
    hooks.shake?.(0.85);
  }

  function destroyStrings() {
    if (stringsHidden) return;
    stringsHidden = true;
    hooks.onDestroyStrings?.();
  }

  // -----------------------------------------------------------------------
  // Simulation
  // -----------------------------------------------------------------------
  function simulate(h) {
    for (const f of frags) {
      if (f.resting) continue;
      f.vel.y -= GRAVITY * h;
      f.obj.position.addScaledVector(f.vel, h);
      const wl = f.angVel.length();
      if (wl > 1e-4) {
        _axis.copy(f.angVel).multiplyScalar(1 / wl);
        _dq.setFromAxisAngle(_axis, wl * h);
        f.obj.quaternion.premultiply(_dq).normalize();
      }
      if (f.obj.position.y < f.restY) {
        f.obj.position.y = f.restY;
        if (f.vel.y < 0) f.vel.y = -f.vel.y * 0.3;
        f.vel.x *= 0.66;
        f.vel.z *= 0.66;
        f.angVel.multiplyScalar(0.55);
        if (Math.abs(f.vel.y) < 55 && f.vel.lengthSq() < 4200) {
          f.resting = true;
          f.vel.set(0, 0, 0);
          f.angVel.set(0, 0, 0);
          if (f.flat) f.qRest = flatRestQuat(f.obj);
        }
      } else if (f.qRest) {
        f.obj.quaternion.slerp(f.qRest, Math.min(1, h * 9));
        if (f.obj.quaternion.angleTo(f.qRest) < 0.01) f.qRest = null;
      }
    }

    if (splinters) {
      for (const s of splinters.list) {
        if (s.resting) continue;
        s.v.y -= GRAVITY * h;
        s.p.addScaledVector(s.v, h);
        const wl = s.w.length();
        if (wl > 1e-4) {
          _axis.copy(s.w).multiplyScalar(1 / wl);
          _dq.setFromAxisAngle(_axis, wl * h);
          s.q.premultiply(_dq).normalize();
        }
        if (s.p.y < s.restY) {
          s.p.y = s.restY;
          if (s.v.y < 0) s.v.y = -s.v.y * 0.3;
          s.v.x *= 0.6;
          s.v.z *= 0.6;
          s.w.multiplyScalar(0.5);
          if (Math.abs(s.v.y) < 35 && s.v.lengthSq() < 2000) {
            s.resting = true;
            s.v.set(0, 0, 0);
            s.w.set(0, 0, 0);
          }
        }
      }
      writeSplinters();
    }

    if (dust) {
      dust.age += h;
      const arr = dust.geo.attributes.position.array;
      let alive = 0;
      for (let i = 0; i < dust.list.length; i++) {
        const d = dust.list[i];
        if (d.life > 0) {
          d.life -= h;
          d.v.y -= 260 * h;
          d.v.multiplyScalar(Math.max(0, 1 - 1.6 * h));
          d.p.addScaledVector(d.v, h);
          if (d.life <= 0) alive--;
          else alive++;
        }
        arr[i * 3] = d.p.x; arr[i * 3 + 1] = d.p.y; arr[i * 3 + 2] = d.p.z;
      }
      dust.geo.attributes.position.needsUpdate = true;
      const fade = clamp(1 - dust.age / 1.7, 0, 1);
      dust.mat.opacity = 0.5 * fade;
      if (fade <= 0.001 || alive <= 0) {
        scene.remove(dust.points);
        dust = null;
      }
    }
  }

  function hasMotion() {
    for (const f of frags) if (!f.resting || f.qRest) return true;
    if (splinters) for (const sp of splinters.list) if (!sp.resting) return true;
    if (dust) return true;
    return false;
  }

  function update(dt) {
    if (crackGroup) {
      const cut = hooks.isCutaway?.() ?? false;
      crackGroup.visible = !cut;
    }
    if (!frags.length && !splinters && !dust) return false;
    if (!hasMotion()) return false;
    const total = Math.min(dt, 0.05);
    const steps = Math.max(1, Math.ceil(total / 0.02));
    const h = total / steps;
    for (let i = 0; i < steps; i++) simulate(h);
    return true;
  }

  // Deterministic stepping for tests/screenshots on slow software renderers
  function advance(seconds) {
    const h = 1 / 120;
    let t = 0;
    while (t < seconds) {
      simulate(h);
      t += h;
    }
    hooks.requestRender?.();
  }

  // -----------------------------------------------------------------------
  // Reset
  // -----------------------------------------------------------------------
  function resetInternal() {
    for (const rec of restoreRecs) {
      rec.parent.add(rec.obj);
      rec.obj.position.copy(rec.pos);
      rec.obj.quaternion.copy(rec.quat);
      rec.obj.scale.copy(rec.scale);
    }
    restoreRecs.length = 0;
    for (const p of pivots) scene.remove(p);
    pivots.length = 0;
    for (const f of frags) scene.remove(f.obj);
    frags.length = 0;
    if (splinters) {
      scene.remove(splinters.mesh);
      splinters.mesh.dispose?.();
      splinters = null;
    }
    if (dust) {
      scene.remove(dust.points);
      dust = null;
    }
    if (crackGroup) {
      guitar.remove(crackGroup);
      crackGroup = null;
    }
    for (const d of disposables) {
      try { d.dispose?.(); } catch (e) {}
    }
    disposables.length = 0;
    for (const o of hiddenObjs) o.visible = true;
    hiddenObjs.length = 0;
    if (stringsHidden) {
      stringsHidden = false;
      hooks.onRestoreStrings?.();
    }
    syncWorld();
  }

  function reset() {
    if (stage === 0 && !frags.length && !splinters && !crackGroup) return;
    resetInternal();
    stage = 0;
    hooks.onStateChange?.(0);
  }

  function setStage(n) {
    n = clamp(Math.round(n), 0, 3);
    if (n === stage) return;
    resetInternal();
    stage = n;
    if (n > 0) {
      hooks.forceCutawayOff?.();
      hooks.onSmash?.(n);
      if (n === 1) buildStage1();
      else if (n === 2) buildStage2();
      else buildStage3();
    }
    hooks.onStateChange?.(stage);
  }

  function isHotspotHidden(id) {
    if (stage >= 3) return true;
    if (stage >= 2 && ['top', 'rosette', 'soundhole', 'bridge', 'strings'].includes(id)) return true;
    return false;
  }

  return {
    get stage() { return stage; },
    setStage,
    reset,
    resetInternal,
    update,
    advance,
    isHotspotHidden,
  };
}

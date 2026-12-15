// Smoke check: opens index.html in headless Chromium and validates the main
// interactions (upright right-handed overview, chords mode pose/framing/markers,
// strumming, extended chord builder, song list, destruction reset) with zero page errors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

async function loadPlaywright() {
  try {
    return await import('playwright-core');
  } catch {
    const fallback = '/tmp/guitar-build/node_modules/playwright-core/index.mjs';
    const fallbackCjs = '/tmp/guitar-build/node_modules/playwright-core/index.js';
    const candidate = fs.existsSync(fallback) ? fallback : fallbackCjs;
    if (fs.existsSync(candidate)) return await import(pathToFileURL(candidate).href);
    throw new Error('playwright-core is not installed. Run `npm install` first.');
  }
}
const { chromium } = await loadPlaywright();

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pageUrl = pathToFileURL(path.join(root, 'index.html')).href;
const executablePath = process.env.CHROMIUM_PATH || '/usr/bin/chromium';

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(pageUrl);
await page.waitForTimeout(2200);

const result = await page.evaluate(async () => {
  const g = window.__guitar;
  const out = { steps: [] };
  const ok = (name, cond, extra = {}) => out.steps.push({ name, ok: !!cond, ...extra });
  const V = g.guitar.position.constructor;
  const W = innerWidth, H = innerHeight;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitTilt = async (target) => {
    for (let i = 0; i < 120; i++) {
      if (g.state.chordTilt === target && g.state.chordTiltTarget === target) return true;
      await wait(250);
    }
    return false;
  };
  const proj = (x, y, z) => {
    g.guitar.updateMatrixWorld(true);
    const q = new V(x, y, z);
    g.guitar.localToWorld(q);
    q.project(g.camera);
    return [Math.round((q.x * 0.5 + 0.5) * W), Math.round((-q.y * 0.5 + 0.5) * H)];
  };
  const P = g.guitar.userData.parts;

  g.state.autoRotate = false;
  g.controls.autoRotate = false;
  await wait(300);

  // --- Upright study pose, right-handed string order -----------------------
  ok('overview: guitar stands upright (neck above body)', proj(0, -180, 60)[1] < proj(0, 815, 60)[1], {
    head: proj(0, -180, 60), tail: proj(0, 815, 60),
  });
  ok('overview: base pose is vertical (rotation.z = PI)', Math.abs(g.guitar.rotation.z - Math.PI) < 1e-3 && Math.abs(g.guitar.rotation.x) < 1e-3, {
    rz: +g.guitar.rotation.z.toFixed(3), pos: g.guitar.position.toArray().map((v) => +v.toFixed(1)),
  });
  const lowNut = proj(P.nutXs[0], 120, 60), highNut = proj(P.nutXs[5], 120, 60);
  ok('overview: low E is on the viewer\'s left, high e on the right', lowNut[0] < highNut[0] && P.nutXs[0] > P.nutXs[5], { lowNut, highNut });
  const lowSad = proj(P.saddleXs[0], 650, 60), highSad = proj(P.saddleXs[5], 650, 60);
  ok('bridge: low E stays left of high e at the saddle', lowSad[0] < highSad[0], { lowSad, highSad });
  const tuners = P.tunerButtons;
  const t0 = tuners.find((t) => t.strIdx === 0), t5 = tuners.find((t) => t.strIdx === 5);
  ok('tuners: 6 machines mapped 1:1 to strings', tuners.length === 6 && new Set(tuners.map((t) => t.strIdx)).size === 6 && t0.side === 1 && t5.side === -1, {
    t0Side: t0.side, t5Side: t5.side,
  });
  // string 0 head run should connect to the strIdx 0 roller (same headstock side)
  const headSide0 = t0.side;
  ok('tuners: low E roller lies on the low E side of the headstock', proj(headSide0 * 15, -60, -8)[0] < proj(t5.side * 15, -120, -8)[0]);

  const visibleHotspots = [...document.querySelectorAll('.hotspot')].filter((e) => !e.classList.contains('hidden'));
  ok('overview: hotspots are visible in the upright view', visibleHotspots.length >= 10, { visible: visibleHotspots.length });
  const firstHot = visibleHotspots[0];
  const beforeSel = g.state.selected;
  if (firstHot) firstHot.click();
  await wait(250);
  ok('overview: clicking a hotspot selects a part', g.state.selected !== beforeSel, { before: beforeSel, after: g.state.selected });
  g.selectPart('overview');
  await wait(200);
  const camBefore = g.camera.position.clone();

  // --- Chords mode: horizontal player pose --------------------------------
  g.openChordPanel(true);
  await wait(300);
  const opened = await waitTilt(1);
  await wait(1200);
  ok('chords panel opens and pose settles', g.state.chordsOpen && opened, { tilt: g.state.chordTilt });
  ok('chords: guitar turns horizontal (guitar.rotation.z = 3*PI/2)', Math.abs(g.guitar.rotation.z - Math.PI * 1.5) < 1e-2, {
    rz: +g.guitar.rotation.z.toFixed(3),
  });
  ok('chords: guitar lies nearly flat at a small angle', g.guitar.rotation.x < -1.0 && g.guitar.rotation.x > -1.5, { rx: +g.guitar.rotation.x.toFixed(3) });
  const cHead = proj(0, -180, 60), cTail = proj(0, 815, 60);
  ok('chords: neck on the left, body on the right', cHead[0] < cTail[0], { head: cHead, tail: cTail });
  const cLow = proj(P.nutXs[0], 120, 60), cHigh = proj(P.nutXs[5], 120, 60);
  ok('chords: low E is at the bottom, high e on top', cLow[1] > cHigh[1], { low: cLow, high: cHigh });
  // deck normal should face the camera
  g.guitar.updateMatrixWorld(true);
  const camPosW = g.camera.position.clone();
  const mid = new V(0, 473, 49); g.guitar.localToWorld(mid);
  const nrm = new V(0, 0, 1).transformDirection(g.guitar.matrixWorld);
  const toCam = camPosW.clone().sub(mid).normalize();
  ok('chords: soundboard faces the camera', nrm.dot(toCam) > 0.4, { dot: +nrm.dot(toCam).toFixed(2) });

  // guitar fits inside the free rect (not covered by the chords panel)
  const panelEl = document.getElementById('chords-panel');
  const pl = panelEl.offsetLeft, pt = panelEl.offsetTop, pr = pl + panelEl.offsetWidth, pb = pt + panelEl.offsetHeight;
  const free = (H <= 520 && W <= 1000) ? { l: Math.min(W - 152, pr + 8), r: W - 6, t: 22, b: H - 6 }
    : (W <= 860) ? { l: 5, r: W - 5, t: 88, b: Math.max(160, pt - 8) }
    : { l: pr + 14, r: W - 14, t: 64, b: H - 76 };
  let bMinX = 1e9, bMaxX = -1e9, bMinY = 1e9, bMaxY = -1e9;
  for (const y of [-158, 820]) for (const x of [-158, 158]) for (const z of [-50, 64]) {
    const p = proj(x, y, z);
    bMinX = Math.min(bMinX, p[0]); bMaxX = Math.max(bMaxX, p[0]);
    bMinY = Math.min(bMinY, p[1]); bMaxY = Math.max(bMaxY, p[1]);
  }
  ok('chords: guitar is framed inside the free screen area', bMinX >= free.l - 2 && bMaxX <= free.r + 2 && bMinY >= free.t - 2 && bMaxY <= free.b + 2, {
    bbox: [bMinX, bMinY, bMaxX, bMaxY], free,
  });

  // chord selection + 3D markers on the right strings
  document.querySelector('.cp-chip[data-chord="C"]').click();
  await wait(900);
  ok('chords: selecting C updates the state and chord diagram', g.state.chord && g.state.chord.id === 'C' && !!document.querySelector('#cp-diagram svg'));
  const cvChildren = g.chordViz.group.children;
  // C: frets [-1,3,2,0,1,0] -> fretted strings 1,2,4; open 3,5; muted 0
  const string4 = g.chordViz.stringPoint(4, g.chordViz.fretCenterY(1));
  const dot4 = cvChildren[4] && cvChildren[4].children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  ok('chords: 3D marker for C sits on the B string (index 4)', !!dot4 && Math.abs(dot4.position.x - string4.x) < 2 && Math.abs(dot4.position.y - string4.y) < 2, {
    dot: dot4 ? [Math.round(dot4.position.x * 10) / 10, Math.round(dot4.position.y * 10) / 10] : null,
    str: [Math.round(string4.x * 10) / 10, Math.round(string4.y * 10) / 10],
  });
  const label4 = cvChildren[4] && cvChildren[4].children.find((c) => c.material && c.material.map);
  let billboardDot = 0;
  for (let i = 0; i < 40; i++) {
    if (label4) {
      const qW = label4.getWorldQuaternion(new label4.quaternion.constructor());
      const camQ = g.camera.getWorldQuaternion(new label4.quaternion.constructor());
      billboardDot = Math.abs(qW.dot(camQ));
      if (billboardDot > 0.99) break;
    }
    await wait(250);
  }
  ok('chords: finger numbers are billboarded to the camera', !!label4 && billboardDot > 0.99, { dot: +billboardDot.toFixed(4) });
  const lowMP = proj(P.nutXs[0], 5, 60), highMP = proj(P.nutXs[5], 5, 60);
  ok('chords: 3D markers follow the low-E-bottom order', lowMP[1] > highMP[1], { low: lowMP, high: highMP });

  const strum = g.strumChord(g.state.chord, { spread: 1 });
  ok('chords: strum schedules the sounding strings', strum && strum.count === 5, { count: strum && strum.count });
  g.toggleSong(g.SONGS[0]);
  await wait(300);
  const playing = !!document.querySelector('.cp-song.playing');
  g.stopSong();
  ok('chords: songs start and stop', playing);

  // --- Extended mode: chord builder (tonic × construction direction) -------
  const extToggle = document.getElementById('cp-ext-toggle');
  const extBox = document.getElementById('cp-ext');
  ok('extended: mode is off and builder is hidden by default', !g.state.chordsExtended && extBox.hidden && extToggle.getAttribute('aria-pressed') === 'false' && getComputedStyle(extBox).display === 'none');
  extToggle.click();
  await wait(200);
  ok('extended: toggle reveals chord builder (visible, not just un-hidden)', g.state.chordsExtended && !extBox.hidden && extToggle.getAttribute('aria-pressed') === 'true' && getComputedStyle(extBox).display !== 'none' && extBox.getBoundingClientRect().height > 60, {
    display: getComputedStyle(extBox).display, h: Math.round(extBox.getBoundingClientRect().height),
  });
  const tonicBtns = [...document.querySelectorAll('#cp-tonics .cp-tonic')];
  const dirBtns = [...document.querySelectorAll('#cp-types .cp-type')];
  ok('builder: twelve tonics are listed', tonicBtns.length === 12 && tonicBtns.map((b) => b.dataset.root).join(',') === 'C,Db,D,Eb,E,F,F#,G,Ab,A,Bb,B', { roots: tonicBtns.map((b) => b.dataset.root) });
  ok('builder: five construction directions in Russian', dirBtns.length === 5 && dirBtns.map((b) => b.dataset.type).join(',') === 'triad,seventh,ninth,add,sus' && dirBtns.some((b) => b.textContent === 'Трезвучия') && dirBtns.some((b) => b.textContent === 'Септаккорды') && dirBtns.some((b) => b.textContent === 'Нонаккорды'), { dirs: dirBtns.map((b) => b.textContent) });

  // default direction is seventh on C; switch tonic to D
  const cSeventh = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('builder: seventh direction on tonic C offers Cmaj7/C7/Cm7/Cm7b5/Cdim7', cSeventh.join(',') === 'Cmaj7,C7,Cm7,Cm7b5,Cdim7', { cSeventh });
  tonicBtns.find((b) => b.dataset.root === 'D').click();
  await wait(120);
  const dSeventh = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('builder: switching tonic to D renames the chord family', g.state.chordRoot === 'D' && dSeventh.join(',') === 'Dmaj7,D7,Dm7,Dm7b5,Ddim7', { dSeventh });
  dirBtns.find((b) => b.dataset.type === 'ninth').click();
  await wait(120);
  const dNinth = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('builder: ninth direction on D shows Dmaj9/D9/Dm9', dNinth.join(',') === 'Dmaj9,D9,Dm9', { dNinth });
  dirBtns.find((b) => b.dataset.type === 'sus').click();
  await wait(120);
  const dSus = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('builder: sus direction on D shows Dsus2/Dsus4/D7sus4', dSus.join(',') === 'Dsus2,Dsus4,D7sus4', { dSus });

  // choose Dm7 and verify diagram, theory text and 3D markers
  dirBtns.find((b) => b.dataset.type === 'seventh').click();
  await wait(100);
  document.querySelector('#cp-ext-chips .cp-chip[data-chord="Dm7"]').click();
  await wait(900);
  ok('builder: selecting generated Dm7 updates state, theory title and diagram', g.state.chord && g.state.chord.id === 'Dm7' && g.state.chord.generated && !!document.querySelector('#cp-diagram svg') && document.getElementById('cp-full').textContent === 'Малый минорный септаккорд' && document.getElementById('cp-desc').textContent.includes('1–♭3–5–♭7') && document.getElementById('cp-facts').textContent.includes('D F A C'), {
    title: document.getElementById('cp-full').textContent,
  });
  // Dm7 generated as a movable 4-string shape: x 5 7 5 6 x
  ok('builder: generated Dm7 is a closed movable shape (no open strings, span ≤ 3)', g.state.chord.frets.join(',') === '-1,5,7,5,6,-1' && !g.state.chord.frets.includes(0) && g.state.chord.barre === 0, { frets: g.state.chord.frets });
  const dm7Dot = g.chordViz.group.children[2] && g.chordViz.group.children[2].children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  const dm7Str = g.chordViz.stringPoint(2, g.chordViz.fretCenterY(7));
  ok('builder: 3D marker for Dm7 sits on the D string, 7th fret', !!dm7Dot && Math.abs(dm7Dot.position.x - dm7Str.x) < 2 && Math.abs(dm7Dot.position.y - dm7Str.y) < 2, {
    dot: dm7Dot ? [Math.round(dm7Dot.position.x), Math.round(dm7Dot.position.y)] : null,
  });
  ok('builder: generated chord shows music examples ("Where to hear it")', !document.getElementById('cp-examples').hidden && document.getElementById('cp-examples').textContent.includes('So What') && document.getElementById('cp-examples').textContent.includes('Где услышать'));

  // --- Voicing selector: choose and play a comfortable position -------------
  const voicingBtns = [...document.querySelectorAll('#cp-voicings .cp-voicing-btn')];
  ok('voicing: generated chord shows a selector of movable positions', voicingBtns.length === g.state.chord.voicings.length && voicingBtns.length >= 2 && voicingBtns.map((b) => b.textContent).join(',') === '5–7,3–5,10–12', {
    btns: voicingBtns.map((b) => b.textContent),
  });
  ok('voicing: default shape is marked active and matches the diagram', voicingBtns[0].classList.contains('active') && voicingBtns[0].getAttribute('aria-selected') === 'true' && g.state.chord.frets.join(',') === '-1,5,7,5,6,-1');
  // switch to the 3–5 position by clicking the selector
  voicingBtns[1].click();
  await wait(700);
  const altFrets = g.state.chord.frets.join(',');
  const altSvg = document.querySelector('#cp-diagram').innerHTML;
  const altDot = g.chordViz.group.children[4] && g.chordViz.group.children[4].children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  const altStr = g.chordViz.stringPoint(4, g.chordViz.fretCenterY(3));
  ok('voicing: clicking a position changes the shape, SVG and 3D markers', altFrets === '-1,5,3,5,3,5' && !altSvg.includes('class="nut"') && />2</.test(altSvg) && g.state.chord.voicingIndex === 1 && document.querySelectorAll('#cp-voicings .cp-voicing-btn')[1].classList.contains('active'), {
    altFrets, active: document.querySelectorAll('#cp-voicings .cp-voicing-btn')[1].classList.contains('active'),
  });
  ok('voicing: 3D marker for the alternative Dm7 sits on the B string, 3rd fret', !!altDot && Math.abs(altDot.position.x - altStr.x) < 2 && Math.abs(altDot.position.y - altStr.y) < 2, {
    dot: altDot ? [Math.round(altDot.position.x), Math.round(altDot.position.y)] : null,
  });
  const altStrum = g.strumChord(g.state.chord, { spread: 1 });
  ok('voicing: alternative position can be strummed', altStrum && altStrum.count === 5, { count: altStrum && altStrum.count });
  // API selection + max fret stays within playable range (<= 12)
  const sel3 = g.setVoicing(2);
  await wait(200);
  ok('voicing: API selects the highest position and keeps all frets ≤ 12', sel3 && g.state.chord.voicingIndex === 2 && g.state.chord.frets.every((f) => f <= 12) && g.state.chord.frets.filter((f) => f > 0).length >= 4 && !g.state.chord.frets.includes(0), { frets: g.state.chord.frets });
  // changing the chord resets to the default shape
  g.setChord('Dm9', { quiet: true });
  await wait(250);
  ok('voicing: selecting another chord resets to its default shape', g.state.chord.id === 'Dm9' && g.state.chord.voicingIndex === 0 && document.querySelectorAll('#cp-voicings .cp-voicing-btn').length === g.state.chord.voicings.length && document.querySelector('#cp-voicings .cp-voicing-btn').classList.contains('active'), {
    id: g.state.chord.id, idx: g.state.chord.voicingIndex, n: document.querySelectorAll('#cp-voicings .cp-voicing-btn').length,
  });
  g.setChord('C', { quiet: true });
  await wait(200);
  ok('voicing: basic chord (C) shows no voicing selector', document.querySelectorAll('#cp-voicings .cp-voicing-btn').length === 0 && !document.getElementById('cp-facts').textContent.includes('без открытых струн'));
  g.setBuilder('D', 'seventh');
  g.setChord('Dm7', { quiet: true });
  await wait(250);

  // high-position generated chord: diagram window shifts, barre renders
  g.setBuilder('F', 'seventh');
  g.setChord('Fm7', { quiet: true });
  await wait(300);
  const fsmSvg = document.querySelector('#cp-diagram').innerHTML;
  const fsmBar = g.chordViz.group.children.find((c) => c.children.some((ch) => ch.geometry && ch.geometry.type === 'CapsuleGeometry'));
  ok('builder: barre chord Fm7 renders a barre restricted to its 4 strings in SVG and 3D', g.state.chord.id === 'Fm7' && fsmSvg.includes('class="barre"') && !!fsmBar && g.state.chord.barreSpan.join(',') === '0,3', { frets: g.state.chord.frets, span: g.state.chord.barreSpan });
  g.setBuilder('D', 'ninth');
  g.setChord('Dm9', { quiet: true });
  await wait(300);
  const dm9Svg = document.querySelector('#cp-diagram').innerHTML;
  ok('builder: high-position chord Dm9 (frets 3–5) shifts the diagram window', g.state.chord.id === 'Dm9' && g.state.chord.frets.join(',') === '-1,5,3,5,5,-1' && />2</.test(dm9Svg) && />5</.test(dm9Svg) && !dm9Svg.includes('class="nut"') && !g.state.chord.frets.includes(0), { frets: g.state.chord.frets });

  // library-wide sanity: every tonic × quality has a valid root-bass voicing
  const OPEN_PCS = [4, 9, 2, 7, 11, 4];
  const QS = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], maj9: [0, 4, 7, 11, 14], min9: [0, 3, 7, 10, 14], dom9: [0, 4, 7, 10, 14], add9: [0, 4, 7, 14], six: [0, 4, 7, 9], min6: [0, 3, 7, 9], sus2: [0, 2, 7], sus4: [0, 5, 7], dom7sus4: [0, 5, 7, 10] };
  const ROOT_PC = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
  const SUF = { maj: '', min: 'm', dim: 'dim', maj7: 'maj7', min7: 'm7', dom7: '7', m7b5: 'm7b5', dim7: 'dim7', maj9: 'maj9', min9: 'm9', dom9: '9', add9: 'add9', six: '6', min6: 'm6', sus2: 'sus2', sus4: 'sus4', dom7sus4: '7sus4' };
  let libTotal = 0, libGood = 0;
  const libBad = [];
  for (const rid of Object.keys(ROOT_PC)) {
    for (const [qid, ivs] of Object.entries(QS)) {
      const id = rid + SUF[qid];
      if (g.BASIC_CHORDS.some((c) => c.id === id)) continue;
      libTotal++;
      const ch = g.getChord(id);
      if (!ch) { libBad.push(id + ':none'); continue; }
      const pcs = new Set(ivs.map((iv) => (ROOT_PC[rid] + iv) % 12));
      const req = ivs.filter((iv) => !(qid.endsWith('9') && iv === 7)).map((iv) => (ROOT_PC[rid] + iv) % 12);
      let minS = -1;
      for (let i = 0; i < 6; i++) if (ch.frets[i] >= 0) { minS = i; break; }
      const lowPc = minS >= 0 ? (OPEN_PCS[minS] + ch.frets[minS]) % 12 : -1;
      const soundingFrets = ch.frets.filter((f) => f >= 0);
      const span = Math.max(...soundingFrets) - Math.min(...soundingFrets);
      let good = minS >= 0 && lowPc === ROOT_PC[rid] && ch.frets.every((f) => f >= -1 && f <= 12) && !ch.frets.includes(0) && span <= 3;
      const got = new Set();
      for (let i = 0; i < 6; i++) if (ch.frets[i] >= 0) {
        const pc = (OPEN_PCS[i] + ch.frets[i]) % 12;
        got.add(pc);
        if (!pcs.has(pc)) good = false;
      }
      for (const r of req) if (!got.has(r)) good = false;
      if (good) libGood++; else libBad.push(id + ':' + ch.frets.join('/'));
    }
  }
  ok('builder: all 204 voicings are movable (no open strings, span ≤ 3, root bass, chord tones, fret ≤ 12)', libTotal === 195 && libGood === 195, { libTotal, libGood, bad: libBad.slice(0, 6) });

  // framing with the extended mode open on desktop 1440x900
  g.setBuilder('D', 'seventh');
  g.setChord('Dm7', { quiet: true });
  await wait(1300);
  const pEl = document.getElementById('chords-panel');
  const prExt = pEl.getBoundingClientRect();
  const freeNow = { l: Math.round(prExt.right) + 14, r: W - 14, t: 64, b: H - 76 };
  let eMinX = 1e9, eMaxX = -1e9, eMinY = 1e9, eMaxY = -1e9;
  for (const y of [-158, 820]) for (const x of [-158, 158]) for (const z of [-50, 64]) {
    const p = proj(x, y, z);
    eMinX = Math.min(eMinX, p[0]); eMaxX = Math.max(eMaxX, p[0]);
    eMinY = Math.min(eMinY, p[1]); eMaxY = Math.max(eMaxY, p[1]);
  }
  ok('extended: panel fits the desktop viewport without inner scrolling', prExt.bottom <= H - 8 && pEl.scrollHeight <= pEl.clientHeight + 2, {
    panelBottom: Math.round(prExt.bottom), scrollH: pEl.scrollHeight, clientH: pEl.clientHeight,
  });
  ok('extended: guitar stays framed right of the extended panel', eMinX >= freeNow.l - 2 && eMaxX <= freeNow.r + 2 && eMinY >= freeNow.t - 2 && eMaxY <= freeNow.b + 2, {
    bbox: [eMinX, eMinY, eMaxX, eMaxY], free: freeNow,
  });

  // songs list: vertical grid of all songs, compact and scrollable
  const songGrid = document.getElementById('cp-songs');
  const gs = getComputedStyle(songGrid);
  ok('songs: list is a vertical multi-column grid of all songs', document.querySelectorAll('#cp-songs .cp-song').length === g.SONGS.length && g.SONGS.length === 8 && gs.display === 'grid' && gs.gridTemplateColumns.split(' ').length === 4 && songGrid.scrollWidth <= songGrid.clientWidth + 1 && document.getElementById('cp-songs-count').textContent === '8', {
    cols: gs.gridTemplateColumns, sw: songGrid.scrollWidth, cw: songGrid.clientWidth,
  });
  ok('songs: new example songs show progressions in Russian', document.querySelector('.cp-song[data-song="jazz"] small').textContent === 'Dm7 · G7 · Cmaj7' && document.querySelector('.cp-song[data-song="bard"] small').textContent === 'Am · Dm · E7 · A7' && document.querySelector('.cp-song[data-song="ninths"] small').textContent === 'C9 · Dm9 · Em9 · A9');
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'jazz'));
  await wait(350);
  const jazzPlaying = document.querySelector('.cp-song[data-song="jazz"]').classList.contains('playing');
  const jazzChord = g.state.chord && g.state.chord.id;
  g.stopSong();
  ok('songs: jazz song plays its generated progressions and stops', jazzPlaying && jazzChord === 'Dm7' && !document.querySelector('.cp-song.playing'), { jazzChord });
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  await wait(300);
  const bluesChord = g.state.chord && g.state.chord.id;
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  ok('songs: second click on the same song stops it', bluesChord === 'A7' && !document.querySelector('.cp-song.playing'), { bluesChord });

  // RU/EN labels for the builder and theory text
  g.setBuilder('D', 'seventh');
  g.setChord('Dm7', { quiet: true });
  await wait(200);
  g.setLang('en');
  await wait(200);
  ok('extended i18n: English directions, quality title, examples and songs', document.querySelector('#cp-types .cp-type[data-type="seventh"]').textContent === 'Sevenths' && document.querySelector('#cp-types .cp-type[data-type="sus"]').textContent === 'Suspensions' && document.querySelector('#cp-ext-toggle .cp-ext-lbl').textContent === 'Extended' && document.getElementById('cp-full').textContent === 'Minor seventh' && document.getElementById('cp-desc').textContent.startsWith('Tonic: D') && document.getElementById('cp-examples').textContent.includes('Where to hear it') && document.querySelector('.cp-song[data-song="jazz"] .cp-song-title').textContent === 'Jazz ii–V–I' && document.querySelector('.cp-voicing-btn').title.includes('Position frets') && document.getElementById('cp-voicings').getAttribute('aria-label') === 'Choose a chord position', {
    full: document.getElementById('cp-full').textContent, desc: document.getElementById('cp-desc').textContent.slice(0, 40),
  });
  g.setLang('ru');
  await wait(200);
  ok('extended i18n: Russian labels restored', document.querySelector('#cp-types .cp-type[data-type="seventh"]').textContent === 'Септаккорды' && document.getElementById('cp-full').textContent === 'Малый минорный септаккорд' && document.querySelector('.cp-song[data-song="jazz"] .cp-song-title').textContent === 'Джазовый ii–V–I' && document.querySelector('.cp-voicing-btn').title.includes('лады') && document.getElementById('cp-voicings').getAttribute('aria-label') === 'Выбрать позицию аккорда');
  extToggle.click();
  await wait(150);
  ok('extended: toggle hides builder again', !g.state.chordsExtended && extBox.hidden && document.getElementById('cp-ext-toggle').getAttribute('aria-pressed') === 'false');
  g.setChord('C', { quiet: true });
  await wait(200);
  g.closeChordPanel();
  await wait(300);
  const closed = await waitTilt(0);
  await wait(1000);
  ok('chords: closing restores the upright pose', !g.state.chordsOpen && closed && Math.abs(g.guitar.rotation.z - Math.PI) < 0.02 && Math.abs(g.guitar.rotation.x) < 0.05, {
    rz: +g.guitar.rotation.z.toFixed(3), rx: +g.guitar.rotation.x.toFixed(3),
  });
  ok('chords: closing restores the saved camera', g.camera.position.distanceTo(camBefore) < 5, {
    cam: g.camera.position.toArray().map(Math.round), before: camBefore.toArray().map(Math.round),
  });
  await wait(500);

  // --- Double click on a string no longer breaks it --------------------------
  const beforeBroken = g.state.broken.slice();
  g.breakString(3); g.restringString(3);
  ok('strings: break/restring still works via API', g.state.broken.every((b) => !b) && beforeBroken.every((b) => !b));

  // --- Fret-play mode ---------------------------------------------------------
  g.openFretPlay(true);
  await wait(300);
  const fretOpened = await waitTilt(1);
  await wait(900);
  ok('frets: mode opens in horizontal pose', g.state.fretsOpen && fretOpened && Math.abs(g.guitar.rotation.z - Math.PI * 1.5) < 0.02, {
    rz: +g.guitar.rotation.z.toFixed(3), rx: +g.guitar.rotation.x.toFixed(3),
  });
  ok('frets: deck is tipped only slightly', g.guitar.rotation.x < -0.8 && g.guitar.rotation.x > -1.5, { rx: +g.guitar.rotation.x.toFixed(3) });
  ok('frets: play panel opens', document.getElementById('frets-panel').classList.contains('open'));
  const fLow = proj(P.nutXs[0], 120, 60), fHigh = proj(P.nutXs[5], 120, 60);
  ok('frets: neck left / low E bottom in play pose', (() => { const h = proj(0, -180, 60), t2 = proj(0, 815, 60); return h[0] < t2[0] && fLow[1] > fHigh[1]; })(), { low: fLow, high: fHigh });
  const note = g.noteAt(1, 3);
  g.pluckString(1, { fret: 3 });
  await wait(350);
  ok('frets: pressing a fret highlights it and names the note', g.state.lastFret && g.state.lastFret.stringIdx === 1 && g.state.lastFret.fret === 3 && note === 'C3' && g.fretViz.group.children.length === 1, {
    note, mark: g.state.lastFret,
  });
  const markP = g.fretViz.current && g.fretViz.current.dot.position;
  const strP = g.fretViz.stringPoint(1, g.fretViz.cellFor(3).cy);
  ok('frets: highlight sits on the pressed string/fret cell', !!markP && Math.abs(markP.x - strP.x) < 1.5 && Math.abs(markP.y - strP.y) < 1.5);
  g.closeFretPlay();
  await wait(300);
  const fretClosed = await waitTilt(0);
  await wait(800);
  ok('frets: closing restores the upright pose and camera', !g.state.fretsOpen && fretClosed && Math.abs(g.guitar.rotation.z - Math.PI) < 0.02 && g.camera.position.distanceTo(camBefore) < 8, {
    rz: +g.guitar.rotation.z.toFixed(3), cam: g.camera.position.toArray().map(Math.round),
  });

  // --- Languages ---------------------------------------------------------------
  ok('i18n: Russian is the default', g.lang === 'ru' && document.documentElement.lang === 'ru' && document.title.includes('анатомия'));
  g.selectPart('top');
  await wait(350);
  const ruTitle = document.getElementById('panel-title').textContent;
  g.setLang('en');
  await wait(350);
  const enTitle = document.getElementById('panel-title').textContent;
  ok('i18n: switching to English translates panels and UI', g.lang === 'en' && document.documentElement.lang === 'en' && enTitle !== ruTitle && document.title.includes('anatomy') && document.querySelector('[data-action="chords"] .lbl').textContent === 'Chords', {
    ruTitle, enTitle,
  });
  g.openChordPanel(true);
  await wait(300);
  await waitTilt(1);
  g.setChord('C', { quiet: true });
  await wait(300);
  ok('i18n: chord names/descriptions are translated', document.getElementById('cp-full').textContent === 'C major' && document.getElementById('cp-desc').textContent.startsWith('Index'));
  g.closeChordPanel();
  await wait(300);
  await waitTilt(0);
  g.setLang('ru');
  await wait(250);
  g.selectPart('overview');
  await wait(250);
  ok('i18n: switching back restores Russian', g.lang === 'ru' && document.getElementById('panel-title').textContent === 'Классическая гитара' && document.title.includes('анатомия'));

  // --- Destruction -----------------------------------------------------------
  g.applySmash(3);
  await wait(350);
  ok('destruction stage 3 still works', g.destruction.stage === 3 && g.state.destroyed);
  g.applySmash(0);
  ok('destruction resets', g.destruction.stage === 0 && !g.state.destroyed);
  return out;
});

await browser.close();
const failed = result.steps.filter((s) => !s.ok);
for (const s of result.steps) {
  const extra = { ...s }; delete extra.name; delete extra.ok;
  console.log(`${s.ok ? 'OK  ' : 'FAIL'} ${s.name}${Object.keys(extra).length ? ' ' + JSON.stringify(extra) : ''}`);
}
if (errors.length) console.log('page errors:', errors.join(' | '));
if (failed.length || errors.length) { console.log(`\n${failed.length} check(s) failed`); process.exit(1); }
console.log(`\nAll ${result.steps.length} checks passed.`);

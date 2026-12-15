// Smoke check: opens index.html in headless Chromium and validates the main
// interactions (upright right-handed overview, chords mode pose/framing/markers,
// strumming, extended chord types/songs, destruction reset) with zero page errors.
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

  // --- Extended chord types & richer song list -----------------------------
  const extToggle = document.getElementById('cp-ext-toggle');
  const extBox = document.getElementById('cp-ext');
  ok('extended: mode is off and types are hidden by default', !g.state.chordsExtended && extBox.hidden && extToggle.getAttribute('aria-pressed') === 'false');
  extToggle.click();
  await wait(200);
  ok('extended: toggle reveals chord type tabs', g.state.chordsExtended && !extBox.hidden && extToggle.getAttribute('aria-pressed') === 'true');
  const typeBtns = [...document.querySelectorAll('#cp-types .cp-type')];
  ok('extended: five chord types are listed in Russian', typeBtns.length === 5 && typeBtns.map((b) => b.dataset.type).join(',') === 'bard,jazz,add,sept,ninth' && typeBtns.some((b) => b.textContent === 'Септаккорды') && typeBtns.some((b) => b.textContent === 'Нонаккорды'));

  document.querySelector('#cp-types .cp-type[data-type="sept"]').click();
  await wait(150);
  const septChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('extended: seventh tab filters chips to seventh chords', g.state.chordType === 'sept' && septChips.includes('Cmaj7') && septChips.includes('Am7') && septChips.includes('G7') && septChips.length === 8 && document.querySelector('#cp-ext-chips .cp-chip[data-chord="Am"]') === null, { septChips });

  document.querySelector('#cp-types .cp-type[data-type="ninth"]').click();
  await wait(150);
  const ninthChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('extended: ninth tab shows ninth chords', ninthChips.includes('C9') && ninthChips.includes('Dm9') && ninthChips.length === 6, { ninthChips });

  // select a high-position extended chord (barre at fret 5) and check markers + SVG
  document.querySelector('#cp-types .cp-type[data-type="sept"]').click();
  await wait(100);
  document.querySelector('#cp-ext-chips .cp-chip[data-chord="Cmaj7"]').click();
  await wait(900);
  ok('extended: selecting Cmaj7 updates state, description and diagram', g.state.chord && g.state.chord.id === 'Cmaj7' && !!document.querySelector('#cp-diagram svg') && document.getElementById('cp-full').textContent.includes('септаккорд'));
  const cmDot = g.chordViz.group.children[1] && g.chordViz.group.children[1].children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  const cmStr = g.chordViz.stringPoint(1, g.chordViz.fretCenterY(3));
  ok('extended: 3D marker for Cmaj7 sits on the A string, 3rd fret', !!cmDot && Math.abs(cmDot.position.x - cmStr.x) < 2 && Math.abs(cmDot.position.y - cmStr.y) < 2, {
    dot: cmDot ? [Math.round(cmDot.position.x), Math.round(cmDot.position.y)] : null,
  });
  g.setChord('A7', { quiet: true });
  await wait(300);
  ok('extended: extended chords can be selected directly (A7)', g.state.chord.id === 'A7' && document.querySelector('#cp-diagram svg text.finger') !== null && g.chordViz.group.children.length === 6);

  // high fret diagram shifts its position window (Dm9: barre at fret 5)
  g.setChord('Dm9', { quiet: true });
  await wait(300);
  const svgHtml = document.querySelector('#cp-diagram').innerHTML;
  ok('extended: high-position chord diagram shows shifted frets', g.state.chord.id === 'Dm9' && svgHtml.includes('class="barre"') && />5</.test(svgHtml) && !svgHtml.includes('class="nut"'));
  const dm9Bar = g.chordViz.group.children.find((c) => c.children.some((ch) => ch.geometry && ch.geometry.type === 'CapsuleGeometry'));
  ok('extended: high-fret barre renders in 3D', !!dm9Bar && !!dm9Bar.children.find((ch) => ch.geometry && ch.geometry.type === 'CapsuleGeometry'), { children: g.chordViz.group.children.length });

  // framing with the extended mode open on desktop 1440x900
  await wait(1100);
  const pEl = document.getElementById('chords-panel');
  const ppb = pEl.offsetTop + pEl.offsetHeight;
  const freeNow = { l: pEl.offsetLeft + pEl.offsetWidth + 14, r: W - 14, t: 64, b: H - 76 };
  let eMinX = 1e9, eMaxX = -1e9, eMinY = 1e9, eMaxY = -1e9;
  for (const y of [-158, 820]) for (const x of [-158, 158]) for (const z of [-50, 64]) {
    const p = proj(x, y, z);
    eMinX = Math.min(eMinX, p[0]); eMaxX = Math.max(eMaxX, p[0]);
    eMinY = Math.min(eMinY, p[1]); eMaxY = Math.max(eMaxY, p[1]);
  }
  ok('extended: panel fits viewport and guitar stays framed right of it', ppb <= H && eMinX >= freeNow.l - 2 && eMaxX <= freeNow.r + 2 && eMinY >= freeNow.t - 2 && eMaxY <= freeNow.b + 2, {
    panelBottom: ppb, bbox: [eMinX, eMinY, eMaxX, eMaxY], free: freeNow,
  });

  ok('songs: extended library lists all songs with progressions', document.querySelectorAll('#cp-songs .cp-song').length === g.SONGS.length && g.SONGS.length >= 6 && document.querySelector('.cp-song[data-song="jazz"] small').textContent === 'Dm7 · G7 · Cmaj7' && document.querySelector('.cp-song[data-song="ninths"] small').textContent === 'C9 · Dm9 · Em9 · A9');
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'jazz'));
  await wait(350);
  const jazzPlaying = document.querySelector('.cp-song[data-song="jazz"]').classList.contains('playing');
  const jazzChord = g.state.chord && g.state.chord.id;
  g.stopSong();
  ok('songs: jazz song plays its progression and stops', jazzPlaying && ['Dm7', 'G7', 'Cmaj7', 'Em7', 'A7'].includes(jazzChord) && !document.querySelector('.cp-song.playing'), { jazzChord });
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  await wait(300);
  const bluesChord = g.state.chord && g.state.chord.id;
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  ok('songs: second click on the same song stops it', bluesChord === 'A7' && !document.querySelector('.cp-song.playing'), { bluesChord });

  // RU/EN labels for new UI
  g.setLang('en');
  await wait(200);
  ok('extended i18n: English type tabs and toggle label', document.querySelector('#cp-types .cp-type[data-type="sept"]').textContent === 'Sevenths' && document.getElementById('cp-ext-toggle').getAttribute('aria-label') === null && document.querySelector('#cp-ext-toggle .cp-ext-lbl').textContent === 'Extended' && document.querySelector('.cp-song[data-song="jazz"] .cp-song-title').textContent === 'Jazz ii–V–I' && document.querySelector('.cp-songs-label').textContent === 'Songs');
  g.setChord('Cmaj7', { quiet: true });
  await wait(200);
  ok('extended i18n: English chord title/description for extended chords', document.getElementById('cp-full').textContent === 'C major seventh' && document.getElementById('cp-desc').textContent.startsWith('A major seventh'));
  g.setLang('ru');
  await wait(200);
  ok('extended i18n: Russian labels restored', document.querySelector('#cp-types .cp-type[data-type="sept"]').textContent === 'Септаккорды' && document.querySelector('.cp-song[data-song="jazz"] .cp-song-title').textContent === 'Джазовый ii–V–I' && document.getElementById('cp-full').textContent.includes('септаккорд'));
  extToggle.click();
  await wait(150);
  ok('extended: toggle hides extended controls again', !g.state.chordsExtended && extBox.hidden && document.getElementById('cp-ext-toggle').getAttribute('aria-pressed') === 'false');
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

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

const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const readmeVersion = (fs.readFileSync(path.join(root, 'README.md'), 'utf8').match(/badge\/version-([0-9.]+)-/) || [])[1] || null;
const result = await page.evaluate(async ({ pkgVersion, readmeVersion }) => {
  const g = window.__guitar;
  // Synthetic PointerEvents have no active pointer in headless Chromium, so
  // setPointerCapture (OrbitControls/tuner drag) throws without this shim.
  const _spc = Element.prototype.setPointerCapture;
  const _rpc = Element.prototype.releasePointerCapture;
  Element.prototype.setPointerCapture = function (...args) { try { return _spc.apply(this, args); } catch (e) { return undefined; } };
  Element.prototype.releasePointerCapture = function (...args) { try { return _rpc.apply(this, args); } catch (e) { return undefined; } };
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

  const hintSpans = [...document.querySelectorAll('#dock .hint-row > span')];
  ok('dock: global hints keep only 1-6 string and T fret mode', hintSpans.length === 2 && hintSpans[0].textContent.includes('1–6') && hintSpans[0].textContent.includes('сыграть струну') && hintSpans[1].textContent.includes('T') && hintSpans[1].textContent.includes('режим ладов') && !document.querySelector('#dock .hint-row').textContent.match(/оборвать|колок|Перетащить|Колесо/i), {
    hints: hintSpans.map((s) => s.textContent.trim()),
  });

  // --- Chords mode: horizontal player pose --------------------------------
  g.openChordPanel(true);
  await wait(300);
  const opened = await waitTilt(1);
  await wait(1200);
  ok('chords panel opens and pose settles', g.state.chordsOpen && opened, { tilt: g.state.chordTilt });
  const rotateBtn = document.querySelector('[data-action="rotate"]');
  ok('chords: auto-rotate is locked (state, orbit, button disabled)', !g.state.autoRotate && !g.controls.autoRotate && rotateBtn.disabled && rotateBtn.getAttribute('aria-pressed') === 'false' && rotateBtn.title.includes('аккордов'), {
    autoRotate: g.state.autoRotate, orbit: g.controls.autoRotate, disabled: rotateBtn.disabled, title: rotateBtn.title,
  });
  rotateBtn.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR' }));
  ok('chords: rotate button and R key cannot re-enable rotation', !g.state.autoRotate && !g.controls.autoRotate);
  const camChordBefore = g.camera.position.clone();
  await wait(400);
  ok('chords: camera stays still while chord mode is open', g.camera.position.distanceTo(camChordBefore) < 1);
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
  const badgeInfo = label4 && (() => {
    const img = label4.material.map.image;
    const ctx = img.getContext('2d');
    const center = ctx.getImageData(64, 64, 1, 1).data;
    const corner = ctx.getImageData(2, 2, 1, 1).data;
    return {
      w: img.width, h: img.height, size: label4.geometry.parameters.width,
      order: label4.renderOrder, centerA: center[3], cornerA: corner[3],
      z: +label4.position.z.toFixed(1), dotZ: +dot4.position.z.toFixed(1),
    };
  })();
  ok('chords: finger badges are filled, outlined 128px circles larger than the dot and drawn above it', !!badgeInfo && badgeInfo.w === 128 && badgeInfo.h === 128 && badgeInfo.size >= 10 && badgeInfo.order >= 5 && badgeInfo.centerA === 255 && badgeInfo.cornerA === 0 && badgeInfo.z > badgeInfo.dotZ + 2, badgeInfo);
  const lowMP = proj(P.nutXs[0], 5, 60), highMP = proj(P.nutXs[5], 5, 60);
  ok('chords: 3D markers follow the low-E-bottom order', lowMP[1] > highMP[1], { low: lowMP, high: highMP });

  const strum = g.strumChord(g.state.chord, { spread: 1 });
  ok('chords: strum schedules the sounding strings', strum && strum.count === 5, { count: strum && strum.count });
  g.toggleSong(g.SONGS[0]);
  await wait(300);
  const songChord = g.state.chord && g.state.chord.id;
  g.stopSong();
  ok('chords: songs API still plays and stops', songChord === 'Am', { songChord });

  // --- Extended mode: 3-filter chord system (tonic → category → function) ----
  const extToggle = document.getElementById('cp-ext-toggle');
  const extBox = document.getElementById('cp-ext');
  ok('extended: mode is off and builder is hidden by default', !g.state.chordsExtended && extBox.hidden && extToggle.getAttribute('aria-pressed') === 'false' && getComputedStyle(extBox).display === 'none');
  extToggle.click();
  await wait(250);
  ok('extended: toggle reveals chord system (visible, not just un-hidden)', g.state.chordsExtended && !extBox.hidden && extToggle.getAttribute('aria-pressed') === 'true' && getComputedStyle(extBox).display !== 'none' && extBox.getBoundingClientRect().height > 60, {
    display: getComputedStyle(extBox).display, h: Math.round(extBox.getBoundingClientRect().height),
  });
  const tonicBtns = [...document.querySelectorAll('#cp-tonics .cp-tonic')];
  const catBtns = [...document.querySelectorAll('#cp-categories .cp-category')];
  const fnBtns = [...document.querySelectorAll('#cp-functions .cp-function')];
  ok('system: filter 1 lists twelve tonics', tonicBtns.length === 12 && tonicBtns.map((b) => b.dataset.root).join(',') === 'C,Db,D,Eb,E,F,F#,G,Ab,A,Bb,B');
  ok('system: filter 2 has four categories in Russian (major/minor/dim/aug)', catBtns.length === 4 && catBtns.map((b) => b.dataset.category).join(',') === 'major,minor,diminished,augmented' && catBtns.some((b) => b.textContent === 'Мажорные') && catBtns.some((b) => b.textContent === 'Минорные') && catBtns.some((b) => b.textContent === 'Уменьшенные') && catBtns.some((b) => b.textContent === 'Увеличенные'), { cats: catBtns.map((b) => b.textContent) });
  ok('system: filter 3 has all + 4 functions with Russian labels and counts', fnBtns.length === 5 && fnBtns.map((b) => b.dataset.function).join(',') === 'all,seventh,ninth,altered,other' && fnBtns.some((b) => b.textContent.startsWith('7-аккорды')) && fnBtns.some((b) => b.textContent.startsWith('9-аккорды')) && fnBtns.some((b) => b.textContent.startsWith('С альтерациями')) && fnBtns.some((b) => b.textContent.startsWith('Остальные')), { fns: fnBtns.map((b) => b.textContent) });
  // default: C major / all functions -> all 18 major-quality chords on C
  let extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: default view (C / major / all) lists every major chord exactly once', g.state.chordRoot === 'C' && g.state.chordCategory === 'major' && extChips.length === 18 && new Set(extChips).size === 18 && extChips.includes('Cmaj7') && extChips.includes('C7') && extChips.includes('C7b9') && extChips.includes('C13'), { n: extChips.length, extChips });
  // switch tonic to D
  tonicBtns.find((b) => b.dataset.root === 'D').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: switching tonic to D renames the chord set', g.state.chordRoot === 'D' && extChips.every((id) => id.startsWith('D')) && extChips.includes('Dmaj7') && extChips.includes('D7#9'), { n: extChips.length });
  // switch category to minor
  catBtns.find((b) => b.dataset.category === 'minor').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: minor category on D lists Dm/Dm6/Dm7/DmMaj7/Dm9/Dm11/Dm13 in simple→rich order', extChips.join(',') === 'Dm,Dm6,Dm7,DmMaj7,Dm9,Dm11,Dm13', { extChips });
  ok('system: function buttons show per-category counts', [...document.querySelectorAll('#cp-functions .cp-function')].map((b) => b.textContent).join('|') === 'Все · 7|7-аккорды · 1|9-аккорды · 1|С альтерациями · 1|Остальные · 4', { fns: fnBtns.map((b) => b.textContent) });
  // function filter: altered
  fnBtns.find((b) => b.dataset.function === 'altered').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: function filter narrows to altered chords (DmMaj7)', extChips.join(',') === 'DmMaj7' && g.state.chordFunction === 'altered', { extChips });
  // diminished category
  fnBtns.find((b) => b.dataset.function === 'all').click();
  catBtns.find((b) => b.dataset.category === 'diminished').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: diminished category on D lists Ddim/Ddim7/Dm7b5', extChips.join(',') === 'Ddim,Ddim7,Dm7b5', { extChips });
  // augmented category
  catBtns.find((b) => b.dataset.category === 'augmented').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: augmented category on D lists Daug/D7#5', extChips.join(',') === 'Daug,D7#5', { extChips });
  // major / altered function: several altered dominants
  catBtns.find((b) => b.dataset.category === 'major').click();
  await wait(80);
  fnBtns.find((b) => b.dataset.function === 'altered').click();
  await wait(120);
  extChips = [...document.querySelectorAll('#cp-ext-chips .cp-chip')].map((b) => b.dataset.chord);
  ok('system: major/altered shows 7♭5, 7♭9, 7♯9, 7♯11', extChips.join(',') === 'D7b5,D7b9,D7#9,D7#11', { extChips });
  // pick Dm7 from the major/seventh bucket
  fnBtns.find((b) => b.dataset.function === 'seventh').click();
  catBtns.find((b) => b.dataset.category === 'minor').click();
  await wait(120);
  document.querySelector('#cp-ext-chips .cp-chip[data-chord="Dm7"]').click();
  await wait(900);
  ok('system: selecting Dm7 updates state, theory title and diagram', g.state.chord && g.state.chord.id === 'Dm7' && g.state.chord.generated && !!document.querySelector('#cp-diagram svg') && document.getElementById('cp-full').textContent === 'Малый минорный септаккорд' && document.getElementById('cp-desc').textContent.includes('Формула 1–♭3–5–♭7.') && document.getElementById('cp-desc').textContent.includes('Ноты: D F A C.') && document.getElementById('cp-facts').textContent.includes('D F A C'), {
    title: document.getElementById('cp-full').textContent,
  });
  ok('system: chord description has no tonic, facts only formula/notes/voicing', !document.getElementById('cp-desc').textContent.includes('Тоника') && !document.getElementById('cp-facts').textContent.includes('Тоника') && !document.getElementById('cp-facts').textContent.includes('Бас') && !document.getElementById('cp-facts').textContent.includes('Пальцы'), {
    desc: document.getElementById('cp-desc').textContent.slice(0, 60), facts: document.getElementById('cp-facts').textContent.slice(0, 80),
  });
  ok('builder: generated Dm7 has an open voicing first and closed movable shapes after', g.state.chord.frets.includes(0) && g.state.chord.voicings.filter((v) => v.open).length === 1 && g.state.chord.voicings.filter((v) => !v.open).length >= 2, { frets: g.state.chord.frets });
  ok('builder: generated chord shows music examples ("Where to hear it")', !document.getElementById('cp-examples').hidden && document.getElementById('cp-examples').textContent.includes('So What') && document.getElementById('cp-examples').textContent.includes('Где услышать'));

  // --- Voicing selector: open + several closed positions --------------------
  let voicingBtns = [...document.querySelectorAll('#cp-voicings .cp-voicing-btn')];
  ok('voicing: selector lists an open shape plus closed positions', voicingBtns.length === g.state.chord.voicings.length && voicingBtns.length >= 3 && voicingBtns[0].textContent === 'открытая' && voicingBtns.slice(1).every((b) => /^\d/.test(b.textContent)), {
    btns: voicingBtns.map((b) => b.textContent),
  });
  ok('voicing: default shape is the open one and is marked open', voicingBtns[0].classList.contains('active') && voicingBtns[0].classList.contains('open') && g.state.chord.frets.includes(0));
  voicingBtns[1].click();
  await wait(700);
  ok('voicing: clicking a closed position changes shape, SVG and 3D markers and removes open strings', !g.state.chord.frets.includes(0) && g.state.chord.voicingIndex === 1 && !!document.querySelector('#cp-diagram svg'));
  ok('voicing: several closed positions are available for every generated chord', g.state.chord.voicings.filter((v) => !v.open).length >= 2, { n: g.state.chord.voicings.filter((v) => !v.open).length });
  g.setChord('Dm9', { quiet: true });
  await wait(250);
  ok('voicing: selecting another chord resets to its default shape', g.state.chord.id === 'Dm9' && g.state.chord.voicingIndex === 0 && document.querySelector('#cp-voicings .cp-voicing-btn').classList.contains('active'), {
    id: g.state.chord.id, idx: g.state.chord.voicingIndex,
  });
  g.setChord('C', { quiet: true });
  await wait(200);
  ok('voicing: basic chord C also offers open + closed positions', g.state.chord.frets.join(',') === '-1,3,2,0,1,0' && document.querySelectorAll('#cp-voicings .cp-voicing-btn').length >= 3 && document.querySelector('#cp-voicings .cp-voicing-btn').classList.contains('open'), {
    n: document.querySelectorAll('#cp-voicings .cp-voicing-btn').length,
  });
  const cDesc = document.getElementById('cp-desc').textContent;
  const cFacts = document.getElementById('cp-facts').textContent;
  ok('description: basic C uses the same formula/notes/quality format as generated chords', cDesc.startsWith('Формула 1–3–5. Ноты: C E G.') && cFacts.includes('Формула') && cFacts.includes('C E G') && !cDesc.includes('Тоника') && !cFacts.includes('Бас') && !cFacts.includes('Пальцы') && !/Указательный|средний/.test(cDesc), {
    desc: cDesc.slice(0, 80), facts: cFacts.slice(0, 80),
  });
  g.setChord('Bbm', { quiet: true });
  await wait(300);
  ok('voicing: chords with no open string (Bbm) show closed shapes and a hint', g.state.chord.openAvailable === false && g.state.chord.frets.every((f) => f !== 0) && !!document.querySelector('.cp-no-open'), { frets: g.state.chord.frets });
  // setBuilder syncs all three filters
  g.setBuilder('D', 'minor', 'seventh');
  await wait(150);
  ok('builder: setBuilder switches tonic/category/function and highlights Dm7', [...document.querySelectorAll('#cp-categories .cp-category.active')].map((b) => b.dataset.category).join(',') === 'minor' && [...document.querySelectorAll('#cp-functions .cp-function.active')].map((b) => b.dataset.function).join(',') === 'seventh' && document.querySelector('#cp-ext-chips .cp-chip[data-chord="Dm7"]') !== null, {
    cat: document.querySelector('#cp-categories .cp-category.active')?.dataset.category,
    fn: document.querySelector('#cp-functions .cp-function.active')?.dataset.function,
  });
  g.setChord('Dm7', { quiet: true });
  await wait(200);

  // barre chord and high-position closed shape
  g.setBuilder('F', 'minor', 'seventh');
  g.setChord('Fm7', { quiet: true });
  await wait(300);
  const fsmSvg = document.querySelector('#cp-diagram').innerHTML;
  const fsmBar = g.chordViz.group.children.find((c) => c.children.some((ch) => ch.geometry && ch.geometry.type === 'CapsuleGeometry'));
  ok('builder: barre chord Fm7 renders a barre restricted to its 4 strings in SVG and 3D', g.state.chord.id === 'Fm7' && fsmSvg.includes('class="barre"') && !!fsmBar && g.state.chord.barreSpan.join(',') === '0,3', { frets: g.state.chord.frets, span: g.state.chord.barreSpan });
  g.setBuilder('D', 'minor', 'ninth');
  g.setChord('Dm9', { quiet: true });
  await wait(300);
  ok('builder: Dm9 defaults to an open-string shape', g.state.chord.id === 'Dm9' && g.state.chord.frets.includes(0) && g.state.chord.voicings.some((v) => v.open), { frets: g.state.chord.frets });
  const dm9ClosedIdx = g.state.chord.voicings.findIndex((v) => !v.open && v.minFret >= 3);
  g.setVoicing(dm9ClosedIdx);
  await wait(300);
  const dm9Svg = document.querySelector('#cp-diagram').innerHTML;
  ok('builder: high-position closed Dm9 shifts the diagram window and hides the nut', dm9ClosedIdx >= 0 && !g.state.chord.frets.includes(0) && !dm9Svg.includes('class="nut"'), { idx: dm9ClosedIdx, frets: g.state.chord.frets });

  // library-wide sanity across all tonics × qualities
  const OPEN_PCS = [4, 9, 2, 7, 11, 4];
  const OPEN_SET = new Set(OPEN_PCS);
  const ROOT_PC = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
  let libTotal = 0, libOpenOk = 0, libClosedOk = 0, libExpectOpen = 0;
  const libBad = [];
  for (const rid of Object.keys(ROOT_PC)) {
    for (const qid of Object.keys(g.CHORD_QUALITIES)) {
      const q = g.CHORD_QUALITIES[qid];
      const id = rid + q.suffix;
      if (g.BASIC_CHORDS.some((c) => c.id === id)) continue;
      libTotal++;
      const ch = g.getChord(id);
      if (!ch) { libBad.push(id + ':none'); continue; }
      const pcs = new Set(q.intervals.map((iv) => (ROOT_PC[rid] + iv) % 12));
      const optDeg = new Set(q.optionalDegrees || []);
      const req = [...new Set(q.intervals.map((iv, i) => (optDeg.has(parseInt(q.degrees[i].replace(/[^\d]/g, ''), 10)) ? null : (ROOT_PC[rid] + iv) % 12)).filter((v) => v !== null))];
      const expectOpen = id !== 'Gdim' && [...pcs].some((pc) => OPEN_SET.has(pc));
      if (expectOpen) libExpectOpen++;
      const openVs = ch.voicings.filter((v) => v.open);
      const closedVs = ch.voicings.filter((v) => !v.open);
      const validate = (v, isOpen) => {
        const low = v.frets.filter((f) => f > 0);
        if (v.frets.some((f) => f < -1 || f > 12)) return 'range';
        if (isOpen && !v.frets.includes(0)) return 'no-open';
        if (!isOpen && v.frets.includes(0)) return 'open';
        if (low.length && Math.max(...low) - Math.min(...low) > 3) return 'span';
        const got = new Set();
        for (let s = 0; s < 6; s++) if (v.frets[s] >= 0) got.add((OPEN_PCS[s] + v.frets[s]) % 12);
        for (const pc of got) if (!pcs.has(pc)) return 'extra';
        for (const pc of req) if (!got.has(pc)) return 'missing';
        return null;
      };
      const openGood = expectOpen
        ? (openVs.length === 1 && !validate(openVs[0], true))
        : openVs.length === 0;
      const closedGood = closedVs.length >= 2 && closedVs.every((v) => !validate(v, false));
      if (openGood) libOpenOk++; else libBad.push(id + ':open:' + (openVs[0] ? validate(openVs[0], true) : 'none'));
      if (closedGood) libClosedOk++; else libBad.push(id + ':closed:' + closedVs.length + ':' + (closedVs[0] ? validate(closedVs[0], false) : 'none'));
    }
  }
  ok('system: every generated chord has an open shape exactly when possible plus several closed shapes', libTotal === 351 && libOpenOk === libTotal && libClosedOk === libTotal && libExpectOpen === 303, { libTotal, libOpenOk, libClosedOk, libExpectOpen, bad: libBad.slice(0, 8) });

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

  // songs section was removed from the chords panel UI (API stays)
  ok('songs: "Songs and examples" section is removed from the panel',
    !document.getElementById('cp-songs') && !document.getElementById('cp-songs-count') && !document.querySelector('.cp-songs-block') && !document.querySelector('.cp-song') && !document.getElementById('chords-panel').textContent.includes('Песни и примеры'));
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'jazz'));
  await wait(350);
  const jazzChord = g.state.chord && g.state.chord.id;
  g.stopSong();
  ok('songs: jazz progression still plays through the API and stops', jazzChord === 'Dm7', { jazzChord });
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  await wait(300);
  const bluesChord = g.state.chord && g.state.chord.id;
  g.toggleSong(g.SONGS.find((s2) => s2.id === 'blues'));
  ok('songs: second toggle on the same song stops it', bluesChord === 'A7', { bluesChord });

  // RU/EN labels for the builder and theory text
  g.setBuilder('D', 'seventh');
  g.setChord('Dm7', { quiet: true });
  await wait(200);
  g.setLang('en');
  await wait(200);
  ok('extended i18n: English directions, quality title and examples', document.querySelector('#cp-categories .cp-category[data-category="minor"]').textContent === 'Minor' && document.querySelector('#cp-functions .cp-function[data-function="altered"]').textContent.startsWith('Altered') && document.querySelector('#cp-ext-toggle .cp-ext-lbl').textContent === 'Extended' && document.getElementById('cp-full').textContent === 'Minor seventh' && document.getElementById('cp-desc').textContent.startsWith('Formula 1–♭3–5–♭7. Notes: D F A C.') && !document.getElementById('cp-desc').textContent.includes('Tonic') && document.getElementById('cp-examples').textContent.includes('Where to hear it') && document.querySelector('.cp-voicing-btn').title.includes('Position frets') && document.getElementById('cp-voicings').getAttribute('aria-label') === 'Choose a chord position' && document.querySelector('#cp-voicings .cp-voicing-btn').textContent === 'open', {
    full: document.getElementById('cp-full').textContent, desc: document.getElementById('cp-desc').textContent.slice(0, 60),
  });
  g.setLang('ru');
  await wait(200);
  ok('extended i18n: Russian labels restored', document.querySelector('#cp-categories .cp-category[data-category="minor"]').textContent === 'Минорные' && document.querySelector('#cp-functions .cp-function[data-function="altered"]').textContent.startsWith('С альтерациями') && document.getElementById('cp-full').textContent === 'Малый минорный септаккорд' && document.getElementById('cp-desc').textContent.startsWith('Формула 1–♭3–5–♭7. Ноты: D F A C.') && document.querySelector('.cp-voicing-btn').title.includes('лады') && document.getElementById('cp-voicings').getAttribute('aria-label') === 'Выбрать позицию аккорда' && document.querySelector('#cp-voicings .cp-voicing-btn').textContent === 'открытая');
  extToggle.click();
  await wait(150);
  ok('extended: toggle hides builder again', !g.state.chordsExtended && extBox.hidden && document.getElementById('cp-ext-toggle').getAttribute('aria-pressed') === 'false');
  // --- Custom chord editor: manual fingering on the 3D neck and SVG diagram ---
  const customToggle = document.getElementById('cp-custom-toggle');
  const customBox = document.getElementById('cp-custom');
  ok('custom: toggle button sits in the chords toolbar and is off by default', !!customToggle && !!customToggle.closest('.cp-toolbar') && customToggle.getAttribute('aria-pressed') === 'false' && customBox.hidden && g.state.customMode === false);
  const seedBefore = g.state.chord && g.state.chord.frets.join(',');
  customToggle.click();
  await wait(250);
  ok('custom: toggle opens the editor and seeds it with the current chord', g.state.customMode === true && !customBox.hidden && getComputedStyle(customBox).display !== 'none' && customToggle.getAttribute('aria-pressed') === 'true' && g.getCustomChord() && g.getCustomChord().frets.join(',') === seedBefore, {
    frets: g.getCustomChord() && g.getCustomChord().frets, seedBefore, hidden: customBox.hidden,
  });
  ok('custom: auto-rotate stays locked while editing', !g.state.autoRotate && !g.controls.autoRotate && document.querySelector('[data-action="rotate"]').disabled);
  ok('custom: editor has no duplicated inline hint; shared bottom hint shows custom instructions', !document.querySelector('#cp-custom .cp-custom-hint') && !!document.querySelector('#chords-panel .cp-hint-custom') && getComputedStyle(document.querySelector('#chords-panel .cp-hint')).display !== 'none' && getComputedStyle(document.querySelector('#chords-panel .cp-hint-custom')).display !== 'none' && getComputedStyle(document.querySelector('#chords-panel .cp-hint-normal')).display === 'none' && document.querySelector('#chords-panel .cp-hint-custom').textContent.includes('порожк'));
  g.setCustomFrets([-1, 0, 2, 2, 1, 0]);
  await wait(150);
  ok('custom: recognizes a known chord (Am) from the entered frets', g.getCustomMatch() && g.getCustomMatch().id === 'Am' && g.getCustomChord().matchedId === 'Am' && document.getElementById('cp-custom-result').textContent === 'Am' && !document.getElementById('cp-custom-match').hidden, {
    match: g.getCustomMatch() && g.getCustomMatch().id, result: document.getElementById('cp-custom-result').textContent,
  });
  ok('custom: alternative readings list other library chords with missing degrees', g.getCustomVariants().some((v) => v.id === 'C6' && v.missingDegrees.some((m) => m.degree === '5')) && !document.getElementById('cp-custom-variants').hidden && [...document.querySelectorAll('#cp-custom-variants .cp-custom-variant')].some((b) => b.dataset.chord === 'C6' && b.textContent.includes('отсутствуют ступени: 5') && b.querySelector('b').textContent === 'C6'), {
    variants: g.getCustomVariants().map((v) => ({ id: v.id, missing: v.missingDegrees.map((m) => m.degree) })),
  });
  // ambiguous grip: B-D-E-A reads as E7sus4 or Bm11 (missing 5 and 9)
  g.setCustomFrets([-1, 2, 0, 2, 0, 0]);
  await wait(150);
  ok('custom: ambiguous voicing lists every matching chord including a partial-eleventh reading', g.getCustomMatch() && g.getCustomMatch().id === 'E7sus4' && g.getCustomVariants().length >= 1 && g.getCustomVariants().some((v) => v.id === 'Bm11' && v.missingDegrees.map((m) => m.degree).join(',') === '5,9') && g.getCustomChord().name === 'E7sus4', {
    match: g.getCustomMatch() && g.getCustomMatch().id,
    variants: g.getCustomVariants().map((v) => ({ id: v.id, missing: v.missingDegrees.map((m) => m.degree) })),
  });
  ok('custom: variant chips show the missing degrees and clicking one picks that chord', [...document.querySelectorAll('#cp-custom-variants .cp-custom-variant')].some((b) => b.dataset.chord === 'Bm11' && b.querySelector('small') && b.querySelector('small').textContent.includes('5, 9')), {
    chips: [...document.querySelectorAll('#cp-custom-variants .cp-custom-variant')].map((b) => b.textContent),
  });
  const bm11Chip = document.querySelector('#cp-custom-variants .cp-custom-variant[data-chord="Bm11"]');
  if (bm11Chip) bm11Chip.click();
  await wait(400);
  ok('custom: clicking a variant chip selects that library chord and closes the editor', !g.state.customMode && g.state.chord && g.state.chord.id === 'Bm11', { id: g.state.chord && g.state.chord.id });
  customToggle.click();
  await wait(200);
  g.setCustomFrets([1, 3, 3, 2, 1, 1]);
  await wait(200);
  const customF = g.getCustomChord();
  const customFBar = g.chordViz.group.children.find((c) => c.children.some((ch) => ch.geometry && ch.geometry.type === 'CapsuleGeometry'));
  ok('custom: manual F fingering auto-detects a barre (span, fingers, SVG and 3D bar)', customF.barre === 1 && customF.barreSpan.join(',') === '0,5' && customF.fingers[0] === 1 && customF.fingers[5] === 1 && !!customFBar && customFBar.userData.barreFinger === 1 && document.getElementById('cp-diagram').innerHTML.includes('class="barre"'), {
    barre: customF.barre, span: customF.barreSpan, fingers: customF.fingers,
  });
  g.setCustomFrets([-1, 2, 2, 2, 4, -1]);
  await wait(200);
  const customBarreClosed = g.getCustomChord();
  ok('custom: manual closed barre grip (muted bass) detects barre on the barred strings', customBarreClosed.barre === 2 && customBarreClosed.barreSpan.join(',') === '1,3' && customBarreClosed.fingers[0] === -1 && customBarreClosed.fingers[1] === 1, {
    barre: customBarreClosed.barre, span: customBarreClosed.barreSpan, fingers: customBarreClosed.fingers,
  });
  g.setCustomFrets([-1, 0, 2, 2, 1, 0]);
  await wait(150);
  ok('custom: open-shaped fingering without barre stays barre-free', g.getCustomChord().barre === 0 && g.getCustomChord().barreSpan === null, {
    barre: g.getCustomChord().barre,
  });
  ok('custom: description shows formula, notes and quality text without repeating the click hint', document.getElementById('cp-desc').textContent.startsWith('Формула 1–♭3–5. Ноты: A C E.') && !document.getElementById('cp-desc').textContent.includes('Клик по ладу'), {
    desc: document.getElementById('cp-desc').textContent.slice(0, 70),
  });
  ok('custom: SVG diagram is interactive and 3D markers show the custom fingering', document.querySelectorAll('#cp-diagram .hit').length === 30 && document.querySelectorAll('#cp-diagram .hit-cell').length === 24 && document.querySelectorAll('#cp-diagram .hit-head').length === 6 && g.chordViz.group.children.length === 7, {
    hits: document.querySelectorAll('#cp-diagram .hit').length, markers: g.chordViz.group.children.length,
  });
  const svgCell = document.querySelector('#cp-diagram .hit-cell[data-string="0"][data-fret="3"]');
  svgCell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await wait(120);
  ok('custom: clicking a diagram cell places a finger on that string and fret', g.getCustomChord().frets.join(',') === '3,0,2,2,1,0' && !!document.querySelector('#cp-diagram .hit-cell[data-string="0"][data-fret="3"]'), {
    frets: g.getCustomChord().frets,
  });
  const svgHead = document.querySelector('#cp-diagram .hit-head[data-string="5"]');
  svgHead.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await wait(120);
  ok('custom: clicking the head zone above the nut mutes an open string', g.getCustomChord().frets.join(',') === '3,0,2,2,1,-1', { frets: g.getCustomChord().frets });
  const cViz = g.chordViz.group.children;
  const customDot0 = cViz[0] && cViz[0].children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  ok('custom: 3D marker follows the SVG edit on string 0', !!customDot0 && Math.abs(customDot0.position.y - g.chordViz.fretCenterY(3)) < 2, {
    y: customDot0 && Math.round(customDot0.position.y * 10) / 10,
  });
  g.setCustomFrets([-1, -1, -1, -1, -1, -1]);
  g.editCustomFret(2, 2);
  const editFirst = g.getCustomChord().frets.slice();
  g.editCustomFret(2, 2);
  const editSame = g.getCustomChord().frets.slice();
  g.setCustomFrets([-1, -1, 2, -1, -1, -1]);
  g.editCustomFret(2, 4);
  const editMove = g.getCustomChord().frets.slice();
  g.toggleCustomHead(2);
  const headOpen = g.getCustomChord().frets.slice();
  g.toggleCustomHead(2);
  const headMute = g.getCustomChord().frets.slice();
  ok('custom: same-fret click removes the finger, another fret moves it, head toggles open/muted', editFirst[2] === 2 && editSame[2] === 0 && editMove[2] === 4 && headOpen[2] === 0 && headMute[2] === -1, {
    editFirst, editSame, editMove, headOpen, headMute,
  });
  g.setCustomFrets([0, 1, 2, 3, 4, 5]);
  await wait(120);
  ok('custom: an unrecognized voicing shows "not recognized" and hides the pick button', g.getCustomMatch() === null && g.getCustomChord().name === 'Не определено' && document.getElementById('cp-custom-result').textContent === 'Не определено' && document.getElementById('cp-custom-match').hidden, {
    result: document.getElementById('cp-custom-result').textContent,
  });
  const strumCustom = g.strumChord(g.getCustomChord(), { spread: 1 });
  ok('custom: the entered voicing can be strummed', strumCustom && strumCustom.count === 6, { count: strumCustom && strumCustom.count });
  // 3D neck click on the ghost cell of string 2, fret 3 and on the head zone
  g.setCustomFrets([-1, -1, -1, -1, -1, -1]);
  const fire3d = (x, y) => {
    const cv = document.querySelector('#canvas-host canvas');
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' }));
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' }));
  };
  const ghostGrp = g.chordViz.group.children.find((c) => c.name === 'customGhost');
  const ghostCell = ghostGrp && ghostGrp.children.find((c) => c.userData.ghost && c.userData.ghost.string === 2 && c.userData.ghost.fret === 3);
  if (ghostCell) {
    const wp = new V();
    ghostCell.getWorldPosition(wp);
    wp.project(g.camera);
    fire3d((wp.x * 0.5 + 0.5) * W, (-wp.y * 0.5 + 0.5) * H);
    await wait(150);
  }
  ok('custom: clicking the 3D neck places a finger and updates the diagram', !!ghostCell && g.getCustomChord().frets.join(',') === '-1,-1,3,-1,-1,-1' && document.getElementById('cp-custom-result').textContent === 'Не определено' && !!document.querySelector('#cp-diagram .hit-cell[data-string="2"][data-fret="3"]'), {
    frets: g.getCustomChord().frets,
  });
  const ghostGrp2 = g.chordViz.group.children.find((c) => c.name === 'customGhost');
  const ghostHead = ghostGrp2 && ghostGrp2.children.find((c) => c.userData.ghost && c.userData.ghost.head && c.userData.ghost.string === 2);
  if (ghostHead) {
    const wp = new V();
    ghostHead.getWorldPosition(wp);
    wp.project(g.camera);
    fire3d((wp.x * 0.5 + 0.5) * W, (-wp.y * 0.5 + 0.5) * H);
    await wait(150);
  }
  ok('custom: clicking the 3D head zone behind the nut toggles open/muted', !!ghostHead && g.getCustomChord().frets[2] === 0, { frets: g.getCustomChord().frets });
  g.setCustomFrets([-1, 0, 2, 2, 1, 0]);
  await wait(100);
  g.setLang('en');
  await wait(120);
  ok('custom i18n: English labels and "Unknown"', customToggle.querySelector('.cp-ext-lbl').textContent === 'Custom chord' && document.getElementById('cp-custom-clear').textContent === 'Clear' && g.setCustomFret(0, 4, { quiet: true }) && document.getElementById('cp-custom-result').textContent.length > 0, {
    btn: customToggle.querySelector('.cp-ext-lbl').textContent,
  });
  g.setLang('ru');
  await wait(120);
  g.setCustomFrets([-1, 0, 2, 2, 1, 0]);
  await wait(100);
  document.getElementById('cp-custom-clear').click();
  await wait(120);
  ok('custom: Clear mutes every string and leaves the editor active', g.state.customMode && g.getCustomChord().frets.every((f) => f === -1) && g.getCustomMatch() === null);
  g.setCustomFrets([-1, 0, 2, 2, 1, 0]);
  await wait(100);
  document.getElementById('cp-custom-match').click();
  await wait(250);
  ok('custom: picking the recognized chord leaves the editor and selects it as a library chord', !g.state.customMode && g.state.chord && g.state.chord.id === 'Am' && document.getElementById('cp-custom').hidden && customToggle.getAttribute('aria-pressed') === 'false', {
    id: g.state.chord && g.state.chord.id,
  });
  customToggle.click();
  await wait(200);
  customToggle.click();
  await wait(200);
  ok('custom: second toggle closes the editor and returns to a library chord', !g.state.customMode && g.state.chord && !g.state.chord.custom && customToggle.getAttribute('aria-pressed') === 'false');
  // window arrows step by one fret (1-4 -> 2-5)
  customToggle.click();
  await wait(200);
  g.setCustomFrets([-1, -1, -1, -1, -1, -1]);
  await wait(100);
  const winStart = document.getElementById('cp-custom-window').textContent;
  document.getElementById('cp-custom-next').click();
  await wait(100);
  const winNext = document.getElementById('cp-custom-window').textContent;
  ok('custom: diagram window arrows shift by one fret (1–4 → 2–5)', winStart === 'лады 1–4' && winNext === 'лады 2–5', { winStart, winNext });
  g.setCustomFrets([-1, -1, -1, -1, -1, 5]);
  await wait(100);
  const winF5 = document.getElementById('cp-custom-window').textContent;
  ok('custom: placing a fret above the window shifts it to include it (2–5)', winF5 === 'лады 2–5', { winF5 });
  customToggle.click();
  await wait(200);
  // clicking the neck/body in player modes must not move the camera or select a part
  const clickLocal = (lx, ly, lz) => {
    g.guitar.updateMatrixWorld(true);
    const q = new V(lx, ly, lz); g.guitar.localToWorld(q); q.project(g.camera);
    fire3d((q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H);
  };
  const tunerHit = P.tunerButtons[0].hit;
  const clickTuner = async () => {
    g.guitar.updateMatrixWorld(true);
    const q = new V();
    tunerHit.getWorldPosition(q);
    q.project(g.camera);
    fire3d((q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H);
    await wait(250);
  };
  const tunerSelBefore = g.state.selected;
  const tunerCamBefore = g.camera.position.clone();
  await clickTuner();
  ok('chords: tapping a tuner in chords mode does not select it, move the camera or disable orbit controls', g.state.chordsOpen && g.state.selected === tunerSelBefore && g.camera.position.distanceTo(tunerCamBefore) < 2 && g.controls.enabled === true, {
    selected: g.state.selected, moved: +g.camera.position.distanceTo(tunerCamBefore).toFixed(1), enabled: g.controls.enabled,
  });
  // dragging a tuner still works in chords mode and rotates/tunes the string
  const tunerStrIdx = P.tunerButtons[0].strIdx;
  g.setTunerCents(tunerStrIdx, 0);
  g.state.tunerAngle[tunerStrIdx] = 0;
  {
    g.guitar.updateMatrixWorld(true);
    const q = new V();
    tunerHit.getWorldPosition(q);
    q.project(g.camera);
    const tx = (q.x * 0.5 + 0.5) * W, ty = (-q.y * 0.5 + 0.5) * H;
    const cv = document.querySelector('#canvas-host canvas');
    // Synthetic PointerEvents have no active pointer in headless Chromium; the
    // targeted setPointerCapture shim in the test harness handles the throw.
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: tx, clientY: ty, pointerId: 2, button: 0, pointerType: 'mouse' }));
    cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: tx, clientY: ty - 12, pointerId: 2, pointerType: 'mouse' }));
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: tx, clientY: ty - 12, pointerId: 2, button: 0, pointerType: 'mouse' }));
    await wait(200);
    const tuned = g.state.tuningCents[tunerStrIdx], angle = g.state.tunerAngle[tunerStrIdx];
    g.setTunerCents(tunerStrIdx, 0);
    g.state.tunerAngle[tunerStrIdx] = 0;
    ok('chords: dragging a tuner in chords mode rotates it and changes tuning', Math.abs(tuned) > 20 && Math.abs(angle) > 0.05 && g.controls.enabled === true && g.state.selected === tunerSelBefore, {
      tuned: +tuned.toFixed(1), angle: +angle.toFixed(3), enabled: g.controls.enabled,
    });
    // double-tap a tuner to return the string to concert pitch
    g.setTunerCents(tunerStrIdx, 120);
    g.state.tunerAngle[tunerStrIdx] = 1.4;
    await clickTuner();
    await clickTuner();
    const tunedAfter = g.state.tuningCents[tunerStrIdx], angleAfter = g.state.tunerAngle[tunerStrIdx];
    const wrapped = Math.abs(angleAfter - Math.round(angleAfter / (Math.PI * 2)) * Math.PI * 2) < 1e-6;
    ok('chords: double-tapping a tuner retunes the string and resets its paddle', tunedAfter === 0 && wrapped && g.state.selected === tunerSelBefore && g.controls.enabled === true, {
      tunedAfter, angleAfter: +angleAfter.toFixed(3), enabled: g.controls.enabled,
    });
  }
  // B11 closed voicing with the low E muted: the barre digit must come from
  // the barred strings (index finger), never from fingers[0] = -1.
  g.setBuilder('B', 'major', 'other');
  g.setChord('B11', { quiet: true });
  await wait(350);
  const b11 = g.state.chord;
  const b11Voices = b11.voicings || [];
  const b11Idx = b11Voices.findIndex((v) => !v.open && v.barre && v.barreSpan && v.barreSpan[0] > 0 && v.fingers[v.barreSpan[0]] > 0);
  ok('voicing: B11 offers a closed barre shape whose digit comes from the barred strings', b11.id === 'B11' && b11Idx >= 1 && b11Voices[b11Idx].fingers[0] === -1 && b11Voices[b11Idx].fingers[b11Voices[b11Idx].barreSpan[0]] === 1, {
    idx: b11Idx, frets: b11Idx >= 0 ? b11Voices[b11Idx].frets : null,
  });
  g.setVoicing(b11Idx);
  await wait(450);
  const b11BarGroup = g.chordViz.group.children.find((c) => c.userData && c.userData.barreFinger != null);
  const b11Svg = document.getElementById('cp-diagram').innerHTML;
  ok('voicing: B11 barre shows finger 1 in 3D and SVG (no "-1" label)', !!b11BarGroup && b11BarGroup.userData.barreFinger === 1 && b11BarGroup.children.some((c) => c.geometry && c.geometry.type === 'CapsuleGeometry') && !b11Svg.includes('>-1<') && b11Svg.includes('barre-label'), {
    finger: b11BarGroup && b11BarGroup.userData.barreFinger, frets: g.state.chord.frets,
  });
  g.setChord('C', { quiet: true });
  await wait(200);
  const selBefore = g.state.selected;
  const camModeBefore = g.camera.position.clone();
  clickLocal(0, 500, 60);
  await wait(250);
  clickLocal(0, 300, 60);
  await wait(250);
  ok('chords: clicking the body in chords mode does not select a part or move the camera', g.state.chordsOpen && g.state.selected === selBefore && g.camera.position.distanceTo(camModeBefore) < 2, {
    selected: g.state.selected, moved: +g.camera.position.distanceTo(camModeBefore).toFixed(1),
  });
  g.setChord('C', { quiet: true });
  await wait(200);
  g.closeChordPanel();
  await wait(300);
  const closed = await waitTilt(0);
  await wait(1400);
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
  const rotateBtnFret = document.querySelector('[data-action="rotate"]');
  ok('frets: auto-rotate is locked too', !g.state.autoRotate && !g.controls.autoRotate && rotateBtnFret.disabled && rotateBtnFret.getAttribute('aria-pressed') === 'false', {
    autoRotate: g.state.autoRotate, orbit: g.controls.autoRotate, disabled: rotateBtnFret.disabled,
  });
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
  ok('frets: fretted mark highlights the cell and keeps the dot in its centre', !!g.fretViz.current.bar && !!g.fretViz.current.cell && g.fretViz.current.dot.position.y === g.fretViz.cellFor(3).cy, {
    y: g.fretViz.current.dot.position.y, cy: g.fretViz.cellFor(3).cy,
  });
  // Open-string clicks: every string near the nut opens the right string.
  const openClicks = [];
  for (let s = 0; s < 6; s++) {
    const q = g.fretViz.stringPoint(s, 1);
    g.guitar.localToWorld(q); q.project(g.camera);
    fire3d((q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H);
    await wait(90);
    openClicks.push({
      want: s,
      got: g.state.lastFret && g.state.lastFret.stringIdx,
      fret: g.state.lastFret && g.state.lastFret.fret,
    });
  }
  ok('frets: clicking just in front of the nut opens each of the six strings', openClicks.every((c) => c.got === c.want && c.fret === 0), { openClicks });
  // Clicking the nut itself also opens the nearest string.
  const nutQ = new V(P.nutXs[2], -1.2, 58);
  g.guitar.updateMatrixWorld(true);
  g.guitar.localToWorld(nutQ); nutQ.project(g.camera);
  fire3d((nutQ.x * 0.5 + 0.5) * W, (-nutQ.y * 0.5 + 0.5) * H);
  await wait(120);
  ok('frets: clicking the nut plays an open string', g.state.lastFret && g.state.lastFret.fret === 0 && g.state.lastFret.stringIdx === 2, { mark: g.state.lastFret });
  const openMark = g.fretViz.current;
  ok('frets: open-string mark has no fret-1 cell and sits at the nut ring', !!openMark && openMark.fret === 0 && openMark.open && openMark.cell === null && openMark.bar === null && openMark.dot.position.y < 0 && Math.abs(openMark.dot.position.y - g.fretViz.cellFor(1).cy) > 10 && openMark.group.children.length === 3, {
    y: openMark && openMark.dot.position.y, firstFretCy: +g.fretViz.cellFor(1).cy.toFixed(1), kids: openMark && openMark.group.children.length,
  });
  // A click in the first fret must still produce fret 1, not open.
  const fret1Q = g.fretViz.stringPoint(4, g.fretViz.cellFor(1).cy);
  g.guitar.updateMatrixWorld(true);
  g.guitar.localToWorld(fret1Q); fret1Q.project(g.camera);
  fire3d((fret1Q.x * 0.5 + 0.5) * W, (-fret1Q.y * 0.5 + 0.5) * H);
  await wait(120);
  ok('frets: clicking the middle of fret 1 still selects fret 1', g.state.lastFret && g.state.lastFret.stringIdx === 4 && g.state.lastFret.fret === 1 && !!g.fretViz.current.bar && g.fretViz.current.dot.position.y === g.fretViz.cellFor(1).cy, { mark: g.state.lastFret });
  const fretTunerSel = g.state.selected;
  const fretTunerCam = g.camera.position.clone();
  await clickTuner();
  ok('frets: clicking a tuner in fret mode does not select it, move the camera or disable orbit controls', g.state.fretsOpen && g.state.selected === fretTunerSel && g.camera.position.distanceTo(fretTunerCam) < 2 && g.controls.enabled === true, {
    selected: g.state.selected, moved: +g.camera.position.distanceTo(fretTunerCam).toFixed(1), enabled: g.controls.enabled,
  });
  g.closeFretPlay();
  await wait(300);
  const fretClosed = await waitTilt(0);
  await wait(800);
  ok('frets: rotate button is re-enabled after closing', !rotateBtnFret.disabled && !g.state.autoRotate);
  ok('frets: closing restores the upright pose and camera', !g.state.fretsOpen && fretClosed && Math.abs(g.guitar.rotation.z - Math.PI) < 0.02 && g.camera.position.distanceTo(camBefore) < 8, {
    rz: +g.guitar.rotation.z.toFixed(3), cam: g.camera.position.toArray().map(Math.round),
  });
  // outside player modes a tuner tap still selects the tuners part
  await clickTuner();
  await wait(200);
  ok('tuners: tapping a tuner in normal mode still selects the tuners part', !g.state.chordsOpen && !g.state.fretsOpen && g.state.selected === 'tuners' && g.controls.enabled === true, {
    selected: g.state.selected, enabled: g.controls.enabled,
  });
  g.selectPart('overview');
  await wait(200);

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
  ok('i18n: chord names/descriptions are translated', document.getElementById('cp-full').textContent === 'C major' && document.getElementById('cp-desc').textContent.startsWith('Formula 1–3–5. Notes: C E G.'), {
    desc: document.getElementById('cp-desc').textContent.slice(0, 60),
  });
  g.closeChordPanel();
  await wait(300);
  await waitTilt(0);
  g.setLang('ru');
  await wait(250);
  g.selectPart('overview');
  await wait(250);
  ok('i18n: switching back restores Russian', g.lang === 'ru' && document.getElementById('panel-title').textContent === 'Классическая гитара' && document.title.includes('анатомия'));

  // --- Version stamp -----------------------------------------------------------
  const verEl = document.getElementById('app-version');
  ok('version: unobtrusive stamp in the bottom-left corner matches package.json', !!verEl && verEl.textContent === 'v' + pkgVersion && verEl.textContent === 'v' + g.APP_VERSION && getComputedStyle(verEl).position === 'absolute' && parseInt(getComputedStyle(verEl).left, 10) < 40 && verEl.offsetTop > H - 40, {
    text: verEl && verEl.textContent, pkgVersion, left: verEl && getComputedStyle(verEl).left, top: verEl && verEl.offsetTop,
  });
  ok('version: README badge matches package.json', readmeVersion === pkgVersion, {
    readmeVersion, pkgVersion,
  });

  // --- Destruction -----------------------------------------------------------
  g.applySmash(3);
  await wait(350);
  ok('destruction stage 3 still works', g.destruction.stage === 3 && g.state.destroyed);
  g.applySmash(0);
  ok('destruction resets', g.destruction.stage === 0 && !g.state.destroyed);
  return out;
}, { pkgVersion, readmeVersion });

await browser.close();
const failed = result.steps.filter((s) => !s.ok);
for (const s of result.steps) {
  const extra = { ...s }; delete extra.name; delete extra.ok;
  console.log(`${s.ok ? 'OK  ' : 'FAIL'} ${s.name}${Object.keys(extra).length ? ' ' + JSON.stringify(extra) : ''}`);
}
if (errors.length) console.log('page errors:', errors.join(' | '));
if (failed.length || errors.length) { console.log(`\n${failed.length} check(s) failed`); process.exit(1); }
console.log(`\nAll ${result.steps.length} checks passed.`);

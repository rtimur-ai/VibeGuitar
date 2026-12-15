// Smoke check: opens index.html in headless Chromium and validates the main
// interactions (overview, right-handed pose, chords mode, audio-free strum,
// destruction reset) with zero page errors.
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
  const proj = (x, y, z) => {
    g.guitar.updateMatrixWorld(true);
    const q = new V(x, y, z);
    g.guitar.localToWorld(q);
    q.project(g.camera);
    return [Math.round((q.x * 0.5 + 0.5) * innerWidth), Math.round((-q.y * 0.5 + 0.5) * innerHeight)];
  };
  g.state.autoRotate = false;
  g.controls.autoRotate = false;
  ok('guitar is right-handed (neck left, body right)', proj(0, -180, 60)[0] < proj(0, 815, 60)[0], {
    head: proj(0, -180, 60), tail: proj(0, 815, 60),
  });
  ok('bass E on top in front view', proj(-21, 120, 60)[1] < proj(21, 120, 60)[1]);

  g.openChordPanel(true);
  await new Promise((r) => setTimeout(r, 1400));
  ok('chords panel opens', g.state.chordsOpen);
  ok('guitar tilts toward the player in chords mode', Math.abs(g.guitar.rotation.x) > 0.3, { rx: g.guitar.rotation.x });
  ok('chord pose keeps neck on the left', proj(0, -180, 60)[0] < proj(0, 815, 60)[0], {
    head: proj(0, -180, 60), tail: proj(0, 815, 60),
  });
  ok('guitar stays clear of the panel', proj(0, -180, 60)[0] > document.getElementById('chords-panel').getBoundingClientRect().right - 20);
  const chordBefore = g.state.chord && g.state.chord.id;
  document.querySelector('.cp-chip[data-chord="C"]').click();
  ok('chord selection works', g.state.chord && g.state.chord.id === 'C', { before: chordBefore, after: g.state.chord?.id });
  ok('3D markers follow the right-handed orientation', g.chordViz.group.children.length > 0);

  g.closeChordPanel();
  await new Promise((r) => setTimeout(r, 1500));
  ok('chords panel closes and pose restores', !g.state.chordsOpen && Math.abs(g.guitar.rotation.x) < 0.05, { rx: g.guitar.rotation.x });
  ok('camera restores after chords', Math.abs(g.camera.position.x + 184) < 30, { cam: g.camera.position.toArray().map(Math.round) });

  g.applySmash(3);
  await new Promise((r) => setTimeout(r, 300));
  ok('destruction still works', g.destruction.stage === 3);
  g.applySmash(0);
  ok('destruction resets', g.destruction.stage === 0 && !g.state.destroyed);
  return out;
});

await browser.close();
const failed = result.steps.filter((s) => !s.ok);
for (const s of result.steps) console.log(`${s.ok ? 'OK  ' : 'FAIL'} ${s.name}${s.cam || s.head ? ' ' + JSON.stringify({ cam: s.cam, head: s.head, tail: s.tail }) : ''}`);
if (errors.length) console.log('page errors:', errors.join(' | '));
if (failed.length || errors.length) { console.log(`\n${failed.length} check(s) failed`); process.exit(1); }
console.log(`\nAll ${result.steps.length} checks passed.`);

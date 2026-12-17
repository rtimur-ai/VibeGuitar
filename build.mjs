import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// Prefer a local install (`npm install`), fall back to a shared tooling dir.
async function loadEsbuild() {
  try {
    return await import('esbuild');
  } catch {
    const fallback = '/tmp/guitar-build/node_modules/esbuild/lib/main.js';
    if (fs.existsSync(fallback)) {
      const m = await import(fallback);
      return m.default ?? m;
    }
    throw new Error('esbuild is not installed. Run `npm install` first.');
  }
}
const esbuild = await loadEsbuild();

// Version sync: package.json is the single source of truth. Propagate it to
// src/version.js (runtime stamp + check.mjs) and the README badge before bundling.
const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(pkgVersion)) throw new Error(`Invalid package.json version: ${pkgVersion}`);
const versionPath = path.join(root, 'src/version.js');
const versionSrc = fs.readFileSync(versionPath, 'utf8');
const versionNext = versionSrc.replace(/export const APP_VERSION = '[^']*';/, `export const APP_VERSION = '${pkgVersion}';`);
if (versionNext === versionSrc) {
  if (!versionSrc.includes(`export const APP_VERSION = '${pkgVersion}';`)) throw new Error('src/version.js: APP_VERSION pattern not found');
} else {
  fs.writeFileSync(versionPath, versionNext);
}
const readmePath = path.join(root, 'README.md');
if (fs.existsSync(readmePath)) {
  const readme = fs.readFileSync(readmePath, 'utf8');
  const readmeNext = readme.replace(/version-\d+\.\d+\.\d+-e2b06a/, `version-${pkgVersion}-e2b06a`);
  if (readmeNext === readme) {
    if (!readme.includes(`version-${pkgVersion}-e2b06a`)) throw new Error('README.md: version badge pattern not found');
  } else {
    fs.writeFileSync(readmePath, readmeNext);
  }
}

const out = await esbuild.build({
  entryPoints: [path.join(root, 'src/app.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  loader: { '.js': 'js' },
  nodePaths: [path.join(root, 'node_modules'), '/tmp/guitar-build/node_modules'],
});
const js = out.outputFiles[0].text;
const css = fs.readFileSync(path.join(root, 'src/style.css'), 'utf8');
const fonts = fs.existsSync(path.join(root, 'src/fonts.css')) ? fs.readFileSync(path.join(root, 'src/fonts.css'), 'utf8') : '';
let html = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
html = html
  .replace('/*FONTS*/', () => fonts)
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('built index.html', (html.length / 1024).toFixed(1), 'KB');

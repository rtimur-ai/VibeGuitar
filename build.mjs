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

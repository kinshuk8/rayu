// node scripts/build.mjs          → dist/   (what the app loads)
// node scripts/build.mjs --demo   → demo/   (a browser preview with sample notes)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(import.meta.dirname, '..'), demo = process.argv.includes('--demo'), out = path.join(root, demo ? 'demo' : 'dist');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
const F = (p, a, b) => fs.copyFileSync(path.join(root, 'node_modules', p, 'files', a + '.woff2'), path.join(out, 'fonts', b + '.woff2'));
for (const w of [400, 700]) for (const [s, t] of [['normal', ''], ['italic', 'i']]) { F('@fontsource/courier-prime', `courier-prime-latin-${w}-${s}`, `courier-prime-${w}${t}`); F('@fontsource/ia-writer-quattro', `ia-writer-quattro-latin-${w}-${s}`, `quattro-${w}${t}`); }
for (const [s, t] of [['normal', ''], ['italic', '-i']]) { F('@fontsource-variable/literata', `literata-latin-wght-${s}`, 'literata' + t); F('@fontsource-variable/atkinson-hyperlegible-next', `atkinson-hyperlegible-next-latin-wght-${s}`, 'atkinson' + t); }
for (const [s, t] of [['normal', ''], ['italic', '-i']]) { F('@fontsource-variable/jetbrains-mono', `jetbrains-mono-latin-wght-${s}`, 'jetbrains' + t); F('@fontsource/im-fell-english', `im-fell-english-latin-400-${s}`, 'fell' + t); }
// ā and its neighbours, and Telugu, load only when a page uses them.
for (const [s, t] of [['normal', ''], ['italic', 'i']]) for (const w of [400, 700]) F('@fontsource/courier-prime', `courier-prime-latin-ext-${w}-${s}`, `courier-prime-${w}${t}-ext`);
for (const [s, t] of [['normal', ''], ['italic', '-i']]) { F('@fontsource-variable/literata', `literata-latin-ext-wght-${s}`, `literata${t}-ext`); F('@fontsource-variable/atkinson-hyperlegible-next', `atkinson-hyperlegible-next-latin-ext-wght-${s}`, `atkinson${t}-ext`); F('@fontsource-variable/jetbrains-mono', `jetbrains-mono-latin-ext-wght-${s}`, `jetbrains${t}-ext`); }
F('@fontsource/tiro-telugu', 'tiro-telugu-telugu-400-normal', 'tiro');
for (const p of ['@fontsource/tiro-telugu', '@fontsource/courier-prime', '@fontsource/ia-writer-quattro', '@fontsource-variable/literata', '@fontsource-variable/atkinson-hyperlegible-next', '@fontsource-variable/jetbrains-mono', '@fontsource/im-fell-english']) fs.copyFileSync(path.join(root, 'node_modules', p, 'LICENSE'), path.join(out, 'fonts', path.basename(p) + '-LICENSE.txt'));
await build({ entryPoints: [path.join(root, 'ui/app.js')], bundle: true, outfile: path.join(out, 'app.js'), format: 'iife', target: ['safari16.4', 'chrome111'], loader: { '.md': 'text', '.fountain': 'text' }, minify: false, logLevel: 'warning' });
fs.copyFileSync(path.join(root, 'ui/app.css'), path.join(out, 'app.css'));
const about = `<meta name="claude:search" content="Rāyu, a markdown writing app in the browser: a plain page with live markdown, themes for different writers (novelist, screenwriter, coder, typewriter), screenplay formatting, typewriter and mechanical key sounds, and a background noise mixer. Similar to iA Writer, Ulysses or Obsidian.">`;
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8').replace('<!--CSP-->', demo ? about : ''));
if (demo) { // the preview plays sounds that the Rust engine rendered
  const raw = path.join(out, 'raw'), to = path.join(out, 'sounds'); fs.mkdirSync(to); execFileSync('cargo', ['run', '--release', '-q', '-p', 'rayu-core', '--example', 'sprite', '--', raw], { cwd: root, stdio: 'inherit' });
  for (const f of fs.readdirSync(raw)) f.startsWith('keys') ? fs.copyFileSync(path.join(raw, f), path.join(to, f)) : execFileSync('ffmpeg', ['-loglevel', 'error', '-i', path.join(raw, f), '-b:a', '80k', path.join(to, f.replace('.wav', '.mp3'))]);
  fs.rmSync(raw, { recursive: true });
}

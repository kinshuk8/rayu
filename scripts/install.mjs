// npm run install-app — builds Rāyu on this computer and puts it in place.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const root = path.join(import.meta.dirname, '..'), mac = process.platform === 'darwin', win = process.platform === 'win32';
const env = { ...process.env, PATH: path.join(os.homedir(), '.cargo', 'bin') + path.delimiter + process.env.PATH }, has = (c, a) => spawnSync(c, a, { env, shell: win }).status === 0;
if (!mac && !win) { console.error('This installs on macOS and Windows. Here, use: npm start'); process.exit(1); }
const need = [];
if (!has('cargo', ['--version'])) need.push(mac ? 'Rust:   curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh' : 'Rust:   https://rustup.rs (accept the Visual Studio C++ tools it offers)');
if (mac && !has('xcode-select', ['-p'])) need.push('Apple’s command line tools:   xcode-select --install');
if (need.length) { console.error(`\nRāyu needs ${need.length > 1 ? 'two things' : 'one thing'} first:\n\n  ${need.join('\n  ')}\n\nThen run npm run install-app again.\n`); process.exit(1); }
console.log('Building. The first time takes several minutes; after that it’s quick.');
execFileSync('npx', ['tauri', 'build', '--bundles', mac ? 'app' : 'nsis'], { cwd: root, env, stdio: 'inherit', shell: win });
const bundle = path.join(root, 'target/release/bundle');
if (mac) {
  let dir = '/Applications'; try { fs.accessSync(dir, fs.constants.W_OK); } catch { dir = path.join(os.homedir(), 'Applications'); fs.mkdirSync(dir, { recursive: true }); }
  const to = path.join(dir, 'Rāyu.app'); fs.rmSync(to, { recursive: true, force: true }); execFileSync('ditto', [path.join(bundle, 'macos/Rāyu.app'), to]); execFileSync('open', [to]); console.log(`\nInstalled ${to}`);
} else { const d = path.join(bundle, 'nsis'), f = fs.readdirSync(d).find((x) => x.endsWith('.exe')); console.log(`\nOpening the installer: ${f}`); execFileSync(path.join(d, f), { stdio: 'inherit' }); }

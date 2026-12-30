// The page talks to one small interface. In the app that's Rust;
// in a plain browser it's this in-memory stand-in, kept in localStorage.
import { searchTexts, backlinksIn, stem, cleanName } from './names.js';
import { SAMPLES } from './samples.js';

function browserStore() {
  const KEY = 'rayu.demo', images = {}; let files, folders;
  try { ({ files, folders } = JSON.parse(localStorage.getItem(KEY))); } catch { /* first visit or storage is off */ }
  if (!files) { files = {}; folders = []; SAMPLES.forEach(([p, text], i) => { files[p] = { text, mtime: Date.now() - i * 6e4 }; const d = p.split('/').slice(0, -1).join('/'); if (d && !folders.includes(d)) folders.push(d); }); }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ files, folders })); } catch { /* demo still works for this visit */ } };
  const free = (dir, name, ext = '.md') => { const b = cleanName(name) || 'Untitled'; for (let i = 1; ; i++) { const p = (dir ? dir + '/' : '') + b + (i > 1 ? ' ' + i : '') + ext; if (!files[p] && !folders.includes(p)) return p; } };
  const texts = () => Object.entries(files).map(([path, f]) => ({ path, text: f.text }));
  const swap = (from, to) => { for (const k of Object.keys(files)) if (k === from || k.startsWith(from + '/')) { files[to + k.slice(from.length)] = files[k]; delete files[k]; } folders = folders.map((d) => d === from || d.startsWith(from + '/') ? to + d.slice(from.length) : d); keep(); };
  return {
    platform: 'web',
    info: async () => ({ root: 'browser', name: 'Sample library' }),
    list: async () => [...folders.map((path) => ({ path, type: 'folder' })), ...Object.entries(files).map(([path, f]) => ({ path, type: 'note', mtime: f.mtime }))],
    previews: async () => Object.entries(files).map(([path, f]) => ({ path, text: f.text.slice(0, 420), words: f.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length })),
    read: async (p) => { if (!files[p]) throw new Error('That file is no longer there'); return { ...files[p] }; },
    write: async (p, text) => { files[p] = { text, mtime: Date.now() }; keep(); return { path: p, mtime: files[p].mtime }; },
    create: async (dir, name = 'Untitled', text = '', script = false) => { const p = free(dir, name, script ? '.fountain' : '.md'); files[p] = { text, mtime: Date.now() }; keep(); return p; },
    mkdir: async (dir, name) => { const p = free(dir, name, ''); folders.push(p); keep(); return p; },
    rename: async (p, name) => {
      const c = cleanName(name); if (!c) throw new Error('A name needs at least one letter or number');
      const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '', isNote = !!files[p], to = dir + c + (isNote ? p.slice(p.lastIndexOf('.')) : '');
      if (to === p) return { path: p, links: 0 }; if (files[to] || folders.includes(to)) throw new Error(`“${c}” already exists in this folder`);
      let links = 0; if (isNote) for (const f of Object.values(files)) { const n = f.text.replaceAll(`[[${stem(p)}`, `[[${c}`); if (n !== f.text) { f.text = n; links++; } }
      swap(p, to); return { path: to, links };
    },
    move: async (p, dir) => { if (dir === p || dir.startsWith(p + '/')) throw new Error('A folder can’t go inside itself'); const to = (dir ? dir + '/' : '') + p.split('/').pop(); if (to !== p && (files[to] || folders.includes(to))) throw new Error('That name already exists in that folder'); if (to !== p) swap(p, to); return to; },
    trash: async (p) => { for (const k of Object.keys(files)) if (k === p || k.startsWith(p + '/')) delete files[k]; folders = folders.filter((d) => d !== p && !d.startsWith(p + '/')); keep(); },
    search: async (q) => searchTexts(texts(), q), backlinks: async (p) => backlinksIn(texts(), p),
    saveImage: async (name, bytes) => { const p = free('attachments', name.replace(/\.\w+$/, '').replace(/[\s()]+/g, '-'), '.' + name.split('.').pop()); images[p] = URL.createObjectURL(new Blob([bytes])); return p; },
    imageURL: (p) => images[p] || '',
    openExternal: async (url) => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.click(); },
    on() {}, flushed() {}, media: null, fonts: async () => [],
  };
}
export const desktop = !!window.__TAURI__;
export const call = async (cmd, args, opts) => { try { return await window.__TAURI__.core.invoke(cmd, args, opts); } catch (e) { throw new Error(typeof e === 'string' ? e : e.message || 'Something went wrong'); } };
const os = window.RAYU_OS;
const native = () => ({
  platform: os, version: window.RAYU_VERSION, info: () => call('info'), suggested: () => call('suggested'), startDefault: () => call('start_default'), choose: () => call('choose'),
  list: () => call('list'), previews: () => call('previews'), read: (path) => call('read', { path }), write: (path, text, seen) => call('write', { path, text, seen }),
  create: (dir, name = 'Untitled', text = '', script = false) => call('create', { dir, name, text, script }), mkdir: (dir, name) => call('mkdir', { dir, name }), rename: (path, name) => call('rename', { path, name }), move: (path, dir) => call('relocate', { path, dir }),
  trash: (path) => call('trash_item', { path }), reveal: (path) => call('reveal', { path }), search: (q) => call('search', { q }), backlinks: (path) => call('backlinks', { path }),
  saveImage: (name, bytes) => call('save_image', bytes, { headers: { name: encodeURIComponent(name) } }), openExternal: (url) => call('open_external', { url }),
  exportFile: (name, ext, bytes) => call('export', bytes, { headers: { name: encodeURIComponent(name), ext } }), fonts: () => call('fonts'),
  media: { shelf: () => call('shelf'), add: (kind, name, bytes, pack = '') => call('media_add', bytes, { headers: { kind, name: encodeURIComponent(name), pack: encodeURIComponent(pack) } }), remove: (kind, name) => call('media_remove', { kind, name }), url: (n) => (os === 'windows' ? 'http://media.localhost/' : 'media://localhost/') + encodeURIComponent(n) },
  print: () => call('print'), flushed: () => call('flushed'),
  on: (name, fn) => window.__TAURI__.event.listen(name, (e) => fn(e.payload)),
  imageURL: (p) => (os === 'windows' ? 'http://lib.localhost/' : 'lib://localhost/') + p.split('/').map(encodeURIComponent).join('/'),
});
export const store = desktop ? native() : browserStore();

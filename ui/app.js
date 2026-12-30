import { store, desktop } from './store.js';
import { h, icon } from './icons.js';
import { stem } from './names.js';
import { Editor, openSearchPanel, undo, redo } from './editor.js';
import { setFocus, refreshLinks, forgetWidths, dry, setBreaks, breaks, kinds } from './live.js';
import { Sound, BOARDS, NOISES, MUSIC } from './sound.js';
import { Timer, PHASES, clock } from './timer.js';
import { Pet, PETS, COATS, draw, still, colours, sizeOf } from './pet.js';
import { toHTML, page } from './render.js';
import { THEMES, BASE, FONTS, PAPERS, LETTERS, CARETS, FOCUS, fontCSS } from './themes.js';
import { isScript, layout as pagesOf, pdf, fdx, scriptHTML, facts, ELEMENTS } from './fountain.js';
import { proseBreaks } from './pages.js';
import { cards, split, join, grown } from './cards.js';
import { mend } from './mend.js';
import * as fresh from './update.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const mac = store.platform === 'darwin' || (!desktop && /Mac|iP/.test(navigator.platform));
const keyName = (s) => mac ? s : s.replace('⌘⇧', 'Ctrl+Shift+').replace('⌘⌥', 'Ctrl+Alt+').replace('⌘', 'Ctrl+');

/* ── Preferences ─────────────────────────────────────────── */
const prefs = {
  theme: 'plain', day: 'plain', dusk: 'night', follow: false, mods: {}, mine: {}, scriptPage: 'letter', motion: true, spell: true,
  board: 'typewriter', volume: 60, sound: true, bell: false, noise: {}, mute: false,
  music: { station: 'dusk', volume: 45, on: false }, timer: { focus: 25, short: 5, long: 15, every: 4, auto: true, chime: true, music: false }, made: { day: '', rounds: 0, words: 0 }, updates: true, asked: 0, offer: {}, later: '', pet: { kind: 'none', coat: 'ink', name: '' }, seen: 0,
  side: innerWidth > 760, panel: null, group: '', sort: 'recent', last: null, pos: {}, targets: {}, closed: {},
};
let returning = false;
try { const was = JSON.parse(localStorage.getItem('rayu.prefs') || localStorage.getItem('platen.prefs.v3')); returning = !!was; Object.assign(prefs, mend(prefs, was, { base: BASE, papers: PAPERS, letters: LETTERS, carets: CARETS, focus: FOCUS, themes: THEMES, pets: PETS, coats: COATS, music: MUSIC })); } catch { /* defaults are fine */ }
let prefTimer;
const keep = () => { clearTimeout(prefTimer); prefTimer = setTimeout(keepNow, 200); };
const keepNow = () => { try { localStorage.setItem('rayu.prefs', JSON.stringify(prefs)); } catch { /* storage is off */ } };
const nightfall = matchMedia('(prefers-color-scheme: dark)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const moving = () => prefs.motion && !calm.matches;
const themeOf = (id) => THEMES[id] || prefs.mine[id] || THEMES.plain;
/** The theme, with whatever the writer has changed on top. */
const look = (id = prefs.theme) => ({ ...BASE, ...themeOf(id), ...prefs.mods[id] });

/* ── State ───────────────────────────────────────────────── */
let entries = [], lib = null, note = null, mtime = null, dirty = false, saving = null, saveTimer, reading = false, dealing = false, failed = false;
const names = () => entries.filter((e) => e.type === 'note').map((e) => stem(e.path));
const findNote = (name) => { const n = name.toLowerCase(); return entries.find((e) => e.type === 'note' && stem(e.path).toLowerCase() === n)?.path; };
const dirOf = (p) => p?.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
const sound = new Sound();

let toastTimer;
function toast(text, action, fn) {
  const t = $('toast'); t.replaceChildren(h('span', {}, text)); if (action) t.append(h('button', { onclick: () => { t.classList.remove('on'); fn(); } }, action));
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), action ? 7000 : 3600);
}
const attempt = async (what, fn) => { try { return await fn(); } catch (e) { toast(`${what}. ${e.message}.`); } };

/* ── Editor ──────────────────────────────────────────────── */
const imageURL = (src) => {
  if (/^(https?|data|blob):/i.test(src)) return src;
  let p = src; try { p = decodeURIComponent(src); } catch { /* keep as typed */ }
  const parts = p.startsWith('/') ? [] : dirOf(note).split('/').filter(Boolean);
  for (const s of p.split('/')) if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s);
  return store.imageURL(parts.join('/'));
};
const ed = new Editor($('editor'), {
  image: imageURL, names, exists: (n) => !!findNote(n), open: follow, addImages, scroll: () => {},
  change(u) { if (loading) return; dirty = true; schedule(); if (u.transactions.some((t) => t.isUserEvent('input') || t.isUserEvent('delete'))) typing(); later(); },
  cursor(u) { moved(u); if (u.docChanged) struck(u); },
});
let loading = false;

function follow({ href, note: name }) {
  if (name) { const p = findNote(name); p ? open(p) : create(dirOf(note), name); return; }
  if (/^(https?|mailto):/i.test(href)) return store.openExternal(href);
  let p = href; try { p = decodeURIComponent(href); } catch { /* as typed */ }
  const hit = findNote(stem(p)); hit ? open(hit) : toast(`No note called “${stem(p)}”`);
}
async function addImages(files, at) {
  const target = note;
  for (const f of files) {
    const p = await attempt('Couldn’t add the image', async () => store.saveImage(f.name || 'pasted.png', new Uint8Array(await f.arrayBuffer()))); if (!p || note !== target) return;
    const up = '../'.repeat(dirOf(note).split('/').filter(Boolean).length), ins = `![${stem(f.name || 'Image').replace(/\.\w+$/, '')}](${up}${p.split('/').map(encodeURIComponent).join('/')})\n`;
    ed.view.dispatch({ changes: { from: Math.min(at, ed.view.state.doc.length), insert: ins }, userEvent: 'input.paste' }); at += ins.length;
  }
}

/* ── Saving ──────────────────────────────────────────────── */
function schedule() { state(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 350); }
async function save() {
  clearTimeout(saveTimer);
  if (saving) await saving;
  if (!dirty || !note) return !failed;
  const path = note, text = ed.text; dirty = false;
  saving = (async () => {
    try {
      const r = await store.write(path, text, mtime); failed = false;
      if (note === path) {
        mtime = r.mtime; const row = entries.find((e) => e.path === path); if (row) row.mtime = r.mtime;
        if (r.conflict) { note = r.path; prefs.last = note; await refresh(); chrome(); toast(`This note was changed by another app. Your version is now “${stem(r.path)}”.`); }
      }
    } catch (e) {
      dirty = true; failed = true; toast(`Couldn’t save “${stem(path)}”. ${e.message}. Your text is still here.`, 'Try again', save);
      clearTimeout(saveTimer); saveTimer = setTimeout(save, 5000);
    }
  })();
  await saving; saving = null; state();
  return !failed;
}
const state = () => { const s = $('saved'); if (s) s.textContent = failed ? 'Not saved' : dirty || saving ? 'Saving' : 'Saved'; };

/* ── Library ─────────────────────────────────────────────── */
async function refresh() {
  entries = await store.list(); tree(); peek();
  ed.view.dispatch({ effects: refreshLinks.of(null) });
}
async function open(path, pos, len) {
  if (note === path && !pos && pos !== 0) { if (dealing) deal(false); if (reading) read(false); ed.view.focus(); return; }
  if (note !== path) {
    if (note && dirty && !(await save())) return;
    const f = await attempt('Couldn’t open that note', () => store.read(path)); if (!f) return;
    if (note) prefs.pos[note] = ed.view.state.selection.main.head;
    note = path; mtime = f.mtime; dirty = failed = false; loading = true; ed.load(f.text, prefs.pos[path] || 0, isScript(path)); loading = false;
    prefs.last = path; keep(); apply(); chrome(); tree(); outline(); paginate(); if (dealing) deck.refresh(); arrive();
    ed.view.scrollDOM.scrollTop = 0;
    if (prefs.pos[path]) requestAnimationFrame(() => { if (note === path) ed.typewriter ? ed.center() : ed.view.dispatch({ scrollIntoView: true }); });
  }
  if (reading) reading && fillReader();
  if (pos != null) { if (dealing) deal(false); if (reading) read(false); ed.goto(pos, len); }
  if (innerWidth <= 760) { prefs.side = false; apply(); }
  if (!reading && !dealing) ed.view.focus();
}
function shut() { if (dealing) deal(false); note = null; mtime = null; dirty = false; prefs.last = null; loading = true; ed.load(''); loading = false; chrome(); tree(); outline(); keep(); }
async function create(dir = prefs.group || dirOf(note), name, script = false) {
  if (dirty && !(await save())) return;
  const p = await attempt('Couldn’t create the note', () => store.create(dir, name || (script ? 'Untitled script' : 'Untitled'), name && !script ? `# ${name}\n\n` : '', script)); if (!p) return;
  if (name && !script) prefs.pos[p] = name.length + 4;
  if (!inGroup(p)) prefs.group = dir;
  await refresh(); if (reading) read(false); await open(p);
  if (!name) { $('title').focus(); $('title').select(); }
}
const remap = (from, to) => {
  for (const k of ['pos', 'targets', 'closed']) for (const p of Object.keys(prefs[k])) if (p === from || p.startsWith(from + '/')) { prefs[k][to + p.slice(from.length)] = prefs[k][p]; delete prefs[k][p]; }
  if (prefs.group === from || prefs.group?.startsWith(from + '/')) prefs.group = to + prefs.group.slice(from.length);
  if (note === from || note?.startsWith(from + '/')) { note = to + note.slice(from.length); prefs.last = note; }
  keep();
};
/** After links are rewritten on disk, pick up the new text of the open note. */
async function resync() {
  if (!note) return; const f = await store.read(note).catch(() => null); if (!f) return;
  if (!dirty) { mtime = f.mtime; if (f.text !== ed.text) { loading = true; ed.patch(f.text); loading = false; outline(); if (dealing) deck.refresh(); } }
}
async function rename(path, name) {
  if (!name.trim() || name.trim() === stem(path)) return path;
  if (dirty && !(await save())) return path;
  const r = await attempt('Couldn’t rename', () => store.rename(path, name)); if (!r) { chrome(); return path; }
  remap(path, r.path); await refresh(); await resync(); chrome();
  if (r.links) toast(`Renamed, and updated links in ${r.links} ${r.links === 1 ? 'note' : 'notes'}`);
  return r.path;
}
async function move(path, dir) {
  if (dirOf(path) === dir) return; if (dirty && !(await save())) return;
  const p = await attempt('Couldn’t move it', () => store.move(path, dir)); if (!p) return; remap(path, p); await refresh(); chrome();
}
async function trash(path) {
  const hasOpen = note === path || note?.startsWith(path + '/'); if (hasOpen && dirty && !(await save())) return;
  const copy = !desktop && entries.some((e) => e.path === path && e.type === 'note') ? await store.read(path) : null;
  const ok = await attempt('Couldn’t move it to the Trash', async () => { await store.trash(path); return true; }); if (!ok) return;
  if (hasOpen) shut(); await refresh();
  copy ? toast(`Deleted “${stem(path)}”`, 'Undo', async () => { await store.write(path, copy.text); await refresh(); open(path); }) : toast(`Moved “${stem(path)}” to the Trash`);
}
async function folder() {
  const p = await attempt('Couldn’t create the folder', () => store.mkdir(prefs.group || '', 'New folder')); if (!p) return;
  if (!prefs.side) { prefs.side = true; apply(); } delete prefs.closed[prefs.group]; await refresh(); editRow(p);
}

/* ── Library: folders, then the sheets in one of them ────── */
let treeEl, sheetsEl, dragging = null, peeks = new Map();
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }), STEP = 60; let shown = STEP, drawn = '', total = 0; // a long list is drawn as far as you've scrolled
const more = () => { if (shown >= total) return false; shown += STEP; sheets(); return true; };
const inGroup = (p) => !prefs.group || p.startsWith(prefs.group + '/');
function sidebar() {
  treeEl = h('div', { id: 'tree', role: 'tree', 'aria-label': 'Folders' }); sheetsEl = h('div', { id: 'list', role: 'listbox', 'aria-label': 'Sheets' });
  sidebar.accept = (el, dir) => { el.ondragover = (e) => { if (dragging == null) return; e.preventDefault(); e.stopPropagation(); el.classList.add('drop'); }; el.ondragleave = () => el.classList.remove('drop'); el.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('drop'); if (dragging) move(dragging, dir); dragging = null; }; };
  const walkKeys = (el, extra) => (e) => {
    const rows = [...el.querySelectorAll('[data-path]')], i = rows.indexOf(document.activeElement); if (i < 0) return; const p = rows[i].dataset.path;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (e.key === 'ArrowDown' && el === sheetsEl && i === rows.length - 1 && more()) return el.querySelectorAll('[data-path]')[i + 1]?.focus(); rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); } else if (extra(e, rows[i], p)) e.preventDefault();
    else if (p && e.key === 'F2') { e.preventDefault(); editRow(p); } else if (p && ((e.key === 'Backspace' && e.metaKey) || e.key === 'Delete')) { e.preventDefault(); trash(p); }
  };
  treeEl.onkeydown = walkKeys(treeEl, (e, r, p) => { const want = { ArrowRight: 'false', ArrowLeft: 'true' }[e.key]; if (want && r.ariaExpanded === want) { fold(p); return true; } if (e.key === 'ArrowRight') { sheetsEl.querySelector('[data-path]')?.focus(); return true; } });
  sheetsEl.onscroll = () => { if (sheetsEl.scrollTop + sheetsEl.clientHeight * 2 > sheetsEl.scrollHeight) more(); };
  sheetsEl.onkeydown = walkKeys(sheetsEl, (e) => { if (e.key === 'ArrowLeft') { treeEl.querySelector('.open')?.focus(); return true; } });
  const plus = (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [['New note', () => create(prefs.group)], ['New screenplay', () => create(prefs.group, undefined, true)], ['New folder', folder]]); };
  $('side').replaceChildren(h('div', { id: 'groups' }, h('div.side-top'), h('button.find', { onclick: () => palette() }, icon('search', 15), 'Find', h('kbd', {}, keyName('⌘K'))), treeEl, h('div.side-foot', {}, h('button.lib', { id: 'lib', onclick: desktop ? () => run('library') : null, title: desktop ? 'Change library folder' : 'Notes in this preview stay in your browser' }))),
    h('div', { id: 'sheets' }, h('div.sheets-top', {}, h('button.where', { id: 'where', title: 'Choose a folder', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [['All sheets', () => pickGroup('')], ...entries.filter((x) => x.type === 'folder').map((x) => [x.path.replaceAll('/', ' › '), () => pickGroup(x.path)])]); } }), h('button.ib', { title: 'Sort', 'aria-label': 'Sort sheets', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [[`${prefs.sort === 'recent' ? '✓ ' : ''}Newest first`, () => { prefs.sort = 'recent'; shown = STEP; keep(); sheets(); }], [`${prefs.sort === 'name' ? '✓ ' : ''}By name`, () => { prefs.sort = 'name'; shown = STEP; keep(); sheets(); }]]); } }, icon('sort')), h('button.ib', { title: 'New', 'aria-label': 'New note or screenplay', onclick: plus }, icon('pen'))), sheetsEl, h('div', { id: 'update', role: 'status', hidden: true })));
}
const fold = (p) => { prefs.closed[p] ? delete prefs.closed[p] : prefs.closed[p] = 1; keep(); tree(); };
function pickGroup(p) { shown = STEP; prefs.group = p; keep(); tree(); sheetsEl.scrollTop = 0; if (moving()) sheetsEl.animate([{ opacity: 0, transform: 'translateX(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' }); }
function tree() {
  if (!treeEl) return; const had = treeEl.contains(document.activeElement) ? document.activeElement.dataset.path : null, top = treeEl.scrollTop; if (prefs.group && !entries.some((e) => e.path === prefs.group)) prefs.group = '';
  const dirs = (dir) => entries.filter((e) => e.type === 'folder' && dirOf(e.path) === dir).sort((a, b) => byName.compare(a.path, b.path)), count = (d) => entries.filter((e) => e.type === 'note' && (!d || e.path.startsWith(d + '/'))).length;
  const row = (path, name, depth, kids, e) => { const r = h('button.row' + (path === (prefs.group || '') ? '.open' : ''), { role: 'treeitem', draggable: !!path, 'data-path': path, 'aria-level': depth + 1, 'aria-selected': String(path === (prefs.group || '')), 'aria-expanded': kids ? String(!prefs.closed[path]) : null, style: `padding-left:${6 + depth * 14}px`, onclick: () => pickGroup(path), ondblclick: () => path && editRow(path), oncontextmenu: (ev) => { ev.preventDefault(); ev.stopPropagation(); if (e) rowMenu(ev, e); }, ondragstart: (ev) => { dragging = path; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/x-rayu', path); }, ondragend: () => { dragging = null; } },
    h('span.tw', { onclick: (ev) => { if (kids) { ev.stopPropagation(); fold(path); } }, ondblclick: (ev) => ev.stopPropagation() }, kids ? icon('chev', 12) : null), icon(path ? 'folder' : 'stack', 15), h('span', {}, name), h('small', {}, String(count(path)))); sidebar.accept(r, path); return r; };
  const out = [row('', 'All sheets', 0, false)], walk = (dir, depth) => { for (const e of dirs(dir)) { const kids = dirs(e.path).length > 0; out.push(row(e.path, e.path.split('/').pop(), depth, kids, e)); if (kids && !prefs.closed[e.path]) walk(e.path, depth + 1); } }; walk('', 0);
  treeEl.classList.toggle('flat', !entries.some((e) => e.type === 'folder' && e.path.includes('/'))); treeEl.replaceChildren(...out); treeEl.scrollTop = top; if (had != null) treeEl.querySelector(`[data-path="${CSS.escape(had)}"]`)?.focus(); sheets();
}
/** Title and first words of a sheet, without its markdown. */
function gist(text, path) {
  let t = text.replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/<!--[\s\S]*?-->/g, ''); if (isScript(path)) t = t.replace(/^(?:[A-Z][\w ]*:.*\n)+\n?/, ''); else { const m = /^\s*#\s+(.+)\n?/.exec(t); if (m) t = t.slice(m[0].length); }
  return t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}|>|[-*+](\s\[[ xX]\])?|\d+\.)\s+/gm, '').replace(/\*\*|__|[*`~]|\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 170);
}
const DAY = 864e5, when = (ms) => { const d = new Date(ms), now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(); return ms >= mid ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ms >= mid - DAY ? 'Yesterday' : ms >= mid - DAY * 6 ? d.toLocaleDateString(undefined, { weekday: 'long' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }); };
function sheets() {
  if (!sheetsEl) return; const had = sheetsEl.contains(document.activeElement) ? document.activeElement.dataset.path : null, top = sheetsEl.scrollTop; $('where').replaceChildren(h('span', {}, prefs.group ? prefs.group.split('/').pop() : 'All sheets'), icon('down', 12));
  const all = entries.filter((e) => e.type === 'note' && inGroup(e.path)).sort(prefs.sort === 'name' ? (a, b) => byName.compare(stem(a.path), stem(b.path)) : (a, b) => b.mtime - a.mtime);
  total = all.length; const part = all.slice(0, shown).map((e) => { const p = peeks.get(e.path); if (p && p.gist == null) p.gist = gist(p.text, e.path); return [e, p?.gist, p?.words ?? 0, when(e.mtime)]; });
  const now = JSON.stringify([prefs.group, note, total, part.map(([e, ...x]) => [e.path, ...x])]); if (now === drawn) return; drawn = now;
  sheetsEl.replaceChildren(...(all.length ? part.map(([e, g, n, at]) => h('button.entry' + (e.path === note ? '.open' : ''), { role: 'option', draggable: true, 'data-path': e.path, 'aria-selected': String(e.path === note), onclick: () => open(e.path), oncontextmenu: (ev) => { ev.preventDefault(); ev.stopPropagation(); rowMenu(ev, e); }, ondragstart: (ev) => { dragging = e.path; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/x-rayu', e.path); }, ondragend: () => { dragging = null; } }, h('strong', {}, stem(e.path)), h('span.g', {}, g || 'Empty'), h('span.m', {}, h('span', {}, at), isScript(e.path) && h('span', {}, 'Screenplay'), h('span', {}, `${n.toLocaleString()} ${n === 1 ? 'word' : 'words'}`)))) : [h('p.none', {}, prefs.group ? 'This folder is empty.' : 'Nothing here yet. Press the pencil to start writing.')]));
  sheetsEl.scrollTop = top; if (had) sheetsEl.querySelector(`[data-path="${CSS.escape(had)}"]`)?.focus();
}
async function peek() { const l = await store.previews().catch(() => null); if (!l) return; peeks = new Map(l.map((p) => [p.path, { text: p.text, words: p.words }])); sheets(); }
/** Keep the open sheet's entry in step with what's being typed, without redrawing the list. */
function peekNow() { if (!note) return; const g = gist(ed.text.slice(0, 900), note), n = words(ed.text); peeks.set(note, { gist: g, words: n }); const r = sheetsEl?.querySelector(`[data-path="${CSS.escape(note)}"]`); if (!r) return; drawn = ''; r.querySelector('.g').textContent = g || 'Empty'; r.querySelector('.m').lastChild.textContent = `${n.toLocaleString()} ${n === 1 ? 'word' : 'words'}`; }
async function editRow(path) {
  if (entries.find((e) => e.path === path)?.type === 'note') { await open(path); $('title').focus(); $('title').select(); return; } // sheets are renamed where their name is
  const row = treeEl.querySelector(`[data-path="${CSS.escape(path)}"]`); if (!row) return;
  const old = entries.find((e) => e.path === path)?.type === 'folder' ? path.split('/').pop() : stem(path); let done = false;
  const end = async (yes) => { if (done) return; done = true; const v = i.value; yes && v.trim() && v.trim() !== old ? await rename(path, v) : null; tree(); };
  const i = h('input', { value: old, 'aria-label': 'Name', onblur: () => end(true), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); } });
  const box = h('div.row', { style: row.getAttribute('style') }, i); row.replaceWith(box); i.focus(); i.select();
}
function rowMenu(ev, e) {
  const isNote = e.type === 'note';
  menu(ev.clientX, ev.clientY, [
    !isNote && ['New note here', () => create(e.path)], !isNote && ['New screenplay here', () => create(e.path, undefined, true)], ['Rename', () => editRow(e.path)],
    isNote && ['Duplicate', async () => { const f = await attempt('Couldn’t duplicate', () => e.path === note ? { text: ed.text } : store.read(e.path)); if (!f) return; const p = await attempt('Couldn’t duplicate', () => store.create(dirOf(e.path), stem(e.path) + ' copy', f.text, isScript(e.path))); if (p) { await refresh(); open(p); } }],
    dirOf(e.path) && ['Move to top level', () => move(e.path, '')],
    desktop && [mac ? 'Show in Finder' : 'Show in folder', () => store.reveal(e.path)], null, [desktop ? 'Move to Trash' : 'Delete', () => trash(e.path)],
  ].filter((x) => x !== false && x !== ''));
}
function menu(x, y, items) {
  document.querySelector('.menu')?.remove(); const back = document.activeElement;
  const m = h('div.menu', { role: 'menu' }, items.map((it) => it ? h('button', { role: 'menuitem', onclick: () => { close(); it[1](); } }, it[0]) : h('hr')));
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('blur', close); }, away = (e) => { if (!m.contains(e.target)) close(); };
  m.onkeydown = (e) => { const b = [...m.querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'Escape') { close(); back?.focus(); } else if (e.key === 'ArrowDown') b[(i + 1) % b.length].focus(); else if (e.key === 'ArrowUp') b[(i - 1 + b.length) % b.length].focus(); else return; e.preventDefault(); };
  document.body.append(m); m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
  addEventListener('pointerdown', away, true); addEventListener('blur', close); m.querySelector('button').focus();
}

/* ── Bar and status ──────────────────────────────────────── */
function frame() {
  const b = (id, ic, label, key) => h('button.ib', { id: 'b-' + id, title: `${label} (${keyName(key)})`, 'aria-label': label, onclick: () => run(id) }, icon(ic));
  const title = h('input', { id: 'title', 'aria-label': 'Name', spellcheck: false, autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); ed.view.focus(); } if (e.key === 'Escape') { title.value = stem(note); ed.view.focus(); } }, onblur: () => { if (note && title.value.trim() && title.value !== stem(note)) rename(note, title.value); else if (note) title.value = stem(note); } });
  $('bar').replaceChildren(h('div.group', {}, b('sidebar', 'side', 'Library', '⌘\\')), title, h('div.group.end', {}, b('cards', 'cards', 'Scene cards', '⌘⇧P'), b('read', 'read', 'Read', '⌘E'), b('look', 'look', 'Appearance', '⌘⇧A'), b('sounds', 'sound', 'Sound', '⌘⇧S'), b('room', 'clock', 'Timer and pet', '⌘⇧D'), b('outline', 'list', 'Outline', '⌘⇧O')));
  $('foot').replaceChildren(h('button.fb', { id: 'count', title: 'Outline and word target', onclick: () => openPanel('outline') }), h('span', { id: 'element' }), h('div.push'), h('span', { id: 'saved' }), h('button.fb', { id: 'clock', hidden: true, onclick: () => openPanel('room', true) }));
  $('empty').append(h('p', {}, 'Nothing is open.'), h('div.acts', {}, h('button.btn', { onclick: () => create() }, 'New note'), h('button.btn', { onclick: () => create(undefined, undefined, true) }, 'New screenplay')));
}
function chrome() {
  $('title').value = note ? stem(note) : ''; $('title').hidden = !note; document.title = note ? `${stem(note)} – Rāyu` : 'Rāyu'; for (const i of ['b-cards', 'b-read', 'count', 'saved', 'element']) $(i).hidden = !note;
  $('empty').hidden = !!note; $('editor').hidden = !note || reading || dealing; $('reader').hidden = !note || !reading; $('b-read').setAttribute('aria-pressed', reading); $('b-cards').setAttribute('aria-pressed', dealing); counts(); state(); element();
}
const words = (t) => { if (t === words.of) return words.n; const n = countWords(t); if (t.length > 2000) { words.of = t; words.n = n; } return n; }, countWords = (t) => (t.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\]\([^)]*\)/g, ']').match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*(?:['’\-][\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*)*/gu) || []).length;
let pageStarts = null; const prefs_pages = () => pageStarts ? pageStarts.length + 1 : null;
function counts() {
  if (!note) return; const { state: s } = ed.view, sel = s.selection.main, all = tally(words(ed.text)), goal = prefs.targets[note], c = $('count'), n = (x) => x.toLocaleString(); let where = '';
  if (pageStarts) where = `Page ${pageStarts.filter((p) => p <= sel.head).length + 1} of ${pageStarts.length + 1}`;
  const w = sel.empty ? (goal ? `${n(all)} of ${n(goal)} words` : `${n(all)} ${all === 1 ? 'word' : 'words'}`) : `${n(words(s.sliceDoc(sel.from, sel.to)))} of ${n(all)} words selected`;
  c.replaceChildren(...[where && h('span', {}, where), h('span', {}, w), goal && sel.empty && h('span.goal', {}, h('i', { style: `transform:scaleX(${Math.min(1, all / goal)})` }))].filter(Boolean));
}
function element() { const e = $('element'), k = note && ed.isScript && ed.view.state.field(kinds, false)?.[ed.view.state.doc.lineAt(ed.view.state.selection.main.head).number - 1]; e.textContent = k ? ELEMENTS[k] : ''; e.title = k ? 'Press Tab to change what this line is' : ''; }
let laterTimer, cost = 0; const later = () => { clearTimeout(laterTimer); laterTimer = setTimeout(() => { const t = performance.now(); refit(); paginate(); counts(); peekNow(); outline(); if (dealing) deck.refresh(); cost = performance.now() - t; }, Math.max(180, Math.min(1500, cost * 6))); }; // the longer the note, the longer the pause it waits for
let quiet; function typing() { pet.typing(); document.body.classList.add('typing'); clearTimeout(quiet); quiet = setTimeout(() => document.body.classList.remove('typing'), 5000); }
addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) document.body.classList.remove('typing'); });

/* ── The page ────────────────────────────────────────────── */
const MM = 96 / 25.4; let shape = {}, gutter = 0; const numbersWide = () => document.querySelector('.cm-gutters')?.offsetWidth || 36, refit = () => { if (look().numbers && numbersWide() !== gutter) apply(); }; // line numbers widen at 10, 100, 1000
/** Every measurement of the page, from the theme, the file and the window. */
function measure() {
  const l = look(), script = isScript(note), sheet = script || l.page !== 'none', wide = script ? PAPERS[prefs.scriptPage].w : l.page === 'custom' ? l.pw : PAPERS[l.page].w, room = $('desk').clientWidth - (sheet ? 28 : 0) - (gutter = l.numbers ? numbersWide() : 0), z = sheet ? Math.max(.3, Math.min(l.zoom / 100, room > 0 ? room / (wide * MM) : 9)) : 1, px = (script ? 12 : l.size) * 96 / 72 * z, font = script ? fontCSS('courier') : fontCSS(l.font), lead = script ? 1 : l.lead, pen = document.createElement('canvas').getContext('2d'); pen.font = `${px}px ${font}`;
  const abc = 'the quick brown fox jumps over a lazy dog and then rests ', ch = pen.measureText(abc).width / abc.length; let w, left, right, top, bottom, height;
  if (script) { const p = PAPERS[prefs.scriptPage]; w = p.w * MM * z; left = 38.1 * MM * z; right = w - left - ch * 60.5; top = bottom = 25.4 * MM * z; height = p.h * MM * z; }
  else if (sheet) { const p = l.page === 'custom' ? { w: l.pw, h: l.ph } : PAPERS[l.page]; w = p.w * MM * z; left = right = Math.min(l.margin, p.w * .4) * MM * z; top = bottom = l.margin * MM * z; height = p.h * MM * z; }
  else { left = right = px * 3.2; w = ch * l.chars + left * 2; top = 46; bottom = 60; }
  if (!sheet && w > room && room > 0) { left = Math.max(26, left * .5); right = Math.max(18, right * .5); w = room; } // a page scales to fit; it never reflows
  return shape = { l, script, sheet, z, px, font, lead, ch, w, left, right, top, bottom, height };
}
function apply() {
  if (prefs.follow) prefs.theme = nightfall.matches ? prefs.dusk : prefs.day; const m = measure(), { l } = m, s = root.style, set = (k, v) => s.setProperty('--' + k, v);
  for (const k of ['paper', 'ink', 'accent', 'desk']) set(k, l[k]); set('font', m.font); set('px', m.px + 'px'); set('lead', m.lead); set('ch', m.ch + 'px'); set('w', m.w + 'px'); set('left', m.left + 'px'); set('right', m.right + 'px'); set('top', m.top + 'px'); set('dim', l.dim / 100); set('picture', l.picture ? `url("${mediaURL(l.picture)}")` : 'none');
  Object.assign(root.dataset, { theme: THEMES[prefs.theme] ? prefs.theme : 'mine', letters: moving() ? l.letters : 'none', caret: l.caret }); const c = root.classList; c.toggle('dark', l.dark); c.toggle('sheet', m.sheet); c.toggle('script', m.script); c.toggle('picture', !!l.picture); c.toggle('indent', l.indent && !m.script); c.toggle('justify', l.justify && !m.script); c.toggle('tint', l.tint); c.toggle('still', !moving()); c.toggle('fixed', l.typewriter); c.toggle('carry', l.typewriter && l.carriage); c.toggle('no-side', !prefs.side); c.toggle('mac', desktop && mac);
  document.querySelector('meta[name=color-scheme]').content = l.dark ? 'dark' : 'light';
  ed.typewriter = l.typewriter; ed.focus = l.focus; ed.motion = moving(); ed.view.dispatch({ effects: setFocus.of(l.focus) }); if (!(l.typewriter && l.carriage)) ed.view.dom.style.transform = '';
  if (ed.hideMarks === l.marks || ed.spellOn !== prefs.spell || ed.numbers !== l.numbers || ed.worn !== l.worn) { ed.hideMarks = !l.marks; ed.spellOn = prefs.spell; ed.numbers = l.numbers; ed.worn = l.worn; ed.reconfigure(); }
  Object.assign(sound, { on: prefs.sound && !prefs.mute }); sound.volume(prefs.volume / 100); $('b-sounds').replaceChildren(icon(prefs.mute ? 'mute' : 'sound')); for (const p of ['look', 'sounds', 'room', 'outline']) $('b-' + p).setAttribute('aria-pressed', prefs.panel === p); $('b-sidebar').setAttribute('aria-pressed', prefs.side); root.classList.toggle('has-panel', !!prefs.panel);
  pet.tint(); forgetWidths(); requestAnimationFrame(() => { refit(); ed.view.requestMeasure(); moved(); if (ed.typewriter && note) ed.center(true); });
}
/** Change one thing about how it looks. It stays with the theme it was changed on. */
let pageTimer; function setLook(k, v) { (prefs.mods[prefs.theme] ||= {})[k] = v; if (themeOf(prefs.theme)[k] === v || (themeOf(prefs.theme)[k] === undefined && BASE[k] === v)) delete prefs.mods[prefs.theme][k]; apply(); keep(); clearTimeout(pageTimer); pageTimer = setTimeout(paginate, 120); }
function wear(id) {
  const go = () => { prefs.theme = id; prefs[look(id).dark ? 'dusk' : 'day'] = id; if (prefs.follow && look(id).dark !== nightfall.matches) prefs.follow = false; apply(); paginate(); if (prefs.panel === 'look') pane(); };
  keep(); if (document.startViewTransition && moving()) { const t = document.startViewTransition(go); for (const x of [t.ready, t.finished]) x.catch(() => {}); } else go(); // being interrupted is fine
}
function paginate() {
  if (!note) return; const m = shape; let b = null; if (m.script) b = pagesOf(ed.text, prefs.scriptPage).starts; else if (m.sheet) b = proseBreaks(ed.text, { font: m.font, px: m.px, lead: m.lead, width: m.w - m.left - m.right, height: m.height - m.top - m.bottom, indent: m.l.indent, blank: m.l.indent ? .5 : 1 });
  pageStarts = b; const now = b || [], was = ed.view.state.field(breaks); if (now.length !== was.length || now.some((p, i) => p !== was[i])) ed.view.dispatch({ effects: setBreaks.of(now) }); counts();
}
/** After the cursor moves: slide the paper under the printing point, if the machine works that way. */
function moved(u) {
  if (u && !u.docChanged && u.selectionSet) { later(); } if (u) element(); if (!root.classList.contains('carry') || !note) return;
  ed.view.requestMeasure({ key: 'carry', read: (v) => { const c = v.coordsAtPos(v.state.selection.main.head, -1) || v.coordsAtPos(v.state.selection.main.head, 1), o = $('editor').getBoundingClientRect(), d = v.dom.getBoundingClientRect(); return c && { want: o.left + o.width / 2 - (c.left - (d.left - o.left)) }; },
    write: (m) => { if (!m) return; const e = ed.view.dom, was = +e.dataset.x || 0, x = Math.round(m.want); if (Math.abs(x - was) < .5) return; e.classList.toggle('return', Math.abs(x - was) > shape.ch * 4); e.dataset.x = x; e.style.transform = `translateX(${x}px)`; } });
}
/** A page opening settles in, once. */
function arrive() { if (moving()) ed.view.contentDOM.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); }

/* ── What happens when you strike a key ──────────────────── */
const writes = (e) => ed.view.contentDOM.contains(e.target) || e.target.id === 'title';
addEventListener('keydown', (e) => { if (writes(e) && !e.metaKey && !e.ctrlKey) sound.keydown(e); }, true); addEventListener('keyup', (e) => sound.keyup(e), true); addEventListener('blur', () => sound.held.clear());
let dryTimer, rang = false;
function struck(u) {
  if (u.transactions.some((t) => t.isUserEvent('input.type'))) { clearTimeout(dryTimer); dryTimer = setTimeout(() => ed.view.dispatch({ effects: dry.of(null) }), 1100); }
  if (prefs.bell) ed.view.requestMeasure({ key: 'bell', read: (v) => { const c = v.coordsAtPos(v.state.selection.main.head, -1); return c && v.contentDOM.getBoundingClientRect().right - shape.right - c.left; }, write: (d) => { const near = d != null && d < shape.ch * 7; if (near && !rang) sound.bell(); rang = near; } });
}

/* ── Outline ─────────────────────────────────────────────── */
let infoTurn = 0;
async function outline() {
  const el = $('pane'); if (prefs.panel !== 'outline') return; if (!note) { el.replaceChildren(h('p', {}, 'Open something to see its outline.')); return; }
  if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const text = ed.text, script = isScript(note), f = script && facts(text), heads = f ? f.scenes.map(([t, p]) => [1, t, p]) : []; let pos = 0, fence = false; const cur = ed.view.state.selection.main.head;
  for (const l of text.split('\n')) { if (/^(```|~~~)/.test(l)) fence = !fence; const m = !f && !fence && /^(#{1,6})\s+(.+)/.exec(l); if (m) heads.push([m[1].length, m[2].replace(/[*_`]|\[\[|\]\]/g, ''), pos]); pos += l.length + 1; }
  const here = heads.findLastIndex((x) => x[2] <= cur), n = words(text), turn = ++infoTurn, path = note, links = await store.backlinks(note).catch(() => []); if (turn !== infoTurn || path !== note) return;
  const sentences = (text.match(/[^\s.!?…][^.!?…\n]*[.!?…]+/g) || []).length;
  const goal = h('input', { type: 'number', min: 0, step: 50, id: 'goal', placeholder: 'None', value: prefs.targets[note] || '', onchange: (e) => { const v = Math.max(0, Math.round(+e.target.value) || 0); v ? prefs.targets[path] = v : delete prefs.targets[path]; keep(); counts(); } });
  el.replaceChildren(...[
    h('section', {}, h('h2', {}, f ? 'Scenes' : 'Outline'), heads.length ? heads.map(([lv, t, p], i) => h('button.oi' + (i === here ? '.here' : ''), { style: `padding-left:${8 + (lv - 1) * 14}px`, onclick: () => { if (reading) read(false); ed.goto(p); } }, t)) : h('p', {}, f ? 'Scenes you write will appear here.' : 'Headings you write will appear here.')),
    f && f.cast.length && h('section', {}, h('h2', {}, 'Characters'), h('dl.stats', {}, ...f.cast.slice(0, 24).flatMap(([n, c]) => [h('dt', {}, n), h('dd', {}, `${c} ${c === 1 ? 'speech' : 'speeches'}`)]))),
    h('section', {}, h('h2', {}, h('label', { htmlFor: 'goal' }, 'Word target')), h('div.target', {}, goal, 'words')),
    h('section', {}, h('h2', {}, 'Linked from'), links.length ? links.map((p) => h('button.oi', { onclick: () => open(p) }, stem(p))) : h('p', {}, 'No other note links here.')),
    h('section', {}, h('h2', {}, 'This note'), h('dl.stats', {}, ...[['Pages', prefs_pages()], ['Words', n], ['Characters', [...text].length], ['Sentences', sentences], ['Reading time', `${Math.max(1, Math.round(n / 230))} min`]].filter((x) => x[1] != null).flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b.toLocaleString())])))].filter(Boolean));
}

/* ── Reading, printing, export ───────────────────────────── */
const html = (o) => isScript(note) ? scriptHTML(ed.text) : toHTML(ed.text, o);
function fillReader() { $('reader').innerHTML = `<div class="sheet-in">${html({ image: imageURL })}</div>`; $('reader').scrollTop = 0; }
function read(on = !reading) { if (!note) return; if (on && dealing) deal(false); reading = on; if (on) fillReader(); chrome(); on ? $('reader').focus() : (ed.view.focus(), ed.view.requestMeasure()); }
$('reader').onclick = (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); follow(a.dataset.note ? { note: a.dataset.note } : { href: a.getAttribute('href') }); };
const bytes = (s) => new TextEncoder().encode(s), out = async (ext, data) => { const f = await attempt('Couldn’t export', () => store.exportFile(stem(note), ext, data)); if (f) toast(`Exported “${f}”`); };
const appOnly = () => { if (!note) return true; if (!desktop) { toast('Export works in the installed app'); return true; } };
async function print() {
  if (appOnly()) return; const m = shape, p = m.script ? PAPERS[prefs.scriptPage] : m.l.page === 'custom' ? { w: m.l.pw, h: m.l.ph } : PAPERS[m.l.page]?.w ? PAPERS[m.l.page] : PAPERS.a4, g = m.sheet && !m.script ? m.l.margin : 25; $('pagesize').textContent = `@page{size:${p.w}mm ${p.h}mm;margin:${m.script ? '25.4mm 25.4mm 25.4mm 38.1mm' : g + 'mm'}}@media print{#print{font-size:${m.script ? 12 : m.l.size}pt}}`;
  $('print').innerHTML = html({ plain: true, image: imageURL }); await Promise.all([...$('print').querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); await attempt('Couldn’t print', () => store.print());
}
async function exportPDF() { if (appOnly()) return; const b = isScript(note) && pdf(ed.text, prefs.scriptPage); if (b) return out('pdf', b); toast('In the print window, choose Save as PDF'); print(); }
async function rich() {
  if (!note) return; const s = ed.view.state.selection.main, t = s.empty ? ed.text : ed.view.state.sliceDoc(s.from, s.to);
  await attempt('Couldn’t copy', async () => { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([isScript(note) ? scriptHTML(t) : toHTML(t, { plain: true })], { type: 'text/html' }), 'text/plain': new Blob([t], { type: 'text/plain' }) })]); toast(s.empty ? 'Copied everything as rich text' : 'Copied the selection as rich text'); });
}

/* ── Scene cards ─────────────────────────────────────────── */
const deck = cards({ get: () => ed.text, set: (t) => ed.patch(t), script: () => isScript(note), motion: moving, open: (pos) => { deal(false); ed.goto(ed.view.state.doc.lineAt(pos).to); }, add: () => { const n = grown(ed.text, isScript(note)); ed.patch(n.text); deal(false); ed.goto(n.pos, n.len); } });
$('desk').insertBefore(deck.el, $('empty'));
function deal(on = !dealing) { if (!note) return; if (on && reading) reading = false; dealing = on; chrome(); on ? deck.show() : (deck.hide(), ed.view.requestMeasure(), ed.view.focus()); }

/* ── Commands ────────────────────────────────────────────── */
const FLOW = { off: 'sentence', sentence: 'paragraph', paragraph: 'off' };
const inEditor = (fn, prose) => () => { if (!note || (prose && isScript(note))) return; if (reading) read(false); if (dealing) deal(false); fn(); };
const edit = (fn, name) => { if (document.activeElement?.matches('input')) document.execCommand(name); else if (note && !reading) fn(ed.view); };
const size = (d) => shape.sheet ? setLook('zoom', Math.max(50, Math.min(250, look().zoom + d * 10))) : setLook('size', Math.max(7, Math.min(40, look().size + d))), nudge = (d) => () => { size(d); if (prefs.panel === 'look') pane(); };
const COMMANDS = {
  new: ['New note', '⌘N', () => create()], script: ['New screenplay', '⌘⌥N', () => create(undefined, undefined, true)], folder: ['New folder', '⌘⇧N', folder], palette: [null, '⌘K', () => palette()],
  look: ['Appearance', '⌘⇧A', () => openPanel('look', true)], sounds: ['Sound', '⌘⇧S', () => openPanel('sounds', true)], outline: ['Outline and word target', '⌘⇧O', () => openPanel('outline', true)], sidebar: ['Show or hide the library', '⌘\\', () => { prefs.side = !prefs.side; apply(); keep(); }],
  room: ['Timer and pet', '⌘⇧D', () => openPanel('room', true)], timer: ['Start or pause the timer', '⌘⇧U', () => timer.toggle()], update: desktop && ['Check for updates', '', () => check(true)], skip: ['Skip to the next break or round', '', () => timer.skip()], lofi: ['Play or stop lo-fi', '⌘⇧J', () => lofi()],
  typewriter: ['Typewriter mode', '⌘⇧Y', () => { setLook('typewriter', !look().typewriter); if (prefs.panel === 'look') pane(); if (note && !reading) ed.view.focus(); }],
  focus: ['Change focus', '⌘D', inEditor(() => { setLook('focus', FLOW[look().focus]); if (prefs.panel === 'look') pane(); })],
  mute: ['Mute or unmute everything', '⌘⇧M', () => { prefs.mute = !prefs.mute; apply(); mix(); keep(); if (prefs.panel === 'sounds') pane(); }],
  cards: ['Scene cards', '⌘⇧P', () => deal()], read: ['Read', '⌘E', () => read()], find: ['Find in this page', '⌘F', inEditor(() => openSearchPanel(ed.view))],
  bold: ['Bold', '⌘B', inEditor(() => ed.toggle('**'))], italic: ['Italic', '⌘I', inEditor(() => ed.toggle('*'))], strike: ['Strikethrough', '⌘⇧X', inEditor(() => ed.toggle('~~'), 1)], code: ['Code', '⌘⇧K', inEditor(() => ed.toggle('`'), 1)], link: ['Link', '⌘⇧L', inEditor(() => ed.link(), 1)],
  h1: ['Heading 1', '⌘1', inEditor(() => ed.heading(1), 1)], h2: ['Heading 2', '⌘2', inEditor(() => ed.heading(2), 1)], h3: ['Heading 3', '⌘3', inEditor(() => ed.heading(3), 1)], h0: ['Body text', '⌘0', inEditor(() => ed.heading(0), 1)], task: ['Task', '⌘⇧T', inEditor(() => ed.task(), 1)],
  bigger: ['Bigger', '⌘=', nudge(1)], smaller: ['Smaller', '⌘-', nudge(-1)], undo: [null, '', () => edit(undo, 'undo')], redo: [null, '', () => edit(redo, 'redo')],
  pdf: ['Export as PDF', '⌘⇧E', exportPDF], fdx: ['Export for Final Draft', '', () => { if (!note) return; if (!isScript(note)) return toast('Only screenplays can go to Final Draft'); if (!appOnly()) out('fdx', bytes(fdx(ed.text))); }], html: ['Export as web page', '', () => { if (!appOnly()) out('html', bytes(isScript(note) ? `<!doctype html><meta charset="utf-8"><title>${stem(note).replace(/[<&]/g, '')}</title><style>body{font:12pt/1 Courier,monospace;width:60ch;margin:1in auto}p{margin:0 0 1em;white-space:pre-wrap}.fx-character{margin:0 0 0 20ch}.fx-paren{margin:0 20ch 0 15ch}.fx-dialogue{margin:0 15ch 1em 10ch}.fx-scene{font-weight:bold}.fx-transition{text-align:right}.fx-centered,.fx-front{text-align:center}</style>${html()}` : page(note, ed.text, { plain: true }))); }], rich: ['Copy as rich text', '⌘⇧C', rich], print: ['Print', '⌘P', print],
  reveal: desktop && [mac ? 'Show in Finder' : 'Show in folder', '', () => note && store.reveal(note)], trash: [desktop ? 'Move to Trash' : 'Delete', '', () => note && trash(note)],
  library: desktop && ['Change library folder', '', async () => { if (dirty && !(await save())) return; const i = await attempt('Couldn’t open that folder', () => store.choose()); if (i) { lib = i; shut(); await start(); } }],
};
const themeCommands = () => Object.fromEntries([...Object.entries(THEMES), ...Object.entries(prefs.mine)].map(([k, v]) => ['t-' + k, [`Theme: ${v.name}`, '', () => wear(k)]]));
let lastRun = ['', 0];
function run(id) {
  // On the Mac a shortcut can arrive from both the page and the menu bar.
  const now = performance.now(); if (lastRun[0] === id && now - lastRun[1] < 70) return; lastRun = [id, now];
  if (!lib && id !== 'library') return; const open = document.querySelector('dialog[open]'); if (open && !['palette', 'bigger', 'smaller', 'undo', 'redo'].includes(id)) return;
  document.body.classList.remove('typing'); COMMANDS[id]?.[2]();
}
const KEYS = {}; for (const [id, c] of Object.entries(COMMANDS)) if (c && c[1]) KEYS[c[1]] = id; KEYS['⌘⇧F'] = 'palette'; KEYS['⌘+'] = 'bigger'; KEYS['⌘,'] = 'look';
addEventListener('keydown', (e) => {
  if (e.isComposing || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey) ) return; if (e.altKey) { if (e.code === 'KeyN') { e.preventDefault(); e.stopPropagation(); run('script'); } return; }
  const code = e.key === 'Enter' ? 'ENTER' : e.code.startsWith('Key') ? e.code.slice(3) : e.key, id = KEYS['⌘' + (e.shiftKey && !/[+=]/.test(e.key) ? '⇧' : '') + (/^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : code)];
  if (id) { e.preventDefault(); e.stopPropagation(); run(id); }
}, true);
const meta = (e) => document.body.classList.toggle('meta', e.metaKey || e.ctrlKey); addEventListener('keydown', meta); addEventListener('keyup', meta); addEventListener('blur', () => document.body.classList.remove('meta'));


/* ── Palette ─────────────────────────────────────────────── */
function score(q, t) {
  t = t.toLowerCase(); const i = t.indexOf(q); if (i === 0) return 100; if (i > 0) return (/\W/.test(t[i - 1]) ? 80 : 60) - Math.min(i, 20) / 10;
  let p = -1, gaps = 0; for (const c of q) { const n = t.indexOf(c, p + 1); if (n < 0) return 0; if (p >= 0) gaps += n - p - 1; p = n; } return gaps > Math.max(1, q.length / 2) ? 0 : 30 - gaps;
}
function palette() {
  if ($('palette')) return $('palette').close(); 
  let at = 0, turn = 0, chosen = null; const list = h('div', { id: 'hits', role: 'listbox', 'aria-label': 'Results' });
  const input = h('input', { type: 'text', placeholder: 'Find a note, a phrase or a command', 'aria-label': 'Find anything', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'hits', autocomplete: 'off', spellcheck: false });
  const d = h('dialog', { id: 'palette', 'aria-label': 'Find anything', onclose: () => { d.remove(); if (chosen) chosen(); else if (note && !reading && !dealing) ed.view.focus(); }, onclick: (e) => e.target === d && d.close() }, input, list);
  const items = () => [...list.querySelectorAll('.hit')], sel = (i) => { const a = items(); if (!a.length) return; at = (i + a.length) % a.length; a.forEach((x, j) => x.setAttribute('aria-selected', j === at)); a[at].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', a[at].id); };
  let id = 0; const item = (fn, ...kids) => h('button.hit', { role: 'option', id: 'hit' + id++, tabIndex: -1, 'aria-selected': 'false', onmousemove: (e) => { if (e.currentTarget.ariaSelected !== 'true') sel(items().indexOf(e.currentTarget)); }, onclick: () => { chosen = fn; d.close(); } }, kids);
  const noteItem = (e) => item(() => open(e.path), icon('note', 16), h('span.t', {}, stem(e.path)), h('small', {}, dirOf(e.path))), cmd = ([cid, c]) => item(() => cid.startsWith('t-') ? c[2]() : run(cid), h('span.t', {}, c[0]), h('small', {}, keyName(c[1])));
  const all = Object.entries({ ...COMMANDS, ...themeCommands() }).filter(([, c]) => c && c[0]), notes = entries.filter((e) => e.type === 'note');
  const draw = async () => {
    const q = input.value.trim().toLowerCase(), t = ++turn, out = [], group = (name, a) => { if (a.length) out.push(h('h3', {}, name), ...a); }; id = 0;
    const rank = (a, f) => a.map((x) => [score(q, f(x)), x]).filter((x) => x[0]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
    if (!q) { group('Recent', [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, 6).map(noteItem)); group('Commands', ['new', 'script', 'cards', 'timer', 'lofi', 'typewriter', 'focus', 'look', 'sounds'].map((k) => cmd([k, COMMANDS[k]]))); }
    else { group('Notes', rank(notes, (e) => stem(e.path)).slice(0, 6).map(noteItem)); group('Commands', rank(all, (c) => c[1][0]).slice(0, 5).map(cmd)); }
    list.replaceChildren(...out); sel(0); if (!q) return;
    if (dirty) await save(); const hits = await store.search(input.value.trim()).catch(() => []); if (t !== turn) return; const keepAt = at, more = [];
    if (hits.length) more.push(h('h3', {}, 'In your writing'), ...hits.map((x) => item(() => open(x.path, x.pos, x.hit.length), h('span.t', {}, x.before, h('mark', {}, x.hit), x.after), h('small', {}, stem(x.path)))));
    if (!findNote(input.value.trim())) more.push(h('h3', {}, 'Create'), item(() => create(dirOf(note), input.value.trim()), icon('plus', 16), h('span.t', {}, `New note called “${input.value.trim()}”`)));
    list.append(...more); sel(keepAt);
  };
  input.oninput = draw; input.onkeydown = (e) => { if (e.key === 'ArrowDown') sel(at + 1); else if (e.key === 'ArrowUp') sel(at - 1); else if (e.key === 'Enter' && !e.isComposing) items()[at]?.click(); else return; e.preventDefault(); };
  document.body.append(d); d.showModal(); input.focus(); draw();
}

/* ── The panel: appearance, sound, outline ───────────────── */
const mediaURL = (n) => store.media ? store.media.url(n) : sound.web.url(n), media = () => store.media || sound.web;
let shelf = { keys: [], loops: [], pictures: [] }, installed = [];
function openPanel(name, flip) { prefs.panel = flip && prefs.panel === name ? null : name; keep(); apply(); pane(); if (!prefs.panel && note && !reading && !dealing) ed.view.focus(); }
function pane() {
  const el = $('panel'), p = prefs.panel; el.inert = !p; if (!p) return; const top = $('pane')?.scrollTop || 0, same = el.dataset.name === p; el.dataset.name = p;
  const tabs = h('div.tabs', { role: 'tablist' }, [['look', 'Appearance'], ['sounds', 'Sound'], ['room', 'Desk'], ['outline', 'Outline']].map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === p), onclick: () => openPanel(k) }, t)));
  const body = h('div', { id: 'pane', role: 'tabpanel' }); el.replaceChildren(tabs, body); if (p === 'look') body.append(...appearance()); if (p === 'sounds') body.append(...sounds()); if (p === 'room') body.append(...room()); if (p === 'outline') outline(); if (same) body.scrollTop = top;
}
const group = (title, ...kids) => h('section', {}, title && h('h2', {}, title), kids);
const row = (label, control, hint) => h('div.r', {}, h('span.l', {}, label, hint && h('small', {}, hint)), control);
const toggle = (label, on, fn, hint) => h('label.r', {}, h('span.l', {}, label, hint && h('small', {}, hint)), h('input.sw', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => fn(e.target.checked) }));
const select = (label, value, groups, fn) => h('select', { 'aria-label': label, onchange: (e) => fn(e.target.value) }, groups.map(([g, opts]) => { const o = opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t)); return g ? h('optgroup', { label: g }, o) : o; }).flat());
const segments = (label, value, opts, fn) => { const g = h('div.seg', { role: 'radiogroup', 'aria-label': label }); g.append(...Object.entries(opts).map(([k, t]) => h('button', { role: 'radio', 'aria-checked': String(k === value), onclick: (e) => { [...g.children].forEach((b) => b.setAttribute('aria-checked', b === e.currentTarget)); fn(k); } }, t))); return g; };
/** A number you can type, step or arrow through. */
function number(label, value, min, max, step, unit, fn) {
  const places = (String(step).split('.')[1] || '').length, fit = (v) => +Math.max(min, Math.min(max, v)).toFixed(places); let v = value; const i = h('input', { type: 'text', inputMode: 'decimal', value: String(v), 'aria-label': `${label}${unit ? ` in ${unit}` : ''}` }), set = (n) => { v = fit(n); i.value = v; fn(v); };
  i.onchange = () => { const n = parseFloat(i.value.replace(',', '.')); Number.isFinite(n) ? set(n) : (i.value = v); }; i.onkeydown = (e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); set(v + d * step * (e.shiftKey ? 5 : 1)); } if (e.key === 'Enter') i.blur(); };
  const hold = (d) => { let t; const stop = () => { clearTimeout(t); removeEventListener('pointerup', stop); }; return { onpointerdown: (e) => { if (e.button) return; set(v + d * step); const again = () => { set(v + d * step); t = setTimeout(again, 55); }; t = setTimeout(again, 380); addEventListener('pointerup', stop); }, onclick: (e) => { if (!e.detail) set(v + d * step); } }; };
  return h('span.num', {}, h('button', { 'aria-label': `Less ${label.toLowerCase()}`, ...hold(-1) }, '−'), i, unit && h('i', {}, unit), h('button', { 'aria-label': `More ${label.toLowerCase()}`, ...hold(1) }, '+'));
}
const slider = (label, value, fn, done) => h('input', { type: 'range', min: 0, max: 100, value, 'aria-label': label, oninput: (e) => { e.target.style.setProperty('--v', e.target.value + '%'); fn(+e.target.value); }, onchange: () => done?.(), style: `--v:${value}%` });
const pickFiles = (accept, many, fn) => { const i = h('input', { type: 'file', accept, multiple: many, onchange: () => i.files.length && fn([...i.files]) }); i.click(); };
const load = async (f) => new Uint8Array(await f.arrayBuffer());

function appearance() {
  const l = look(), script = isScript(note), sheet = l.page !== 'none', own = !!prefs.mine[prefs.theme], changed = Object.keys(prefs.mods[prefs.theme] || {}).length > 0, again = (k, f = (x) => x) => (v) => { setLook(k, f(v)); pane(); };
  const card = (id, t) => { const x = look(id); return h('button.theme', { role: 'radio', 'aria-checked': String(id === prefs.theme), 'data-id': id, style: `--p:${x.paper};--i:${x.ink};--a:${x.accent};--d:${x.page === 'none' ? x.paper : x.desk};--f:${fontCSS(x.font).replace(/"/g, "'")}`, onclick: () => wear(id) }, h('span.t-pic' + (x.page !== 'none' ? '.t-sheet' : ''), { 'aria-hidden': 'true' }, h('b', {}, 'Aa'), h('i')), h('span.t-name', {}, x.name), h('span.t-who', {}, t.who || 'Yours')); };
  const color = (k, label) => h('label.color', {}, h('input', { type: 'color', value: l[k], oninput: (e) => setLook(k, e.target.value) }), label);
  return [
    h('div.themes', { role: 'radiogroup', 'aria-label': 'Theme' }, [...Object.entries(THEMES), ...Object.entries(prefs.mine)].map(([id, t]) => card(id, t))),
    h('div.acts', {}, h('button.btn', { onclick: () => { let n = 1; while (prefs.mine['m' + n]) n++; const { who, ...rest } = l; prefs.mine['m' + n] = { ...rest, name: `My theme ${n}` }; delete prefs.mods[prefs.theme]; wear('m' + n); toast('Saved as a theme of your own'); } }, 'Save as my theme'), changed && h('button.btn', { onclick: () => { const was = prefs.mods[prefs.theme]; delete prefs.mods[prefs.theme]; wear(prefs.theme); toast('Back to the original', 'Undo', () => { prefs.mods[prefs.theme] = was; wear(prefs.theme); }); } }, 'Reset'), own && h('button.btn', { onclick: () => { const id = prefs.theme, was = prefs.mine[id]; delete prefs.mine[id]; delete prefs.mods[id]; wear('plain'); toast(`Deleted “${was.name}”`, 'Undo', () => { prefs.mine[id] = was; wear(id); }); } }, 'Delete')),
    own && h('div.r', {}, h('span.l', {}, 'Theme name'), h('input.text', { value: prefs.mine[prefs.theme].name, 'aria-label': 'Theme name', onchange: (e) => { prefs.mine[prefs.theme].name = e.target.value.trim() || 'My theme'; keep(); pane(); } })),
    group(null, toggle('Follow light and dark', prefs.follow, (v) => { prefs.follow = v; keep(); apply(); paginate(); pane(); }, `${themeOf(prefs.day).name} by day, ${themeOf(prefs.dusk).name} by night`)),
    group('Type', script ? h('p.say', {}, 'Screenplays are always Courier at 12 point, so one page stays about one minute. Use zoom to make it bigger.') : [
      row('Typeface', select('Typeface', l.font, [['Included', Object.entries(FONTS).map(([k, f]) => [k, f.name])], ...(installed.length ? [['On this computer', installed.map((n) => [n, n])]] : []), ...(!FONTS[l.font] && !installed.includes(l.font) ? [['Now', [[l.font, l.font]]]] : [])], (v) => setLook('font', v))),
      row('Size', number('Size', l.size, 7, 40, .5, 'pt', (v) => setLook('size', v))), row('Line spacing', number('Line spacing', l.lead, 1, 3, .05, '', (v) => setLook('lead', v))),
      toggle('Indent paragraphs', l.indent, (v) => setLook('indent', v)), toggle('Even right edge', l.justify, (v) => setLook('justify', v)), toggle('Always show markdown', l.marks, (v) => setLook('marks', v)), toggle('Line numbers', l.numbers, (v) => setLook('numbers', v)), toggle('Colour the markdown', l.tint, (v) => setLook('tint', v))]),
    group('Page', script ? row('Paper', select('Paper', prefs.scriptPage, [[null, [['letter', 'US Letter'], ['a4', 'A4']]]], (v) => { prefs.scriptPage = v; keep(); apply(); paginate(); })) : row('Paper', select('Paper', l.page, [[null, Object.entries(PAPERS).map(([k, p]) => [k, p.name])]], again('page'))),
      !script && l.page === 'custom' && [row('Width', number('Width', l.pw, 60, 500, 1, 'mm', (v) => setLook('pw', v))), row('Height', number('Height', l.ph, 60, 700, 1, 'mm', (v) => setLook('ph', v)))],
      !script && sheet && row('Margins', number('Margins', l.margin, 5, 60, 1, 'mm', (v) => setLook('margin', v))), sheet || script ? row('Zoom', number('Zoom', l.zoom, 50, 250, 5, '%', (v) => setLook('zoom', v))) : row('Line length', number('Line length', l.chars, 30, 140, 2, 'letters', (v) => setLook('chars', v)))),
    group('As you type', row('Letters', select('Letters', l.letters, [[null, Object.entries(LETTERS)]], (v) => setLook('letters', v)), 'How each one arrives'), row('Cursor', segments('Cursor', l.caret, CARETS, (v) => setLook('caret', v))),
      toggle('Typewriter mode', l.typewriter, again('typewriter'), 'Your line stays at one height'), l.typewriter && toggle('Moving carriage', l.carriage, (v) => setLook('carriage', v), 'The paper moves, the printing point doesn’t'), toggle('Worn type', l.worn, (v) => setLook('worn', v), 'Letters sit a little unevenly'),
      row('Focus', segments('Focus', l.focus, FOCUS, (v) => setLook('focus', v))), toggle('Animation', prefs.motion, (v) => { prefs.motion = v; apply(); keep(); }), toggle('Check spelling', prefs.spell, (v) => { prefs.spell = v; apply(); keep(); })),
    group('Colours', h('div.colors', {}, color('paper', 'Paper'), color('ink', 'Ink'), color('accent', 'Accent'), color('desk', 'Behind')),
      row('Picture behind', h('span.acts', {}, l.picture && h('button.btn', { onclick: () => again('picture')('') }, 'Remove'), h('button.btn', { onclick: () => pickFiles('image/png,image/jpeg,image/webp', false, async ([f]) => { const n = await attempt('Couldn’t add the picture', async () => media().add('pictures', f.name, await load(f))); if (n) { shelf.pictures.push(n); again('picture')(n); } }) }, 'Choose'))), l.picture && row('Fade the picture', slider('Fade the picture', l.dim, (v) => setLook('dim', v)))),
    desktop && group(`Rāyu ${store.version}`, toggle('Look for updates', prefs.updates, (v) => { prefs.updates = v; keep(); if (v) check(); }, 'Asks GitHub once a day'), h('div.acts', {}, h('button.btn', { onclick: () => check(true) }, 'Check now'))),
  ].flat(Infinity).filter(Boolean);
}

/* What's playing. Muting keeps the mix; turning a sound to zero takes it out. */
let mixing = Promise.resolve();
function mix() { const m = prefs.mute ? {} : { ...prefs.noise }; if (!prefs.mute && musical()) m[prefs.music.station] = prefs.music.volume; mixing = mixing.then(async () => { const bad = await sound.noise(m); if (bad) { if (MUSIC[bad[0]]) prefs.music.on = false; else delete prefs.noise[bad[0]]; keep(); toast(`Couldn’t play “${bad[0].replace(/^file:/, '')}”. ${bad[1].message}.`); if (prefs.panel === 'sounds') pane(); } }); return mixing; }
const taste = (k) => [0, 105, 200, 330].forEach((t, i) => setTimeout(() => { if (prefs.mute) return; sound.strike(i === 3 ? 'space' : 'key', 'wqe '[i], 1, k); if (k !== 'typewriter') setTimeout(() => sound.strike('up', '', 1, k), 55); }, t));
async function useBoard(k) { const ok = await attempt('Couldn’t use those sounds', async () => { await sound.use(k); return true; }); if (!ok) return; prefs.board = k; prefs.sound = true; apply(); keep(); taste(k); pane(); }
function sounds() {
  const board = (k, name, own) => h('div.pick', {}, h('button', { role: 'radio', 'aria-checked': String(prefs.board === k && prefs.sound), onclick: () => useBoard(k) }, name), own && h('button.x', { 'aria-label': `Remove ${name}`, title: 'Remove', onclick: async () => { await attempt('Couldn’t remove it', () => media().remove('keys', k)); shelf.keys = shelf.keys.filter((x) => x !== k); if (prefs.board === k) { prefs.board = 'typewriter'; sound.use('typewriter'); keep(); } pane(); } }, icon('close', 13)));
  const off = h('div.pick', {}, h('button', { role: 'radio', 'aria-checked': String(!prefs.sound), onclick: () => { prefs.sound = false; apply(); keep(); pane(); } }, 'No key sounds'));
  const noise = (id, name, own) => { const v = prefs.noise[id] || 0, r = h('div.noise' + (v ? '.on' : ''), {}, h('button.play', { 'aria-pressed': String(!!v), 'aria-label': `${name}`, onclick: () => { const on = !(prefs.noise[id] > 0); on ? prefs.noise[id] = 35 : delete prefs.noise[id]; keep(); r.classList.toggle('on', on); r.querySelector('.play').setAttribute('aria-pressed', on); const s = r.querySelector('input'); s.value = on ? 35 : 0; s.style.setProperty('--v', s.value + '%'); mix(); } }, h('i'), h('span', {}, name)), slider(`${name} volume`, v, (n) => { n ? prefs.noise[id] = n : delete prefs.noise[id]; r.classList.toggle('on', !!n); r.querySelector('.play').setAttribute('aria-pressed', !!n); mix(); keep(); }), own && h('button.x', { 'aria-label': `Remove ${name}`, title: 'Remove', onclick: async () => { delete prefs.noise[id]; keep(); await mix(); await attempt('Couldn’t remove it', () => media().remove('loops', id.slice(5))); shelf.loops = shelf.loops.filter((x) => 'file:' + x !== id); pane(); } }, icon('close', 13))); return r; };
  const AUDIO = 'audio/*,.wav,.mp3,.flac,.ogg,.m4a';
  return [prefs.mute && h('div.acts', {}, h('p.say', {}, 'Everything is muted.'), h('button.btn', { onclick: () => run('mute') }, 'Unmute')),
    group('Lo-fi', h('div.picks', { role: 'radiogroup', 'aria-label': 'Lo-fi' }, Object.entries(MUSIC).map(([k, [n, what]]) => h('div.pick', {}, h('button', { role: 'radio', 'aria-checked': String(musical() && prefs.music.station === k), title: what, onclick: () => lofi(k) }, n, h('small', {}, what)))), h('div.pick', {}, h('button', { role: 'radio', 'aria-checked': String(!musical()), onclick: () => musical() && lofi() }, 'No music'))), row('Volume', slider('Lo-fi volume', prefs.music.volume, (v) => { prefs.music.volume = v; keep(); mix(); })), h('p.say', {}, 'Played live by Rāyu, so it never loops and works offline.')),
    group('Keys', h('div.picks', { role: 'radiogroup', 'aria-label': 'Key sounds' }, Object.entries(BOARDS).map(([k, n]) => board(k, n)), shelf.keys.map((k) => board(k, k, true)), off), row('Volume', slider('Key volume', prefs.volume, (v) => { prefs.volume = v; apply(); keep(); }, () => prefs.sound && !prefs.mute && sound.strike('key'))), toggle('Bell near the end of a line', prefs.bell, (v) => { prefs.bell = v; keep(); if (v) sound.bell(); }),
      h('div.acts', {}, h('button.btn', { onclick: () => pickFiles(AUDIO, true, async (files) => { const pack = stem(files[0].name).replace(/\.\w+$/, '').replace(/[\s_-]*(key|press|space|enter|return|back(space)?|delete|up|down|\d+)+$/i, '').trim() || 'My keys'; const ok = await attempt('Couldn’t add those sounds', async () => { let p; for (const f of files) p = await media().add('keys', f.name, await load(f), pack); return p; }); if (ok) { if (!shelf.keys.includes(ok)) shelf.keys.push(ok); sound.pack = null; useBoard(ok); } }) }, 'Add key sounds')), h('p.say', {}, 'Choose several recordings at once and they’ll take turns. Put space, return or delete in a file’s name to use it for that key.')),
    group('Background', Object.entries(NOISES).map(([k, n]) => noise(k, n)), shelf.loops.map((n) => noise('file:' + n, n.replace(/\.\w+$/, ''), true)), h('div.acts', {}, h('button.btn', { onclick: () => pickFiles(AUDIO, true, async (files) => { for (const f of files) { const n = await attempt(`Couldn’t add “${f.name}”`, async () => media().add('loops', f.name, await load(f))); if (n) { if (!shelf.loops.includes(n)) shelf.loops.push(n); prefs.noise['file:' + n] = 35; } } keep(); mix(); pane(); }) }, 'Add a sound'), Object.keys(prefs.noise).length > 0 && h('button.btn', { onclick: () => { const was = prefs.noise; prefs.noise = {}; keep(); mix(); pane(); toast('Background stopped', 'Undo', () => { prefs.noise = was; keep(); mix(); pane(); }); } }, 'Stop all')), h('p.say', {}, 'Mix as many as you like. Your own files loop without a gap.')),
  ].flat().filter(Boolean);
}

/** Lo-fi. When it's tied to the timer, it plays while you focus and rests when you do. */
let hushed = false; const tied = () => prefs.timer.music && timer.started, musical = () => tied() ? timer.running && timer.phase === 'focus' && !hushed : prefs.music.on;
function lofi(k) { const on = k ? true : !musical(); if (k) prefs.music.station = k; if (tied()) { if (on && !(timer.running && timer.phase === 'focus')) prefs.timer.music = false; hushed = !on; } prefs.music.on = on; if (on && prefs.mute) prefs.mute = false; if (on && !prefs.music.volume) prefs.music.volume = 45; keep(); apply(); mix(); if (prefs.panel === 'sounds' || prefs.panel === 'room') pane(); }

/* ── Desk: a timer, and company ──────────────────────────── */
const count = { note: null, all: 0, n: 0 }; function tally(all) { if (count.note === note) count.n += all - count.all; count.note = note; count.all = all; return all; }
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`, today = () => { const d = new Date().toDateString(); if (prefs.made.day !== d) prefs.made = { day: d, rounds: 0, words: 0 }; return prefs.made; };
const timer = new Timer(prefs.timer, {
  tick: tock, change(why) {
    if (why === 'start' && timer.phase === 'focus' && timer.now === timer.length) { count.n = 0; hushed = false; } sound.quiet('alarm', { ms: timer.running ? timer.now : 0 }); if (why !== 'pause') pet.rest(timer.running && timer.phase !== 'focus'); tock(); mix(); if (prefs.panel === 'room' || prefs.panel === 'sounds') pane();
  },
  turn(was, is, finished, going) {
    if (!finished) return; if (prefs.timer.chime && !prefs.mute) sound.chime(was === 'focus'); const go = going ? [] : [is === 'focus' ? 'Start writing' : 'Start the break', () => timer.start()];
    if (was === 'focus') { const n = Math.max(0, count.n), m = today(); m.rounds++; m.words += n; keep(); toast(`${is === 'long' ? 'Take a long break.' : 'Take a break.'}${n ? ` You wrote ${plural(n, 'word')}.` : ''}`, ...go); } else toast('Break’s over.', ...go);
  },
});
function tock() {
  const on = timer.started, t = clock(timer.now), c = $('clock'); c.hidden = !on; if (on) { c.classList.toggle('off', !timer.running); c.replaceChildren(h('span', {}, timer.running ? PHASES[timer.phase] : 'Paused'), h('b', {}, t)); c.setAttribute('aria-label', `${PHASES[timer.phase]}, ${t} left`); } const big = $('t-time'); if (big) { big.textContent = t; $('t-run').style.transform = `scaleX(${1 - timer.now / timer.length})`; }
}
const pet = new Pet($('pet'), {
  room: () => { const w = $('desk').clientWidth, edge = dealing || ed.typewriter ? w - 190 : (w + (shape.w || 0)) / 2 - (shape.right || 0) + 14; return [Math.max(20, Math.min(edge, w - 120)), w - 16]; },
  css: (k) => { const l = look(); return k === 'accent' ? l.accent : shape.sheet || l.picture ? l.desk : l.paper; }, moving,
  says: (name, x) => { const t = $('pet').querySelector('.tag') || $('pet').appendChild(h('span.tag')); t.textContent = name; t.style.left = x + 'px'; t.getAnimations().forEach((a) => a.cancel()); t.animate([{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .8 }, { opacity: 0 }], { duration: 2200 }); },
});
const adopt = () => pet.wear(prefs.pet.kind, prefs.pet.coat, prefs.pet.name);
function room() {
  const T = prefs.timer, m = today(), len = (k, label, max) => row(label, number(label, T[k], 1, max, 1, 'min', (v) => { T[k] = v; keep(); tock(); }));
  const rounds = h('span.rounds', { 'aria-label': `Round ${timer.done % T.every + 1} of ${T.every}`, role: 'img' }, Array.from({ length: T.every }, (_, i) => h('i' + (i < timer.done ? '.done' : ''))));
  const card = (k, name) => { const c = h('canvas', { width: 168, height: 108, 'aria-hidden': 'true' }); if (PETS[k]) { const g = c.getContext('2d'), z = k === 'sparrow' ? 2.5 : 1.7; g.setTransform(z, 0, 0, z, k === 'sparrow' ? 78 : k === 'dog' ? 72 : 68, 95); draw(g, k, still(k, 'sit'), colours(prefs.pet.coat, (q) => q === 'accent' ? look().accent : look().paper)); } return h('button.petc', { role: 'radio', 'aria-checked': String(prefs.pet.kind === k), onclick: () => { prefs.pet.kind = k; keep(); adopt(); pane(); } }, c, h('span', {}, name)); };
  const swatch = (k, name) => h('button.coat', { role: 'radio', 'aria-checked': String(prefs.pet.coat === k), 'aria-label': name, title: name, style: `--c:${colours(k, () => look().paper).coat}`, onclick: () => { prefs.pet.coat = k; keep(); adopt(); pane(); } });
  return [
    h('section.time', {}, h('div.t-top', {}, h('h2', {}, PHASES[timer.phase]), rounds), h('div', { id: 't-time', role: 'timer' }, clock(timer.now)), h('div.t-bar', {}, h('i', { id: 't-run', style: `transform:scaleX(${1 - timer.now / timer.length})` })),
      h('div.acts', {}, h('button.btn.main', { onclick: () => timer.toggle() }, timer.running ? 'Pause' : timer.started ? 'Carry on' : timer.phase === 'focus' ? 'Start writing' : 'Start the break'), h('button.btn', { onclick: () => timer.skip() }, timer.phase === 'focus' ? 'Skip to break' : 'Skip the break'), (timer.started || timer.done > 0 || timer.phase !== 'focus') && h('button.btn', { onclick: () => timer.reset() }, 'Reset')),
      m.rounds > 0 && h('p.say', {}, `Today: ${plural(m.rounds, 'round')}${m.words ? `, ${plural(m.words, 'word')}` : ''}.`)),
    group('Timing', len('focus', 'Writing', 180), len('short', 'Break', 60), len('long', 'Long break', 120), row('Long break after', number('Rounds before a long break', T.every, 2, 8, 1, 'rounds', (v) => { T.every = v; keep(); pane(); })), toggle('Move on by itself', T.auto, (v) => { T.auto = v; keep(); }, 'Starts the next break or round for you'), toggle('Chime', T.chime, (v) => { T.chime = v; keep(); if (v) sound.chime(false); }), toggle('Lo-fi while you write', T.music, (v) => { T.music = v; hushed = false; keep(); mix(); }, 'Stops for breaks')),
    group('Pet', h('div.pets', { role: 'radiogroup', 'aria-label': 'Pet' }, card('none', 'None'), Object.entries(PETS).map(([k, n]) => card(k, n))), prefs.pet.kind !== 'none' && [row('Colour', h('span.coats', { role: 'radiogroup', 'aria-label': 'Colour' }, Object.entries(COATS).map(([k, n]) => swatch(k, n)))), row('Name', h('input.text', { value: prefs.pet.name, maxLength: 24, 'aria-label': 'Pet’s name', placeholder: 'No name yet', onchange: (e) => { prefs.pet.name = e.target.value.trim(); keep(); adopt(); } }))], h('p.say', {}, prefs.pet.kind === 'none' ? 'Some company at the foot of the page. It keeps still while you type.' : 'It keeps still while you type, wanders on breaks, and sleeps if you’re away. Click it to say hello.')),
  ].flat(Infinity).filter(Boolean);
}

/* ── Updates ─────────────────────────────────────────────── */
let checking = false;
/** Ask if there's a newer version. `asked` means a person pressed the button, so they always get an answer. */
async function check(asked) {
  if (!desktop || checking || (!asked && (!prefs.updates || Math.abs(Date.now() - prefs.asked) < 864e5))) return; checking = true;
  try { const o = await fresh.look(store.version, store.platform); prefs.asked = Date.now(); prefs.offer = o || {}; if (asked) prefs.later = ''; keep(); notice(); if (asked && !o) toast(`Rāyu ${store.version} is the newest version`); else if (o && (asked ? !prefs.side : !prefs.side && prefs.later !== o.v)) toast(`Rāyu ${o.v} is out`, 'Download', fetchIt); }
  catch { if (asked) toast('Couldn’t check for updates. Try again when you’re online.'); } finally { checking = false; }
}
const fetchIt = async () => { if (await attempt('Couldn’t open your browser', async () => { await store.openExternal(prefs.offer.url); return true; })) toast('Downloading in your browser. Quit Rāyu before you install it.'); };
function notice() {
  const o = prefs.offer, el = $('update'); el.hidden = !desktop || !fresh.valid(o, store.version) || prefs.later === o.v; if (el.hidden) return el.replaceChildren();
  el.replaceChildren(h('span', {}, h('b', {}, `Rāyu ${o.v} is out`), h('button.what', { onclick: () => store.openExternal(fresh.notes(o.v)) }, 'What’s new')), h('button.btn.main', { onclick: fetchIt }, 'Download'), h('button.x', { 'aria-label': 'Not now', title: 'Not now', onclick: () => { prefs.later = o.v; keep(); notice(); } }, icon('close', 13)));
}

/* ── Start ───────────────────────────────────────────────── */
function firstRun(where) {
  const begin = (fn) => async () => { const i = await attempt('Couldn’t open that folder', fn); if (!i) return; lib = i; f.remove(); start(); };
  const f = h('div', { id: 'first' }, h('div', {}, h('h1', {}, 'Where should your writing live?'), h('p', {}, 'Rāyu keeps everything as plain files in one folder. Choose one you already use, or start fresh in Documents.'), h('div.acts', {}, h('button.btn.main', { onclick: begin(() => store.startDefault()), title: where }, 'Start in Documents'), h('button.btn', { onclick: begin(() => store.choose()) }, 'Choose a folder'))));
  $('app').classList.add('waiting'); document.body.append(f);
}
async function start() {
  $('app').classList.remove('waiting'); $('lib').textContent = lib.name; await attempt('Couldn’t read your library', refresh);
  const notes = entries.filter((e) => e.type === 'note'), p = notes.find((e) => e.path === prefs.last) || [...notes].sort((a, b) => b.mtime - a.mtime)[0]; p ? await open(p.path) : chrome();
}
store.on('command', run); store.on('alarm', () => timer.ring()); if (desktop) addEventListener('resize', () => root.classList.toggle('full', innerHeight >= screen.height));
store.on('changed', async () => { if (!lib) return; await refresh(); if (note && !saving && !entries.some((e) => e.path === note)) { if (!dirty) { const gone = stem(note); shut(); toast(`“${gone}” was moved or deleted by another app`); } } else if (!saving && !dirty) await resync(); });
store.on('flush', async () => { if (note) prefs.pos[note] = ed.view.state.selection.main.head; keepNow(); await save(); store.flushed(); });
addEventListener('pagehide', () => { if (note) prefs.pos[note] = ed.view.state.selection.main.head; keepNow(); if (!desktop) save(); });
addEventListener('blur', () => dirty && save()); nightfall.addEventListener('change', () => { if (prefs.follow) { apply(); paginate(); } });
frame(); sidebar(); apply(); adopt(); chrome(); pane();
new ResizeObserver(() => { apply(); clearTimeout(pageTimer); pageTimer = setTimeout(paginate, 120); }).observe($('desk'));
(async () => {
  await Promise.all(Object.values(FONTS).map((f) => document.fonts.load(`18px ${f.css}`).catch(() => {}))); lib = await store.info(); lib ? await start() : firstRun(await store.suggested().catch(() => null)); apply(); paginate(); root.dataset.ready = '1';
  shelf = await media().shelf().catch(() => shelf); if (BOARDS[prefs.board] || shelf.keys.includes(prefs.board)) await sound.use(prefs.board).catch(() => {}); else prefs.board = 'typewriter'; mix(); installed = await store.fonts().catch(() => []); if (prefs.panel) pane();
  if (returning && prefs.seen < 5 && lib) toast('New: a writing timer, lo-fi and pets', 'Show me', () => openPanel('room')); prefs.seen = 5; keep(); notice(); setTimeout(check, 4000); setInterval(check, 36e5);
})();

// Fountain is screenplay as plain text. This reads it, lays it out on pages the
// way a script is laid out, and writes PDF and Final Draft files.
export const isScript = (p) => /\.fountain$/i.test(p || '');
const HEAD = /^(INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E)[. ]/i, CAPS = (t) => /\p{Lu}/u.test(t) && t.replace(/\([^)]*\)/g, '') === t.replace(/\([^)]*\)/g, '').toUpperCase();
export const ELEMENTS = { title: 'Title page', scene: 'Scene heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition', centered: 'Centered', section: 'Section', synopsis: 'Synopsis', note: 'Note', break: 'Page break', blank: 'Action' };

/** What each line is. `cur` is the line being typed and `pend` what the writer asked it to be. */
export function classify(lines, cur = -1, pend = null) {
  const out = new Array(lines.length); let i = 0, talk = false, note = false;
  if (/^[A-Z][\w ]*:/.test(lines[0] || '') && !HEAD.test(lines[0]) && !/TO:$/.test(lines[0])) for (; i < lines.length && lines[i].trim(); i++) out[i] = 'title';
  for (; i < lines.length; i++) {
    const t = lines[i].trim(), gap = i === 0 || !lines[i - 1].trim() || out[i - 1] === 'title', next = lines[i + 1]?.trim();
    if (i === cur && pend && pend !== 'action') { out[i] = pend; talk = pend === 'character' || pend === 'paren'; continue; }
    if (note) { out[i] = 'note'; if (t.includes(']]')) note = false; continue; }
    if (!t) { out[i] = talk && i === cur && !(lines[i - 1] ?? '').match(/^\s*$/) ? 'dialogue' : 'blank'; if (out[i] === 'blank') talk = false; continue; }
    if (talk) { out[i] = /^\(.*\)?$/.test(t) && (t.endsWith(')') || i === cur) ? 'paren' : 'dialogue'; continue; }
    if (/^={3,}$/.test(t)) out[i] = 'break'; else if (t[0] === '=') out[i] = 'synopsis'; else if (t[0] === '#') out[i] = 'section';
    else if (t.startsWith('[[')) { out[i] = 'note'; note = !t.includes(']]'); }
    else if (t[0] === '!') out[i] = 'action'; else if (/^>.*<$/.test(t)) out[i] = 'centered'; else if (t[0] === '>') out[i] = 'transition';
    else if (/^\.[^.]/.test(t) || (gap && HEAD.test(t))) out[i] = 'scene';
    else if (gap && CAPS(t) && /TO:$/.test(t)) out[i] = 'transition';
    else if (gap && (t[0] === '@' || (CAPS(t) && t.length > 1 && !/[.!?]$/.test(t))) && (next || i === cur || i + 1 === cur)) { out[i] = 'character'; talk = true; }
    else out[i] = 'action';
  }
  return out;
}
/** Marks that force a line's type aren't part of what's printed. */
export const bare = (t, k) => k === 'centered' ? t.trim().replace(/^>\s*|\s*<$/g, '') : ['scene', 'character', 'transition', 'action'].includes(k) ? t.replace(/^(\s*)([.@>!])\s*/, (m, a, c) => ({ scene: '.', character: '@', transition: '>', action: '!' })[k] === c ? a : m).replace(k === 'character' ? /\s*\^$/ : /$^/, '') : t;
const LAY = { action: [0, 60], scene: [0, 60], character: [20, 38], paren: [15, 25], dialogue: [10, 35], transition: [0, 60], centered: [0, 60] };

/** Letters with bold, italic and underline worked out: [letter, style, position in the line]. */
function styled(t, k) {
  const out = []; let b = false, i = false, u = false, p = 0;
  while (p < t.length) {
    if (t[p] === '\\' && t[p + 1]) { out.push([t[p + 1], 0, p]); p += 2; continue; }
    if (t.startsWith('**', p) && (b || t.indexOf('**', p + 2) > 0)) { b = !b; p += 2; continue; } if (t[p] === '*' && (i || t.indexOf('*', p + 1) > 0)) { i = !i; p++; continue; } if (t[p] === '_' && (u || t.indexOf('_', p + 1) > 0)) { u = !u; p++; continue; }
    if (t.startsWith('[[', p)) { const e = t.indexOf(']]', p); if (e > 0) { p = e + 2; continue; } }
    out.push([k === 'scene' || k === 'character' || k === 'transition' ? t[p].toUpperCase()[0] : t[p], (b || k === 'scene' ? 1 : 0) | (i ? 2 : 0) | (u ? 4 : 0), p]); p++;
  }
  return out;
}
function wrap(chars, w) { const rows = []; let a = 0; while (a < chars.length) { let e = Math.min(chars.length, a + w); if (e < chars.length) { let s = e; while (s > a && chars[s][0] !== ' ') s--; if (s > a) e = s; } rows.push(chars.slice(a, e)); a = e; while (chars[a]?.[0] === ' ') a++; } return rows.length ? rows : [[]]; }

/** Lay a script out. Returns pages of rows, the title page, and where in the text each page starts. */
export function layout(text, paper = 'letter') {
  const lines = text.split('\n'), kinds = classify(lines), MAX = paper === 'a4' ? 57 : 54, pages = [[]], starts = [], title = {}; let pos = 0, last = '', key = '', name = '', speech = 0; const rows = [];
  lines.forEach((l, n) => {
    const k = kinds[n], at = pos; pos += l.length + 1;
    if (k === 'title') { const m = /^([A-Z][\w ]*):\s*(.*)$/.exec(l); if (m) { key = m[1].toLowerCase(); title[key] = m[2]; } else title[key] = (title[key] ? title[key] + '\n' : '') + l.trim(); last = 'title'; return; }
    if (['section', 'synopsis', 'note'].includes(k)) { last = 'hidden'; return; }
    if (k === 'break') { rows.push({ k }); last = 'break'; return; }
    if (k === 'blank') { if (last !== 'blank' && last !== 'title' && last !== 'hidden' && last !== 'break') rows.push({ k, c: [], at }); if (last !== 'title') last = 'blank'; return; }
    if (k === 'character') { speech++; name = bare(l, k).trim(); } const s = bare(l, k), cut = l.length - s.length, talk = k === 'character' || k === 'paren' || k === 'dialogue';
    wrap(styled(k === 'dialogue' || k === 'paren' ? s.trim() : s, k), LAY[k][1]).forEach((c) => rows.push({ k, c, at: at + (k === 'centered' ? 0 : cut) + (c[0]?.[2] || 0), s: talk ? speech : 0, name })); last = k;
  });
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; let page = pages.at(-1); if (r.k === 'break') { if (page.length) { pages.push([]); starts.push(rows.slice(i + 1).find((x) => x.at != null)?.at ?? text.length); } continue; } if (r.k === 'blank' && !page.length) continue;
    if (page.length >= (r.s && rows[i + 1]?.s === r.s ? MAX - 1 : MAX)) {
      const next = []; const said = page.filter((x) => x.s === r.s && x.k === 'dialogue').length, split = r.s && said >= 2 && r.k !== 'character';
      if (!split) for (;;) { let e = page.length - 1; while (e > 0 && page[e].k === 'blank') e--; if (e < 1 || !(['scene', 'character', 'paren'].includes(page[e].k) || (r.s && page[e].s === r.s))) break; next.unshift(...page.splice(e)); } // take a heading or a name along with what follows it
      if (split) { page.push({ k: 'more', c: styled('(MORE)') }); next.push({ k: 'character', c: styled(`${r.name.replace(/\s*\(CONT'D\)/i, '')} (CONT'D)`, 'character') }); }
      while (page.at(-1)?.k === 'blank') page.pop(); while (next[0]?.k === 'blank') next.shift(); pages.push(next); page = next; starts.push(next.find((x) => x.at != null)?.at ?? r.at); if (r.k === 'blank' && !next.length) continue;
    }
    page.push(r);
  }
  if (pages.length > 1 && !pages.at(-1).length) { pages.pop(); starts.pop(); }
  return { pages, starts, title };
}
export function facts(text) {
  const lines = text.split('\n'), k = classify(lines), cast = new Map(), scenes = []; let pos = 0;
  lines.forEach((l, i) => { if (k[i] === 'character') { const n = bare(l, k[i]).replace(/\s*\([^)]*\)/g, '').trim().toUpperCase(); cast.set(n, (cast.get(n) || 0) + 1); } if (k[i] === 'scene') scenes.push([bare(l, 'scene').trim().toUpperCase(), pos]); pos += l.length + 1; });
  return { cast: [...cast].sort((a, b) => b[1] - a[1]), scenes };
}

/* ── PDF: the built-in Courier every reader has, at 12 pt, 10 letters to the inch ── */
const WIN = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'Œ': 140, 'œ': 156, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Ÿ': 159 };
export function pdf(text, paper = 'letter') {
  const [W, H] = paper === 'a4' ? [595.28, 841.89] : [612, 792], { pages, title } = layout(text, paper), objs = []; let ok = true;
  const code = (s) => { let o = ''; for (const c of s) { const n = WIN[c] ?? c.codePointAt(0); if (n > 255 || (n < 32) || (n > 126 && n < 160 && WIN[c] == null)) { ok = false; continue; } const ch = String.fromCharCode(n); o += '\\()'.includes(ch) ? '\\' + ch : ch; } return o; };
  const put = (x, y, chars) => { let o = '', i = 0; while (i < chars.length) { let j = i; while (j < chars.length && chars[j][1] === chars[i][1]) j++; const st = chars[i][1], px = (x + i * 7.2).toFixed(2); o += `BT /F${(st & 3) + 1} 12 Tf ${px} ${y.toFixed(2)} Td (${code(chars.slice(i, j).map((c) => c[0]).join(''))}) Tj ET\n`; if (st & 4) o += `${px} ${(y - 2).toFixed(2)} ${((j - i) * 7.2).toFixed(2)} .6 re f\n`; i = j; } return o; };
  const plain = (s) => [...s].map((c) => [c, 0]), mid = (s, y) => put((W - s.length * 7.2) / 2, y, plain(s)), body = [];
  if (Object.keys(title).length) { let y = H - 260, o = ''; for (const [k, gap] of [['title', 36], ['credit', 24], ['author', 12], ['authors', 12], ['source', 24]]) if (title[k]) for (const l of title[k].split('\n').filter(Boolean)) { o += mid((k === 'title' ? l.toUpperCase() : l).replace(/[*_]/g, ''), y); y -= gap; } y = 108; for (const l of [title['draft date'], title.contact, title.copyright].filter(Boolean).join('\n').split('\n').reverse()) { o += put(108, y, plain(l)); y += 12; } body.push(o); }
  pages.forEach((p, n) => { let y = H - 72 - 9, o = n ? put(W - 72 - 7.2 * `${n + 1}.`.length, H - 45, plain(`${n + 1}.`)) : ''; for (const r of p) { const L = r.k === 'more' ? 20 : LAY[r.k]?.[0] || 0, x = r.k === 'transition' ? 108 + (60 - r.c.length) * 7.2 : r.k === 'centered' ? 108 + (60 - r.c.length) * 3.6 : 108 + L * 7.2; if (r.c.length) o += put(x, y, r.c); y -= 12; } body.push(o); });
  if (!ok) return null; // letters Courier doesn't have: the caller prints instead
  const fonts = ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique']; objs.push('<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${body.length}/Kids[${body.map((_, i) => `${7 + i * 2} 0 R`).join(' ')}]>>`, ...fonts.map((f) => `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`));
  body.forEach((b, i) => objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${8 + i * 2} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R/F3 5 0 R/F4 6 0 R>>>>>>`, `<</Length ${b.length}>>\nstream\n${b}endstream`));
  let s = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`; return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const runs = (chars, f) => { let o = '', i = 0; while (i < chars.length) { let j = i; while (j < chars.length && chars[j][1] === chars[i][1]) j++; o += f(chars.slice(i, j).map((c) => c[0]).join(''), chars[i][1]); i = j; } return o; };
export function fdx(text) {
  const lines = text.split('\n'), k = classify(lines), T = { scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition', centered: 'Action' };
  const body = lines.map((l, i) => T[k[i]] && l.trim() ? `<Paragraph${k[i] === 'centered' ? ' Alignment="Center"' : ''} Type="${T[k[i]]}">${runs(styled(bare(l, k[i]).trim(), k[i] === 'scene' ? 'character' : k[i]), (t, s) => { const st = [s & 1 && 'Bold', s & 2 && 'Italic', s & 4 && 'Underline'].filter(Boolean).join('+'); return `<Text${st ? ` Style="${st}"` : ''}>${esc(t)}</Text>`; })}</Paragraph>` : '').filter(Boolean).join('\n');
  const { title } = layout(text), tp = ['title', 'credit', 'author', 'authors', 'source', 'draft date', 'contact'].filter((x) => title[x]).map((x) => `<Paragraph Alignment="Center" Type="Action"><Text>${esc(title[x])}</Text></Paragraph>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<FinalDraft DocumentType="Script" Template="No" Version="1">\n<Content>\n${body}\n</Content>\n<TitlePage><Content>\n${tp}\n</Content></TitlePage>\n</FinalDraft>\n`;
}
export function scriptHTML(text) {
  const lines = text.split('\n'), k = classify(lines), { title } = layout(text), tag = (t, s) => { let o = esc(t); if (s & 4) o = `<u>${o}</u>`; if (s & 2) o = `<em>${o}</em>`; if (s & 1) o = `<strong>${o}</strong>`; return o; };
  const front = title.title ? `<header class="fx-front"><h1>${esc(title.title.replace(/[*_]/g, ''))}</h1>${['credit', 'author', 'authors', 'source', 'draft date'].filter((x) => title[x]).map((x) => `<p>${esc(title[x])}</p>`).join('')}</header>` : '';
  return `<div class="script">${front}${lines.map((l, i) => k[i] === 'break' ? '<hr>' : LAY[k[i]] && l.trim() ? `<p class="fx-${k[i]}">${runs(styled(bare(l, k[i]).trim(), k[i]), tag)}</p>` : '').join('\n')}</div>`;
}

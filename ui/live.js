// Live markdown: the text in the file is never changed, only how it looks.
// Marks print in the red half of the ribbon and step aside when you leave them.
import { Decoration, ViewPlugin, WidgetType, EditorView, layer } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { classify, ELEMENTS } from './fountain.js';
import { StateField, StateEffect, Facet, RangeSetBuilder } from '@codemirror/state';

export const liveConfig = Facet.define({ combine: (v) => v[0] || {} }); // { image(src), exists(name), hideMarks }
export const setFocus = StateEffect.define();
export const focusField = StateField.define({ create: () => 'off', update: (v, tr) => { for (const e of tr.effects) if (e.is(setFocus)) v = e.value; return v; } });
/** Fired when the list of notes changes, so links to missing notes restyle. */
export const refreshLinks = StateEffect.define();

class Check extends WidgetType {
  constructor(on) { super(); this.on = on; }
  eq(o) { return o.on === this.on; }
  toDOM(view) {
    const b = document.createElement('input'); b.type = 'checkbox'; b.checked = this.on; b.className = 'md-check'; b.setAttribute('aria-label', 'Task done');
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = (e) => { e.preventDefault(); const at = view.posAtDOM(b), line = view.state.doc.lineAt(at), m = /\[([ xX])\]/.exec(line.text); if (m) view.dispatch({ changes: { from: line.from + m.index + 1, to: line.from + m.index + 2, insert: m[1] === ' ' ? 'x' : ' ' } }); };
    return b;
  }
  ignoreEvent() { return true; }
}
class Img extends WidgetType {
  constructor(src, alt) { super(); this.src = src; this.alt = alt; }
  eq(o) { return o.src === this.src && o.alt === this.alt; }
  toDOM(view) {
    const f = document.createElement('span'); f.className = 'md-img'; const i = new Image(); i.alt = this.alt;
    i.onload = () => view.requestMeasure(); i.onerror = () => { f.classList.add('gone'); f.textContent = `Image not found: ${this.alt || this.src}`; view.requestMeasure(); };
    i.src = this.src; f.append(i); return f;
  }
}
class Rule extends WidgetType { eq() { return true; } toDOM() { const e = document.createElement('span'); e.className = 'md-rule'; return e; } }

const line = (cls, style) => Decoration.line({ attributes: { class: cls, ...(style ? { style } : {}) } });
const mark = (cls, attributes) => Decoration.mark({ class: cls, attributes });
// Shrunk to nothing instead of removed: a removed range adds a line-break opportunity, so a comma could wrap alone.
const hide = Decoration.mark({ class: 'md-hid' });
const M = { ink: mark('md-mark'), strong: mark('md-strong'), em: mark('md-em'), strike: mark('md-strike'), code: mark('md-code'), link: mark('md-link'), url: mark('md-url') };

const pen = document.createElement('canvas').getContext('2d');
const widths = new Map();
function width(view, text) {
  const cs = getComputedStyle(view.contentDOM), font = `${cs.fontSize} ${cs.fontFamily}`, id = font + '\n' + text;
  if (!widths.has(id)) { if (widths.size > 400) widths.clear(); pen.font = font; widths.set(id, pen.measureText(text).width); }
  return widths.get(id);
}
export const forgetWidths = () => widths.clear();

export function frontmatterEnd(doc) {
  if (doc.lines < 3 || doc.line(1).text !== '---') return 0;
  for (let i = 2; i <= Math.min(doc.lines, 80); i++) if (doc.line(i).text === '---') return doc.line(i).to;
  return 0;
}

function build(view) {
  const { state } = view, { doc } = state, cfg = state.facet(liveConfig), out = [], sel = state.selection.ranges;
  const near = (from, to) => !cfg.hideMarks || (view.hasFocus && sel.some((r) => r.from <= to && r.to >= from));
  const add = (from, to, d) => { if (to > from) out.push(d.range(from, to)); };
  const fm = frontmatterEnd(doc), code = [];
  const eachLine = (from, to, fn) => { for (let p = from; p <= to;) { const l = doc.lineAt(p); fn(l); p = l.to + 1; } };

  for (const { from, to } of view.visibleRanges) {
    if (fm && from <= fm) eachLine(Math.max(from, 0), Math.min(to, fm), (l) => out.push(line('md-front').range(l.from)));
    syntaxTree(state).iterate({ from, to, enter(n) {
      if (n.from < fm) return n.name === 'Document' ? undefined : false;
      const name = n.name;
      if (/^ATXHeading/.test(name)) { out.push(line(`md-h md-h${name.at(-1)}`).range(doc.lineAt(n.from).from)); return; }
      switch (name) {
        case 'HeaderMark': {
          const l = doc.lineAt(n.from);
          if (n.from === l.from + l.text.search(/\S/)) { const end = Math.min(l.to, n.to + (doc.sliceString(n.to, n.to + 1) === ' ' ? 1 : 0)); add(n.from, end, mark('md-hash', { style: `margin-left:${(-0.6 * (end - n.from)).toFixed(2)}em` })); }
          else near(l.from, l.to) ? add(n.from, n.to, M.ink) : add(n.from, n.to, hide);
          return;
        }
        case 'Paragraph': { const l = doc.lineAt(n.from); if (n.node.parent?.name === 'Document') out.push(line('md-p').range(l.from)); return; }
        case 'StrongEmphasis': add(n.from, n.to, M.strong); return;
        case 'Emphasis': add(n.from, n.to, M.em); return;
        case 'Strikethrough': add(n.from, n.to, M.strike); return;
        case 'EmphasisMark': case 'StrikethroughMark': { const p = n.node.parent; add(n.from, n.to, near(p.from, p.to) ? M.ink : hide); return; }
        case 'InlineCode': add(n.from, n.to, M.code); code.push([n.from, n.to]); return;
        case 'CodeMark': { const p = n.node.parent; if (p.name === 'InlineCode') add(n.from, n.to, near(p.from, p.to) ? M.ink : hide); else add(n.from, n.to, M.ink); return; }
        case 'CodeInfo': add(n.from, n.to, M.url); return;
        case 'FencedCode': case 'CodeBlock': {
          const a = doc.lineAt(n.from).from, z = doc.lineAt(n.to).from; code.push([n.from, n.to]);
          eachLine(Math.max(n.from, from), Math.min(n.to, to), (l) => out.push(line('md-pre' + (l.from === a ? ' first' : '') + (l.from === z ? ' last' : '')).range(l.from))); return;
        }
        case 'Blockquote': eachLine(Math.max(n.from, from), Math.min(n.to, to), (l) => out.push(line('md-quote').range(l.from))); return;
        case 'QuoteMark': { const l = doc.lineAt(n.from); const end = n.to + (doc.sliceString(n.to, n.to + 1) === ' ' ? 1 : 0); add(n.from, end, near(l.from, l.to) ? M.ink : hide); return; }
        case 'ListItem': {
          const l = doc.lineAt(n.from), task = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s)?/.exec(l.text); if (!task) return;
          const lead = width(view, task[1]), box = task[4] && !near(l.from + task[1].length, l.from + task[0].length - 1);
          const hang = box ? width(view, '– ') + 8 : width(view, task[0].slice(task[1].length));
          out.push(line('md-li' + (task[4] && /x/i.test(task[4]) ? ' done' : ''), `padding-left:${(lead + hang).toFixed(1)}px;text-indent:${(-lead - hang).toFixed(1)}px`).range(l.from));
          if (box) add(l.from + task[1].length, l.from + task[0].length, Decoration.replace({ widget: new Check(/x/i.test(task[4])) }));
          return;
        }
        case 'ListMark': { const l = doc.lineAt(n.from); if (!(/^\s*([-*+]|\d+[.)])\s+\[[ xX]\]\s/.test(l.text) && !near(n.from, n.from + 5))) add(n.from, n.to, M.ink); return; }
        case 'HorizontalRule': { const l = doc.lineAt(n.from); near(l.from, l.to) ? add(n.from, n.to, M.ink) : add(n.from, n.to, Decoration.replace({ widget: new Rule() })); return; }
        case 'CommentBlock': case 'Comment': add(n.from, n.to, mark('md-comment')); return false;
        case 'Table': eachLine(Math.max(n.from, from), Math.min(n.to, to), (l) => out.push(line('md-table').range(l.from))); return;
        case 'TableDelimiter': add(n.from, n.to, M.ink); return;
        case 'Image': {
          const m = /^!\[([^\]]*)\]\(\s*<?([^)>\s]+)>?/.exec(doc.sliceString(n.from, n.to));
          if (m && !near(n.from, n.to) && !doc.sliceString(n.from, n.to).includes('\n')) { add(n.from, n.to, Decoration.replace({ widget: new Img(cfg.image(m[2]), m[1]) })); return false; }
          add(n.from, n.to, M.url); return false;
        }
        case 'Link': {
          const u = n.node.getChild('URL'); if (!u) return;
          const marks = n.node.getChildren('LinkMark'); if (marks.length < 2) return;
          const show = near(n.from, n.to); add(marks[0].to, marks[1].from, mark('md-link', { 'data-href': doc.sliceString(u.from, u.to), title: '⌘-click to open' }));
          if (show) { add(marks[0].from, marks[0].to, M.ink); add(marks[1].from, n.to, M.url); } else { add(marks[0].from, marks[0].to, hide); add(marks[1].from, n.to, hide); }
          return;
        }
        case 'URL': if (!['Link', 'Image'].includes(n.node.parent?.name)) add(n.from, n.to, mark('md-link', { 'data-href': doc.sliceString(n.from, n.to), title: '⌘-click to open' })); return;
      }
    } });
    const text = doc.sliceString(from, to);
    for (const m of text.matchAll(/\[\[([^\]|\n]+)(\|([^\]\n]+))?\]\]/g)) {
      const a = from + m.index, z = a + m[0].length; if (a < fm || code.some(([x, y]) => a < y && z > x)) continue;
      const target = m[1].split('#')[0].trim(), show = near(a, z), start = m[3] && !show ? a + 2 + m[1].length + 1 : a + 2;
      add(a, start, show ? M.ink : hide); add(z - 2, z, show ? M.ink : hide);
      add(start, z - 2, mark('md-link md-wiki' + (cfg.exists(target) ? '' : ' md-new'), { 'data-note': target, title: cfg.exists(target) ? '⌘-click to open' : '⌘-click to create this note' }));
    }
  }
  return Decoration.set(out, true);
}

export const live = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = build(v); this.tree = syntaxTree(v.state); }
  update(u) {
    const tree = syntaxTree(u.state);
    // Don't reshuffle the line while an input method is composing on it.
    if (u.view.composing) { this.decorations = this.decorations.map(u.changes); return; }
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.geometryChanged || tree !== this.tree || u.transactions.some((t) => t.effects.some((e) => e.is(refreshLinks)))) { this.decorations = build(u.view); this.tree = tree; }
  }
}, { decorations: (v) => v.decorations });

/** Letters typed in the last moment. Each gets a mark of its own, so one landing never restarts another. */
export const dry = StateEffect.define();
let nth = 0;
export const ink = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    if (tr.effects.some((e) => e.is(dry))) v = Decoration.none; if (!tr.docChanged) return v; v = v.map(tr.changes);
    if (tr.isUserEvent('input.type')) { const add = []; tr.changes.iterChanges((_a, _b, from, to, t) => { if (to > from && to - from < 24 && t.lines === 1) add.push(mark('ink', { 'data-n': String(nth = (nth + 1) % 997) }).range(from, to)); }); if (add.length) { v = v.update({ add }); if (v.size > 24) { let k = v.size - 16; v = v.update({ filter: () => k-- <= 0 }); } } }
    return v;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Worn type: some letters sit a hair high or low, or strike lighter. The same letter in the same place always looks the same. */
const worn = ['wa', 'wb', 'wc', 'wd'].map((c) => mark(c));
export const wornType = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.make(v); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.make(u.view); }
  make(view) { const b = new RangeSetBuilder(); for (const { from, to } of view.visibleRanges) for (let p = from; p <= to;) { const l = view.state.doc.lineAt(p); p = l.to + 1; const t = l.text; for (let i = 0, n = Math.min(t.length, 900); i < n; i++) { const c = t.charCodeAt(i); if (c < 33 || (c > 0xd7ff && c < 0xe000)) continue; const x = Math.imul((c * 31 + i * 17) ^ (i << 7), 2654435761) >>> 27; if (x < 4) b.add(l.from + i, l.from + i + 1, worn[x]); } } return b.finish(); }
}, { decorations: (v) => v.decorations });

/* ── Screenplays ─────────────────────────────────────────── */
export const setPend = StateEffect.define();
/** What the writer has asked the current line to be, until they leave it. */
export const pend = StateField.define({ create: () => null, update(v, tr) { for (const e of tr.effects) if (e.is(setPend)) return e.value; if (v && (tr.docChanged || tr.selection)) { const a = tr.startState.doc.lineAt(tr.startState.selection.main.head).number, b = tr.state.doc.lineAt(tr.state.selection.main.head).number; if (a !== b) return null; } return v; } });
export const kinds = StateField.define({ create: (s) => read(s), update: (v, tr) => tr.docChanged || tr.selection || tr.effects.some((e) => e.is(setPend)) ? read(tr.state) : v });
const read = (s) => classify(s.doc.toString().split('\n'), s.doc.lineAt(s.selection.main.head).number - 1, s.field(pend, false) || null);
const fx = Object.fromEntries(Object.keys(ELEMENTS).map((k) => [k, line('fx-' + k)]));
export const script = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.make(v); }
  update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.startState.field(kinds) !== u.state.field(kinds)) this.decorations = this.make(u.view); }
  make(view) {
    const { doc, selection } = view.state, k = view.state.field(kinds), out = [], here = view.hasFocus ? doc.lineAt(selection.main.head).number : 0;
    for (const { from, to } of view.visibleRanges) for (let p = from; p <= to;) {
      const l = doc.lineAt(p); p = l.to + 1; const kind = k[l.number - 1]; if (fx[kind]) out.push(fx[kind].range(l.from)); const show = here === l.number;
      const m = { scene: /^\s*\.(?=[^.])/, character: /^\s*@/, transition: /^\s*>\s*/, action: /^\s*!/ }[kind]?.exec(l.text); if (m) out.push((show ? M.ink : hide).range(l.from, l.from + m[0].length));
      if (kind === 'centered') { const a = /^\s*>\s*/.exec(l.text)[0].length, z = /\s*<\s*$/.exec(l.text)[0].length; out.push((show ? M.ink : hide).range(l.from, l.from + a), (show ? M.ink : hide).range(l.to - z, l.to)); }
      if (kind === 'break') out.push(M.ink.range(l.from, l.to));
      if (['action', 'dialogue', 'centered'].includes(kind)) for (const e of l.text.matchAll(/(\*\*|\*|_)(?=\S)(.+?)\1/g)) { const a = l.from + e.index, n = e[1].length, z = a + e[0].length; out.push((show ? M.ink : hide).range(a, a + n), (n === 2 ? M.strong : e[1] === '*' ? M.em : mark('fx-u')).range(a + n, z - n), (show ? M.ink : hide).range(z - n, z)); }
    }
    return Decoration.set(out, true);
  }
}, { decorations: (v) => v.decorations });

/* ── Where pages end: a hairline and a number, drawn over the text without moving it ── */
export const setBreaks = StateEffect.define();
export const breaks = StateField.define({ create: () => [], update(v, tr) { for (const e of tr.effects) if (e.is(setBreaks)) return e.value; return tr.docChanged && v.length ? v.map((p) => tr.changes.mapPos(p, 1)) : v; } });
class Fold { constructor(y, w, n) { this.y = y; this.w = w; this.n = n; } eq(o) { return o.y === this.y && o.w === this.w && o.n === this.n; } draw() { const e = document.createElement('div'); e.className = 'fold'; e.append(document.createElement('span')); this.adjust(e); return e; } adjust(e) { e.style.top = this.y + 'px'; e.style.left = this.w[0] + 'px'; e.style.width = this.w[1] + 'px'; e.firstChild.textContent = this.n; } update(e) { this.adjust(e); return true; } }
export const folds = layer({ above: false, class: 'folds', update: (u) => u.docChanged || u.viewportChanged || u.geometryChanged || u.startState.field(breaks) !== u.state.field(breaks),
  markers(view) { const b = view.state.field(breaks); if (!b.length) return []; const s = view.scrollDOM, r = s.getBoundingClientRect(), c = view.contentDOM.getBoundingClientRect(), out = []; b.forEach((p, i) => { if (p < view.viewport.from || p > view.viewport.to) return; const q = view.coordsAtPos(Math.min(p, view.state.doc.length), 1); if (q) out.push(new Fold(Math.round(q.top - r.top + s.scrollTop) - 1, [Math.round(c.left - r.left + s.scrollLeft), Math.round(c.width)], String(i + 2))); }); return out; } });

/** Start and end of the sentence around a position, within its line. */
export function sentenceAt(doc, pos) {
  const l = doc.lineAt(pos), at = pos - l.from; let s = 0;
  const re = /[.!?…]+["'”’)\]*_]*(\s+|$)/g; let m;
  while ((m = re.exec(l.text))) { const end = m.index + m[0].length; if (end > at || end === l.length) return [l.from + s, l.from + end]; s = end; if (!m[0].length) break; }
  return [l.from + s, l.to];
}
const dim = Decoration.mark({ class: 'md-dim' }), dimLine = Decoration.line({ class: 'md-dimline' });
export const focusDim = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.make(v); }
  update(u) { if (u.docChanged || u.selectionSet || u.viewportChanged || u.startState.field(focusField) !== u.state.field(focusField)) this.decorations = this.make(u.view); }
  make(view) {
    const mode = view.state.field(focusField); if (mode === 'off') return Decoration.none;
    const { doc, selection: { main } } = view.state, b = new RangeSetBuilder();
    const a = mode === 'sentence' ? sentenceAt(doc, main.from)[0] : doc.lineAt(main.from).from;
    const z = mode === 'sentence' ? Math.max(main.to, sentenceAt(doc, main.to)[1]) : doc.lineAt(main.to).to;
    for (const { from, to } of view.visibleRanges) for (let p = from; p <= to;) {
      const l = doc.lineAt(p); p = l.to + 1;
      if (l.to < a || l.from > z) { b.add(l.from, l.from, dimLine); continue; }
      if (l.from < a) b.add(l.from, a, dim); if (l.to > z) b.add(z, l.to, dim);
    }
    return b.finish();
  }
}, { decorations: (v) => v.decorations });

export const linkClicks = (open) => EditorView.domEventHandlers({
  mousedown(e) { const t = e.target.closest?.('.md-link'); if (!t || !(e.metaKey || e.ctrlKey)) return false; e.preventDefault(); open(t.dataset); return true; },
});

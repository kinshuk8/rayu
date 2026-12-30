import { EditorState, Compartment, EditorSelection, Prec } from '@codemirror/state';
import { EditorView, keymap, drawSelection, placeholder, lineNumbers } from '@codemirror/view';
import { history, historyKeymap, defaultKeymap, undo, redo, indentMore, indentLess } from '@codemirror/commands';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { search, searchKeymap, openSearchPanel, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap } from '@codemirror/autocomplete';
import { live, liveConfig, focusField, focusDim, linkClicks, ink, script, kinds, pend, setPend, wornType, breaks, folds } from './live.js';
import { bare, facts } from './fountain.js';

export { openSearchPanel, undo, redo };
const WRAP = { '*': '*', _: '_', '`': '`', '"': '"', '(': ')', '[': ']', '~': '~', '“': '”' };
const wrapTyped = EditorView.inputHandler.of((view, from, to, text) => {
  if (from === to || !WRAP[text] || view.state.selection.ranges.length > 1) return false;
  view.dispatch({ changes: [{ from, insert: text }, { from: to, insert: WRAP[text] }], selection: { anchor: from + 1, head: to + 1 }, userEvent: 'input.wrap' }); return true;
});


/* ── Typing a screenplay ─────────────────────────────────── */
const UPPER = ['scene', 'character', 'transition'], here = (s) => { const l = s.doc.lineAt(s.selection.main.head); return [l, s.field(kinds)[l.number - 1]]; };
const put = (v, t) => { v.dispatch(v.state.replaceSelection(t), { scrollIntoView: true, userEvent: 'input.type' }); return true; };
const scriptKeys = [
  { key: 'Enter', run(v) { const s = v.state, [l, k] = here(s); if (!s.selection.main.empty || s.selection.main.head !== l.to || !l.text.trim()) return put(v, '\n'); if (k === 'scene' && l.text !== l.text.toUpperCase()) v.dispatch({ changes: { from: l.from, to: l.to, insert: l.text.toUpperCase() } }); return put(v, ['character', 'paren', 'title', 'section', 'synopsis'].includes(k) ? '\n' : '\n\n'); } },
  { key: 'Shift-Enter', run: (v) => put(v, '\n') },
  { key: 'Tab', run(v) { // what is this line? Press again to change it.
    const s = v.state, [l, k] = here(s), t = l.text.trim(), swap = (text, p = null) => { v.dispatch({ changes: { from: l.from, to: l.to, insert: text }, selection: { anchor: l.from + text.length }, effects: setPend.of(p), userEvent: 'input.format' }); return true; };
    if (!t && k === 'dialogue') { v.dispatch({ changes: { from: l.from, to: l.to, insert: '()' }, selection: { anchor: l.from + 1 }, effects: setPend.of('paren'), userEvent: 'input.format' }); return true; }
    if (!t) { const order = [null, 'character', 'scene', 'transition']; v.dispatch({ effects: setPend.of(order[(order.indexOf(s.field(pend)) + 1) % 4]) }); return true; }
    if (k === 'paren') { v.dispatch({ selection: { anchor: l.to } }); return put(v, '\n'); }
    const x = bare(l.text, k).trim();
    if (k === 'action') return swap(x.toUpperCase(), 'character'); if (k === 'character') return swap('.' + x); if (k === 'scene') return swap(x[0].toUpperCase() + x.slice(1).toLowerCase()); return true;
  } },
  { key: 'Shift-Tab', run(v) { v.dispatch({ effects: setPend.of(null) }); return true; } },
];
const capitals = EditorView.inputHandler.of((v, from, to, text) => {
  const s = v.state, k = here(s)[1]; if (!UPPER.includes(k) || text === text.toUpperCase()) return false;
  if (!s.field(pend) && k !== 'scene') return false; const up = text.toUpperCase(); v.dispatch({ changes: { from, to, insert: up }, selection: { anchor: from + up.length }, scrollIntoView: true, userEvent: 'input.type' }); return true;
});
function suggest(c) {
  const s = c.state, [l, k] = here(s), typed = l.text.trimStart(), up = typed.toUpperCase(), from = l.to - typed.length; if (c.pos !== l.to) return null; const known = () => facts(s.doc.toString());
  const some = (a, start = from, q = up) => { const o = [...new Set(a)].filter((x) => x !== q && x.startsWith(q)); return o.length ? { from: start, options: o.slice(0, 8).map((label) => ({ label })), filter: false } : null; };
  if (k === 'character' && (typed || s.field(pend))) return some(known().cast.map((x) => x[0]));
  if (k !== 'scene' && !/^(i|in|int|e|ex|ext)$/i.test(typed)) return null; if (typed.length < 5) return typed || s.field(pend) ? some(['INT. ', 'EXT. ', 'INT./EXT. ']) : null;
  const m = /\s-\s(\w*)$/.exec(typed); if (m) return some(['DAY', 'NIGHT', 'MORNING', 'EVENING', 'LATER', 'CONTINUOUS', 'MOMENTS LATER'], l.to - m[1].length, m[1].toUpperCase()); return some(known().scenes.map((x) => x[0]));
}

export class Editor {
  constructor(parent, hooks) {
    this.hooks = hooks; this.look = new Compartment(); this.numbers = this.worn = this.isScript = false; this.cfg = new Compartment(); this.hideMarks = true; this.typewriter = false; this.spell = new Compartment(); this.spellOn = true;
    this.view = new EditorView({ parent, state: this.state('') });
    this.view.scrollDOM.addEventListener('scroll', () => hooks.scroll?.(), { passive: true });
  }
  config() { return liveConfig.of({ image: this.hooks.image, exists: this.hooks.exists, hideMarks: this.hideMarks }); }
  lookExt() { return [this.numbers && !this.isScript ? lineNumbers() : [], this.worn ? wornType : []]; }
  spellAttr() { return EditorView.contentAttributes.of({ spellcheck: String(this.spellOn), autocorrect: 'on', autocapitalize: 'sentences', 'aria-label': 'Note text' }); }
  state(doc, selection) {
    const h = this.hooks;
    return EditorState.create({ doc, selection, extensions: [
      history(), drawSelection({ cursorBlinkRate: 1060 }), EditorView.lineWrapping, EditorState.allowMultipleSelections.of(true),
      this.isScript ? [pend, kinds, script, capitals, Prec.high(keymap.of(scriptKeys))] : [markdown({ base: markdownLanguage, completeHTMLTags: false, extensions: { remove: ['SetextHeading', 'IndentedCode'] } }), live, linkClicks(h.open), wrapTyped],
      this.cfg.of(this.config()), this.look.of(this.lookExt()), this.spell.of(this.spellAttr()), focusField.init(() => this.focus || 'off'), ink, focusDim, breaks, folds,
      EditorState.phrases.of({ next: 'Next', previous: 'Previous', all: 'Select all', 'match case': 'Match case', regexp: 'Pattern', 'by word': 'Whole word', replace: 'Replace', 'replace all': 'Replace all' }), placeholder(this.isScript ? 'INT. SOMEWHERE - DAY' : 'Start writing'), EditorView.scrollMargins.of(() => ({ top: 40, bottom: 60 })), search({ top: true }), highlightSelectionMatches({ minSelectionLength: 3 }),
      autocompletion({ icons: false, activateOnTypingDelay: 0, interactionDelay: 0, override: [this.isScript ? suggest : (c) => {
        const m = c.matchBefore(/\[\[[^\]\n]*/); if (!m) return null;
        return { from: m.from + 2, options: h.names().map((label) => ({ label, apply: (v, _c, from, to) => { const has = v.state.sliceDoc(to, to + 2) === ']]'; v.dispatch({ changes: { from, to, insert: label + (has ? '' : ']]') }, selection: { anchor: from + label.length + 2 } }); } })), validFor: /^[^\]\n]*$/ };
      }] }),
      this.isScript ? [] : Prec.high(keymap.of([{ key: 'Tab', run: (v) => /^\s*([-*+]|\d+[.)])\s/.test(v.state.doc.lineAt(v.state.selection.main.head).text) ? indentMore(v) : (v.dispatch(v.state.replaceSelection('\t')), true), shift: indentLess }])),
      keymap.of([...completionKeymap, ...markdownKeymap, ...searchKeymap.filter((k) => k.key !== 'Mod-d'), ...historyKeymap, ...defaultKeymap]),
      EditorView.domEventHandlers({
        paste: (e) => this.images(e.clipboardData, e), drop: (e, v) => { const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }); return this.images(e.dataTransfer, e, pos); },
      }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) h.change?.(u);
        if (u.docChanged || u.selectionSet) { const byMouse = u.transactions.some((t) => t.isUserEvent('select.pointer')); h.cursor?.(u); if (this.typewriter && !byMouse && this.view) this.center(); }
      }),
    ] });
  }
  images(data, e, pos) {
    const files = [...(data?.files || [])].filter((f) => f.type.startsWith('image/')); if (!files.length) return false;
    e.preventDefault(); const at = pos ?? this.view.state.selection.main.from; this.hooks.addImages(files, at); return true;
  }
  load(text, sel = 0, isScript = false) { if (this.view.dom.querySelector('.cm-panels')?.contains(document.activeElement)) document.activeElement.blur(); /* let the find box finish before it goes */ this.isScript = isScript; const p = Math.min(sel, text.length); this.view.setState(this.state(text, { anchor: p })); }
  /** Replace the text after an outside edit, touching only what differs so the cursor stays put. */
  patch(text) {
    const old = this.text; let a = 0, z = 0; const max = Math.min(old.length, text.length);
    while (a < max && old[a] === text[a]) a++; while (z < max - a && old[old.length - 1 - z] === text[text.length - 1 - z]) z++;
    this.view.dispatch({ changes: { from: a, to: old.length - z, insert: text.slice(a, text.length - z) } });
  }
  get text() { const d = this.view.state.doc; if (this.of !== d) { this.of = d; this.whole = d.toString(); } return this.whole; } // the same text is asked for many times between keystrokes
  reconfigure() { this.view.dispatch({ effects: [this.look.reconfigure(this.lookExt()), this.cfg.reconfigure(this.config()), this.spell.reconfigure(this.spellAttr())] }); }
  /** Hold the line being typed at a fixed height, and feed the page to meet it. */
  center(now) {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => {
      const v = this.view, s = v.scrollDOM, c = v.coordsAtPos(v.state.selection.main.head); if (!c) return;
      const box = s.getBoundingClientRect(), from = s.scrollTop, to = from + (c.top + c.bottom) / 2 - (box.top + box.height * .5), t0 = performance.now(), ms = now || !this.motion ? 0 : 150; if (Math.abs(to - from) < 1) return;
      const step = (t) => { const u = ms ? Math.min(1, Math.max(0, (t - t0) / ms)) : 1; s.scrollTop = from + (to - from) * (1 - (1 - u) ** 3); if (u < 1) this.raf = requestAnimationFrame(step); }; step(t0 + (ms ? 8 : 0));
    });
  }
  goto(pos, len = 0) { const p = Math.min(pos, this.view.state.doc.length); this.view.dispatch({ selection: { anchor: p, head: Math.min(p + len, this.view.state.doc.length) }, effects: EditorView.scrollIntoView(p, { y: 'start', yMargin: 90 }) }); this.view.focus(); }

  toggle(m) {
    const { view } = this, n = m.length;
    view.dispatch(view.state.changeByRange((r) => {
      const d = view.state.doc, w = r.empty ? view.state.wordAt(r.from) : null, a = w ? w.from : r.from, z = w ? w.to : r.to;
      const single = m === '*' && d.sliceString(a - 2, a) === '**' && d.sliceString(a - 3, a) !== '***';
      if (!single && d.sliceString(a - n, a) === m && d.sliceString(z, z + n) === m) return { changes: [{ from: a - n, to: a }, { from: z, to: z + n }], range: EditorSelection.range(r.anchor - n, r.head - n) };
      return { changes: [{ from: a, insert: m }, { from: z, insert: m }], range: EditorSelection.range(r.anchor + n, r.head + n) };
    }), { userEvent: 'input.format' }); view.focus();
  }
  lines(fn) {
    const { view } = this, { state } = view, ch = [], seen = new Set();
    for (const r of state.selection.ranges) for (let p = r.from; p <= r.to;) { const l = state.doc.lineAt(p); p = l.to + 1; if (seen.has(l.from)) continue; seen.add(l.from); const [len, ins] = fn(l.text); ch.push({ from: l.from, to: l.from + len, insert: ins }); }
    const set = state.changes(ch); view.dispatch({ changes: set, selection: state.selection.map(set, 1), userEvent: 'input.format' }); view.focus();
  }
  heading(n) { this.lines((t) => { const m = /^(#{1,6})\s+/.exec(t); return [m ? m[0].length : 0, n && !(m && m[1].length === n) ? '#'.repeat(n) + ' ' : '']; }); }
  task() { this.lines((t) => { const m = /^(\s*)(?:([-*+])\s+)?(\[[ xX]\]\s+)?/.exec(t); return [m[0].length, m[3] ? m[1] : `${m[1]}- [ ] `]; }); }
  link() {
    const { view } = this, r = view.state.selection.main, t = view.state.sliceDoc(r.from, r.to), url = /^https?:\/\/\S+$/.test(t);
    const ins = url ? `[](${t})` : `[${t}]()`; view.dispatch({ changes: { from: r.from, to: r.to, insert: ins }, selection: { anchor: r.from + (url || !t ? 1 : ins.length - 1) }, userEvent: 'input.format' }); view.focus();
  }
}

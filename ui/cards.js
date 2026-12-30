// Scenes as index cards. Drag one and the text moves with it.
import { h } from './icons.js';
import { classify, bare } from './fountain.js';
export function split(text, script) {
  const lines = text.split('\n'), kind = script ? classify(lines) : null, cuts = []; let pos = 0, fence = false;
  lines.forEach((l, i) => { if (/^\s*(```|~~~)/.test(l)) fence = !fence; if (script ? kind[i] === 'scene' : !fence && /^##\s+\S/.test(l)) cuts.push(pos); pos += l.length + 1; });
  return { intro: text.slice(0, cuts[0] ?? text.length), scenes: cuts.map((from, i) => { const raw = text.slice(from, cuts[i + 1] ?? text.length), nl = raw.indexOf('\n'), head = nl < 0 ? raw : raw.slice(0, nl); return { from, raw, title: script ? bare(head, 'scene').trim().toUpperCase() : head.replace(/^##\s+/, '').replace(/[*_`]|\[\[|\]\]/g, '').trim(), body: (nl < 0 ? '' : raw.slice(nl + 1)).replace(/<!--[\s\S]*?-->/g, '').trim() }; }) };
}
const tidy = (s) => s.replace(/\s*$/, '\n');
export const join = (intro, raws) => [intro.trim() ? tidy(intro) : '', ...raws.map(tidy)].filter(Boolean).join('\n');

/** Add an empty scene at the end. A code block, comment or note left open would swallow it, so close that first. */
export function grown(text, script) {
  const { intro, scenes } = split(text, script), head = script ? 'INT. SOMEWHERE - DAY\n\n' : '## New scene\n\n';
  for (const shut of ['', '```\n', '*/\n', ']]\n', '-->\n']) { const t = join(intro, [...scenes.map((s) => s.raw), shut + '\n' + head].map((x) => x.replace(/^\n(?=\S)/, ''))), now = split(t, script).scenes; if (now.length > scenes.length) return { text: t, pos: now.at(-1).from + (script ? 5 : 3), len: 9 }; }
  const t = join(intro, [...scenes.map((s) => s.raw), head]); return { text: t, pos: t.length, len: 0 };
}

export function cards({ get, set, script, open, add, motion }) {
  const grid = h('div.grid', { role: 'list' }), el = h('section', { id: 'cards', 'aria-label': 'Scene cards', hidden: true }, grid); let data, order = [], drag = null;
  /** Move things in the DOM, then let each one slide from where it was. */
  const flip = (change) => { const was = new Map(order.map((c) => [c, c.el.getBoundingClientRect()])); change(); if (motion()) for (const [c, a] of was) { if (c === drag?.c) continue; const b = c.el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top; if (dx || dy) c.el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); } };
  const number = () => order.forEach((c, i) => { c.n.textContent = i + 1; c.el.setAttribute('aria-label', `Scene ${i + 1} of ${order.length}: ${c.s.title}. Option and arrow keys move it.`); });
  const put = (c, to) => flip(() => { order.splice(order.indexOf(c), 1); order.splice(to, 0, c); order.forEach((x) => grid.insertBefore(x.el, plus)); number(); });
  const commit = () => { const t = join(data.intro, order.map((c) => c.s.raw)); if (t !== get()) set(t); const keep = order.indexOf(order.find((c) => c.el === document.activeElement)); draw(); order[keep]?.el.focus(); };
  const plus = h('button.card.plus', { type: 'button', onclick: () => add() }, 'New scene');
  function draw() {
    data = split(get(), script()); order = data.scenes.map((s) => {
      const n = h('span.no'), e = h('button.card', { type: 'button', role: 'listitem' }, h('span.head', {}, n, h('strong', {}, s.title)), h('span.gist', {}, s.body.replace(/[*_`>#]|\[\[|\]\]/g, '').slice(0, 260) || 'Empty')), c = { s, el: e, n };
      e.onpointerdown = (ev) => { if (ev.button) return; e.setPointerCapture(ev.pointerId); const r = e.getBoundingClientRect(); drag = { c, x: ev.clientX, y: ev.clientY, gx: ev.clientX - r.left, gy: ev.clientY - r.top, on: false }; };
      e.onpointermove = (ev) => {
        if (drag?.c !== c || (!drag.on && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5)) return; if (!drag.on) { drag.on = true; e.classList.add('held'); }
        const over = order.findIndex((o) => { if (o === c) return false; const r = o.el.getBoundingClientRect(); return ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; }); if (over >= 0 && !(drag.wait > performance.now())) { drag.wait = performance.now() + 180; put(c, over); }
        e.style.transform = 'none'; const r = e.getBoundingClientRect(); e.style.transform = `translate(${ev.clientX - drag.gx - r.left}px,${ev.clientY - drag.gy - r.top}px)`; const b = el.getBoundingClientRect(); if (ev.clientY > b.bottom - 50) el.scrollTop += 10; if (ev.clientY < b.top + 50) el.scrollTop -= 10;
      };
      const end = (ev) => { if (drag?.c !== c) return; const on = drag.on; drag = null; if (!on) { if (ev.type === 'pointerup') open(s.from); return; } const m = e.style.transform; e.style.transform = ''; e.classList.remove('held'); if (motion()) e.animate([{ transform: m }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }).finished.then(commit, commit); else commit(); };
      e.onpointerup = end; e.onpointercancel = end;
      e.onkeydown = (ev) => { const i = order.indexOf(c), per = Math.max(1, Math.round(grid.clientWidth / (e.offsetWidth + 14))), d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -per, ArrowDown: per }[ev.key]; if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(s.from); } else if (d) { ev.preventDefault(); const to = i + d; if (to < 0 || to >= order.length) return; if (ev.altKey) { put(c, to); e.focus(); commit(); } else order[to].el.focus(); } }; return c;
    });
    grid.replaceChildren(...order.map((c) => c.el), plus); number(); if (!order.length) grid.prepend(h('p.hint', {}, script() ? 'Scenes appear here as cards. Start a line with INT. or EXT. to write one.' : 'Every heading that starts with ## appears here as a card.'));
  }
  return { el, show() { el.hidden = false; draw(); }, hide() { el.hidden = true; }, refresh: () => !el.hidden && !drag && draw() };
}

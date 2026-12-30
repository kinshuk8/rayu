// Works out where prose would break across pages, by measuring the same words
// in the same font at the same width the page uses.
const pen = document.createElement('canvas').getContext('2d'), memo = new Map(); let sig = '';
function rows(text, width, indent) { // where each wrapped row starts
  const key = indent + text, hit = memo.get(key); if (hit) return hit; const out = [0]; let x = indent, p = 0;
  for (const w of text.match(/\s+|[^\s]+\s*/g) || []) { const full = pen.measureText(w).width, tight = pen.measureText(w.trimEnd()).width; if (x + tight > width && p > 0) { out.push(p); x = 0; } x += full; p += w.length; } if (memo.size > 6000) memo.clear(); memo.set(key, out); return out;
}
/** `o`: font, px, lead, width, height (of the text area), indent, blank (height of an empty line, in lines) */
export function proseBreaks(text, o) {
  const s = JSON.stringify(o); if (s !== sig) { memo.clear(); sig = s; } pen.font = `${o.px}px ${o.font}`; const H = o.height, L = o.px * o.lead, out = []; let y = 0, pos = 0, fence = false;
  for (const l of text.split('\n')) {
    if (/^(```|~~~)/.test(l)) fence = !fence; const h = !fence && /^(#{1,6})\s/.exec(l), k = h ? [1.6, 1.25, 1.08, 1, 1, 1][h[1].length - 1] : 1, t = h ? l.slice(h[0].length) : l, off = l.length - t.length, line = h ? L * k * .8 : L;
    if (!l.trim()) { y += L * o.blank; if (y > H) y = 0; pos += l.length + 1; continue; } if (h) y += y ? L * .7 : 0;
    const r = rows(t, o.width / k, o.indent && !h && !/^\s*([-*+>|]|\d+[.)])/.test(l) ? o.px * 1.5 : 0); if (h && y + line * r.length + L * 2 > H) { out.push(pos); y = 0; }
    for (const start of r) { if (y + line > H + .5) { out.push(pos + (start ? off + start : 0)); y = 0; } y += line; } pos += l.length + 1;
  }
  return out;
}

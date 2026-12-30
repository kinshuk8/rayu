// Naming, search and link rules shared by the app and the browser demo.
export const NOTE = /\.(md|markdown|mdown|txt|fountain)$/i;
export const stem = (p) => p.split('/').pop().replace(NOTE, '');
export const cleanName = (s) =>
  s.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/^[\s.]+/, '').replace(/\s+/g, ' ').trim().slice(0, 120);

export function searchTexts(texts, q, max = 30) {
  const needle = q.toLowerCase(), hits = [];
  if (needle.length < 2) return hits;
  for (const n of texts) {
    const low = n.text.toLowerCase();
    let at = low.indexOf(needle), per = 0;
    while (at >= 0 && per < 3) {
      const ls = n.text.lastIndexOf('\n', at - 1) + 1;
      const le = n.text.indexOf('\n', at);
      const end = le < 0 ? n.text.length : le;
      const s = Math.max(ls, at - 30);
      hits.push({ path: n.path, pos: at, before: (s > ls ? '…' : '') + n.text.slice(s, at), hit: n.text.slice(at, at + needle.length), after: n.text.slice(at + needle.length, Math.min(end, at + needle.length + 60)) });
      if (hits.length >= max) return hits;
      per++;
      at = low.indexOf(needle, end);
    }
  }
  return hits;
}

export function backlinksIn(texts, rel) {
  const name = stem(rel).toLowerCase();
  return texts.filter((n) => n.path !== rel && [...n.text.matchAll(/\[\[([^\]|#\n]+)/g)].some((m) => m[1].trim().toLowerCase() === name)).map((n) => n.path);
}

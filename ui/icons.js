const P = {
  pen: 'M5 19l1-4.200L16.200 4.600a1.700 1.700 0 0 1 2.400 0l.8.8a1.700 1.700 0 0 1 0 2.400L9.200 18zM14.500 6.300l3.200 3.200', sort: 'M4 7h12M4 12h8M4 17h5M18 10v8m0 0 2.500-2.500M18 18l-2.500-2.500', down: 'm7 10 5 5 5-5', stack: 'M6 8h12v11H6zM8 5h8',
  look: 'M3.5 18.500 8.500 5.500l5 13M5.200 14h6.600M14.500 18.500l3-8 3 8M15.600 15.800h3.900',
  plus: 'M12 5v14M5 12h14', folder: 'M3.5 18V6.5h5.6l2 2.5h9.4v9z', gear: 'M4 8h9m5 0h2M4 16h2m5 0h9M15.5 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4ZM8.5 13.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z',
  side: 'M3.5 5h17v14h-17zM9.5 5v14', search: 'M10.8 4.5a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6ZM15.4 15.4 20 20',
  list: 'M4 6h16M8 12h12M12 18h8', focus: 'M4 5h7M4 19h9M4 12h16', read: 'M12 6.5C9.5 4.8 6.5 4.6 3.5 5.2v13c3-.6 6-.4 8.5 1.3 2.5-1.7 5.5-1.9 8.5-1.3v-13c-3-.6-6-.4-8.5 1.3Zm0 0v13',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11', mute: 'M4 9.5v5h3.5L12 18.5v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
  clock: 'M12 5.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 9v3.700l2.400 1.500M9.500 3h5', play: 'M8.500 6v12l9.500-6z', pause: 'M9 6.500v11M15 6.500v11',
  chev: 'm9.500 7 5 5-5 5', close: 'M6 6l12 12M18 6 6 18', note: 'M6 3.500h8l4 4v13H6zM14 3.500v4h4', dots: 'M6 12h.01M12 12h.01M18 12h.01', plot: 'M3 17c3 0 4-9 8-9s4 6 10-3M7 17v4M11 8v4M18 7v4', cards: 'M4 5.500h7v5.500H4zM13.500 5.500h6.500v5.500h-6.500zM4 13.500h7V19H4zM13.500 13.500h6.500V19h-6.500z', wave: 'M3 12c2 0 2-5 4.500-5S10 17 12.500 17 15 7 17.500 7 19 12 21 12', flat: 'M3 12h18', keys: 'M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M18 11h.01M8 14.500h8', roller: 'M4 12h16M8 5v3M16 5v3M8 16v3M16 16v3',
};
export function icon(name, size = 18) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); s.classList.add('i');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[name]); s.append(p); return s;
}
/** Tiny DOM helper: h('button.icon', { onclick }, child, 'text') */
export function h(sel, props = {}, ...kids) {
  const [tag, ...cls] = sel.split('.'); const e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !k.startsWith('aria') && k !== 'style' && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return e;
}

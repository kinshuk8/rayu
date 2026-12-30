const $ = (i) => document.getElementById(i), THEMES = {
  plain: ['Plain', 'Quattro', 'For everyday writing. Nothing on the screen but the words.'], novel: ['Novelist', 'Literata', 'Long chapters, set like the paperback they’ll become.'], screen: ['Screenwriter', '"Courier Prime"', 'Courier, US Letter, and one page to the minute.'], coder: ['Coder', 'Jet', 'Line numbers and coloured markdown, for docs and readmes.'],
  chronicle: ['Chronicle', 'Fell', 'For larpers, lore and campaign letters. Seventeenth-century type on parchment.'], typewriter: ['Typewriter', '"Courier Prime"', 'For first drafts. Letters strike, the paper moves, nothing goes back.'], late: ['Late', 'Atk', 'Dim and warm, for two in the morning.'],
};
// Put the visitor's own system first.
if (/Win/.test(navigator.platform)) for (const p of document.querySelectorAll('.get')) { const [m, w] = [p.querySelector('[data-os=mac]'), p.querySelector('[data-os=win]')]; m.classList.remove('main'); w.classList.add('main'); p.prepend(w); }

const still = matchMedia('(prefers-reduced-motion: reduce)').matches, img = $('shot'); let turn = 0;
async function wear(k) {
  const [name, , said] = THEMES[k], mine = ++turn, next = new Image(); for (const b of $('themes').children) b.setAttribute('aria-checked', b.dataset.k === k); $('said').textContent = said; next.src = `img/${k}.webp`; await next.decode().catch(() => {}); if (mine !== turn) return;
  img.src = next.src; img.alt = `${k === 'screen' ? 'A screenplay' : 'A chapter'} open in the ${name} theme`; if (!still) img.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
}
for (const [k, [name, font]] of Object.entries(THEMES)) { const b = document.createElement('button'); b.type = 'button'; b.role = 'radio'; b.dataset.k = k; b.textContent = name; b.style.fontFamily = font + ',serif'; b.onclick = () => wear(k); $('themes').append(b); }
$('themes').onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const a = [...$('themes').children], n = a[(a.indexOf(document.activeElement) + d + a.length) % a.length]; n.focus(); n.click(); };
wear('novel');

/* Sound: rendered by the app's own engine, loaded only when someone asks to hear it. */
let ctx, keys, map, board = 'typewriter'; const on = {}, COUNT = { key: 7, space: 3, back: 2, enter: 1, up: 4 };
function wake() { if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); wake.ready = Promise.all([fetch('try/sounds/keys.json').then((r) => r.json()), fetch('try/sounds/keys.wav').then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))]).then(([m, b]) => { map = m; keys = b; }); } if (ctx.state === 'suspended') ctx.resume(); return wake.ready; }
function strike(part, gain = .5) { const at = map?.[`${board}-${part}-${Math.floor(Math.random() * COUNT[part])}`]; if (!at) return; const s = ctx.createBufferSource(), g = ctx.createGain(), j = part === 'enter' ? 0 : Math.random() - .5; s.buffer = keys; s.playbackRate.value = 1 + j * .07; g.gain.value = gain * (1 + j * .3); s.connect(g).connect(ctx.destination); s.start(0, ...at); }
const line = $('line'); line.onfocus = () => wake().catch(() => {});
line.onkeydown = (e) => { if (e.metaKey || e.ctrlKey) return; wake(); const p = e.key === ' ' ? 'space' : e.key === 'Enter' ? 'enter' : e.key === 'Backspace' ? 'back' : e.key.length === 1 ? 'key' : null; if (p && !(e.repeat && p === 'enter')) strike(p); }; line.onkeyup = (e) => { if (e.key.length === 1 && board !== 'typewriter') strike('up'); };
line.oninput = () => { if (!CSS.supports('field-sizing', 'content')) { line.style.height = 'auto'; line.style.height = line.scrollHeight + 'px'; } };
const chip = (box, text, fn, attr) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute(attr, 'false'); b.onclick = () => fn(b); $(box).append(b); return b; };
const first = Object.entries({ typewriter: 'Typewriter', thock: 'Thock', click: 'Click', soft: 'Soft' }).map(([k, n]) => chip('boards', n, async (b) => { board = k; for (const x of $('boards').children) x.setAttribute('aria-pressed', x === b); await wake(); [0, 110, 205, 330].forEach((t, i) => setTimeout(() => { strike(i === 3 ? 'space' : 'key'); if (k !== 'typewriter') setTimeout(() => strike('up'), 55); }, t)); }, 'aria-pressed'))[0]; first.setAttribute('aria-pressed', 'true');
for (const [box, k, n] of [...Object.entries({ dusk: 'Dusk', sunday: 'Sunday', tape: 'Slow tape' }).map((x) => ['music', ...x]), ...Object.entries({ rain: 'Rain', waves: 'Waves', fire: 'Fire', train: 'Train', garden: 'Garden', night: 'Crickets', deep: 'Deep', fan: 'Fan', brown: 'Brown noise', pink: 'Pink noise' }).map((x) => ['noises', ...x])]) chip(box, n, async (b) => {
  wake(); if (box === 'music' && !on[k]) for (const x of $('music').children) if (x !== b && x.getAttribute('aria-pressed') === 'true') x.click(); // one tune at a time
  if (on[k]) { const { g, s } = on[k]; delete on[k]; b.setAttribute('aria-pressed', 'false'); g.gain.setTargetAtTime(0, ctx.currentTime, .2); s?.stop(ctx.currentTime + 1.2); return; }
  const me = on[k] = { g: ctx.createGain() }; me.g.gain.value = 0; me.g.connect(ctx.destination); b.setAttribute('aria-pressed', 'true');
  try { const buf = await fetch(`try/sounds/${k}.mp3`).then((r) => r.arrayBuffer()).then((x) => ctx.decodeAudioData(x)); if (on[k] !== me) return; me.s = ctx.createBufferSource(); me.s.buffer = buf; me.s.loop = true; me.s.connect(me.g); me.s.start(); me.g.gain.setTargetAtTime(.32, ctx.currentTime, .4); } catch { delete on[k]; b.setAttribute('aria-pressed', 'false'); $('soundnote').textContent = 'That sound didn’t load. Check your connection and press it again.'; }
}, 'aria-pressed');

// A small animal that keeps you company at the foot of the page. It's drawn from
// a few joints, so it can move from any pose to any other. It holds still while you type.
export const PETS = { cat: 'Cat', dog: 'Dog', sparrow: 'Sparrow' };
export const COATS = { ink: 'Ink', ginger: 'Ginger', grey: 'Grey', brown: 'Brown', cream: 'Cream' };
const HUES = { ginger: '#c47a3a', grey: '#8b9098', brown: '#7a5a43', cream: '#dcc7a3' };
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

/* Poses face left. x grows to the right and y grows upward from the floor. Circles are [x, y, radius]. */
const CAT = {
  sit: { hip: [8, 9, 9], mid: [2.5, 16, 7.4], sho: [-3, 23, 5.8], head: [-6, 35, 0], ff: [-4, 0], fn: [-8, 0], hf: [2, 0], hn: [0, 0], tail: [15, 4, 24, 1, 30, 3, 32, 9], fold: 1 },
  stand: { hip: [12, 18, 6.6], mid: [0, 17.6, 6], sho: [-11, 18.5, 6.2], head: [-20, 27, 0], ff: [-9, 0], fn: [-13, 0], hf: [16, 0], hn: [12, 0], tail: [17, 21, 26, 24, 24, 35, 31, 40], fold: 0 },
  loaf: { hip: [9, 8.4, 8.4], mid: [0, 8.6, 8.4], sho: [-8, 9, 7.6], head: [-14, 18.5, 0], ff: [-9, 1], fn: [-12, 1], hf: [5, 1], hn: [3, 1], tail: [16, 5, 22, 0, 10, 1, 3, 1.6], fold: 1 },
  sleep: { hip: [8, 7.6, 7.8], mid: [0, 8.2, 8], sho: [-7, 7, 7], head: [-12, 6.6, .34], ff: [-9, 1], fn: [-10, 1], hf: [5, 1], hn: [3, 1], tail: [14, 5, 17, -1, 0, 0.6, -10, 1.6], fold: 1 },
  stretch: { hip: [12, 20, 6.8], mid: [1, 13.4, 6], sho: [-10, 8, 5.6], head: [-17, 12, -.16], ff: [-23, 0], fn: [-26, 0], hf: [16, 0], hn: [12, 0], tail: [17, 23, 25, 27, 23, 38, 30, 42], fold: 0 },
  groom: { hip: [8, 9, 9], mid: [2.5, 15.6, 7.6], sho: [-3, 22, 6], head: [-9, 29, .5], ff: [-4, 0], fn: [-12, 21], hf: [2, 0], hn: [0, 0], tail: [15, 4, 24, 1, 30, 3, 32, 9], fold: 1 },
};
const DOG = {
  sit: { hip: [9, 10, 9.4], mid: [3, 19, 8], sho: [-3, 28, 7], head: [-8, 42, 0], ff: [-3, 0], fn: [-8, 0], hf: [2, 0], hn: [0, 0], tail: [17, 5, 23, 4, 28, 7, 31, 12], fold: 1 },
  stand: { hip: [15, 24, 7.4], mid: [1, 23, 7], sho: [-13, 25, 7.8], head: [-23, 38, 0], ff: [-11, 0], fn: [-15, 0], hf: [19, 0], hn: [15, 0], tail: [21, 28, 27, 31, 29, 38, 28, 43], fold: 0 },
  loaf: { hip: [13, 9.4, 9], mid: [1, 9.6, 8.6], sho: [-11, 11, 8], head: [-19, 24, 0], ff: [-24, 1.6], fn: [-27, 1.6], hf: [5, 1], hn: [3, 1], tail: [21, 5, 27, 3, 32, 3, 36, 5], fold: 1 },
  sleep: { hip: [13, 8.6, 8.8], mid: [1, 9, 8.4], sho: [-10, 8, 7.6], head: [-20, 7.4, .12], ff: [-24, 1.4], fn: [-27, 1.4], hf: [5, 1], hn: [3, 1], tail: [21, 4, 27, 1, 32, 1, 36, 1.8], fold: 1 },
  stretch: { hip: [15, 26, 7.4], mid: [1, 17, 7], sho: [-12, 10, 7], head: [-21, 18, -.12], ff: [-28, 0], fn: [-31, 0], hf: [19, 0], hn: [15, 0], tail: [21, 30, 27, 34, 28, 41, 26, 46], fold: 0 },
  groom: { hip: [9, 10, 9.4], mid: [3, 19, 8], sho: [-3, 28, 7], head: [-10, 41, -.26], ff: [-3, 0], fn: [-8, 0], hf: [2, 0], hn: [0, 0], tail: [17, 5, 23, 4, 28, 7, 31, 12], fold: 1 },
};
const BIRD = {
  sit: { body: [0, 11.5, 9.4, 7.6, .34], head: [-7, 19.4, 5.5, 0], tail: [8, 9, 19, 5.5], lift: 0 }, stand: { body: [0, 12, 9.4, 7.2, .3], head: [-7.6, 20, 5.4, 0], tail: [8, 10, 19, 8], lift: 0 },
  loaf: { body: [0, 9.6, 9.8, 8.4, .2], head: [-6, 16.4, 5.7, 0], tail: [8, 8, 19, 5], lift: 0 }, sleep: { body: [0, 9.2, 10, 8.8, .12], head: [-4.6, 13.6, 5.8, .5], tail: [8, 7.4, 19, 4.6], lift: 0 },
  stretch: { body: [0, 13, 9.2, 7, .5], head: [-6.6, 22, 5.4, -.3], tail: [8, 9, 20, 3], lift: 1 }, groom: { body: [0, 11, 9.4, 7.4, -.16], head: [-9.6, 11, 5.4, .9], tail: [8, 13, 18, 17], lift: 0 },
};
const RIG = { cat: { poses: CAT, w: 116, h: 60, pace: 30, stride: 5.2, lift: 3.4, leg: [3.1, 1.95], tail: [2.5, 1.7] }, dog: { poses: DOG, w: 128, h: 66, pace: 36, stride: 7, lift: 4.6, leg: [3.7, 2.3], tail: [2.8, 1.5] }, sparrow: { poses: BIRD, w: 60, h: 40, pace: 26 } };
const copy = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));
const ease = (p, q, t) => { for (const k in q) if (Array.isArray(q[k])) q[k].forEach((v, i) => { p[k][i] = mix(p[k][i], v, t); }); else p[k] = mix(p[k], q[k], t); };

/** Draw one animal. `s` holds its joints and what its face is doing. */
export function draw(g, kind, s, ink) {
  const { p, t } = s; g.lineJoin = g.lineCap = 'round';
  const link = (a, b, c) => { // two circles and everything between them
    g.fillStyle = c; const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy); g.beginPath();
    if (d <= Math.abs(a[2] - b[2]) + .01) { const m = a[2] > b[2] ? a : b; g.arc(m[0], -m[1], m[2], 0, TAU); g.fill(); return; }
    const an = Math.atan2(-dy, dx), k = Math.acos((a[2] - b[2]) / d); g.arc(a[0], -a[1], a[2], an + k, an - k + TAU); g.arc(b[0], -b[1], b[2], an - k, an + k); g.closePath(); g.fill();
  };
  const shape = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y, a, b, u, v], i) => i ? u == null ? a == null ? g.lineTo(x, -y) : g.quadraticCurveTo(a, -b, x, -y) : g.bezierCurveTo(a, -b, u, -v, x, -y) : g.moveTo(x, -y)); g.closePath(); g.fill(); };
  const eye = (x, y, r = 1.15) => { if (s.open > .25) { g.fillStyle = ink.eye; g.beginPath(); g.ellipse(x, -y, r, r * 1.25 * s.open, 0, 0, TAU); g.fill(); } else { g.strokeStyle = ink.eye; g.lineWidth = .9; g.beginPath(); g.arc(x, -y - .8, r * 1.35, .35, Math.PI - .35); g.stroke(); } };
  if (kind === 'sparrow') return bird();
  const rig = RIG[kind], breath = Math.sin(t * 1.9) * .32, [r1, r2] = rig.leg, dog = kind === 'dog';
  const leg = (from, paw, bend, c) => { const m = [(from[0] + paw[0]) / 2 + bend, (from[1] + paw[1]) / 2, (r1 + r2) / 2 - .1], f = [paw[0], paw[1] + r2, r2]; link([from[0], from[1], r1], m, c); link(m, f, c); link(f, [paw[0] - 2.1, paw[1] + r2 * .82, r2 * .82], c); };
  const tail = (c) => { const q = p.tail, sway = s.wag, pt = (u) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u]; return [b[0] * q[0] + b[1] * q[2] + b[2] * q[4] + b[3] * q[6] + sway[0] * u * u, b[0] * q[1] + b[1] * q[3] + b[2] * q[5] + b[3] * q[7] + sway[1] * u * u]; }; let a = null; for (let i = 0; i <= 12; i++) { const u = i / 12, [x, y] = pt(u), k = [x, Math.max(y, mix(...rig.tail, u) - .2), mix(...rig.tail, u)]; if (a) link(a, k, c); a = k; } };
  const curled = p.fold > .5 && p.tail[6] < p.hip[0]; if (!curled) tail(ink.coat); // behind, unless it's wrapped round the front
  leg([p.sho[0] + 1.5, p.sho[1] - 1, 0], p.ff, .6, ink.far); if (p.fold < .5) leg([p.hip[0] + 1.5, p.hip[1] - 1, 0], p.hf, 2.2, ink.far); else link([p.hip[0] - 3, 2.2, 2.4], [p.hf[0], 2, 2], ink.far);
  const hip = [p.hip[0], p.hip[1], p.hip[2]], mid = [p.mid[0], p.mid[1] + breath * .4, p.mid[2] + breath], sho = p.sho, neck = [p.head[0] + (dog ? 2.4 : 1.6), p.head[1] - (dog ? 3 : 2.4), dog ? 4.8 : 4.6];
  link(hip, mid, ink.coat); link(mid, sho, ink.coat); link(hip, sho, ink.coat); link(sho, neck, ink.coat);
  if (p.fold < .5) leg([p.hip[0], p.hip[1] - 1, 0], p.hn, 2.2, ink.coat); else link([p.hip[0] - 2, 2.6, 2.6], [p.hn[0] - 1, 2.1, 2.1], ink.coat);
  leg([p.sho[0] - .5, p.sho[1] - 1, 0], p.fn, .6, ink.coat);
  if (curled) tail(ink.far);
  { const a = [mix(neck[0], sho[0], .42), mix(neck[1], sho[1], .42)], dx = neck[0] - sho[0], dy = neck[1] - sho[1], d = Math.hypot(dx, dy) || 1, n = mix(neck[2], sho[2], .42) + .1; if (d > 6.4 && dy > 1.5) { g.strokeStyle = ink.collar; g.lineWidth = 1.5; g.lineCap = 'butt'; g.beginPath(); g.moveTo(a[0] - dy / d * n, -(a[1] + dx / d * n)); g.quadraticCurveTo(a[0] - dx / d * 1.6, -(a[1] - dy / d * 1.6), a[0] + dy / d * n, -(a[1] - dx / d * n)); g.stroke(); g.lineCap = 'round'; } }
  g.save(); g.translate(p.head[0], -p.head[1]); g.rotate(-p.head[2] + s.tilt); const look = s.look * 1.1, ear = s.ear;
  if (dog) {
    link([0, 0, 6.7], [-2.4, -.6, 6], ink.coat); link([-5, -1.8, 4.2], [-11, -3, 2.7], ink.coat); g.fillStyle = ink.eye2; g.beginPath(); g.ellipse(-13, 1.6, 1.5, 1.25, 0, 0, TAU); g.fill();
    shape([[-.6, 6.2], [5, 4.4, 3.4, 7.8], [5.6 + ear, -6.4, 7.4 + ear, -1.4], [.8, -1.6, 2.4, -7.4], [-.6, 6.2, -1.2, 2]], ink.far); eye(-4.6 + look * .5, 1.7, 1.1); if (s.happy) { g.strokeStyle = ink.eye; g.lineWidth = .7; g.beginPath(); g.moveTo(-12, 4.6); g.quadraticCurveTo(-9, 6, -6.6, 4.2); g.stroke(); }
  } else {
    const up = (x, f) => shape([[x - 4.2 * f, 4.6], [x + 2.5 * f + ear * f * .7, 10.9 - Math.abs(ear) * 1.4, x - 1.2 * f, 8.8], [x + 3.9 * f, 1.8, x + 4.3 * f, 6.8]], ink.coat); up(-4, -1); up(4, 1);
    g.fillStyle = ink.coat; g.beginPath(); g.ellipse(0, 0, 8.6, 7.1, 0, 0, TAU); g.fill(); eye(-4.4 + look, -.1, 1.2); eye(1.8 + look, -.1, 1.2); g.fillStyle = ink.nose; g.beginPath(); g.moveTo(-2.3 + look, 1.9); g.lineTo(-.3 + look, 1.9); g.lineTo(-1.3 + look, 3.1); g.fill();
  }
  g.restore();
  function bird() {
    const [bx, by, rx, ry, rot] = p.body, [hx, hy, hr, down] = p.head, b = 1 + Math.sin(t * 2.4) * .018, hop = s.hop || 0; g.save(); g.translate(0, -hop);
    g.strokeStyle = ink.leg; g.lineWidth = 1; const feet = hop > .4 ? 2.4 : 0; for (const x of [-1.6, 2]) { g.beginPath(); g.moveTo(x + .6, -(by - ry + 1.6)); g.lineTo(x + feet * .6, -feet); if (!feet) { g.moveTo(x - 2.3, 0); g.lineTo(x + 1.5, 0); } g.stroke(); }
    link([p.tail[0], p.tail[1], 2.8], [p.tail[2] + s.wag[0] * .2, p.tail[3] + s.wag[1] * .5, 1.3], ink.far); g.save(); g.translate(bx, -by); g.rotate(rot); g.scale(b, b); g.fillStyle = ink.coat; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill(); g.restore(); link([bx - 3.4, by + 2.4, 5.4], [hx, hy, hr], ink.coat);
    g.save(); g.translate(hx, -hy); g.rotate(-down + s.tilt); g.fillStyle = ink.beak; g.beginPath(); g.moveTo(-hr + .9, -1.9); g.lineTo(-hr - 3.3, .5); g.lineTo(-hr + 1, 1.5); g.fill(); eye(-1.9, 1, 1); g.restore();
    const f = p.lift + (hop > .4 ? .8 : 0), wx = bx + 1.6, wy = by + 1.4; shape([[wx - 5.6, wy + 2.8], [wx + 9.6, wy - 2.2 + f * 12, wx + 1.5, wy + 6 + f * 7], [wx - 2.6, wy - 4, wx + 2.6, wy - 5.4 + f * 3], [wx - 5.6, wy + 2.8, wx - 6.6, wy - 1.2]], ink.far); g.restore();
  }
}
export const still = (kind, pose) => ({ p: copy(RIG[kind].poses[pose]), t: 0, open: pose === 'sleep' ? 0 : 1, wag: [0, 0], look: 0, ear: 0, tilt: 0, hop: 0 });
export const sizeOf = (kind) => RIG[kind];
export function colours(coat, css) { // css(k) reads one of the theme's colours as #rrggbb
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (a) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), blend = (a, b, t) => hex(rgb(a).map((v, i) => mix(v, rgb(b)[i], t))), lum = (h) => { const [r, g, b] = rgb(h); return (r * .3 + g * .59 + b * .11) / 255; };
  const floor = css('floor'), dark = lum(floor) < .4, base = HUES[coat] || blend(dark ? '#f1efe9' : '#26272b', floor, dark ? .16 : .05), pale = lum(base) > .5; let body = base; if (Math.abs(lum(body) - lum(floor)) < .16) body = blend(body, dark ? '#ffffff' : '#000000', .26);
  return { coat: body, far: blend(body, pale ? '#3a2f28' : coat === 'ink' ? '#ffffff' : '#000000', pale ? .24 : coat === 'ink' ? .13 : .26), eye: pale ? '#26221f' : '#f4efe2', eye2: pale ? '#26221f' : coat === 'ink' ? '#0c0c0d' : '#1d1815', nose: pale ? '#9a5b52' : '#c98d84', collar: css('accent'), beak: pale ? '#a9772c' : '#d8a24a', leg: pale ? '#a9772c' : '#b98a4c' };
}

/** Decides what it does next. `room()` gives the stretch of floor it may use. */
export class Pet {
  constructor(box, { room, css, moving, says }) {
    Object.assign(this, { box, room, css, moving, says }); this.kind = 'none'; this.busy = 0; this.x = null; this.dir = 1; this.act = 'sit'; this.until = 0; this.t = 0; this.blink = 3; this.seen = performance.now(); this.break = false;
    this.c = document.createElement('canvas'); this.c.setAttribute('role', 'img'); this.c.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pat(); }); box.append(this.c); document.addEventListener('visibilitychange', () => this.wake());
  }
  wear(kind, coat, name) { this.box.hidden = !PETS[kind]; if (!PETS[kind]) { this.kind = 'none'; return; } const fresh = kind !== this.kind; this.kind = kind; this.coat = coat; this.name = name; this.rig = RIG[kind]; this.c.setAttribute('aria-label', name || PETS[kind]); this.c.title = name || ''; if (fresh) { this.s = still(kind, 'sit'); this.act = 'sit'; this.until = 6; this.to = null; } this.tint(); this.wake(); }
  tint() { if (this.kind !== 'none') { this.ink = colours(this.coat, this.css); this.size(); this.wake(); } }
  size() { const d = Math.min(3, devicePixelRatio || 1), { w, h } = this.rig; this.c.width = w * d; this.c.height = h * d; this.c.style.width = w + 'px'; this.c.style.height = h + 'px'; this.d = d; }
  span() { const [lo, hi] = this.room(), half = this.rig.w * .36; return hi - lo < half * 2 ? [(lo + hi) / 2, (lo + hi) / 2] : [lo + half, hi - half]; }
  wake() { if (this.on || this.kind === 'none' || document.hidden) return; this.on = true; this.last = performance.now(); requestAnimationFrame((n) => this.tick(n)); }
  /** You're writing. It settles and watches the page. */
  typing() { this.seen = performance.now(); this.busy = 4; if (['walk', 'groom', 'stretch'].includes(this.act)) this.go('sit', 9); if (this.act === 'sleep' && this.t > (this.woke || 0)) { this.woke = this.t + 40; this.go('loaf', 30); } }
  rest(on) { this.break = on; this.seen = performance.now(); if (this.kind === 'none') return; on ? this.go('stretch', 2.6) : this.go('sit', 14); }
  pat() { this.seen = performance.now(); this.happy = 2.4; if (this.act === 'sleep' || this.act === 'walk') this.go('sit', 8); if (this.name) this.says?.(this.name, this.x); this.wake(); }
  go(act, secs) { this.act = act; this.until = secs; this.to = null; }
  next() {
    const idle = (performance.now() - this.seen) / 1000, r = Math.random(), [a, b] = this.span(); if (idle > 150 && !this.break) return this.go('sleep', 40); if (this.act === 'stretch') { this.go('walk', 30); this.to = mix(a, b, Math.random()); return; }
    const roam = this.busy <= 0 && b - a > 24 && r < (this.break ? .6 : .22); if (roam) { this.go('walk', 30); do this.to = mix(a, b, Math.random()); while (Math.abs(this.to - this.x) < 20); return; }
    if (this.busy <= 0 && r > .86) return this.go('groom', 3.4); this.go(r < .62 ? 'sit' : 'loaf', 9 + Math.random() * 16);
  }
  tick(now) {
    if (this.kind === 'none' || document.hidden) { this.on = false; return; } const live = this.moving(), dt = Math.min(.1, (now - this.last) / 1000), slow = this.act === 'sleep' && !this.happy ? .09 : .03; if (live && dt < slow) return void requestAnimationFrame((n) => this.tick(n)); this.last = now;
    const s = this.s, [lo, hi] = this.span(); if (this.x == null) this.x = hi; this.x = clamp(this.x, lo, hi);
    if (!live) { this.s = still(this.kind, 'sit'); this.dir = 1; this.paint(); this.on = false; return; } // sits still, and costs nothing
    this.t += dt; s.t = this.t; this.busy -= dt; this.until -= dt; this.happy = Math.max(0, (this.happy || 0) - dt); if (this.until <= 0) this.next();
    let goal = this.rig.poses[this.act === 'walk' ? 'stand' : this.act]; const bird = this.kind === 'sparrow';
    if (this.act === 'walk') {
      const d = this.to == null ? 0 : clamp(this.to, lo, hi) - this.x; if (Math.abs(d) < 2) this.go('sit', 5 + Math.random() * 8); else {
        this.dir = d < 0 ? 1 : -1; const set = clamp((Math.abs(this.s.p.fold || 0) < .3 ? 1 : 0), 0, 1); this.x += Math.sign(d) * this.rig.pace * dt * set; this.gait = (this.gait || 0) + dt * (bird ? 2.6 : this.rig.pace / this.rig.stride / 2.2) * set;
        if (bird) { const u = this.gait % 1; s.hop = u < .5 ? Math.sin(u * TAU) * 5 : 0; } else { goal = copy(goal); const st = this.rig.stride, foot = (k, ph) => { const a = (this.gait + ph) * TAU; goal[k][0] += Math.cos(a) * st; goal[k][1] = Math.max(0, Math.sin(a)) * this.rig.lift; }; foot('fn', 0); foot('hn', .25); foot('ff', .5); foot('hf', .75); const bob = Math.sin(this.gait * TAU * 2) * .5; goal.sho[1] += bob; goal.hip[1] -= bob; goal.head[1] += bob * .7; }
      }
    } else { s.hop = mix(s.hop || 0, 0, .3); if (this.busy > 0) this.dir = 1; }
    if (this.act === 'groom') { goal = copy(goal); const n = Math.sin(this.t * (bird ? 9 : 7)); if (bird) { goal.head[1] += Math.max(0, n) * 6; goal.head[0] += n * .6; } else { goal.head[1] += n * 1.1; if (this.kind === 'cat') goal.fn[1] += n * 1.3; } }
    ease(s.p, goal, 1 - Math.exp(-dt * (this.act === 'walk' ? 16 : this.act === 'sleep' ? 2.4 : 6)));
    // Small signs of life.
    this.blink -= dt; if (this.blink < -.13) this.blink = 2.2 + Math.random() * 5; const shut = this.act === 'sleep' || this.blink < 0 || (this.happy && this.kind === 'cat') || (this.act === 'groom' && !bird && this.kind === 'cat'); s.open = mix(s.open, shut ? 0 : 1, shut ? .6 : .5); s.happy = this.happy > 0;
    const calm = this.act === 'sleep', wag = this.happy && this.kind === 'dog' ? [Math.sin(this.t * 17) * 4.4, 1] : calm ? [0, 0] : bird ? [0, Math.max(0, Math.sin(this.t * 1.1) - .93) * 60] : [Math.sin(this.t * 1.25) * (this.act === 'walk' ? 2.6 : 3), Math.sin(this.t * 1.25 + 1) * 1.6]; s.wag[0] = mix(s.wag[0], wag[0], .5); s.wag[1] = mix(s.wag[1], wag[1], .5);
    if ((this.glance = (this.glance || 0) - dt) < 0) { this.glance = 1.5 + Math.random() * 4; this.aim = this.busy > 0 ? -.9 : Math.random() * 2 - 1; this.flick = Math.random() < .5 ? .22 : 0; } this.flick = Math.max(0, (this.flick || 0) - dt); s.look = mix(s.look, this.aim, .2); s.ear = mix(s.ear, this.flick > 0 ? 1.5 : 0, .5); s.tilt = mix(s.tilt, this.happy ? -.14 : calm ? 0 : this.aim * -.05, .12);
    this.paint(); requestAnimationFrame((n) => this.tick(n));
  }
  paint() { const g = this.c.getContext('2d'), { w, h } = this.rig, d = this.d; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.setTransform(d * this.dir, 0, 0, d, w / 2 * d, (h - 1.5) * d); draw(g, this.kind, this.s, this.ink); this.c.style.transform = `translateX(${Math.round((this.x - w / 2) * d) / d}px)`; }
}

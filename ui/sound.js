// The page says which key was struck; in the app, Rust makes the sound. In the
// browser preview the same sounds play from files that Rust rendered.
import { desktop, call } from './store.js';
export const BOARDS = { typewriter: 'Typewriter', thock: 'Thock', click: 'Click', soft: 'Soft' };
export const NOISES = { rain: 'Rain', waves: 'Waves', fire: 'Fire', train: 'Train', garden: 'Garden', night: 'Crickets', deep: 'Deep', fan: 'Fan', brown: 'Brown noise', pink: 'Pink noise' };
export const MUSIC = { dusk: ['Dusk', 'Slow drums and warm keys'], sunday: ['Sunday', 'A little brighter and quicker'], tape: ['Slow tape', 'No drums, just drifting chords'] };
const ROWS = ['`1234567890-=', 'qwertyuiop[]\\', "asdfghjkl;'", 'zxcvbnm,./'], PAN = {};
ROWS.forEach((r, y) => [...r].forEach((c, x) => { PAN[c] = Math.max(-1, Math.min(1, (x + y * .35 - 5.6) / 6)) * .42; })); PAN.Backspace = PAN.Enter = .42; PAN.Tab = -.42;

/** The browser's stand-in for the Rust engine. Files added here last until the page is closed. */
function preview() {
  let ctx, out, map, buf, vol = .6; const count = { key: 7, space: 3, back: 2, enter: 1, up: 4 }, packs = {}, files = { loops: {}, pictures: {} }, on = {}, want = {};
  const wake = () => { if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); out = ctx.createGain(); out.gain.value = vol ** 1.6; const lim = ctx.createDynamicsCompressor(); out.connect(lim); lim.connect(ctx.destination); wake.lim = lim; Promise.all([fetch('sounds/keys.json').then((r) => r.json()), fetch('sounds/keys.wav').then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))]).then(([m, b]) => { map = m; buf = b; }).catch(() => {}); } if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  const play = (b, a, d, pan, gain, rate) => { const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan; s.connect(g).connect(p).connect(out); s.start(0, a, d); };
  const layer = async (id, name, own, v) => { want[id] = v; if (!ctx) return; const l = on[id]; if (l) { l.g.gain.setTargetAtTime(v ** 1.6, ctx.currentTime, .25); if (!v) { delete on[id]; l.s?.stop(ctx.currentTime + 1.5); } return; } if (!v) return; const g = ctx.createGain(); g.gain.value = 0; g.connect(wake.lim); const me = on[id] = { g }; try { const b = own ? files.loops[name] : await ctx.decodeAudioData(await (await fetch(`sounds/${name}.mp3`)).arrayBuffer()); if (on[id] !== me) return; me.s = ctx.createBufferSource(); me.s.buffer = b; me.s.loop = true; me.s.connect(g); me.s.start(); g.gain.setTargetAtTime(want[id] ** 1.6, ctx.currentTime, .4); } catch { delete on[id]; } };
  const start = () => { if (ctx) return; wake(); for (const id in want) if (want[id]) layer(id, id.replace(/^file:/, ''), id.startsWith('file:'), want[id]); }; addEventListener('pointerdown', start, true); addEventListener('keydown', start, true);
  return {
    strike: ({ board, part, pan, gain }) => { wake(); const j = part === 'enter' ? 0 : Math.random() - .5, pk = packs[board]; if (pk) { if (part === 'up') return; return play(pk[Math.floor(Math.random() * pk.length)], 0, 4, pan, gain * (1 + j * .3), 1 + j * .03); } const id = `${board}-${part}-${Math.floor(Math.random() * count[part])}`; if (map?.[id]) play(buf, ...map[id], pan, gain * (1 + j * .3), 1 + j * .07); },
    bell: () => { wake(); if (map) play(buf, ...map.bell, .2, 1, 1); }, chime: ({ rest }) => { wake(); if (!map) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = .7; s.connect(g).connect(wake.lim); s.start(0, ...map[`chime-${rest}`]); }, alarm() {}, key_volume: ({ value }) => { vol = value; if (out) out.gain.value = vol ** 1.6; }, key_pack: async () => {}, noise: ({ name, own, volume }) => layer((own ? 'file:' : '') + name, name, own, volume),
    shelf: async () => ({ keys: Object.keys(packs), loops: Object.keys(files.loops), pictures: Object.keys(files.pictures) }),
    add: async (kind, name, bytes, pack) => { if (kind === 'pictures') { files.pictures[name] = URL.createObjectURL(new Blob([bytes])); return name; } wake(); let b; try { b = await ctx.decodeAudioData(bytes.buffer.slice(0)); } catch { throw new Error('That file couldn’t be played'); } if (kind === 'keys') { (packs[pack] ||= []).push(b); return pack; } files.loops[name] = b; return name; },
    remove: async (kind, name) => { if (kind === 'keys') delete packs[name]; else delete files[kind][name]; }, url: (n) => files.pictures[n] || '',
  };
}
export class Sound {
  constructor() { const p = this.web = desktop ? null : preview(); this.send = async (cmd, a) => p ? p[cmd](a) : call(cmd, a); this.on = true; this.board = 'typewriter'; this.held = new Set(); this.playing = {}; }
  quiet(cmd, a) { this.send(cmd, a).catch(() => {}); }
  strike(part, key = '', gain = 1, board = this.board) { this.quiet('strike', { board, part, pan: PAN[key] ?? 0, gain }); }
  bell() { if (this.on) this.quiet('bell', {}); }
  chime(rest) { this.quiet('chime', { rest }); }
  volume(v) { if (v !== this.v) this.quiet('key_volume', { value: this.v = v }); }
  async use(board) { this.board = board; if (!BOARDS[board] && this.pack !== board) { await this.send('key_pack', { name: board }); this.pack = board; } }
  /** `mix`: { 'rain': 40, 'file:Street.mp3': 20 } */
  async noise(mix) { let bad = null; for (const id of new Set([...Object.keys(mix), ...Object.keys(this.playing)])) { const v = (mix[id] || 0) / 100; if ((this.playing[id] || 0) === v) continue; if (v) this.playing[id] = v; else delete this.playing[id]; const own = id.startsWith('file:'); try { await this.send('noise', { name: own ? id.slice(5) : id, own, volume: v }); } catch (e) { bad = [id, e]; delete this.playing[id]; } } return bad; }
  static part(e) { return e.key === ' ' ? 'space' : e.key === 'Enter' ? 'enter' : e.key === 'Backspace' || e.key === 'Delete' ? 'back' : e.key.length === 1 || ['Tab', 'Dead', 'Process'].includes(e.key) ? 'key' : null; }
  keydown(e) { const part = Sound.part(e); if (!this.on || !part || (e.repeat && part === 'enter')) return; this.held.add(e.code); this.strike(part, e.key.length === 1 ? e.key.toLowerCase() : e.key, e.repeat ? .45 : e.shiftKey ? 1.1 : 1); }
  keyup(e) { if (this.held.delete(e.code) && this.on && this.board !== 'typewriter') this.strike('up', e.key.length === 1 ? e.key.toLowerCase() : e.key); }
}

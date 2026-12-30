// Settings outlive versions, crashes and curious people with text editors. Nothing
// that comes back from storage is used until it's been checked against what it should be.
const plain = (v) => v != null && typeof v === 'object' && !Array.isArray(v), within = (v, [a, b]) => Math.max(a, Math.min(b, v));
const COLOUR = /^#[0-9a-f]{6}$/i, RANGES = { size: [7, 40], lead: [1, 3], chars: [30, 140], margin: [5, 60], zoom: [50, 250], pw: [60, 500], ph: [60, 700], dim: [0, 100] };
/** Keep whatever has the right shape; anything else falls back to `base`. */
function like(base, was) { const out = { ...base }; if (plain(was)) for (const [k, d] of Object.entries(base)) { const v = was[k]; if (d === null ? v === null || typeof v === 'string' : typeof d === 'object' ? plain(v) : typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v))) out[k] = v; } return out; }
const numbers = (o, r) => Object.fromEntries(Object.entries(o).filter(([, v]) => Number.isFinite(v) && v >= r[0]).map(([k, v]) => [k, Math.min(v, r[1])]));
/** `kits`: the choices each setting may take. */
export function mend(defaults, was, { base, papers, letters, carets, focus, themes, pets, coats, music }) {
  if (!plain(was)) return { ...defaults }; const p = like(defaults, was); for (const k of ['music', 'timer', 'made', 'pet']) p[k] = like(defaults[k], was[k]);
  const one = (o, k, set, d) => { if (!Object.hasOwn(set, o[k])) o[k] = d; };
  const look = (v) => { if (!plain(v)) return null; const out = {}; for (const [k, d] of Object.entries(base)) { const x = v[k]; if (x === undefined || typeof x !== typeof d || (typeof d === 'number' && !Number.isFinite(x)) || (COLOUR.test(d) && !COLOUR.test(x))) continue; out[k] = RANGES[k] ? within(x, RANGES[k]) : x; } for (const [k, set] of [['page', papers], ['letters', letters], ['caret', carets], ['focus', focus]]) if (k in out && !Object.hasOwn(set, out[k])) delete out[k]; return out; };
  p.mine = Object.fromEntries(Object.entries(p.mine).map(([k, v]) => [k, look(v), v]).filter(([k, v]) => v && !themes[k]).map(([k, v, was]) => [k, { ...base, ...v, name: typeof was.name === 'string' && was.name.trim() ? was.name.slice(0, 60) : 'My theme' }]));
  p.mods = Object.fromEntries(Object.entries(p.mods).map(([k, v]) => [k, look(v)]).filter(([k, v]) => v && (themes[k] || p.mine[k])));
  const worn = { ...themes, ...p.mine }; one(p, 'theme', worn, 'plain'); one(p, 'day', worn, 'plain'); one(p, 'dusk', worn, 'night'); one(p, 'scriptPage', { letter: 1, a4: 1 }, 'letter'); one(p, 'sort', { recent: 1, name: 1 }, 'recent'); if (p.panel !== null) one(p, 'panel', { look: 1, sounds: 1, room: 1, outline: 1 }, null);
  if (typeof p.offer.v !== 'string' || typeof p.offer.url !== 'string') p.offer = {}; p.volume = within(p.volume, [0, 100]); p.noise = numbers(p.noise, [1, 100]); p.pos = numbers(p.pos, [0, 1e9]); p.targets = numbers(p.targets, [1, 1e7]);
  one(p.music, 'station', music, 'dusk'); p.music.volume = within(p.music.volume, [0, 100]); one(p.pet, 'kind', { ...pets, none: 1 }, 'none'); one(p.pet, 'coat', coats, 'ink'); p.pet.name = p.pet.name.slice(0, 24);
  const t = p.timer; for (const [k, r] of [['focus', [1, 180]], ['short', [1, 60]], ['long', [1, 120]], ['every', [2, 8]]]) t[k] = Math.round(within(t[k], r)); return p;
}

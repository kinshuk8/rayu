// Is there a newer Rāyu? GitHub is asked at most once a day, and told nothing about you.
const FEED = 'https://api.github.com/repos/kinshuk8/rayu/releases/latest', HOME = 'https://github.com/kinshuk8/rayu/releases/', FILES = { darwin: 'Rayu-Mac.dmg', windows: 'Rayu-Windows-Setup.exe' };
const parts = (v) => /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(v))?.slice(1).map(Number);
export const newer = (a, b) => { const x = parts(a), y = parts(b); if (!x || !y) return false; const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
/** What a release offers this computer, or null. A release with no installer yet is still being built, so it doesn't count. */
export function offer(r, mine, os) {
  if (!r || r.draft || r.prerelease || !newer(r.tag_name, mine)) return null; const f = Array.isArray(r.assets) && r.assets.find((a) => a?.name === FILES[os] && a.state === 'uploaded');
  return f && String(f.browser_download_url).startsWith(HOME) ? { v: r.tag_name.replace(/^v/, ''), url: f.browser_download_url } : null;
}
/** A saved offer is only good while it's still newer, and still points at Rāyu's own page. */
export const valid = (o, mine) => !!o && newer(o.v, mine) && typeof o.url === 'string' && o.url.startsWith(HOME);
export const notes = (v) => `${HOME}tag/v${v}`;
export async function look(mine, os) {
  const stop = AbortSignal.timeout(12000), r = await fetch(FEED, { headers: { accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`); return offer(await r.json(), mine, os);
}

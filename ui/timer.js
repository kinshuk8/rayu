// Pomodoro: a stretch of writing, then a rest. It keeps the time it should end,
// not a count of ticks, so a sleeping laptop or a hidden window can't throw it off.
export const PHASES = { focus: 'Focus', short: 'Break', long: 'Long break' };
export class Timer {
  constructor(set, on) { this.set = set; this.on = on; this.phase = 'focus'; this.done = 0; this.running = false; this.left = null; }
  get length() { return this.set[this.phase] * 60000; }
  /** Milliseconds to go. */
  get now() { return Math.max(0, this.running ? this.end - Date.now() : this.left ?? this.length); }
  get started() { return this.running || this.left != null; }
  start() { if (this.running) return; this.end = Date.now() + this.now; this.left = null; this.running = true; this.on.change('start'); this.beat(); }
  pause() { if (!this.running) return; this.left = this.now; this.running = false; clearTimeout(this.t); this.on.change('pause'); }
  toggle() { this.running ? this.pause() : this.start(); }
  reset() { this.halt(); this.phase = 'focus'; this.done = 0; this.on.change('reset'); }
  halt() { clearTimeout(this.t); this.running = false; this.left = null; }
  skip() { this.next(false); }
  beat() { clearTimeout(this.t); if (!this.running) return; if (this.now <= 0) return this.next(true); this.on.tick(); this.t = setTimeout(() => this.beat(), this.now % 1000 || 1000); }
  /** The clock kept outside the page says it's time. */
  ring() { if (this.running && this.end - Date.now() < 400) this.next(true); }
  next(finished) {
    const was = this.phase; this.halt(); if (was === 'focus') { if (finished) this.done++; this.phase = finished && this.done % this.set.every === 0 ? 'long' : 'short'; } else { if (was === 'long') this.done = 0; this.phase = 'focus'; }
    const go = this.set.auto && finished; this.on.turn(was, this.phase, finished, go); go ? this.start() : this.on.change('turn');
  }
}
export const clock = (ms) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };

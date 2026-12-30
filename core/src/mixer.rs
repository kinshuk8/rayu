//! Mixes key strikes and any number of background noises into one stereo
//! stream. Runs on the audio thread, so nothing here waits or reads files.
use crate::{ambience::Ambience, lofi::Lofi, synth::{self, Part, Rng, BOARDS}};
use std::sync::Arc;

/// Someone's own recording, kept at the rate it was made.
pub struct Clip { pub sr: f32, pub data: Vec<[i16; 2]> }
impl Clip {
    /// Fold the last moments over the first, so it loops without a seam.
    pub fn looped(mut self) -> Self {
        let n = self.data.len(); let x = ((self.sr * 1.5) as usize).min(n / 3); if x < 64 { return self; } let end = n - x;
        for i in 0..x { let (a, b) = (i as f32 / x as f32 * std::f32::consts::FRAC_PI_2).sin_cos(); for c in 0..2 { self.data[i][c] = (self.data[i][c] as f32 * a + self.data[end + i][c] as f32 * b).clamp(-32768.0, 32767.0) as i16; } }
        self.data.truncate(end); self
    }
    fn at(&self, pos: f64) -> Option<(f32, f32)> { let i = pos as usize; let (a, b) = (self.data.get(i)?, self.data.get(i + 1)?); let f = pos.fract() as f32; let m = |c: usize| (a[c] as f32 + (b[c] as f32 - a[c] as f32) * f) / 32768.0; Some((m(0), m(1))) }
}
/// Someone's own key sounds, sorted by which key they're for.
#[derive(Default)]
pub struct Pack { pub parts: [Vec<Clip>; 5] }
#[derive(Clone)]
pub enum Noise { Made(usize), Music(usize), File(Arc<Clip>) }

pub enum Cmd {
    /// board (one past the last built-in means the person's own pack), part, pan, gain
    Strike(usize, Part, f32, f32), Bell, Chime(bool), KeyVolume(f32), Pack(Option<Arc<Pack>>),
    /// name, what to play if it isn't playing yet, volume. Zero fades it out and lets it go.
    Layer(String, Option<Noise>, f32),
}
pub struct Bank { keys: Vec<Vec<Vec<Vec<f32>>>>, bell: Vec<f32>, chimes: [Vec<f32>; 2] }
impl Bank { pub fn render(sr: f32) -> Arc<Self> { Arc::new(Self { keys: BOARDS.iter().map(|b| Part::ALL.iter().map(|&p| (0..p.variants()).filter_map(|v| synth::render(b, p, v, sr)).collect()).collect()).collect(), bell: synth::bell(sr), chimes: [synth::chime(false, sr), synth::chime(true, sr)] }) } }

enum Src { Key(usize, usize, usize), Own(Arc<Pack>, usize, usize), Bell, Chime(usize) }
struct Voice { src: Src, pos: f64, rate: f64, l: f32, r: f32 }
enum Play { Made(Box<Ambience>), Music(Box<Lofi>), File(Arc<Clip>, f64) }
struct Layer { name: String, play: Play, now: f32, to: f32 }

pub struct Mixer { bank: Arc<Bank>, pack: Option<Arc<Pack>>, voices: Vec<Voice>, layers: Vec<Layer>, r: Rng, last: usize, sr: f32, vol: f32, room: Vec<(f32, f32)>, at: usize, lp: (f32, f32) }
impl Mixer {
    pub fn new(sr: f32, bank: Arc<Bank>) -> Self { Self { bank, pack: None, voices: Vec::with_capacity(48), layers: Vec::with_capacity(16), r: Rng::new(4242), last: 9, sr, vol: 0.44, room: vec![(0.0, 0.0); (sr * 0.05) as usize], at: 0, lp: (0.0, 0.0) } }
    pub fn silent(&self) -> bool { self.voices.is_empty() && self.layers.is_empty() }
    pub fn apply(&mut self, c: Cmd) {
        match c {
            Cmd::KeyVolume(v) => self.vol = v.clamp(0.0, 1.0).powf(1.6), Cmd::Pack(p) => self.pack = p, Cmd::Bell => self.push(Src::Bell, 0.2, 1.0, 1.0),
            Cmd::Chime(rest) => self.push(Src::Chime(rest as usize), 0.0, 0.7, 1.0),
            Cmd::Layer(name, noise, v) => {
                let to = v.clamp(0.0, 1.0).powf(1.6);
                if let Some(l) = self.layers.iter_mut().find(|l| l.name == name) { l.to = to; }
                else if let (Some(n), true) = (noise, to > 0.0) { let seed = 101 + name.bytes().map(u32::from).sum::<u32>(); self.layers.push(Layer { name, now: 0.0, to, play: match n { Noise::Made(i) => Play::Made(Box::new(Ambience::new(i, self.sr, seed))), Noise::Music(i) => Play::Music(Box::new(Lofi::new(i, self.sr, std::time::UNIX_EPOCH.elapsed().map_or(7, |d| d.subsec_nanos() | 1)))), Noise::File(c) => Play::File(c, 0.0) } }); }
            }
            Cmd::Strike(b, p, pan, gain) => {
                let own = if b >= BOARDS.len() { self.pack.clone() } else { None };
                let (n, part) = match &own { Some(k) => { let i = if k.parts[p as usize].is_empty() && p != Part::Up { 0 } else { p as usize }; (k.parts[i].len(), i) } None => (self.bank.keys.get(b).map_or(0, |k| k[p as usize].len()), p as usize) };
                if n == 0 { return; }
                let mut i = (self.r.unit() * n as f32) as usize % n; if n > 1 && i == self.last { i = (i + 1) % n; } self.last = i; // never the same strike twice running
                let j = if p == Part::Enter { 0.0 } else { self.r.next() * 0.5 }; let g = gain.clamp(0.0, 1.5) * (1.0 + j * 0.3); let mut rate = 1.0 + j as f64 * 0.07;
                let src = match own { Some(k) => { rate = (1.0 + j as f64 * 0.03) * k.parts[part][i].sr as f64 / self.sr as f64; Src::Own(k, part, i) } None => Src::Key(b, part, i) }; self.push(src, pan.clamp(-1.0, 1.0), g, rate);
            }
        }
    }
    fn push(&mut self, src: Src, pan: f32, g: f32, rate: f64) { if self.voices.len() == 48 { self.voices.remove(0); } let a = (pan + 1.0) * std::f32::consts::FRAC_PI_4; self.voices.push(Voice { src, pos: 0.0, rate, l: a.cos() * g * 1.2, r: a.sin() * g * 1.2 }); }
    pub fn next(&mut self) -> (f32, f32) {
        let (mut l, mut r) = (0.0, 0.0); let bank = &self.bank; let mut chime = (0.0, 0.0); // kept apart, so it's heard with the keys turned down
        self.voices.retain_mut(|v| {
            let mono = |b: &[f32]| { let i = v.pos as usize; (i + 1 < b.len()).then(|| { let s = b[i] + (b[i + 1] - b[i]) * v.pos.fract() as f32; (s, s) }) };
            let s = match &v.src { Src::Key(a, p, i) => mono(&bank.keys[*a][*p][*i]), Src::Bell => mono(&bank.bell), Src::Chime(i) => mono(&bank.chimes[*i]), Src::Own(k, p, i) => k.parts[*p][*i].at(v.pos) };
            let Some((a, b)) = s else { return false }; v.pos += v.rate; if let Src::Chime(_) = v.src { chime.0 += a * v.l; chime.1 += b * v.r; } else { l += a * v.l; r += b * v.r; } true
        });
        // A desk and a wall behind it: three early reflections, softened.
        let n = self.room.len(); let tap = |ms: f32| self.room[(self.at + n - (ms * 0.001 * self.sr) as usize) % n];
        let (a, b, c) = (tap(9.0), tap(17.0), tap(31.0)); self.lp.0 += (a.1 * 0.16 + b.0 * 0.12 + c.1 * 0.09 - self.lp.0) * 0.35; self.lp.1 += (a.0 * 0.16 + b.1 * 0.12 + c.0 * 0.09 - self.lp.1) * 0.35;
        self.room[self.at] = (l, r); self.at = (self.at + 1) % n; l = (l + self.lp.0) * self.vol + chime.0; r = (r + self.lp.1) * self.vol + chime.1;
        let glide = 3.2 / self.sr; let sr = self.sr as f64;
        self.layers.retain_mut(|y| {
            y.now += (y.to - y.now) * glide; if y.to == 0.0 && y.now < 0.0004 { return false; }
            let (a, b) = match &mut y.play { Play::Made(m) => m.next(), Play::Music(m) => m.next(), Play::File(c, pos) => { let s = c.at(*pos).unwrap_or_else(|| { *pos = 0.0; c.at(0.0).unwrap_or_default() }); *pos += c.sr as f64 / sr; s } };
            l += a * y.now; r += b * y.now; true
        });
        (limit(l), limit(r))
    }
}
/// Clean until it's loud, then rounds off instead of cracking.
fn limit(x: f32) -> f32 { let a = x.abs(); if a < 0.7 { x } else { x.signum() * (0.7 + 0.28 * (1.0 - (-(a - 0.7) / 0.28).exp())) } }

#[cfg(test)]
mod tests {
    use super::*;
    fn tone(n: usize) -> Clip { Clip { sr: 22050.0, data: (0..n).map(|i| { let v = ((i as f32 * 0.09).sin() * 20000.0) as i16; [v, v] }).collect() } }
    #[test] fn a_full_mix_never_clips() {
        let mut m = Mixer::new(48000.0, Bank::render(48000.0)); m.apply(Cmd::KeyVolume(1.0));
        for i in 0..10 { m.apply(Cmd::Layer(format!("n{i}"), Some(Noise::Made(i)), 0.8)); } m.apply(Cmd::Layer("mine".into(), Some(Noise::File(Arc::new(tone(90000).looped()))), 0.5));
        let mut pack = Pack::default(); pack.parts[0].push(tone(2000)); m.apply(Cmd::Pack(Some(Arc::new(pack)))); let mut peak = 0f32;
        for i in 0..48000 * 8 { if i % 2400 == 0 { m.apply(Cmd::Strike(i / 48000 % 5, if i % 12000 == 0 { Part::Enter } else { Part::Key }, 0.3, 1.1)); } let (l, r) = m.next(); peak = peak.max(l.abs()).max(r.abs()); }
        assert!(peak > 0.3 && peak < 1.0, "{peak}"); for i in 0..10 { m.apply(Cmd::Layer(format!("n{i}"), None, 0.0)); } m.apply(Cmd::Layer("mine".into(), None, 0.0)); for _ in 0..48000 * 6 { m.next(); } assert!(m.silent());
    }
    #[test] fn music_fades_in_and_out_and_the_chime_ignores_key_volume() {
        let mut m = Mixer::new(44100.0, Bank::render(44100.0)); m.apply(Cmd::KeyVolume(0.0)); m.apply(Cmd::Chime(true)); let mut peak = 0f32; for _ in 0..44100 * 4 { peak = peak.max(m.next().0.abs()); } assert!(peak > 0.1 && peak < 0.8, "{peak}");
        m.apply(Cmd::Layer("lofi".into(), Some(Noise::Music(0)), 0.5)); peak = 0.0; for _ in 0..44100 * 6 { peak = peak.max(m.next().0.abs()); } assert!(peak > 0.05 && peak < 0.9, "{peak}"); m.apply(Cmd::Layer("lofi".into(), None, 0.0)); for _ in 0..44100 * 6 { m.next(); } assert!(m.silent());
    }
    #[test] fn own_sounds_loop_without_a_click() {
        let mut m = Mixer::new(44100.0, Bank::render(44100.0)); m.apply(Cmd::Layer("x".into(), Some(Noise::File(Arc::new(tone(80000).looped()))), 1.0)); for _ in 0..88200 { m.next(); }
        let (mut last, mut jump) = (m.next().0, 0f32); for _ in 0..44100 * 8 { let v = m.next().0; jump = jump.max((v - last).abs()); last = v; } assert!(jump < 0.09, "{jump}");
    }
}

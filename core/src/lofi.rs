//! Lo-fi, played live. Chords, bass, drums and a small tune are chosen bar by
//! bar, so it never loops, and nobody owns it but the listener.
use crate::synth::{Band, Rng};
use std::f32::consts::TAU;

pub const MUSIC: [&str; 3] = ["dusk", "sunday", "tape"];

/// A bass note and the four notes the right hand holds, written in F and moved to each station's key.
type Chord = (i32, [i32; 4]);
const GM9: Chord = (43, [58, 62, 65, 69]); const C13: Chord = (36, [58, 62, 64, 69]); const FMAJ9: Chord = (41, [57, 60, 64, 67]); const DM9: Chord = (38, [57, 60, 64, 65]);
const BBMAJ9: Chord = (46, [57, 60, 62, 65]); const AM7: Chord = (45, [55, 60, 64, 67]); const C9SUS: Chord = (36, [58, 62, 65, 67]); const EM7B5: Chord = (40, [55, 58, 62, 67]);
const A7: Chord = (45, [55, 58, 61, 65]); const CM9: Chord = (36, [58, 62, 63, 67]); const F13: Chord = (41, [57, 62, 63, 67]);
const TUNES: [[Chord; 4]; 6] = [[GM9, C13, FMAJ9, DM9], [BBMAJ9, AM7, GM9, C9SUS], [FMAJ9, DM9, BBMAJ9, C9SUS], [DM9, GM9, C13, FMAJ9], [BBMAJ9, A7, DM9, F13], [GM9, AM7, BBMAJ9, C9SUS]];
/// Something a little further from home, now and then.
const TURN: [Chord; 4] = [EM7B5, A7, CM9, F13];
/// F major without the notes that lean: anything here sits over any chord above.
const SCALE: [i32; 8] = [65, 67, 69, 72, 74, 77, 79, 81];
/// Where in the bar the right hand lands, in sixteenths.
const HANDS: [&[usize]; 5] = [&[0], &[0, 10], &[0, 7], &[0, 6, 11], &[2, 10]];

struct Feel { bpm: f32, key: i32, swing: f32, tone: f32, wow: f32, drums: bool, soft: f32, tune: f32, crackle: f32 }
const FEELS: [Feel; 3] = [
    Feel { bpm: 74.0, key: -2, swing: 0.17, tone: 5200.0, wow: 0.9, drums: true, soft: 1.0, tune: 0.55, crackle: 1.0 },
    Feel { bpm: 84.0, key: 2, swing: 0.14, tone: 7000.0, wow: 0.5, drums: true, soft: 0.8, tune: 0.8, crackle: 0.5 },
    Feel { bpm: 60.0, key: -4, swing: 0.0, tone: 4000.0, wow: 1.7, drums: false, soft: 0.7, tune: 0.6, crackle: 1.3 },
];

#[derive(Clone, Copy, PartialEq)] enum Kind { Keys, Bass, Pluck, Pad, Kick, Snare, Rim, Hat }
/// One thing being played. Starts when `t` reaches zero.
struct Voice { kind: Kind, t: f32, f: f32, amp: f32, pan: f32, len: f32, ph: f32 }
struct Low { a: f32, y: f32 }
impl Low { fn new(sr: f32, f: f32) -> Self { Self { a: 1.0 - (-TAU * f / sr).exp(), y: 0.0 } } fn run(&mut self, x: f32) -> f32 { self.y += (x - self.y) * self.a; self.y } }
struct Line { d: Vec<f32>, at: usize }
impl Line {
    fn new(n: usize) -> Self { Self { d: vec![0.0; n.max(4)], at: 0 } }
    fn push(&mut self, x: f32) { self.d[self.at] = x; self.at = (self.at + 1) % self.d.len(); }
    fn ago(&self, n: f32) -> f32 { let l = self.d.len(); let i = n as usize; let f = n - i as f32; let g = |k: usize| self.d[(self.at + l * 2 - 1 - k.min(l - 1)) % l]; g(i) + (g(i + 1) - g(i)) * f }
}

pub struct Lofi { feel: &'static Feel, sr: f32, r: Rng, voices: Vec<Voice>, step: usize, bar: usize, wait: f32, song: [Chord; 4], drums: bool, tune: bool, hand: usize, motif: [Option<usize>; 32], duck: f32, hiss: Band, snap: Band, tone: [Low; 4], echo: Line, combs: [Line; 4], damp: [Low; 4], tape: [Line; 2], t: f32, crack: Band, dc: [Low; 2] }
fn hz(m: i32) -> f32 { 440.0 * 2f32.powf((m as f32 - 69.0) / 12.0) }

impl Lofi {
    pub fn new(station: usize, sr: f32, seed: u32) -> Self {
        let feel = &FEELS[station % FEELS.len()]; let ms = |n: f32| (n * 0.001 * sr) as usize;
        let mut s = Self { feel, sr, r: Rng::new(seed), voices: Vec::with_capacity(64), step: 0, bar: 0, wait: 0.0, song: TUNES[0], drums: false, tune: false, hand: 1, motif: [None; 32], duck: 0.0, hiss: Band::new(sr, 8200.0, 0.8), snap: Band::new(sr, 1700.0, 0.7), tone: [feel.tone, feel.tone, feel.tone * 1.3, feel.tone * 1.3].map(|f| Low::new(sr, f)), echo: Line::new(ms(60000.0 / feel.bpm * 0.75)), combs: [43.7, 53.1, 61.3, 71.9].map(|m| Line::new(ms(m))), damp: [1900.0, 1700.0, 1500.0, 1300.0].map(|f| Low::new(sr, f)), tape: [Line::new(ms(30.0)), Line::new(ms(30.0))], t: 0.0, crack: Band::new(sr, 3400.0, 1.2), dc: [Low::new(sr, 18.0), Low::new(sr, 18.0)] };
        s.compose(); s
    }
    /// One bar of this station, in samples.
    pub fn bar_len(&self) -> f32 { self.sr * 240.0 / self.feel.bpm }
    fn pick(&mut self, n: usize) -> usize { (self.r.unit() * n as f32) as usize % n }
    fn maybe(&mut self, p: f32) -> bool { self.r.unit() < p }
    fn play(&mut self, kind: Kind, late: f32, m: i32, amp: f32, pan: f32, len: f32) { if self.voices.len() < 64 { let ph = if kind == Kind::Pad { self.r.unit() } else { 0.0 }; let f = if matches!(kind, Kind::Kick | Kind::Snare | Kind::Rim | Kind::Hat) { 0.0 } else { hz(m + self.feel.key) }; self.voices.push(Voice { kind, t: -late, f, amp, pan, len, ph }); } }
    /// A short tune that gets repeated, because a tune you've heard once is only notes.
    fn compose(&mut self) {
        self.motif = [None; 32]; let mut at = 2 + self.pick(4); let mut i = self.pick(3) * 2;
        while i < 30 { self.motif[i] = Some(at); let jump = [1i32, -1, 1, -1, 2, -2, 0, -3][self.pick(8)]; at = (at as i32 + jump).clamp(0, SCALE.len() as i32 - 1) as usize; i += [2, 2, 3, 4, 6, 8][self.pick(6)]; }
    }
    fn section(&mut self) {
        let i = self.pick(TUNES.len()); self.song = TUNES[i]; if self.maybe(0.22) { let k = self.pick(2); self.song[2] = TURN[k * 2]; self.song[3] = TURN[k * 2 + 1]; }
        self.drums = self.feel.drums && (self.bar > 0) && self.maybe(0.88); self.tune = self.bar > 0 && self.maybe(self.feel.tune); if self.bar % 16 == 0 { self.compose(); }
    }
    fn sixteenth(&mut self) {
        let (s, n) = (self.step, self.bar % 4); let six = 15.0 / self.feel.bpm; if s == 0 { if self.bar % 8 == 0 { self.section(); } if self.bar == 4 { self.drums = self.feel.drums; } self.hand = self.pick(HANDS.len()); if n == 0 { self.hand = 1; } }
        let (bass, notes) = self.song[n]; let late = if s % 2 == 1 { self.feel.swing * six } else { 0.0 } + self.r.unit() * 0.009; let slow = !self.feel.drums;
        if slow { // held chords that rise and fall, and a few notes laid over them
            if s == 0 { for (i, m) in notes.into_iter().enumerate() { self.play(Kind::Pad, 0.0, m, 0.05, [-0.5, 0.3, -0.2, 0.55][i], six * 17.0); } self.play(Kind::Bass, late, bass, 0.12, 0.0, six * 15.5); for (i, m) in notes.into_iter().enumerate() { let a = 0.085 + self.r.unit() * 0.03; self.play(Kind::Keys, late + i as f32 * 0.055, m, a, i as f32 * 0.16 - 0.24, six * 13.0); } }
            if s == 10 && self.maybe(0.4) { let m = notes[self.pick(4)] + 12; self.play(Kind::Keys, late, m, 0.05, 0.3, six * 5.0); }
        } else {
            let hits = HANDS[self.hand]; if let Some(k) = hits.iter().position(|&x| x == s) {
                let until = hits.get(k + 1).copied().unwrap_or(16) - s; let v = if k == 0 { 1.0 } else { 0.72 };
                for (i, m) in notes.into_iter().enumerate() { let (a, strum) = (0.105 * v * (0.85 + self.r.unit() * 0.3), i as f32 * (0.008 + self.r.unit() * 0.01)); self.play(Kind::Keys, late + strum, m, a, i as f32 * 0.17 - 0.26, six * until as f32 * 1.02); }
            }
            if s == 0 || (s == 10 && self.hand != 0) { let up = s == 10 && self.maybe(0.35); self.play(Kind::Bass, late, if up { bass + 7 } else { bass }, if s == 0 { 0.17 } else { 0.13 }, 0.0, six * if s == 0 { if self.hand == 0 { 15.6 } else { 9.6 } } else { 5.8 }); }
            if s == 15 && self.maybe(0.3) { let to = self.song[(n + 1) % 4].0; self.play(Kind::Bass, late, to - 1, 0.09, 0.0, six); }
            if self.drums { let g = self.feel.soft; let fill = n == 3 && self.bar % 8 == 7;
                if s == 0 || s == 10 || (s == 7 && self.maybe(0.35)) || (s == 3 && self.maybe(0.12)) { let a = if s == 0 { 0.5 } else { 0.38 }; self.play(Kind::Kick, late, 0, a * g, 0.0, 0.3); }
                if s == 4 || s == 12 { let k = if self.feel.tone > 6000.0 { Kind::Rim } else { Kind::Snare }; self.play(k, late + 0.012, 0, 0.42 * g, 0.06, 0.25); }
                if (fill && s == 14) || (s == 9 && self.maybe(0.1)) { self.play(Kind::Snare, late, 0, 0.14 * g, 0.1, 0.12); }
                if s % 2 == 0 || self.maybe(0.16) { let a = (if s % 4 == 2 { 0.2 } else { 0.12 }) * (0.7 + self.r.unit() * 0.6); let len = if s == 14 && self.maybe(0.3) { 0.2 } else { 0.045 }; self.play(Kind::Hat, late, 0, a * g, 0.24, len); }
            }
        }
        if self.tune && self.bar % 8 < 6 { if let Some(i) = self.motif[(self.bar % 2) * 16 + s] { if self.maybe(0.88) { let a = 0.1 + self.r.unit() * 0.03; self.play(Kind::Pluck, late, SCALE[i], a, -0.18, six * 3.0); } } }
        self.step += 1; if self.step == 16 { self.step = 0; self.bar += 1; }
    }

    pub fn next(&mut self) -> (f32, f32) {
        let dt = 1.0 / self.sr; self.t += dt; self.wait -= dt; if self.wait <= 0.0 { self.wait += 15.0 / self.feel.bpm; self.sixteenth(); }
        let (w, noise) = (self.r.next(), self.r.next()); let (hiss, snap) = (self.hiss.run(w), self.snap.run(noise)); let trem = 0.12 * (TAU * 4.6 * self.t).sin();
        let (mut l, mut r, mut dl, mut dr, mut send, mut kick) = (0.0, 0.0, 0.0, 0.0, 0.0, 0f32); let mut pluck = 0.0;
        for v in &mut self.voices {
            v.t += dt; if v.t < 0.0 { continue; } let t = v.t; v.ph = (v.ph + v.f * dt).fract(); let p = TAU * v.ph; let gone = (t - v.len).max(0.0);
            let s = match v.kind {
                // an electric piano: a sine bent by another, brightest as the hammer lands
                Kind::Keys => { let e = (t / 0.004).min(1.0) * (-t * 0.95).exp() * (-gone * 9.0).exp(); let b = (1.7 + v.amp * 4.0) * (-t * 2.2).exp() + 0.45; ((p + b * p.sin()).sin() + 0.1 * (p * 7.0).sin() * (-t * 14.0).exp() + 0.05 * (p * 14.0).sin() * (-t * 24.0).exp()) * e }
                Kind::Bass => { let e = (t / 0.012).min(1.0) * (-t * 0.8).exp() * (-gone * 14.0).exp(); (p.sin() + 0.28 * (2.0 * p).sin() * (-t * 3.0).exp() + 0.09 * (3.0 * p).sin()) * e }
                Kind::Pluck => { let e = (t / 0.006).min(1.0) * (-t * 2.6).exp() * (-gone * 7.0).exp(); let vib = 0.05 * (TAU * 5.1 * t).sin() * (t * 3.0).min(1.0); ((p + vib).sin() + 0.18 * (2.0 * p).sin() + 0.3 * (3.0 * p).sin() * (-t * 6.0).exp()) * e }
                Kind::Pad => { let e = (t / 1.6).min(1.0).powi(2) * (-gone * 1.1).exp(); let d = 0.7 * (TAU * 0.21 * t + v.f).sin(); (p.sin() + 0.5 * (p + d).sin() + 0.2 * (2.0 * p + d).sin()) * e }
                Kind::Kick => { let f = 47.0 * t + 6.2 * (1.0 - (-t * 24.0).exp()) / 2.4; kick = kick.max((-t * 9.0).exp() * v.amp * 1.5); (TAU * f).sin() * (-t * 11.0).exp() * (t / 0.0015).min(1.0) }
                Kind::Snare => (snap * 1.5 + 0.45 * (TAU * 186.0 * t).sin() * (-t * 34.0).exp()) * (-t * 19.0).exp(),
                Kind::Rim => { ((TAU * 820.0 * t).sin() * 0.55 + (TAU * 1730.0 * t).sin() * 0.25 + snap * 0.5) * (-t * 62.0).exp() }
                Kind::Hat => hiss * 2.4 * (-t / v.len * 2.6).exp() * (t / 0.001).min(1.0),
            } * v.amp;
            let (a, b) = (s * (1.0 - v.pan.max(0.0)), s * (1.0 + v.pan.min(0.0)));
            match v.kind { Kind::Kick | Kind::Snare | Kind::Rim | Kind::Hat => { dl += a; dr += b; if v.kind != Kind::Kick { send += s * 0.35; } } Kind::Bass => { l += a; r += b; } Kind::Pluck => { pluck += s; l += a; r += b; send += s * 0.9; } _ => { let k = 1.0 + trem * if v.pan > 0.0 { 1.0 } else { -1.0 }; l += a * k; r += b * k; send += s * 0.5; } }
        }
        self.voices.retain(|v| match v.kind { Kind::Kick | Kind::Snare | Kind::Rim => v.t < 0.8, Kind::Hat => v.t < v.len * 4.0, Kind::Pad => v.t < v.len + 5.0, _ => v.t < v.len + 1.1 });
        // Everything else leans back a little when the kick lands.
        self.duck += (kick - self.duck) * if kick > self.duck { 0.02 } else { 0.0006 }; let lean = 1.0 - (self.duck * 0.55).min(0.45);
        let e = self.echo.ago(self.echo.d.len() as f32 - 2.0); self.echo.push(pluck * 0.8 + e * 0.34);
        let mut room = [0.0; 4]; for (i, c) in self.combs.iter_mut().enumerate() { let o = c.ago(c.d.len() as f32 - 2.0); let k = self.damp[i].run(o); c.push((send + e * 0.4) * 0.5 + k * 0.8); room[i] = o; }
        l = (l + e * 0.26 + room[0] * 0.3 + room[2] * 0.26) * lean + dl; r = (r + e * 0.34 + room[1] * 0.3 + room[3] * 0.26) * lean + dr;
        // The tape: dull at the top, never quite steady, and not very clean.
        let (a, b) = (self.tone[0].run(l), self.tone[1].run(r)); let (a, b) = (self.tone[2].run(a), self.tone[3].run(b)); self.tape[0].push((a * 1.5).tanh() * 0.74); self.tape[1].push((b * 1.5).tanh() * 0.74);
        let sway = self.feel.wow * (0.9 * (TAU * 0.47 * self.t).sin() + 0.45 * (TAU * 0.83 * self.t + 1.0).sin() + 0.045 * (TAU * 6.3 * self.t).sin()); let d = (9.0 + sway) * 0.001 * self.sr;
        let tick = if self.r.unit() < 5.0 * self.feel.crackle / self.sr { self.r.next().powi(3) * 0.42 } else { 0.0 }; let dust = self.crack.run(tick) + w * 0.0016 * self.feel.crackle;
        let (x, y) = (self.tape[0].ago(d) + dust, self.tape[1].ago(d + 7.0) + dust * 0.8); (x - self.dc[0].run(x), y - self.dc[1].run(y))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn music_plays_on() {
        for (s, name) in MUSIC.iter().enumerate() {
            let mut m = Lofi::new(s, 44100.0, 9); let (mut peak, mut e, mut quiet, mut run) = (0f32, 0f64, 0, 0); let n = 44100 * 90; let mut most = 0;
            for i in 0..n { let (l, r) = m.next(); assert!(l.is_finite() && r.is_finite()); peak = peak.max(l.abs()).max(r.abs()); e += ((l * l + r * r) / 2.0) as f64; if l.abs() < 0.004 { run += 1; quiet = quiet.max(run); } else { run = 0; } if i % 999 == 0 { most = most.max(m.voices.len()); } }
            let rms = (e / n as f64).sqrt(); println!("{name:7} peak {peak:.2} rms {rms:.3} longest quiet {:.2}s voices {most}", quiet as f32 / 44100.0); assert!(peak < 1.0 && rms > 0.04 && rms < 0.2 && quiet < 44100 && most < 64, "{name} {peak} {rms} {quiet} {most}");
        }
    }
    #[test] fn never_the_same_twice() { let mut m = Lofi::new(0, 22050.0, 5); let mut take = || -> Vec<f32> { (0..22050 * 26).map(|_| m.next().0).collect() }; let (a, b) = (take(), take()); let d: f32 = a.iter().zip(&b).map(|(x, y)| (x - y).abs()).sum::<f32>() / a.len() as f32; assert!(d > 0.02, "{d}"); }
}

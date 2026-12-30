//! Background noise, made live and never looped, so it can't start to repeat.
use crate::synth::{Band, Rng};
use std::f32::consts::TAU;

pub const NOISES: [&str; 10] = ["train", "rain", "fire", "deep", "garden", "waves", "night", "brown", "pink", "fan"];

struct Low { a: f32, y: f32 }
impl Low { fn new(sr: f32, f: f32) -> Self { Self { a: 1.0 - (-TAU * f / sr).exp(), y: 0.0 } } fn run(&mut self, x: f32) -> f32 { self.y += (x - self.y) * self.a; self.y } }
/// A value that wanders slowly, like wind.
struct Drift { low: Low, target: f32, left: u32, every: f32 }
impl Drift { fn new(sr: f32, secs: f32) -> Self { Self { low: Low::new(sr, 0.35 / secs), target: 0.5, left: 0, every: secs * sr } } fn run(&mut self, r: &mut Rng) -> f32 { if self.left == 0 { self.target = r.unit(); self.left = (self.every * (0.5 + r.unit())) as u32; } self.left -= 1; self.low.run(self.target) } }

/// Something small that happens once: a drop, a spark, a bubble, a note.
struct Bit { t: f32, len: f32, f0: f32, f1: f32, amp: f32, noise: f32, pan: f32, wob: f32, ph: f32, attack: f32 }

pub struct Ambience { pub scene: usize, sr: f32, r: Rng, bits: Vec<Bit>, low: [Low; 4], band: [Band; 3], drift: [Drift; 2], clock: f32, step: usize, wait: f32, ph: [f32; 4], t: f32 }
impl Ambience {
    pub fn new(scene: usize, sr: f32, seed: u32) -> Self {
        let (l, b) = match scene { 0 => ([90.0, 160.0, 420.0, 30.0], [(240.0, 0.7), (900.0, 0.5), (110.0, 2.0)]), 1 => ([6500.0, 7000.0, 55.0, 30.0], [(1700.0, 0.45), (4200.0, 0.6), (500.0, 0.6)]), 2 => ([110.0, 60.0, 3000.0, 30.0], [(320.0, 0.6), (5200.0, 0.8), (90.0, 1.0)]), 3 => ([180.0, 90.0, 260.0, 30.0], [(160.0, 0.8), (420.0, 1.2), (90.0, 1.0)]), 5 => ([700.0, 900.0, 2600.0, 30.0], [(380.0, 0.5), (1500.0, 0.5), (3200.0, 0.6)]), 6 => ([400.0, 500.0, 200.0, 30.0], [(300.0, 0.6), (900.0, 0.6), (260.0, 0.8)]),
            7 => ([95.0, 95.0, 500.0, 500.0], [(60.0, 0.5), (60.0, 0.5), (200.0, 0.5)]), 8 => ([1500.0, 1500.0, 240.0, 240.0], [(5000.0, 0.4), (5000.0, 0.4), (200.0, 0.5)]), 9 => ([520.0, 560.0, 90.0, 90.0], [(118.0, 9.0), (236.0, 9.0), (420.0, 0.7)]),
            _ => ([900.0, 1100.0, 200.0, 30.0], [(480.0, 0.6), (1100.0, 0.7), (260.0, 0.8)]) };
        Self { scene, sr, r: Rng::new(seed), bits: Vec::with_capacity(96), low: l.map(|f| Low::new(sr, f)), band: b.map(|(f, q)| Band::new(sr, f, q)), drift: [Drift::new(sr, 5.0), Drift::new(sr, 11.0)], clock: 0.0, step: 0, wait: 1.5, ph: [0.0; 4], t: 0.0 }
    }
    fn bit(&mut self, len: f32, f0: f32, f1: f32, amp: f32, noise: f32, attack: f32) { if self.bits.len() < 96 { let (pan, ph) = (self.r.next() * 0.8, self.r.unit()); self.bits.push(Bit { t: 0.0, len, f0, f1, amp, noise, pan, wob: 0.0, ph, attack }); } }
    fn chance(&mut self, per_second: f32) -> bool { self.r.unit() < per_second / self.sr }

    pub fn next(&mut self) -> (f32, f32) {
        let heat = 0.12;
        let (w1, w2, dt) = (self.r.next(), self.r.next(), 1.0 / self.sr); self.t += dt;
        let (d0, d1) = { let r = &mut self.r; (self.drift[0].run(r), self.drift[1].run(r)) };
        let (mut l, mut r) = match self.scene {
            0 => { // carriage rumble, and wheels crossing the rail joints in pairs
                let rumble = self.low[0].run(w1) * 1.5 + self.band[2].run(w2) * 0.6; let air = self.band[0].run(w1) * 0.35 + self.band[1].run(w2) * 0.07 * (0.5 + heat);
                self.clock += dt * (0.72 + heat * 0.5);
                const JOINT: [f32; 4] = [0.0, 0.14, 0.5, 0.64];
                if self.step < 4 && self.clock >= JOINT[self.step] { let a = [0.5, 0.36, 0.3, 0.22][self.step] * (0.85 + self.r.unit() * 0.3); self.bit(0.16, 120.0, 70.0, a, 0.25, 0.002); self.bit(0.05, 340.0, 260.0, a * 0.35, 0.6, 0.001); self.step += 1; }
                if self.clock >= 1.35 { self.clock -= 1.35; self.step = 0; }
                let s = (rumble + air) * (0.75 + d0 * 0.5); (s, s * 0.9 + self.low[1].run(w2) * 0.2)
            }
            1 => { // rain on glass, close and far
                let fall = 0.55 + d1 * 0.4 + heat * 0.5;
                if self.chance(26.0 + heat * 70.0) { let f = 900.0 + self.r.unit().powi(2) * 3600.0; let a = 0.03 + self.r.unit().powi(5) * 0.22; let n = 0.012 + self.r.unit() * 0.03; self.bit(n, f, f * 0.8, a, 0.35, 0.0006); }
                if self.chance(0.025) { self.bit(5.5, 46.0, 34.0, 0.16, 0.8, 1.2); } // thunder, a long way off
                (self.low[0].run(self.band[0].run(w1) * 0.42 + self.band[1].run(w1) * 0.16) * fall, self.low[1].run(w2 * 0.05 + self.band[2].run(w2) * 0.3) * fall)
            }
            2 => { // a fire: a low breath, and wood giving way
                let breath = self.low[0].run(w1) * (0.8 + d0) + self.band[0].run(w2) * 0.1 * (0.4 + d0 + heat * 0.7);
                if self.chance(5.0 + heat * 16.0) { let a = 0.05 + self.r.unit().powi(6) * 0.7; let f = 1200.0 + self.r.unit() * 3800.0; let n = 0.004 + self.r.unit().powi(3) * 0.03; self.bit(n, f, f * 0.6, a, 0.85, 0.0002); }
                if self.chance(0.25) { for _ in 0..5 { let f = 600.0 + self.r.unit() * 1200.0; self.bit(0.05, f, f * 0.5, 0.12, 0.7, 0.001); } }
                let hiss = self.band[1].run(w1) * 0.03; (breath + hiss, breath * 0.92 + hiss)
            }
            3 => { // deep water: slow chords and bubbles
                let mut s = 0.0; for (i, f) in [55.0, 82.6, 110.3, 165.2].into_iter().enumerate() { self.ph[i] = (self.ph[i] + f * dt).fract(); let sway = 0.5 + 0.5 * (TAU * self.t / (13.0 + 5.0 * i as f32) + i as f32).sin(); s += (TAU * self.ph[i]).sin() * sway * [0.13, 0.08, 0.05, 0.022][i]; }
                if self.chance(0.9 + heat * 7.0) { let f = 240.0 + self.r.unit() * 420.0; let a = 0.03 + self.r.unit() * 0.07; let n = 0.05 + self.r.unit() * 0.08; self.bit(n, f, f * 2.1, a, 0.0, 0.008); }
                let water = self.low[0].run(w1) * 0.55 * (0.5 + d0); (s + water, s * 0.94 + self.low[1].run(w2) * 0.7 * (0.5 + d1))
            }
            5 => { // surf: each wave gathers, breaks and drains away
                self.clock += dt / (8.5 + 3.0 * self.ph[0]); if self.clock >= 1.0 { self.clock -= 1.0; self.ph[0] = self.r.unit(); self.ph[1] = 0.65 + self.r.unit() * 0.35; } let a = if self.ph[1] == 0.0 { 0.8 } else { self.ph[1] };
                let u = self.clock; let swell = if u < 0.42 { (u / 0.42).powi(3) } else { (-(u - 0.42) * 5.2).exp() } * a; let hiss = if u < 0.38 { 0.0 } else { ((u - 0.38) * 9.0).min(1.0) * (-(u - 0.38) * 4.0).exp() } * a;
                (self.low[0].run(w1) * (0.12 + swell * 0.75) + self.band[1].run(w1) * hiss * 0.34 + self.band[2].run(w2) * hiss * 0.12, self.low[1].run(w2) * (0.12 + swell * 0.7) + self.band[0].run(w2) * swell * 0.3 + self.band[2].run(w1) * hiss * 0.14)
            }
            6 => { // a warm night: crickets near and far over still air
                let mut s = 0.0; let mut far = 0.0; for (i, (f, rate, gap)) in [(4180.0, 27.0, 0.86), (4470.0, 31.0, 1.13), (3890.0, 24.0, 1.47)].into_iter().enumerate() { self.ph[i] = (self.ph[i] + f * dt).fract(); let c = ((self.t + i as f32 * 0.37) / gap).fract() * gap; let pulse = c * rate; let on = pulse < 4.0 + i as f32; let e = if on { (std::f32::consts::PI * pulse.fract()).sin().powi(2) } else { 0.0 }; let v = (TAU * self.ph[i]).sin() * e * [0.05, 0.028, 0.02][i]; if i == 0 { s += v } else { far += v } }
                let air = self.low[0].run(w1) * 0.13 * (0.6 + d0); (s + far * 0.4 + air, s * 0.45 + far + self.low[1].run(w2) * 0.12 * (0.6 + d1))
            }
            7 => { let (a, b) = (self.low[0].run(w1), self.low[1].run(w2)); (a * 1.7 + self.low[2].run(w1) * 0.12, b * 1.7 + self.low[3].run(w2) * 0.12) }
            8 => ((self.low[0].run(w1) * 0.24 + self.low[2].run(w1) * 0.5 + w1 * 0.022), (self.low[1].run(w2) * 0.24 + self.low[3].run(w2) * 0.5 + w2 * 0.022)),
            9 => { let hum = self.band[0].run(w1) * 0.5 + self.band[1].run(w2) * 0.2; let beat = 1.0 + 0.06 * (TAU * 1.7 * self.t).sin(); ((self.low[0].run(w1) * 0.42 + self.low[2].run(w2) * 0.3 + hum) * beat, (self.low[1].run(w2) * 0.42 + self.low[3].run(w1) * 0.3 + hum) * beat) }
            _ => { // open window: leaves, and a bird now and then
                self.wait -= dt * (1.0 + heat * 0.6);
                if self.wait <= 0.0 { let (n, f, pan, a) = (2 + (self.r.unit() * 4.0) as i32, 2600.0 + self.r.unit() * 1900.0, self.r.next() * 0.9, 0.02 + self.r.unit() * 0.035); for i in 0..n { let g = f * (1.0 + self.r.next() * 0.14); self.bits.push(Bit { t: -(i as f32) * (0.11 + self.r.unit() * 0.03), len: 0.085, f0: g, f1: g * (1.0 + self.r.next() * 0.3), amp: a, noise: 0.0, pan, wob: 28.0, ph: 0.0, attack: 0.012 }); } self.wait = 2.2 + self.r.unit() * 6.0; }
                let g = 0.25 + d0 * 0.9 + heat * 0.25; (self.low[0].run(self.band[0].run(w1) * 0.5 + self.band[1].run(w1) * 0.35) * g, self.low[1].run(self.band[2].run(w2) * 0.5 + w2 * 0.05) * g)
            }
        };
        for b in &mut self.bits {
            b.t += dt; if b.t < 0.0 { continue; } let u = b.t / b.len; let e = (b.t / b.attack).min(1.0) * (-u * 4.0).exp() * (1.0 - u).max(0.0);
            b.ph = (b.ph + (b.f0 + (b.f1 - b.f0) * u.min(1.0)) * (1.0 + if b.wob > 0.0 { 0.03 * (TAU * b.wob * b.t).sin() } else { 0.0 }) * dt).fract();
            let tone = (TAU * b.ph).sin(); let n = if b.f0 < 60.0 { self.low[2].run(w1) * 5.0 } else { w1 }; let s = (tone * (1.0 - b.noise) + n * b.noise) * e * b.amp; l += s * (1.0 - b.pan.max(0.0)); r += s * (1.0 + b.pan.min(0.0));
        }
        self.bits.retain(|b| b.t < b.len); (l, r)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn noises_hold_steady() { for s in 0..NOISES.len() { let mut a = Ambience::new(s, 44100.0, 77); let (mut m, mut e, n) = (0f32, 0f64, 44100 * 40); for _ in 0..n { let (l, r) = a.next(); assert!(l.is_finite() && r.is_finite()); m = m.max(l.abs()).max(r.abs()); e += ((l * l + r * r) / 2.0) as f64; } let rms = (e / n as f64).sqrt(); println!("{:7} peak {m:.2} rms {rms:.3}", NOISES[s]); assert!(m < 1.6 && rms > 0.008 && rms < 0.25, "{} {m} {rms}", NOISES[s]); } }
}

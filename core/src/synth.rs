//! Every key sound is worked out here, in code. No recordings: each keyboard
//! is a small physical sketch of the parts that make the noise.
use std::f32::consts::TAU;

pub const BOARDS: [&str; 4] = ["typewriter", "thock", "click", "soft"];
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Part { Key, Space, Back, Enter, Up }
impl Part {
    pub const ALL: [Part; 5] = [Part::Key, Part::Space, Part::Back, Part::Enter, Part::Up];
    pub fn parse(s: &str) -> Option<Self> { Some(match s { "key" => Self::Key, "space" => Self::Space, "back" => Self::Back, "enter" => Self::Enter, "up" => Self::Up, _ => return None }) }
    pub fn variants(self) -> usize { match self { Self::Key => 7, Self::Space => 3, Self::Back => 2, Self::Enter => 1, Self::Up => 4 } }
    fn level(self) -> f32 { match self { Self::Key | Self::Enter => 1.0, Self::Space => 0.95, Self::Back => 0.85, Self::Up => 0.34 } }
}

pub struct Rng(u32);
impl Rng {
    pub fn new(seed: u32) -> Self { Self(seed.max(1)) }
    /// White noise, -1 to 1.
    pub fn next(&mut self) -> f32 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 17; self.0 ^= self.0 << 5; self.0 as f32 / 2_147_483_648.0 - 1.0 }
    pub fn unit(&mut self) -> f32 { self.next() * 0.5 + 0.5 }
}

struct Take { sr: f32, d: Vec<f32>, r: Rng }
impl Take {
    fn new(sr: f32, secs: f32, seed: u32) -> Self { Self { sr, d: vec![0.0; (sr * secs).ceil() as usize], r: Rng::new(seed.wrapping_mul(7919) + 13) } }
    /// Something struck: a damped sine with a fast attack.
    fn mode(&mut self, at: f32, f: f32, amp: f32, decay: f32) -> &mut Self {
        let (s, ph) = ((at * self.sr) as usize, self.r.next() * 0.6);
        for i in s..self.d.len() { let t = (i - s) as f32 / self.sr; let e = (-t / decay).exp(); if e < 1e-4 { break; } self.d[i] += (TAU * f * t + ph).sin() * e * amp * (t / 0.0004).min(1.0); }
        self
    }
    /// A slap or scrape: noise through a resonant band.
    fn noise(&mut self, at: f32, f: f32, q: f32, amp: f32, decay: f32) -> &mut Self { self.scrape(at, f, q, amp, decay, 0.0003) }
    fn scrape(&mut self, at: f32, f: f32, q: f32, amp: f32, decay: f32, attack: f32) -> &mut Self {
        let (mut b, s) = (Band::new(self.sr, f, q), (at * self.sr) as usize);
        for i in s..self.d.len() { let t = (i - s) as f32 / self.sr; let e = (-t / decay).exp(); if e < 1e-4 { break; } let x = self.r.next() * e * (t / attack).min(1.0); self.d[i] += b.run(x) * amp * q.sqrt() * 2.0; }
        self
    }
    fn bell(&mut self, at: f32, amp: f32) -> &mut Self {
        for (f, a, d) in [(2093.0, 1.0, 0.42), (2099.0, 0.5, 0.5), (4210.0, 0.42, 0.22), (5790.0, 0.3, 0.14), (8370.0, 0.16, 0.07)] { self.mode(at, f, a * amp, d); }
        self.noise(at, 5200.0, 2.0, amp * 0.25, 0.004)
    }
    fn done(mut self, peak: f32) -> Vec<f32> {
        let n = self.d.len(); let fade = n.min((self.sr * 0.004) as usize);
        for i in 0..fade { self.d[n - 1 - i] *= i as f32 / fade as f32; }
        let m = self.d.iter().fold(0f32, |a, v| a.max(v.abs())); if m > 0.0 { for v in &mut self.d { *v *= peak / m; } } self.d
    }
}

/// A two-pole band-pass filter.
#[derive(Clone)]
pub struct Band { b0: f32, a1: f32, a2: f32, x1: f32, x2: f32, y1: f32, y2: f32 }
impl Band {
    pub fn new(sr: f32, f: f32, q: f32) -> Self { let w = TAU * f.min(sr * 0.45) / sr; let al = w.sin() / (2.0 * q); let a0 = 1.0 + al; Self { b0: al / a0, a1: -2.0 * w.cos() / a0, a2: (1.0 - al) / a0, x1: 0.0, x2: 0.0, y1: 0.0, y2: 0.0 } }
    pub fn run(&mut self, x: f32) -> f32 { let y = self.b0 * (x - self.x2) - self.a1 * self.y1 - self.a2 * self.y2; self.x2 = self.x1; self.x1 = x; self.y2 = self.y1; self.y1 = y; y }
}

/// Render one sound as mono samples.
pub fn render(board: &str, part: Part, variant: usize, sr: f32) -> Option<Vec<f32>> {
    use Part::*; let v = variant as f32;
    let (secs, level) = match (board, part) {
        ("typewriter", Up) => return None,
        ("typewriter", p) => (match p { Key => 0.13, Space => 0.15, Back => 0.12, _ => 1.25 }, 0.8),
        ("thock", p) => (match p { Key => 0.12, Back => 0.13, Up => 0.06, _ => 0.17 }, 0.85),
        ("click", p) => (match p { Key => 0.1, Space => 0.14, Back => 0.11, Enter => 0.13, Up => 0.05 }, 0.62),
        ("soft", p) => (match p { Key => 0.08, Back => 0.09, Up => 0.04, _ => 0.1 }, 0.4),
        _ => return None,
    };
    let mut k = Take::new(sr, secs, variant as u32 + 1 + part as u32 * 131);
    match (board, part) {
        ("typewriter", Key) => {
            let h = 0.011 + v * 0.0007;
            k.noise(0.0, 1900.0 + v * 60.0, 2.5, 0.22, 0.004).mode(0.0, 640.0, 0.1, 0.006) // the lever leaves its rest
                .noise(h, 3100.0 + v * 130.0, 0.9, 1.0, 0.0055).noise(h, 900.0 + v * 40.0, 1.2, 0.8, 0.013) // slug meets ribbon and paper
                .mode(h, 148.0 + v * 5.0, 0.42, 0.02).mode(h, 1240.0 + v * 37.0, 0.26, 0.012).mode(h, 2870.0 + v * 71.0, 0.16, 0.009).mode(h, 4630.0 + v * 53.0, 0.07, 0.006)
                .noise(h + 0.034 + v * 0.002, 2400.0, 2.0, 0.16, 0.006); // the typebar drops back
        }
        ("typewriter", Space) => { k.noise(0.0, 800.0, 1.0, 0.7, 0.012).mode(0.0, 118.0 + v * 4.0, 1.0, 0.03).noise(0.02, 2600.0, 3.0, 0.4, 0.005).mode(0.02, 1700.0, 0.16, 0.008); }
        ("typewriter", Back) => { k.noise(0.0, 2100.0, 2.0, 0.6, 0.006).mode(0.0, 210.0, 0.5, 0.016).noise(0.026, 3200.0 + v * 90.0, 3.0, 0.5, 0.004).mode(0.026, 2300.0, 0.15, 0.008); }
        ("typewriter", _) => {
            k.noise(0.0, 1500.0, 1.5, 0.5, 0.008); let mut t = 0.03;
            for i in 0..15 { let i = i as f32; k.noise(t, 2500.0 + (i % 3.0) * 260.0, 4.0, 0.3 + i * 0.012, 0.0035).mode(t, 1320.0, 0.06, 0.006); t += 0.0225 - i * 0.0006; } // ratchet
            k.scrape(0.03, 700.0, 0.8, 0.16, 0.3, 0.06).noise(0.335, 620.0, 1.0, 0.85, 0.018).mode(0.335, 104.0, 1.0, 0.045).mode(0.335, 1480.0, 0.12, 0.02).bell(0.012, 0.34);
        }
        ("thock", Key) => { k.noise(0.0, 1250.0 + v * 45.0, 0.9, 0.5, 0.005).noise(0.0, 420.0 + v * 14.0, 1.4, 0.95, 0.015).mode(0.0, 172.0 + v * 6.0, 0.85, 0.022).mode(0.0, 338.0 + v * 9.0, 0.55, 0.015).mode(0.001, 610.0 + v * 17.0, 0.22, 0.009); }
        ("thock", Space) => { k.noise(0.0, 900.0, 0.8, 0.4, 0.007).noise(0.0, 260.0, 1.2, 1.0, 0.024).mode(0.0, 112.0 + v * 3.0, 1.0, 0.036).mode(0.0, 236.0, 0.45, 0.02); }
        ("thock", Back) => { k.noise(0.0, 1400.0, 0.9, 0.5, 0.005).noise(0.0, 390.0, 1.3, 0.9, 0.016).mode(0.0, 156.0 + v * 4.0, 0.85, 0.025); }
        ("thock", Enter) => { k.noise(0.0, 1050.0, 0.8, 0.5, 0.007).noise(0.0, 310.0, 1.2, 1.0, 0.022).mode(0.0, 128.0, 1.0, 0.033).mode(0.0, 282.0, 0.5, 0.019).noise(0.013, 700.0, 1.0, 0.3, 0.01); }
        ("thock", Up) => { k.noise(0.0, 2100.0 + v * 80.0, 1.0, 0.6, 0.004).mode(0.0, 480.0 + v * 14.0, 0.35, 0.008).noise(0.0, 700.0, 1.2, 0.4, 0.006); }
        ("click", Key) => { let h = 0.0085 + v * 0.0006; k.noise(0.0, 4300.0 + v * 150.0, 2.2, 1.0, 0.0024).mode(0.0, 3650.0 + v * 90.0, 0.3, 0.005).noise(h, 1900.0, 1.0, 0.55, 0.006).mode(h, 355.0 + v * 10.0, 0.42, 0.012).mode(h, 820.0 + v * 18.0, 0.24, 0.009); }
        ("click", Space) => { k.noise(0.0, 3700.0, 2.0, 0.9, 0.003).noise(0.011, 900.0, 1.0, 0.75, 0.012).mode(0.011, 190.0 + v * 5.0, 0.8, 0.025); }
        ("click", Back) => { k.noise(0.0, 4100.0 + v * 90.0, 2.2, 1.0, 0.0025).noise(0.009, 1500.0, 1.0, 0.55, 0.008).mode(0.009, 290.0, 0.45, 0.015); }
        ("click", Enter) => { k.noise(0.0, 3900.0, 2.0, 1.0, 0.003).noise(0.01, 1100.0, 1.0, 0.75, 0.011).mode(0.01, 220.0, 0.7, 0.022); }
        ("click", Up) => { k.noise(0.0, 5000.0 + v * 120.0, 2.4, 1.0, 0.0019).mode(0.0, 4200.0, 0.2, 0.004).noise(0.004, 2400.0, 1.2, 0.3, 0.004); }
        (_, Key) => { k.scrape(0.0, 950.0 + v * 40.0, 0.8, 0.7, 0.007, 0.001).scrape(0.0, 2300.0, 1.0, 0.16, 0.004, 0.001).mode(0.0, 236.0 + v * 8.0, 0.35, 0.011); }
        (_, Space) => { k.scrape(0.0, 640.0, 0.8, 0.9, 0.011, 0.001).mode(0.0, 164.0 + v * 4.0, 0.5, 0.018); }
        (_, Back) => { k.scrape(0.0, 850.0, 0.8, 0.8, 0.009, 0.001).mode(0.0, 205.0, 0.4, 0.013); }
        (_, Enter) => { k.scrape(0.0, 700.0, 0.8, 0.9, 0.011, 0.001).mode(0.0, 178.0, 0.5, 0.017); }
        (_, Up) => { k.scrape(0.0, 1500.0, 0.9, 0.5, 0.004, 0.0008); }
    }
    Some(k.done(level * part.level()))
}
/// The margin bell.
pub fn bell(sr: f32) -> Vec<f32> { let mut k = Take::new(sr, 1.1, 3); k.bell(0.0, 1.0); k.done(0.4) }

/// The timer's chime: two notes up when it's time to write, three down when it's time to stop.
pub fn chime(rest: bool, sr: f32) -> Vec<f32> {
    let mut k = Take::new(sr, 3.2, 5); let notes: &[f32] = if rest { &[784.0, 587.3, 440.0] } else { &[440.0, 659.3] };
    for (i, f) in notes.iter().enumerate() { let at = i as f32 * 0.24; k.mode(at, *f, 0.6, 0.75).mode(at, f * 2.76, 0.13, 0.28).mode(at, f * 5.4, 0.05, 0.1).mode(at, f * 1.003, 0.22, 0.95); }
    k.done(0.5)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn centroid(d: &[f32]) -> f32 { let (n, mut a, mut b) = (2048, 0.0, 0.0); for k in (1..n / 2).step_by(2) { let (mut r, mut i) = (0.0, 0.0); for (t, x) in d.iter().take(n).enumerate() { let w = TAU * (k * t % n) as f32 / n as f32; r += x * w.cos(); i += x * w.sin(); } let p = r * r + i * i; a += p * k as f32 * 44100.0 / n as f32; b += p; } a / b }
    #[test] fn sounds_are_clean() { for b in BOARDS { for p in Part::ALL { let Some(d) = render(b, p, 1, 44100.0) else { continue }; let m = d.iter().fold(0f32, |a, v| a.max(v.abs())); assert!(m > 0.1 && m < 0.9 && d.iter().all(|v| v.is_finite()) && d.last().unwrap().abs() < 0.01, "{b} {p:?} {m}"); } } }
    #[test] fn boards_differ() { let c = BOARDS.map(|b| centroid(&render(b, Part::Key, 2, 44100.0).unwrap())); println!("{c:?}"); assert!(c[2] > c[0] && c[0] > c[3] && c[3] > c[1]); }
}

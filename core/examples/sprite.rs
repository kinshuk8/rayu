//! cargo run --release -p rayu-core --example sprite -- <folder>
//! Writes the same sounds as WAV files, for the browser preview.
use rayu_core::{lofi::{Lofi, MUSIC}, ambience::{Ambience, NOISES}, synth::{bell, chime, render, Part, BOARDS}};
use std::{fs, path::Path};
fn wav(p: &Path, ch: u16, d: &[f32]) { let n = d.len() as u32 * 2; let mut b = vec![]; b.extend(b"RIFF"); b.extend((36 + n).to_le_bytes()); b.extend(b"WAVEfmt "); b.extend(16u32.to_le_bytes()); b.extend(1u16.to_le_bytes()); b.extend(ch.to_le_bytes()); b.extend(44100u32.to_le_bytes()); b.extend((44100 * ch as u32 * 2).to_le_bytes()); b.extend((ch * 2).to_le_bytes()); b.extend(16u16.to_le_bytes()); b.extend(b"data"); b.extend(n.to_le_bytes()); for v in d { b.extend(((v.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()); } fs::write(p, b).unwrap(); }
fn main() {
    let out = std::env::args().nth(1).expect("folder"); let out = Path::new(&out); fs::create_dir_all(out).unwrap();
    let (mut all, mut map) = (vec![], vec![]); let mut add = |id: String, d: Vec<f32>| { map.push(format!("\"{id}\":[{:.5},{:.5}]", all.len() as f32 / 44100.0, d.len() as f32 / 44100.0)); all.extend(d); all.extend([0.0; 441]); };
    for b in BOARDS { for (p, n) in Part::ALL.into_iter().zip(["key", "space", "back", "enter", "up"]) { for v in 0..p.variants() { if let Some(d) = render(b, p, v, 44100.0) { add(format!("{b}-{n}-{v}"), d); } } } }
    add("bell".into(), bell(44100.0)); add("chime-false".into(), chime(false, 44100.0)); add("chime-true".into(), chime(true, 44100.0));
    wav(&out.join("keys.wav"), 1, &all); fs::write(out.join("keys.json"), format!("{{{}}}", map.join(","))).unwrap();
    for (i, s) in NOISES.iter().enumerate() { // 24 s with its tail folded over the start, so it loops without a seam
        let (n, x) = (44100 * 24, 44100 * 2); let mut a = Ambience::new(i, 44100.0, 101 + i as u32 * 17); for _ in 0..88200 { a.next(); } let mut d: Vec<(f32, f32)> = (0..n + x).map(|_| a.next()).collect();
        for k in 0..x { let u = (k as f32 / x as f32 * std::f32::consts::FRAC_PI_2).sin_cos(); let t = d[n + k]; d[k] = (d[k].0 * u.0 + t.0 * u.1, d[k].1 * u.0 + t.1 * u.1); }
        wav(&out.join(format!("{s}.wav")), 2, &d[..n].iter().flat_map(|p| [p.0, p.1]).collect::<Vec<_>>());
    }
    for (i, s) in MUSIC.iter().enumerate() { // sixteen whole bars, so the loop lands on the beat
        let mut a = Lofi::new(i, 44100.0, 20 + i as u32); let (n, x) = ((a.bar_len() * 16.0).round() as usize, 13230); for _ in 0..n / 2 { a.next(); } let mut d: Vec<(f32, f32)> = (0..n + x).map(|_| a.next()).collect();
        for k in 0..x { let u = (k as f32 / x as f32 * std::f32::consts::FRAC_PI_2).sin_cos(); let t = d[n + k]; d[k] = (d[k].0 * u.0 + t.0 * u.1, d[k].1 * u.0 + t.1 * u.1); }
        wav(&out.join(format!("{s}.wav")), 2, &d[..n].iter().flat_map(|p| [p.0, p.1]).collect::<Vec<_>>());
    }
}

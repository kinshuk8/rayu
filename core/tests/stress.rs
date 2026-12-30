//! Slow, random and unkind. Run: cargo test -p rayu-core --release --test stress -- --nocapture
use rayu_core::{ambience::NOISES, library::Library, lofi::{Lofi, MUSIC}, mixer::{Bank, Clip, Cmd, Mixer, Noise, Pack}, synth::{Part, Rng}};
use std::{collections::BTreeMap, fs, sync::Arc};

#[test] #[ignore = "takes five minutes"] fn an_hour_of_every_station() {
    for s in 0..MUSIC.len() { let mut m = Lofi::new(s, 22050.0, 31 + s as u32); let (mut peak, mut quiet, mut run, mut minute, mut low, mut high) = (0f32, 0u32, 0u32, 0f64, f64::MAX, 0f64);
        for i in 1..=22050u32 * 3600 { let (l, r) = m.next(); assert!(l.is_finite() && r.is_finite(), "{} broke at {}s", MUSIC[s], i / 22050); peak = peak.max(l.abs()).max(r.abs()); if l.abs() < 0.002 { run += 1; quiet = quiet.max(run); } else { run = 0; } minute += (l * l) as f64; if i % (22050 * 60) == 0 { let v = (minute / (22050.0 * 60.0)).sqrt(); low = low.min(v); high = high.max(v); minute = 0.0; } }
        println!("{:7} peak {peak:.2}  loudness by minute {low:.3} to {high:.3}  longest silence {:.2}s", MUSIC[s], quiet as f32 / 22050.0); assert!(peak < 1.0 && quiet < 22050 && high < low * 2.0); }
}
#[test] fn every_sound_card_rate_and_seed() {
    for sr in [8000.0, 11025.0, 16000.0, 44100.0, 48000.0, 88200.0, 96000.0, 192000.0f32] { for s in 0..MUSIC.len() { for seed in [0, 1, u32::MAX, 999_999_999] { let mut m = Lofi::new(s, sr, seed); let mut p = 0f32; for _ in 0..(sr * 12.0) as usize { let (l, r) = m.next(); assert!(l.is_finite() && r.is_finite()); p = p.max(l.abs()).max(r.abs()); } assert!(p > 0.05 && p < 1.0, "{} at {sr}, seed {seed}: {p}", MUSIC[s]); } } let mut x = Mixer::new(sr, Bank::render(sr)); x.apply(Cmd::Chime(true)); x.apply(Cmd::Chime(false)); x.apply(Cmd::Bell); let mut p = 0f32; for _ in 0..(sr * 4.0) as usize { p = p.max(x.next().0.abs()); } assert!(p > 0.05 && p < 1.0, "chime at {sr}: {p}"); }
}
#[test] fn mashing_every_control() {
    let mut r = Rng::new(77); let sr = 44100.0; let mut m = Mixer::new(sr, Bank::render(sr)); let clip = |n: usize| Arc::new(Clip { sr: 32000.0, data: vec![[9000, -9000]; n] }.looped()); let clips = [clip(0), clip(1), clip(2), clip(90), clip(60000)];
    for _ in 0..30_000 {
        let v = [0.0, 0.0, 0.2, 1.0, 5.0, -3.0][(r.unit() * 5.99) as usize]; let c = match (r.unit() * 9.99) as usize { 0 | 1 => { let i = (r.unit() * 9.99) as usize; Cmd::Layer(NOISES[i].into(), Some(Noise::Made(i)), v) } 2 | 3 => { let i = (r.unit() * 2.99) as usize; Cmd::Layer(MUSIC[i].into(), Some(Noise::Music(i)), v) } 4 => { let i = (r.unit() * 4.99) as usize; Cmd::Layer(format!("f{i}"), Some(Noise::File(clips[i].clone())), v) } 5 => Cmd::KeyVolume(v), 6 => Cmd::Chime(r.unit() > 0.5), 7 => { let mut p = Pack::default(); if r.unit() > 0.3 { p.parts[(r.unit() * 4.99) as usize].push(Clip { sr: 48000.0, data: vec![[8000, 8000]; (r.unit() * 3000.0) as usize] }); } Cmd::Pack(if r.unit() > 0.5 { Some(Arc::new(p)) } else { None }) } _ => Cmd::Strike((r.unit() * 6.0) as usize, Part::ALL[(r.unit() * 4.99) as usize], r.next() * 3.0, v) };
        m.apply(c); for _ in 0..(r.unit() * 300.0) as usize { let (a, b) = m.next(); assert!(a.is_finite() && b.is_finite() && a.abs() < 1.0 && b.abs() < 1.0, "{a} {b}"); }
    }
    for n in NOISES.iter().chain(&MUSIC) { m.apply(Cmd::Layer(n.to_string(), None, 0.0)); } for i in 0..5 { m.apply(Cmd::Layer(format!("f{i}"), None, 0.0)); } for _ in 0..44100 * 8 { m.next(); } assert!(m.silent(), "something never stopped");
}
/// Thousands of random edits, checked against a plain list of what should be there.
#[test] fn files_survive_anything() {
    let d = tempfile::tempdir().unwrap(); let l = Library::new(d.path()); let mut r = Rng::new(9); let mut want: BTreeMap<String, String> = BTreeMap::new(); let mut dirs = vec![String::new()];
    let names = ["Chapter", "रेल", "రాయు", "Zoë — part 2", "a.b.c", "CON", "nul", "  spaced  ", "x/y\\z", "…", "emoji 🐈", "Chapter", "name?", "q\"uote", "[[link]]", "ends.", "-dash", "#hash", "日本語", "CHAPTER"]; let bits = ["", "# One\n", "[[Chapter]] and [[రాయు|x]]\n", "తెలుగు\n", "🐈\u{200d}⬛\n", "\t- [ ] a\n", "a\u{0}b", "$1 \\1\n", "very long ".repeat(400).leak()]; let (mut done, mut refused) = (0, 0);
    let mut pick = |n: usize| (r.unit() * n as f32) as usize % n;
    for i in 0..6000 { let keys: Vec<String> = want.keys().cloned().collect(); let one = |k: usize| keys.get(k % keys.len().max(1)).cloned(); let ok = match pick(10) {
        0..=2 => { let t: String = (0..pick(4)).map(|_| bits[pick(bits.len())]).collect(); let (dir, name) = (dirs[pick(dirs.len())].clone(), names[pick(names.len())]); match l.create(&dir, name, &t, pick(4) == 0) { Ok(p) => { assert!(want.insert(p.clone(), t).is_none(), "{p} was already there"); true } Err(_) => false } }
        3..=5 => match one(pick(9999)) { Some(p) => { let t: String = (0..pick(5)).map(|_| bits[pick(bits.len())]).collect(); let seen = l.read(&p).unwrap().mtime; let s = l.write(&p, &t, Some(seen)).unwrap(); assert!(!s.conflict, "{p}"); want.insert(p, t); true } None => false },
        6 => match one(pick(9999)) { Some(p) => match l.rename(&p, names[pick(names.len())]) { Ok(n) => { let t = want.remove(&p).unwrap(); assert!(!want.contains_key(&n.path), "{} overwrote {}", p, n.path); want.insert(n.path, t); for (k, v) in want.iter_mut() { *v = l.read(k).unwrap().text; } true } Err(_) => false }, None => false },
        7 => match one(pick(9999)) { Some(p) => match l.relocate(&p, &dirs[pick(dirs.len())]) { Ok(n) => { let t = want.remove(&p).unwrap(); assert!(!want.contains_key(&n), "{p} overwrote {n}"); want.insert(n, t); true } Err(_) => false }, None => false },
        8 => if dirs.len() < 12 { match l.mkdir(&dirs[pick(dirs.len())], names[pick(names.len())]) { Ok(p) => { dirs.push(p); true } Err(_) => false } } else { false },
        _ => { let _ = l.search(names[pick(names.len())]).unwrap(); let _ = l.previews().unwrap(); true } }; if ok { done += 1 } else { refused += 1 }
        if i % 500 == 0 { for (k, v) in &want { assert_eq!(&l.read(k).unwrap().text, v, "{k}"); } } }
    let on_disk = l.list().unwrap().into_iter().filter(|e| e.path.ends_with(".md") || e.path.ends_with(".fountain")).count(); assert_eq!(on_disk, want.len()); for (k, v) in &want { assert_eq!(&l.read(k).unwrap().text, v, "{k}"); } fn junk(p: &std::path::Path, out: &mut Vec<String>) { for e in fs::read_dir(p).unwrap().flatten() { if e.path().is_dir() { junk(&e.path(), out) } else { let n = e.file_name().to_string_lossy().into_owned(); if !n.ends_with(".md") && !n.ends_with(".fountain") { out.push(n) } } } } let mut j = vec![]; junk(d.path(), &mut j); assert!(j.is_empty(), "left behind: {j:?}"); println!("{done} changes, {refused} refused, {} notes intact", want.len());
}

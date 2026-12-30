//! Owns the sound card. The page sends small commands; a dedicated thread
//! keeps the stream alive, follows you to new headphones, and sleeps when idle.
use cpal::{traits::{DeviceTrait, HostTrait, StreamTrait}, FromSample, SampleFormat, SizedSample};
use rayu_core::mixer::{Bank, Cmd, Mixer, Noise, Pack};
use std::{collections::HashMap, sync::{atomic::{AtomicBool, AtomicU32, Ordering}, mpsc::{channel, Receiver, RecvTimeoutError, Sender}, Arc, Mutex}, thread, time::{Duration, Instant}};

pub struct Sound(Mutex<Sender<Cmd>>);
impl Sound {
    pub fn start() -> Self { let (tx, rx) = channel(); thread::Builder::new().name("rayu-sound".into()).spawn(move || run(rx)).ok(); Self(Mutex::new(tx)) }
    pub fn send(&self, c: Cmd) { let _ = self.0.lock().unwrap().send(c); }
}
struct Out { stream: cpal::Stream, tx: Sender<Cmd>, name: String, failed: Arc<AtomicBool>, late: Arc<AtomicU32>, awake: bool }

fn open(frames: u32) -> Option<Out> {
    let dev = cpal::default_host().default_output_device()?; let conf = dev.default_output_config().ok()?; let name = dev.name().unwrap_or_default();
    let (tx, rx) = channel(); let failed = Arc::new(AtomicBool::new(false)); let sr = conf.sample_rate().0 as f32; let m = Mixer::new(sr, Bank::render(sr));
    let late = Arc::new(AtomicU32::new(0)); let mut cfg = conf.config(); // a short buffer, so a key sounds under the finger
    if let cpal::SupportedBufferSize::Range { min, max } = conf.buffer_size() { cfg.buffer_size = cpal::BufferSize::Fixed(frames.clamp(*min, *max)); }
    fn build<T: SizedSample + FromSample<f32>>(d: &cpal::Device, c: &cpal::StreamConfig, mut m: Mixer, rx: Receiver<Cmd>, bad: Arc<AtomicBool>, late: Arc<AtomicU32>) -> Option<cpal::Stream> {
        let (ch, sr) = (c.channels as usize, c.sample_rate.0 as f64); let mut last: Option<Instant> = None;
        d.build_output_stream(c, move |out: &mut [T], _| {
            // Called much later than one buffer allows? Then the speaker ran dry.
            let now = Instant::now(); let due = out.len() as f64 / ch as f64 / sr; if last.is_some_and(|t| { let gone = (now - t).as_secs_f64(); gone > due * 2.2 && gone < 1.0 }) { late.fetch_add(1, Ordering::Relaxed); } last = Some(now);
            while let Ok(cmd) = rx.try_recv() { m.apply(cmd); }
            for f in out.chunks_mut(ch) { let (l, r) = m.next(); if ch == 1 { f[0] = T::from_sample((l + r) * 0.5); } else { for (i, s) in f.iter_mut().enumerate() { *s = T::from_sample(match i { 0 => l, 1 => r, _ => 0.0 }); } } }
        }, move |_| bad.store(true, Ordering::Relaxed), None).ok()
    }
    let bad = failed.clone();
    let stream = match conf.sample_format() { SampleFormat::F32 => build::<f32>(&dev, &cfg, m, rx, bad, late.clone()), SampleFormat::I16 => build::<i16>(&dev, &cfg, m, rx, bad, late.clone()), SampleFormat::I32 => build::<i32>(&dev, &cfg, m, rx, bad, late.clone()), SampleFormat::U16 => build::<u16>(&dev, &cfg, m, rx, bad, late.clone()), _ => None }?;
    stream.play().ok()?; Some(Out { stream, tx, name, failed, late, awake: true })
}

fn run(rx: Receiver<Cmd>) {
    // What should be playing, so a new sound card can pick up where the old one stopped.
    let mut keys = 0.6; let mut pack: Option<Arc<Pack>> = None; let mut layers: HashMap<String, (Noise, f32)> = HashMap::new();
    let mut used = Instant::now(); let mut checked = Instant::now(); let mut frames = 384; let mut out = open(frames);
    loop {
        match rx.recv_timeout(Duration::from_millis(1500)) {
            Ok(c) => {
                match &c { Cmd::KeyVolume(v) => keys = *v, Cmd::Pack(p) => pack = p.clone(), Cmd::Layer(n, src, v) => { if *v <= 0.0 { layers.remove(n); } else if let Some(l) = layers.get_mut(n) { l.1 = *v; } else if let Some(s) = src { layers.insert(n.clone(), (s.clone(), *v)); } } _ => {} }
                used = Instant::now(); if let Some(o) = &mut out { if !o.awake { o.awake = o.stream.play().is_ok(); } let _ = o.tx.send(c); }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if let Some(o) = &mut out { if o.awake && layers.is_empty() && used.elapsed() > Duration::from_secs(90) { let _ = o.stream.pause(); o.awake = false; } }
        if checked.elapsed() < Duration::from_millis(1500) { continue; } checked = Instant::now();
        // Falling behind: trade a few milliseconds of quickness for sound without holes.
        let slow = out.as_ref().is_some_and(|o| o.late.swap(0, Ordering::Relaxed) >= 2) && frames < 1536; if slow { frames *= 2; }
        let stale = slow || match &out { None => true, Some(o) => o.failed.load(Ordering::Relaxed) || cpal::default_host().default_output_device().and_then(|d| d.name().ok()).is_some_and(|n| n != o.name) };
        if stale { drop(out.take()); out = open(frames); if let Some(o) = &out { let _ = o.tx.send(Cmd::KeyVolume(keys)); let _ = o.tx.send(Cmd::Pack(pack.clone())); for (n, (s, v)) in &layers { let _ = o.tx.send(Cmd::Layer(n.clone(), Some(s.clone()), *v)); } } }
    }
}

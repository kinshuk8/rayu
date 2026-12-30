//! Sounds and pictures people add themselves. They're copied into Rāyu's own
//! folder, so moving the originals doesn't break anything.
use rayu_core::{library::{clean_name, Res}, mixer::{Clip, Pack}, synth::Part};
use serde::Serialize;
use std::{fs, io::Cursor, path::{Path, PathBuf}};
use symphonia::core::{audio::SampleBuffer, codecs::DecoderOptions, errors::Error, formats::FormatOptions, io::MediaSourceStream, meta::MetadataOptions, probe::Hint};

const AUDIO: [&str; 7] = ["wav", "mp3", "flac", "ogg", "m4a", "aac", "aiff"];
const PICTURE: [&str; 4] = ["png", "jpg", "jpeg", "webp"];
#[derive(Serialize, Default)]
pub struct Shelf { pub keys: Vec<String>, pub loops: Vec<String>, pub pictures: Vec<String> }
pub struct Media { pub root: PathBuf }
fn ext(p: &str) -> String { Path::new(p).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default() }
fn names(p: &Path) -> Vec<String> { let mut v: Vec<String> = fs::read_dir(p).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| !n.starts_with('.')).collect(); v.sort(); v }

impl Media {
    fn dir(&self, kind: &str) -> Res<PathBuf> { if ["keys", "loops", "pictures"].contains(&kind) { Ok(self.root.join(kind)) } else { Err("Unknown kind".into()) } }
    fn item(&self, kind: &str, name: &str) -> Res<PathBuf> { if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':']) { Err("That name can’t be used".into()) } else { Ok(self.dir(kind)?.join(name)) } }
    pub fn shelf(&self) -> Shelf { let l = |k| names(&self.root.join(k)); Shelf { keys: l("keys"), loops: l("loops"), pictures: l("pictures") } }

    /// `pack` groups several key sounds under one name.
    pub fn add(&self, kind: &str, pack: &str, name: &str, bytes: &[u8]) -> Res<String> {
        let e = ext(name); let ok = if kind == "pictures" { PICTURE.contains(&e.as_str()) } else { AUDIO.contains(&e.as_str()) };
        if !ok { return Err(if kind == "pictures" { "Use a PNG, JPEG or WebP picture".into() } else { "Use a WAV, MP3, FLAC, OGG or M4A file".into() }); }
        if kind != "pictures" { decode(bytes.to_vec(), &e, 2.0)?; } // make sure it plays before keeping it
        let stem = clean_name(&Path::new(name).file_stem().unwrap_or_default().to_string_lossy()); let stem = if stem.is_empty() { "Sound".to_string() } else { stem };
        if kind == "keys" { let p = clean_name(pack); let d = self.item("keys", &p)?; fs::create_dir_all(&d).map_err(|e| e.to_string())?; fs::write(d.join(format!("{stem}.{e}")), bytes).map_err(|e| e.to_string())?; return Ok(p); }
        let d = self.dir(kind)?; fs::create_dir_all(&d).map_err(|e| e.to_string())?;
        let file = (1..).map(|i| if i == 1 { format!("{stem}.{e}") } else { format!("{stem} {i}.{e}") }).find(|n| !d.join(n).exists()).unwrap(); fs::write(d.join(&file), bytes).map_err(|e| e.to_string())?; Ok(file)
    }
    pub fn remove(&self, kind: &str, name: &str) -> Res<()> { let p = self.item(kind, name)?; if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) }.map_err(|e| e.to_string()) }
    pub fn picture(&self, name: &str) -> Res<(Vec<u8>, &'static str)> { let t = match ext(name).as_str() { "png" => "image/png", "webp" => "image/webp", "jpg" | "jpeg" => "image/jpeg", _ => return Err("Not a picture".into()) }; Ok((fs::read(self.item("pictures", name)?).map_err(|e| e.to_string())?, t)) }
    pub fn clip(&self, name: &str) -> Res<Clip> { let p = self.item("loops", name)?; Ok(decode(fs::read(p).map_err(|_| "That sound is no longer there")?, &ext(name), 600.0)?.looped()) }
    /// Files named after a key (space, return, delete, up) are used for it. The rest are letters.
    pub fn pack(&self, name: &str) -> Res<Pack> {
        let d = self.item("keys", name)?; let mut k = Pack::default();
        for f in names(&d) { let Ok(mut c) = fs::read(d.join(&f)).map_err(|e| e.to_string()).and_then(|b| decode(b, &ext(&f), 4.0)) else { continue }; trim(&mut c); let n = f.to_lowercase(); let has = |w: &[&str]| w.iter().any(|w| n.contains(w)); let p = if has(&["space"]) { Part::Space } else if has(&["enter", "return"]) { Part::Enter } else if has(&["back", "delete"]) { Part::Back } else if has(&["release", "keyup", "key-up", "key up", "_up", "-up"]) { Part::Up } else { Part::Key }; k.parts[p as usize].push(c); }
        if k.parts.iter().all(|p| p.is_empty()) { return Err("None of those sounds could be played".into()); }
        if k.parts[0].is_empty() { let i = k.parts.iter().position(|p| !p.is_empty()).unwrap(); k.parts.swap(0, i); } Ok(k)
    }
}
/// Cut the silence before a key sound starts, or every key would feel late. Then even out the level.
fn trim(c: &mut Clip) {
    let top = c.data.iter().map(|s| (s[0] as i32).abs().max((s[1] as i32).abs())).max().unwrap_or(0).max(1);
    let at = c.data.iter().position(|s| (s[0] as i32).abs().max((s[1] as i32).abs()) > top / 12).unwrap_or(0); c.data.drain(..at.saturating_sub((c.sr * 0.001) as usize));
    let g = 26000.0 / top as f32; for s in &mut c.data { for v in s { *v = (*v as f32 * g) as i16; } }
}
fn decode(bytes: Vec<u8>, ext: &str, most: f32) -> Res<Clip> {
    let bad = |_| "That file couldn’t be played".to_string(); let mut hint = Hint::new(); hint.with_extension(ext);
    let mut f = symphonia::default::get_probe().format(&hint, MediaSourceStream::new(Box::new(Cursor::new(bytes)), Default::default()), &FormatOptions { enable_gapless: true, ..Default::default() }, &MetadataOptions::default()).map_err(bad)?.format;
    let t = f.default_track().ok_or("That file has no sound in it")?; let id = t.id; let mut dec = symphonia::default::get_codecs().make(&t.codec_params, &DecoderOptions::default()).map_err(bad)?; let (mut sr, mut data) = (0.0, vec![]);
    while let Ok(p) = f.next_packet() {
        if p.track_id() != id { continue; }
        match dec.decode(&p) { Ok(a) => { let (spec, n) = (*a.spec(), a.frames()); sr = spec.rate as f32; let ch = spec.channels.count().max(1); let mut b = SampleBuffer::<i16>::new(n.max(1) as u64, spec); b.copy_interleaved_ref(a); data.extend(b.samples().chunks_exact(ch).map(|c| [c[0], c[if ch > 1 { 1 } else { 0 }]])); } Err(Error::DecodeError(_)) => {} Err(_) => break }
        if data.len() as f32 > most * sr { break; }
    }
    if data.len() < 32 || sr < 1000.0 { Err("That file has no sound in it".into()) } else { Ok(Clip { sr, data }) }
}

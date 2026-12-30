//! The library is an ordinary folder of .md files. This module is the only
//! place that touches the disk, and it never leaves the folder it was given.
use regex::{Regex, RegexBuilder};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs, io,
    path::{Component, Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

const NOTE: [&str; 5] = ["md", "markdown", "mdown", "txt", "fountain"];
const IMAGE: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
pub type Res<T> = Result<T, String>;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Entry { pub path: String, #[serde(rename = "type")] pub kind: &'static str, pub mtime: f64 }
#[derive(Serialize, Debug)]
pub struct Note { pub text: String, pub mtime: f64 }
#[derive(Serialize, Debug)]
pub struct Preview { pub path: String, pub text: String, pub words: usize }
#[derive(Serialize, Debug)]
pub struct Saved { pub path: String, pub mtime: f64, pub conflict: bool }
#[derive(Serialize, Debug, PartialEq)]
pub struct Renamed { pub path: String, pub links: usize }
#[derive(Serialize, Debug)]
pub struct Hit { pub path: String, pub pos: usize, pub before: String, pub hit: String, pub after: String }

fn plain(e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::NotFound => "That file is no longer there".into(),
        io::ErrorKind::PermissionDenied => "The system didn’t allow access to that file".into(),
        _ => e.to_string(),
    }
}
fn ext(p: &str) -> String { Path::new(p).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default() }
fn is_note(p: &str) -> bool { NOTE.contains(&ext(p).as_str()) }
fn is_image(p: &str) -> bool { IMAGE.contains(&ext(p).as_str()) }
/// Windows apps end lines with \r\n and may start a file with a byte order mark. The editor counts neither.
fn even(t: String) -> String { if t.contains('\r') || t.starts_with('\u{feff}') { t.trim_start_matches('\u{feff}').replace("\r\n", "\n").replace('\r', "\n") } else { t } }
fn base(p: &str) -> &str { p.rsplit('/').next().unwrap_or(p) }
fn dir_of(p: &str) -> &str { p.rfind('/').map_or("", |i| &p[..i]) }
fn join(dir: &str, name: &str) -> String { if dir.is_empty() { name.into() } else { format!("{dir}/{name}") } }
pub fn stem(p: &str) -> String { let b = base(p); if is_note(b) { b[..b.rfind('.').unwrap()].into() } else { b.into() } }
fn stamp(m: &fs::Metadata) -> f64 { m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0.0, |d| (d.as_micros() as f64) / 1000.0) }

/// A name that is safe on macOS and Windows alike.
pub fn clean_name(s: &str) -> String {
    let s: String = s.chars().map(|c| if c.is_control() || "\\/:*?\"<>|#^[]".contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let s: String = s.trim_start_matches(['.', ' ']).chars().take(120).collect(); let mut end = s.len().min(200); while !s.is_char_boundary(end) { end -= 1; } let s = s[..end].to_string(); // disks count bytes, and Telugu takes three a letter
    let s = s.trim_end_matches(['.', ' ']).to_string();
    let first = s.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&first.as_str())
        || (first.len() == 4 && (first.starts_with("COM") || first.starts_with("LPT")) && first.ends_with(|c: char| ('1'..='9').contains(&c)));
    if reserved { format!("{s}_") } else { s }
}

pub struct Library { pub root: PathBuf, cache: Mutex<HashMap<String, (f64, String)>> }

impl Library {
    pub fn new(root: impl Into<PathBuf>) -> Self { Self { root: root.into(), cache: Default::default() } }

    /// Resolve a library path, refusing anything that could climb out of it.
    pub fn abs(&self, rel: &str) -> Res<PathBuf> {
        let p = Path::new(rel);
        if rel.contains('\\') || !p.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir)) { return Err("That path is outside your library".into()); }
        Ok(self.root.join(p))
    }
    fn note(&self, rel: &str) -> Res<PathBuf> { if is_note(rel) { self.abs(rel) } else { Err("Not a text note".into()) } }
    fn exists(&self, rel: &str) -> bool { self.abs(rel).map(|p| p.symlink_metadata().is_ok()).unwrap_or(false) }

    pub fn list(&self) -> Res<Vec<Entry>> {
        fs::read_dir(&self.root).map_err(plain)?;
        let (mut out, mut todo) = (vec![], vec![String::new()]);
        while let Some(dir) = todo.pop() {
            let Ok(items) = fs::read_dir(self.abs(&dir)?) else { continue };
            for it in items.flatten() {
                let name = it.file_name().to_string_lossy().into_owned();
                if name.starts_with('.') || name == "node_modules" || name == "attachments" { continue; }
                let (Ok(kind), path) = (it.file_type(), join(&dir, &name)) else { continue };
                if kind.is_dir() { out.push(Entry { path: path.clone(), kind: "folder", mtime: 0.0 }); todo.push(path); }
                else if kind.is_file() && is_note(&name) { if let Ok(m) = it.metadata() { out.push(Entry { path, kind: "note", mtime: stamp(&m) }); } }
            }
        }
        Ok(out)
    }

    pub fn read(&self, rel: &str) -> Res<Note> {
        let f = self.note(rel)?;
        let bytes = fs::read(&f).map_err(plain)?;
        let text = String::from_utf8(bytes).map_err(|_| "This file isn’t UTF-8 text, so Rāyu left it alone".to_string()).map(even)?;
        Ok(Note { text, mtime: stamp(&fs::metadata(&f).map_err(plain)?) })
    }

    /// Write beside the file, then swap it in, so a crash can't leave half a note.
    fn atomic(&self, rel: &str, text: &str) -> Res<f64> {
        let full = self.abs(rel)?;
        let n = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let tmp = full.with_file_name(format!(".rayu-{n}.tmp"));
        let go = || { let mut f = fs::File::create(&tmp)?; io::Write::write_all(&mut f, text.as_bytes())?; f.sync_all()?; drop(f); if let Ok(m) = fs::metadata(&full) { let _ = fs::set_permissions(&tmp, m.permissions()); } fs::rename(&tmp, &full)?; fs::metadata(&full) };
        let r = go().map(|m| stamp(&m)).map_err(plain);
        if r.is_err() { let _ = fs::remove_file(&tmp); }
        self.cache.lock().unwrap().remove(rel); // two saves can share one clock tick
        r
    }

    /// Save a note. If another program changed it since we read it, both
    /// versions are kept: theirs stays put, ours goes to a new file beside it.
    pub fn write(&self, rel: &str, text: &str, seen: Option<f64>) -> Res<Saved> {
        let f = self.note(rel)?;
        if let (Ok(m), Some(seen)) = (fs::metadata(&f), seen) {
            let now = stamp(&m);
            if (now - seen).abs() > 0.0005 {
                if fs::read(&f).map_err(plain)? == text.as_bytes() { return Ok(Saved { path: rel.into(), mtime: now, conflict: false }); }
                let copy = self.free(dir_of(rel), &format!("{} (my version)", stem(rel)), &ext(rel))?;
                let mtime = self.atomic(&copy, text)?;
                return Ok(Saved { path: copy, mtime, conflict: true });
            }
        }
        if let Some(d) = f.parent() { fs::create_dir_all(d).map_err(plain)?; }
        Ok(Saved { path: rel.into(), mtime: self.atomic(rel, text)?, conflict: false })
    }

    fn free(&self, dir: &str, name: &str, ext: &str) -> Res<String> {
        let mut b = clean_name(name); if b.is_empty() { b = "Untitled".into(); }
        let dot = if ext.is_empty() { String::new() } else { format!(".{ext}") };
        self.abs(dir)?;
        Ok((1..).map(|i| join(dir, &if i == 1 { format!("{b}{dot}") } else { format!("{b} {i}{dot}") })).find(|p| !self.exists(p)).unwrap())
    }
    pub fn create(&self, dir: &str, name: &str, text: &str, script: bool) -> Res<String> {
        let p = self.free(dir, name, if script { "fountain" } else { "md" })?;
        fs::create_dir_all(self.abs(dir)?).map_err(plain)?;
        let mut f = fs::OpenOptions::new().write(true).create_new(true).open(self.abs(&p)?).map_err(plain)?;
        io::Write::write_all(&mut f, text.as_bytes()).map_err(plain)?;
        Ok(p)
    }
    pub fn mkdir(&self, dir: &str, name: &str) -> Res<String> { let p = self.free(dir, name, "")?; fs::create_dir_all(self.abs(&p)?).map_err(plain)?; Ok(p) }

    /// Rename a note or folder. Renaming a note also updates [[links]] to it.
    pub fn rename(&self, rel: &str, name: &str) -> Res<Renamed> {
        let clean = clean_name(name);
        if clean.is_empty() { return Err("A name needs at least one letter or number".into()); }
        if rel.is_empty() { return Err("Nothing to rename".into()); }
        let from = self.abs(rel)?; let note = is_note(rel) && from.is_file();
        let target = join(dir_of(rel), &if note { format!("{clean}.{}", Path::new(rel).extension().unwrap().to_string_lossy()) } else { clean.clone() });
        if target == rel { return Ok(Renamed { path: target, links: 0 }); }
        // Changing only the capitals finds the same file on most disks, but another one on some.
        let same = || matches!((fs::canonicalize(&from), self.abs(&target).map(fs::canonicalize)), (Ok(a), Ok(Ok(b))) if a == b);
        if self.exists(&target) && !(target.to_lowercase() == rel.to_lowercase() && same()) { return Err(format!("“{clean}” already exists in this folder")); }
        fs::rename(&from, self.abs(&target)?).map_err(plain)?;
        let mut links = 0;
        if note {
            let re = RegexBuilder::new(&format!(r"\[\[{}(\||#|\]\])", regex::escape(&stem(rel)))).case_insensitive(true).build().map_err(|e| e.to_string())?;
            for (p, text) in self.texts()? {
                let next = re.replace_all(&text, |c: &regex::Captures| format!("[[{clean}{}", &c[1]));
                if next != text { self.atomic(&p, &next)?; links += 1; }
            }
        }
        Ok(Renamed { path: target, links })
    }
    pub fn relocate(&self, rel: &str, dir: &str) -> Res<String> {
        if dir == rel || dir.starts_with(&format!("{rel}/")) { return Err("A folder can’t go inside itself".into()); }
        let target = join(dir, base(rel));
        if target == rel { return Ok(target); }
        if self.exists(&target) { return Err(format!("“{}” already exists in that folder", stem(rel))); }
        fs::rename(self.abs(rel)?, self.abs(&target)?).map_err(plain)?;
        Ok(target)
    }

    fn texts(&self) -> Res<Vec<(String, String)>> {
        let mut cache = self.cache.lock().unwrap(); let (mut out, mut seen) = (vec![], HashSet::new());
        for n in self.list()?.into_iter().filter(|e| e.kind == "note") {
            seen.insert(n.path.clone());
            if cache.get(&n.path).is_none_or(|c| c.0 != n.mtime) { let Ok(t) = fs::read_to_string(self.abs(&n.path)?) else { continue }; cache.insert(n.path.clone(), (n.mtime, even(t))); }
            out.push((n.path.clone(), cache[&n.path].1.clone()));
        }
        cache.retain(|k, _| seen.contains(k)); Ok(out)
    }

    /// The first few lines of every note, for the sheet list.
    pub fn previews(&self) -> Res<Vec<Preview>> { Ok(self.texts()?.into_iter().map(|(path, t)| Preview { words: t.split_whitespace().filter(|w| w.chars().any(char::is_alphanumeric)).count(), text: t.chars().take(420).collect(), path }).collect()) }

    /// Case-insensitive search. Positions are UTF-16 units, which is how the editor counts.
    pub fn search(&self, q: &str) -> Res<Vec<Hit>> {
        let (q, mut hits) = (q.trim(), vec![]); if q.chars().count() < 2 { return Ok(hits); }
        let re = RegexBuilder::new(&regex::escape(q)).case_insensitive(true).build().map_err(|e| e.to_string())?;
        for (path, text) in self.texts()? {
            let mut last = usize::MAX; let mut per = 0;
            for m in re.find_iter(&text) {
                let ls = text[..m.start()].rfind('\n').map_or(0, |i| i + 1); if ls == last { continue; } last = ls;
                let le = text[m.end()..].find('\n').map_or(text.len(), |i| m.end() + i);
                let lead: Vec<char> = text[ls..m.start()].chars().collect(); let cut = lead.len().saturating_sub(30);
                hits.push(Hit { path: path.clone(), pos: text[..m.start()].encode_utf16().count(), before: (if cut > 0 { "…" } else { "" }).to_string() + &lead[cut..].iter().collect::<String>(), hit: m.as_str().into(), after: text[m.end()..le].chars().take(60).collect() });
                per += 1; if per == 3 { break; } if hits.len() >= 30 { return Ok(hits); }
            }
        }
        Ok(hits)
    }
    pub fn backlinks(&self, rel: &str) -> Res<Vec<String>> {
        let (re, name) = (Regex::new(r"\[\[([^\]|#\n]+)").unwrap(), stem(rel).to_lowercase());
        Ok(self.texts()?.into_iter().filter(|(p, t)| p != rel && re.captures_iter(t).any(|c| c[1].trim().to_lowercase() == name)).map(|(p, _)| p).collect())
    }

    pub fn save_image(&self, name: &str, bytes: &[u8]) -> Res<String> {
        if !is_image(name) { return Err("Rāyu can add PNG, JPEG, GIF, WebP and SVG images".into()); }
        let tidy: String = Path::new(name).file_stem().unwrap_or_default().to_string_lossy().chars().map(|c| if c.is_whitespace() || "()".contains(c) { '-' } else { c }).collect();
        let p = self.free("attachments", &tidy, &ext(name))?;
        fs::create_dir_all(self.abs("attachments")?).map_err(plain)?; fs::write(self.abs(&p)?, bytes).map_err(plain)?; Ok(p)
    }
    /// Bytes and type of an image. Follows links first, in case one leads outside.
    pub fn image(&self, rel: &str) -> Res<(Vec<u8>, &'static str)> {
        if !is_image(rel) { return Err("Not an image".into()); }
        let real = self.abs(rel)?.canonicalize().map_err(plain)?;
        if !real.starts_with(self.root.canonicalize().map_err(plain)?) { return Err("Outside the library".into()); }
        let kind = match ext(rel).as_str() { "png" => "image/png", "gif" => "image/gif", "webp" => "image/webp", "svg" => "image/svg+xml", _ => "image/jpeg" };
        Ok((fs::read(real).map_err(plain)?, kind))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fresh() -> (tempfile::TempDir, Library) { let d = tempfile::tempdir().unwrap(); let l = Library::new(d.path()); (d, l) }

    #[test] fn creates_reads_saves() {
        let (_d, l) = fresh();
        assert_eq!(l.create("", "Draft", "one", false).unwrap(), "Draft.md"); assert_eq!(l.create("", "Draft", "", false).unwrap(), "Draft 2.md");
        let r = l.read("Draft.md").unwrap(); assert!(!l.write("Draft.md", "two", Some(r.mtime)).unwrap().conflict);
        assert_eq!(l.read("Draft.md").unwrap().text, "two"); assert_eq!(fs::read_dir(&l.root).unwrap().count(), 2, "no temp files left");
    }
    #[test] fn reads_windows_files() {
        let (_d, l) = fresh(); fs::write(l.root.join("W.md"), "\u{feff}# One\r\n\r\ntwo words\r\n").unwrap();
        assert_eq!(l.read("W.md").unwrap().text, "# One\n\ntwo words\n"); assert_eq!(l.search("words").unwrap()[0].pos, 11);
    }
    #[test] fn long_names_in_any_script_save() {
        let (_d, l) = fresh(); for n in ["రాయు ", "a", "日本", "🐈", "é"] { let p = l.create("", &n.repeat(200), "one", false).unwrap(); let r = l.read(&p).unwrap(); l.write(&p, "two", Some(r.mtime)).unwrap(); assert_eq!(l.read(&p).unwrap().text, "two"); std::thread::sleep(std::time::Duration::from_millis(5)); fs::write(l.root.join(&p), "theirs").unwrap(); let s = l.write(&p, "mine", Some(1.0)).unwrap(); assert!(s.conflict); assert_eq!(l.read(&s.path).unwrap().text, "mine"); }
    }
    #[test] fn names_that_differ_only_in_case() {
        let (_d, l) = fresh(); l.create("", "chapter", "low", false).unwrap(); if l.create("", "CHAPTER", "HIGH", false).unwrap() == "CHAPTER.md" { assert!(l.rename("CHAPTER.md", "chapter").is_err()); assert_eq!(l.read("chapter.md").unwrap().text, "low"); assert_eq!(l.read("CHAPTER.md").unwrap().text, "HIGH"); }
        l.create("", "solo", "x", false).unwrap(); assert_eq!(l.rename("solo.md", "Solo").unwrap().path, "Solo.md");
    }
    #[test] fn keeps_both_versions() {
        let (_d, l) = fresh(); l.create("", "A", "start", false).unwrap(); let r = l.read("A.md").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20)); fs::write(l.root.join("A.md"), "theirs").unwrap();
        let w = l.write("A.md", "mine", Some(r.mtime)).unwrap(); assert!(w.conflict);
        assert_eq!(l.read("A.md").unwrap().text, "theirs"); assert_eq!(l.read(&w.path).unwrap().text, "mine");
    }
    #[test] fn stays_inside() {
        let (_d, l) = fresh();
        for p in ["../x.md", "/etc/x.md", "a/../../x.md", "a\\..\\x.md"] { assert!(l.read(p).unwrap_err().contains("outside"), "{p}"); }
        assert!(l.read("x.sh").is_err());
        #[cfg(unix)] { let o = tempfile::tempdir().unwrap(); fs::write(o.path().join("s.png"), "x").unwrap(); std::os::unix::fs::symlink(o.path().join("s.png"), l.root.join("a.png")).unwrap(); assert!(l.image("a.png").is_err()); }
        fs::write(l.root.join("bin.md"), [0xff, 0xfe, 0]).unwrap(); assert!(l.read("bin.md").is_err(), "never opens, so never overwrites, other encodings");
    }
    #[test] fn renames_follow_links() {
        let (_d, l) = fresh(); l.create("", "Old", "", false).unwrap(); l.create("", "Taken", "", false).unwrap(); l.create("sub", "B", "see [[Old]], [[old|that]] and [[Older]]", false).unwrap();
        assert!(l.rename("Old.md", "Taken").is_err());
        assert_eq!(l.rename("Old.md", "New $1 name").unwrap(), Renamed { path: "New $1 name.md".into(), links: 1 });
        assert_eq!(l.read("sub/B.md").unwrap().text, "see [[New $1 name]], [[New $1 name|that]] and [[Older]]"); assert_eq!(l.backlinks("New $1 name.md").unwrap(), ["sub/B.md"]);
    }
    #[test] fn searches_moves_names() {
        let (_d, l) = fresh(); l.create("", "A", "naïve 🎹 line\nThe Carriage returns", false).unwrap(); let d = l.mkdir("", "Novel").unwrap();
        let h = l.search("carriage").unwrap(); assert_eq!((h[0].hit.as_str(), h[0].pos), ("Carriage", 18));
        assert_eq!(l.create("", "Pilot", "", true).unwrap(), "Pilot.fountain"); assert_eq!(l.rename("Pilot.fountain", "Ep 1").unwrap().path, "Ep 1.fountain");
        assert_eq!(l.relocate("A.md", &d).unwrap(), "Novel/A.md"); assert!(l.relocate("Novel", "Novel/x").is_err());
        assert_eq!(l.previews().unwrap().iter().find(|p| p.path == "Novel/A.md").unwrap().words, 5);
        assert_eq!(clean_name("../a/b: c?"), "a b c"); assert_eq!(clean_name("con"), "con_"); assert_eq!(clean_name("Tuesday."), "Tuesday");
    }
}

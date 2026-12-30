#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod media;
mod sound;

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use media::{Media, Shelf};
use rayu_core::{ambience::NOISES, lofi::MUSIC, library::{Entry, Hit, Library, Note, Preview, Renamed, Res, Saved}, mixer::{Cmd, Noise}, synth::{Part, BOARDS}};
use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}, collections::HashSet, sync::{atomic::{AtomicBool, AtomicU64, Ordering}, mpsc, Arc, Mutex}, time::Duration};
use tauri::{command, ipc::{InvokeBody, Request}, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

#[derive(Default, Serialize, Deserialize)]
struct Config { library: Option<PathBuf> }
#[derive(Serialize)]
struct Info { root: String, name: String }

struct App { lib: Mutex<Option<Arc<Library>>>, watcher: Mutex<Option<RecommendedWatcher>>, sound: sound::Sound, media: Media, playing: Mutex<HashSet<String>>, leaving: AtomicBool, alarm: AtomicU64 }
impl App { fn lib(&self) -> Res<Arc<Library>> { self.lib.lock().unwrap().clone().ok_or_else(|| "No library is open".into()) } }
type S<'a> = State<'a, App>;

fn config_file(app: &AppHandle) -> Res<PathBuf> { Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("rayu.json")) }
/// Rāyu used to be called Platen. Bring that library and any added sounds along, once.
fn move_in(app: &AppHandle) {
    let p = app.path(); let (Ok(cfg), Ok(data)) = (p.app_config_dir(), p.app_data_dir()) else { return }; let old = |d: &Path| d.with_file_name("app.platen.writer");
    if !cfg.join("rayu.json").exists() { if let Ok(b) = fs::read(old(&cfg).join("platen.json")) { let _ = fs::create_dir_all(&cfg); let _ = fs::write(cfg.join("rayu.json"), b); } }
    if !data.join("media").exists() { let _ = fs::create_dir_all(&data); let _ = fs::rename(old(&data).join("media"), data.join("media")); }
}
fn open_library(app: &AppHandle, root: &Path) -> Res<Info> {
    let (tx, rx) = mpsc::channel::<()>();
    let base = root.canonicalize().unwrap_or_else(|_| root.into());
    let mut w = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        // Our own half-written files start with a dot; so does everything else we'd rather ignore.
        if let Ok(e) = e { if !e.kind.is_access() && e.paths.iter().any(|p| p.strip_prefix(&base).unwrap_or(p).components().all(|c| !c.as_os_str().to_string_lossy().starts_with('.'))) { let _ = tx.send(()); } }
    }).ok();
    if let Some(w) = &mut w { let _ = w.watch(root, RecursiveMode::Recursive); } // some network drives can't be watched; saving still works
    let handle = app.clone();
    std::thread::spawn(move || while rx.recv().is_ok() { std::thread::sleep(Duration::from_millis(150)); while rx.try_recv().is_ok() {} let _ = handle.emit("changed", ()); });
    let st = app.state::<App>(); *st.watcher.lock().unwrap() = w; *st.lib.lock().unwrap() = Some(Arc::new(Library::new(root)));
    let f = config_file(app)?; if let Some(d) = f.parent() { let _ = fs::create_dir_all(d); }
    let _ = fs::write(f, serde_json::to_vec_pretty(&Config { library: Some(root.into()) }).unwrap_or_default());
    Ok(info_of(root))
}
fn info_of(root: &Path) -> Info { Info { root: root.to_string_lossy().into(), name: root.file_name().map_or_else(|| root.to_string_lossy().into(), |n| n.to_string_lossy().into()) } }

#[command] fn info(st: S) -> Option<Info> { st.lib().ok().map(|l| info_of(&l.root)) }
fn starter(app: &AppHandle) -> Res<PathBuf> { let p = app.path(); p.document_dir().or_else(|_| p.home_dir().map(|h| h.join("Documents"))).map(|d| d.join("Rāyu")).map_err(|e| e.to_string()) }
#[command] fn suggested(app: AppHandle) -> Res<String> { Ok(starter(&app)?.to_string_lossy().into()) }
#[command(async)] fn start_default(app: AppHandle) -> Res<Info> {
    let root = starter(&app)?; fs::create_dir_all(&root).map_err(|e| e.to_string())?; let i = open_library(&app, &root)?; let l = app.state::<App>().lib()?;
    if l.list()?.is_empty() { l.create("", "Welcome", include_str!("../../assets/Welcome.md"), false)?; l.create("", "The Night Train", include_str!("../../assets/Night train.fountain"), true)?; } Ok(i)
}
#[command(async)] fn choose(app: AppHandle) -> Res<Option<Info>> {
    let Some(p) = app.dialog().file().set_title("Choose a library folder").blocking_pick_folder() else { return Ok(None) };
    open_library(&app, &p.into_path().map_err(|e| e.to_string())?).map(Some)
}
#[command(async)] fn list(st: S) -> Res<Vec<Entry>> { st.lib()?.list() }
#[command(async)] fn previews(st: S) -> Res<Vec<Preview>> { st.lib()?.previews() }
#[command(async)] fn read(st: S, path: String) -> Res<Note> { st.lib()?.read(&path) }
#[command(async)] fn write(st: S, path: String, text: String, seen: Option<f64>) -> Res<Saved> { st.lib()?.write(&path, &text, seen) }
#[command(async)] fn create(st: S, dir: String, name: String, text: String, script: bool) -> Res<String> { st.lib()?.create(&dir, &name, &text, script) }
#[command(async)] fn mkdir(st: S, dir: String, name: String) -> Res<String> { st.lib()?.mkdir(&dir, &name) }
#[command(async)] fn rename(st: S, path: String, name: String) -> Res<Renamed> { st.lib()?.rename(&path, &name) }
#[command(async)] fn relocate(st: S, path: String, dir: String) -> Res<String> { st.lib()?.relocate(&path, &dir) }
#[command(async)] fn search(st: S, q: String) -> Res<Vec<Hit>> { st.lib()?.search(&q) }
#[command(async)] fn backlinks(st: S, path: String) -> Res<Vec<String>> { st.lib()?.backlinks(&path) }
#[command(async)] fn trash_item(st: S, path: String) -> Res<()> { if path.is_empty() { return Err("Nothing to delete".into()); } trash::delete(st.lib()?.abs(&path)?).map_err(|e| e.to_string()) }
#[command(async)] fn reveal(app: AppHandle, st: S, path: String) -> Res<()> { app.opener().reveal_item_in_dir(st.lib()?.abs(&path)?).map_err(|e| e.to_string()) }
#[command(async)] fn open_external(app: AppHandle, url: String) -> Res<()> { let u = url.to_lowercase(); if ["http://", "https://", "mailto:"].iter().any(|p| u.starts_with(p)) { app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string()) } else { Err("Rāyu only opens web and mail links".into()) } }
/// Image bytes arrive raw, with the file name in a header.
#[command(async)] fn save_image(st: S, req: Request<'_>) -> Res<String> {
    let name = req.headers().get("name").and_then(|v| v.to_str().ok()).ok_or("The image has no name")?;
    let name = percent_encoding::percent_decode_str(name).decode_utf8_lossy(); let InvokeBody::Raw(b) = req.body() else { return Err("The image was empty".into()) }; st.lib()?.save_image(&name, b)
}
/// Save an exported file wherever the person chooses. Bytes arrive raw.
#[command(async)] fn export(app: AppHandle, req: Request<'_>) -> Res<Option<String>> {
    let head = |k: &str| req.headers().get(k).and_then(|v| v.to_str().ok()).map(|v| percent_encoding::percent_decode_str(v).decode_utf8_lossy().into_owned()).ok_or("The export has no name");
    let (name, ext) = (head("name")?, head("ext")?); let InvokeBody::Raw(b) = req.body() else { return Err("There was nothing to export".into()) };
    if !["pdf", "fdx", "html"].contains(&ext.as_str()) { return Err("Rāyu can’t export that kind of file".into()); }
    let Some(p) = app.dialog().file().set_file_name(format!("{name}.{ext}")).add_filter(ext.to_uppercase(), &[ext.as_str()]).blocking_save_file() else { return Ok(None) };
    let p = p.into_path().map_err(|e| e.to_string())?; fs::write(&p, b).map_err(|e| e.to_string())?; let _ = app.opener().reveal_item_in_dir(&p); Ok(p.file_name().map(|n| n.to_string_lossy().into()))
}
/// The system print sheet, which also saves PDFs.
#[command] fn print(app: AppHandle) -> Res<()> { app.get_webview_window("main").ok_or("No window")?.print().map_err(|e| e.to_string()) }
#[command] fn flushed(app: AppHandle) { leave(&app); }

#[command] fn strike(st: S, board: &str, part: &str, pan: f32, gain: f32) { if let Some(p) = Part::parse(part) { st.sound.send(Cmd::Strike(BOARDS.iter().position(|b| *b == board).unwrap_or(BOARDS.len()), p, pan, gain)); } }
#[command] fn bell(st: S) { st.sound.send(Cmd::Bell); }
#[command] fn key_volume(st: S, value: f32) { st.sound.send(Cmd::KeyVolume(value)); }
#[command(async)] fn key_pack(st: S, name: String) -> Res<()> { st.sound.send(Cmd::Pack(Some(Arc::new(st.media.pack(&name)?)))); Ok(()) }
/// Set one background noise. `own` means it's a file the person added.
#[command(async)] fn noise(st: S, name: String, own: bool, volume: f32) -> Res<()> {
    let id = format!("{}{name}", if own { "file:" } else { "" }); let mut on = st.playing.lock().unwrap();
    if volume <= 0.0 { on.remove(&id); st.sound.send(Cmd::Layer(id, None, 0.0)); return Ok(()); }
    let src = if on.contains(&id) { None } else { Some(if own { Noise::File(Arc::new(st.media.clip(&name)?)) } else { NOISES.iter().position(|n| *n == name).map(Noise::Made).or_else(|| MUSIC.iter().position(|n| *n == name).map(Noise::Music)).ok_or("Unknown sound")? }) };
    on.insert(id.clone()); st.sound.send(Cmd::Layer(id, src, volume)); Ok(())
}
#[command] fn chime(st: S, rest: bool) { st.sound.send(Cmd::Chime(rest)); }
/// Tell the page when the time is up. A hidden page's own clock can run late, so this one is kept here. Zero cancels it.
#[command] fn alarm(app: AppHandle, st: S, ms: u64) {
    let mine = st.alarm.fetch_add(1, Ordering::SeqCst) + 1; if ms == 0 { return; }
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(ms)); if app.state::<App>().alarm.load(Ordering::SeqCst) != mine { return; } let _ = app.emit("alarm", ()); if let Some(w) = app.get_webview_window("main") { if !w.is_focused().unwrap_or(true) { let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational)); } } });
}
#[command(async)] fn shelf(st: S) -> Shelf { st.media.shelf() }
#[command(async)] fn media_add(st: S, req: Request<'_>) -> Res<String> {
    let head = |k: &str| req.headers().get(k).and_then(|v| v.to_str().ok()).map(|v| percent_encoding::percent_decode_str(v).decode_utf8_lossy().into_owned()).unwrap_or_default();
    let InvokeBody::Raw(b) = req.body() else { return Err("The file was empty".into()) }; if b.len() > 120_000_000 { return Err("Choose a file under 120 MB".into()); } st.media.add(&head("kind"), &head("pack"), &head("name"), b)
}
#[command(async)] fn media_remove(st: S, kind: String, name: String) -> Res<()> { st.media.remove(&kind, &name) }
/// Every font installed on this computer.
#[command(async)] fn fonts() -> Vec<String> { let mut db = fontdb::Database::new(); db.load_system_fonts(); let mut v: Vec<String> = db.faces().filter_map(|f| f.families.first().map(|n| n.0.clone())).filter(|n| !n.starts_with('.')).collect(); v.sort_by_key(|n| n.to_lowercase()); v.dedup(); v }

fn leave(app: &AppHandle) { let _ = app.save_window_state(StateFlags::all()); app.exit(0); }
/// Ask the page to save the last keystrokes, then go. Never waits more than three seconds.
fn quit(app: &AppHandle) {
    if app.state::<App>().leaving.swap(true, Ordering::SeqCst) { return; }
    let _ = app.emit("flush", ()); let a = app.clone(); std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(3)); leave(&a); });
}

#[cfg(target_os = "macos")]
fn menu(app: &AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    let sub = |name: &str, items: &[(&str, &str, &str)]| -> tauri::Result<Submenu<tauri::Wry>> { let s = Submenu::new(app, name, true)?; for (id, label, key) in items { if id.is_empty() { s.append(&P::separator(app)?)?; } else { s.append(&MenuItem::with_id(app, *id, *label, true, (!key.is_empty()).then_some(*key))?)?; } } Ok(s) };
    let line = ("", "", "");
    let main = Submenu::with_items(app, "Rāyu", true, &[&P::about(app, None, None)?, &MenuItem::with_id(app, "update", "Check for Updates…", true, None::<&str>)?, &P::separator(app)?, &MenuItem::with_id(app, "look", "Settings…", true, Some("Cmd+,"))?, &P::separator(app)?, &P::hide(app, None)?, &P::hide_others(app, None)?, &P::show_all(app, None)?, &P::separator(app)?, &MenuItem::with_id(app, "quit", "Quit Rāyu", true, Some("Cmd+Q"))?])?;
    let file = sub("File", &[("new", "New Note", "Cmd+N"), ("script", "New Screenplay", "Cmd+Alt+N"), ("folder", "New Folder", "Cmd+Shift+N"), ("palette", "Find or Run Anything…", "Cmd+K"), line, ("library", "Change Library Folder…", ""), ("reveal", "Show in Finder", ""), line, ("pdf", "Export as PDF…", "Cmd+Shift+E"), ("fdx", "Export for Final Draft…", ""), ("html", "Export as Web Page…", ""), ("rich", "Copy as Rich Text", "Cmd+Shift+C"), ("print", "Print…", "Cmd+P"), line, ("trash", "Move to Trash", "")])?;
    let edit = Submenu::with_items(app, "Edit", true, &[&MenuItem::with_id(app, "undo", "Undo", true, Some("Cmd+Z"))?, &MenuItem::with_id(app, "redo", "Redo", true, Some("Cmd+Shift+Z"))?, &P::separator(app)?, &P::cut(app, None)?, &P::copy(app, None)?, &P::paste(app, None)?, &P::select_all(app, None)?, &P::separator(app)?, &MenuItem::with_id(app, "find", "Find in Page", true, Some("Cmd+F"))?])?;
    let format = sub("Format", &[("bold", "Bold", "Cmd+B"), ("italic", "Italic", "Cmd+I"), ("strike", "Strikethrough", "Cmd+Shift+X"), ("code", "Code", "Cmd+Shift+K"), ("link", "Link", "Cmd+Shift+L"), line, ("h1", "Heading 1", "Cmd+1"), ("h2", "Heading 2", "Cmd+2"), ("h3", "Heading 3", "Cmd+3"), ("h0", "Body Text", "Cmd+0"), line, ("task", "Task", "Cmd+Shift+T")])?;
    let view = sub("View", &[("sidebar", "Library", "Cmd+\\"), ("cards", "Scene Cards", "Cmd+Shift+P"), ("read", "Read", "Cmd+E"), line, ("look", "Appearance", "Cmd+Shift+A"), ("sounds", "Sound", "Cmd+Shift+S"), ("room", "Timer and Pet", "Cmd+Shift+D"), ("outline", "Outline", "Cmd+Shift+O"), line, ("timer", "Start or Pause Timer", "Cmd+Shift+U"), ("lofi", "Play or Stop Lo-fi", "Cmd+Shift+J"), line, ("focus", "Focus", "Cmd+D"), ("typewriter", "Typewriter Mode", "Cmd+Shift+Y"), ("mute", "Mute", "Cmd+Shift+M"), line, ("bigger", "Bigger Text", "Cmd+="), ("smaller", "Smaller Text", "Cmd+-")])?;
    view.append(&P::separator(app)?)?; view.append(&P::fullscreen(app, None)?)?;
    let window = Submenu::with_items(app, "Window", true, &[&P::minimize(app, None)?, &P::maximize(app, None)?, &P::separator(app)?, &P::close_window(app, None)?])?;
    app.set_menu(Menu::with_items(app, &[&main, &file, &edit, &format, &view, &window])?)?;
    app.on_menu_event(|app, e| if e.id().as_ref() == "quit" { quit(app) } else { let _ = app.emit("command", e.id().as_ref()); });
    Ok(())
}

fn serve(app: &AppHandle, req: tauri::http::Request<Vec<u8>>, res: tauri::UriSchemeResponder, get: fn(&App, &str) -> Res<(Vec<u8>, &'static str)>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let path = percent_encoding::percent_decode_str(req.uri().path().trim_start_matches('/')).decode_utf8_lossy().into_owned(); let b = tauri::http::Response::builder();
        res.respond(match get(&app.state::<App>(), &path) { Ok((d, t)) => b.header("content-type", t).body(d), Err(_) => b.status(404).body(vec![]) }.unwrap());
    });
}

fn main() {
    let context = tauri::generate_context!();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }))
        .plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(StateFlags::all() & !StateFlags::VISIBLE).build())
        
        // Pictures, and only pictures: lib:// from the library, media:// from the ones people added.
        .register_asynchronous_uri_scheme_protocol("lib", |ctx, req, res| serve(ctx.app_handle(), req, res, |a, p| a.lib()?.image(p)))
        .register_asynchronous_uri_scheme_protocol("media", |ctx, req, res| serve(ctx.app_handle(), req, res, |a, p| a.media.picture(p)))
        .invoke_handler(tauri::generate_handler![info, suggested, start_default, choose, list, previews, read, write, create, mkdir, rename, relocate, search, backlinks, trash_item, reveal, open_external, save_image, export, print, flushed, strike, bell, key_volume, key_pack, noise, chime, alarm, shelf, media_add, media_remove, fonts])
        .setup(|app| {
            let h = app.handle();
            move_in(h);
            app.manage(App { lib: Default::default(), watcher: Default::default(), sound: sound::Sound::start(), media: Media { root: app.path().app_data_dir()?.join("media") }, playing: Default::default(), leaving: AtomicBool::new(false), alarm: AtomicU64::new(0) });
            if let Some(root) = config_file(h).ok().and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice::<Config>(&b).ok()).and_then(|c| c.library) { if root.is_dir() { let _ = open_library(h, &root); } }
            #[cfg(target_os = "macos")] menu(h)?;
            let os = if cfg!(target_os = "macos") { "darwin" } else if cfg!(windows) { "windows" } else { "linux" };
            let w = WebviewWindowBuilder::new(app, "main", WebviewUrl::default()).title("Rāyu").inner_size(1360.0, 880.0).min_inner_size(620.0, 480.0)
                .background_color(tauri::window::Color(128, 128, 128, 255)).initialization_script(format!("window.RAYU_OS='{os}';window.RAYU_VERSION='{}'", app.package_info().version))
                .disable_drag_drop_handler() // the page handles dropped images and dragged cards itself
                .on_navigation(|u| matches!(u.scheme(), "tauri" | "about") || u.host_str() == Some("tauri.localhost"));
            #[cfg(target_os = "macos")] let w = w.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(18.0, 24.0));
            w.build()?; Ok(())
        })
        .on_window_event(|w, e| if let WindowEvent::CloseRequested { api, .. } = e { api.prevent_close(); quit(w.app_handle()); })
        .build(context).expect("Rāyu couldn't start");
    app.run(|_, _| {});
}

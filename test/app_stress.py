"""Treats the real app badly, on Linux. Needs the same as app_e2e.py.
   xvfb-run -a dbus-run-session python3 test/app_stress.py [minutes to soak]"""
import json, os, pathlib, random, shutil, signal, subprocess, sys, tempfile, time
from selenium import webdriver
from selenium.webdriver import ActionChains, Keys
from selenium.webdriver.common.by import By
from selenium.webdriver.common.options import ArgOptions
root = pathlib.Path(__file__).resolve().parent.parent; app = str(root / 'target/release/rayu'); tmp = pathlib.Path(tempfile.mkdtemp()); lib = tmp / 'lib'; lib.mkdir(); soak = float(sys.argv[1]) if len(sys.argv) > 1 else 2
os.environ.update(XDG_CONFIG_HOME=str(tmp / 'cfg'), XDG_DATA_HOME=str(tmp / 'data')); (tmp / 'cfg/app.rayu.writer').mkdir(parents=True); (tmp / 'cfg/app.rayu.writer/rayu.json').write_text(json.dumps({'library': str(lib)}))
C, S = Keys.CONTROL, Keys.SHIFT; drv = None
def launch():
    global drv; drv = subprocess.Popen(['tauri-driver'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True); time.sleep(1)
    o = ArgOptions(); o.set_capability('tauri:options', {'application': app}); o.set_capability('browserName', 'wry'); t = time.time(); d = webdriver.Remote('http://127.0.0.1:4444', options=o); d.execute_script("window.E=[];addEventListener('error',e=>E.push(e.message));addEventListener('unhandledrejection',e=>E.push(String(e.reason?.message||e.reason)))"); until(lambda: d.execute_script("return document.documentElement.dataset.ready") == '1', 30); d.took = time.time() - t; return d
def until(f, t=10):
    end = time.time() + t; last = None
    while time.time() < end:
        try:
            if f(): return
        except Exception as e: last = e
        time.sleep(.05)
    raise AssertionError(f'timed out {last}')
def stop():
    for n in ('rayu', 'WebKitWebDriver'): subprocess.run(['pkill', '-9', '-x', n])
    if drv: 
        try: os.killpg(drv.pid, signal.SIGKILL)
        except ProcessLookupError: pass
    time.sleep(1)
q = lambda s: d.find_element(By.CSS_SELECTOR, s); ok = lambda s: print('ok  ', s, flush=True)
def keys(*k): ActionChains(d).send_keys(*k).perform()
def chord(*k):
    a = ActionChains(d)
    for x in k[:-1]: a.key_down(x)
    a.send_keys(k[-1])
    for x in reversed(k[:-1]): a.key_up(x)
    a.perform()
def call(c, a={}): return d.execute_async_script("const [c,a,done]=arguments;window.__TAURI__.core.invoke(c,a).then(v=>done(v),e=>done('error: '+e))", c, a)
def pid(): return int(subprocess.run(['pgrep', '-x', 'rayu'], capture_output=True, text=True).stdout.split()[0])
def memory():
    t = 0
    for p in subprocess.run(['pgrep', '-f', 'rayu$|WebKitWebProcess'], capture_output=True, text=True).stdout.split():
        try: t += sum(int(l.split()[1]) for l in open(f'/proc/{p}/smaps_rollup') if l.startswith('Pss:'))
        except Exception: pass
    return t / 1024
try:
    # 1. Pull the plug mid-sentence, over and over.
    (lib / 'Novel.md').write_text('# Novel\n\n'); r = random.Random(3); sure = ''
    for n in range(8):
        d = launch(); until(lambda: q('#title').get_attribute('value') == 'Novel'); q('.cm-content').click(); chord(C, Keys.END); w = f'line{n} kept. '; keys(w); until(lambda: w.strip() in (lib / 'Novel.md').read_text()); sure += w; keys(f'maybe{n} '); time.sleep(r.random() * .5); os.kill(pid(), signal.SIGKILL); stop(); t = (lib / 'Novel.md').read_text(); assert all(f'line{i} kept.' in t for i in range(n + 1)) and t.startswith('# Novel'), t
    json.loads((tmp / 'cfg/app.rayu.writer/rayu.json').read_text()); ok('killed 8 times mid-sentence: everything already saved is still there')
    # 2. The folder misbehaves.
    d = launch(); q('.cm-content').click(); chord(C, Keys.END)
    if os.geteuid() != 0: lib.chmod(0o500)
    else: subprocess.run(['chattr', '+i', str(lib)], capture_output=True)
    keys('while locked. '); time.sleep(1.2); locked = 'while locked' not in (lib / 'Novel.md').read_text()
    if locked: assert q('#toast').text or 'not saved' in q('#foot').text.lower(), 'said nothing about a failed save'
    if os.geteuid() != 0: lib.chmod(0o700)
    else: subprocess.run(['chattr', '-i', str(lib)], capture_output=True)
    keys('and after. '); until(lambda: 'while locked. and after.' in (lib / 'Novel.md').read_text()); ok(f'a locked folder is {"reported, and" if locked else "(could not lock here), and"} nothing typed is lost')
    away = tmp / 'away'; lib.rename(away); keys('gone. '); time.sleep(1.5); alive = q('.cm-content').text; assert 'gone.' in alive; away.is_dir() and not lib.exists() and away.rename(lib); lib.exists() and away.exists() and [shutil.move(str(f), lib / f.name) for f in away.iterdir() if not (lib / f.name).exists()]; time.sleep(1); keys('back. '); until(lambda: 'back.' in ''.join(f.read_text() for f in lib.glob('*.md'))); assert 'gone.' in ''.join(f.read_text() for f in lib.glob('*.md')); ok('the folder vanished and came back: the words did too'); d.quit(); stop()
    # 3. A lot of writing.
    shutil.rmtree(lib); lib.mkdir()
    for i in range(3000): p = lib / f'Part {i % 60}'; p.mkdir(exist_ok=True); (p / f'Note {i}.md').write_text(f'# Note {i}\n\n' + 'The river was quiet, and nobody had asked it to be. ' * 40)
    big = '# Big\n\n' + '\n\n'.join('He had carried it as far as the river and no further, and he said so. ' * 8 for _ in range(4000)); (lib / 'Big.md').write_text(big); os.utime(lib / 'Big.md', (time.time() + 5,) * 2); (lib / 'bad.md').write_bytes(b'\xff\xfe\x00bad'); (lib / 'empty.md').write_text('')
    (lib / 'loop').symlink_to(lib); d = launch(); until(lambda: d.execute_script("return document.querySelectorAll('.entry').length") > 0, 20); print(f'     3,000 notes: ready in {d.took:.1f}s'); assert d.took < 20
    def pace(words):
        q('.cm-content').click(); time.sleep(2); d.execute_script("window.L=[];window.G=1;let a=performance.now();(function f(){const n=performance.now();L.push(n-a);a=n;G&&requestAnimationFrame(f)})()"); t = time.time(); keys(words); return (time.time() - t) / len(words) * 1000, d.execute_script("G=0;return Math.max(...L)")
    until(lambda: q('#title').get_attribute('value') == 'Big', 15); far = pace('typing in a very long note stays quick '); until(lambda: 'stays quick' in (lib / 'Big.md').read_text(), 15); chord(C, 'k'); time.sleep(.3); keys('Note 77'); time.sleep(.8); keys(Keys.ENTER); until(lambda: q('#title').get_attribute('value').startswith('Note 77')); near = pace('typing in a short note, to compare them '); print(f'     a {len(big) / 1e6:.1f} MB note: {far[0]:.0f} ms a letter, longest pause {far[1]:.0f} ms. A short one: {near[0]:.0f} and {near[1]:.0f}'); assert far[0] < near[0] * 2 + 25; ok('thousands of notes, and a very long one')
    n0 = len(d.find_elements(By.CSS_SELECTOR, '.entry')); assert n0 < 200, n0
    for _ in range(4): d.execute_script("const l=document.querySelector('#list');l.scrollTop=l.scrollHeight"); time.sleep(.3)
    assert len(d.find_elements(By.CSS_SELECTOR, '.entry')) > n0 + 100; ok('the list fills in as you scroll')
    chord(C, 'k'); time.sleep(.3); keys('nobody had asked'); until(lambda: 'In your writing' in q('#hits').text, 15); keys(Keys.ESCAPE); ok('searching all of it')
    # 4. Every control, as fast as they'll go, with other programs editing the same files.
    r = random.Random(9); before = None; spent = {}; end = time.time() + soak * 60; n = 0; q('.cm-content').click(); call('chime', {'rest': True}); small = lib / 'Part 1/Note 1.md'
    while time.time() < end:
        a = r.random(); n += 1; t0 = time.time()
        if a < .3: call('noise', {'name': r.choice(['dusk', 'sunday', 'tape', 'rain', 'fire', 'waves', 'nope']), 'own': False, 'volume': r.choice([0, 0, .3, .9])})
        elif a < .45: call('strike', {'board': r.choice(['typewriter', 'thock', 'soft', 'zzz']), 'part': r.choice(['key', 'space', 'enter', 'odd']), 'pan': r.uniform(-9, 9), 'gain': r.uniform(-2, 9)})
        elif a < .55: call('alarm', {'ms': r.choice([0, 20, 500])})
        elif a < .7: small.write_text(f'# Note 1\n\nchanged {n}')
        elif a < .8: chord(C, S, r.choice('dusoaj'))
        elif a < .9: keys(r.choice(['word ', 'రాయు ', Keys.ENTER, Keys.BACKSPACE, Keys.ESCAPE]))
        else: chord(C, r.choice('dekn1')); keys(Keys.ESCAPE)
        k = ['noise', 'strike', 'alarm', 'outside edit', 'panels', 'typing', 'commands'][sum(a >= x for x in (.3, .45, .55, .7, .8, .9))]; spent.setdefault(k, []).append(time.time() - t0)
        if before is None and time.time() > end - soak * 45: before = memory()
    time.sleep(2); after = memory(); bad = [e for e in d.execute_script('return E') if 'ResizeObserver' not in e]; print('     slowest of each:', {k: f'{sorted(v)[len(v) // 2] * 1000:.0f}/{max(v) * 1000:.0f} ms' for k, v in spent.items()}); print(f'     {n} actions, memory {before or 0:.0f} MB, then {after:.0f} MB; page errors: {bad}'); assert not bad and pid() and (not before or after < before * 1.6 + 60); ok('hammered for %g minutes' % soak)
    d.quit(); print('all good')
except Exception:
    import traceback; traceback.print_exc(); print('page errors', d.execute_script('return E')) if 'd' in globals() else None; sys.exit(1)
finally: subprocess.run(['chattr', '-i', str(lib)], capture_output=True); stop(); shutil.rmtree(tmp, ignore_errors=True)

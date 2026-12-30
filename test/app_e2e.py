"""Drives the real app on Linux, where WebDriver can reach it.
   Needs: webkit2gtk-driver, tauri-driver, selenium. Run: xvfb-run -a dbus-run-session python3 test/app_e2e.py"""
import array, base64, io, json, math, os, pathlib, shutil, subprocess, tempfile, time, wave
from selenium import webdriver
from selenium.webdriver import ActionChains, Keys
from selenium.webdriver.common.by import By
from selenium.webdriver.common.options import ArgOptions
root = pathlib.Path(__file__).resolve().parent.parent; app = str(root / 'target/release/rayu'); tmp = pathlib.Path(tempfile.mkdtemp()); lib = tmp / 'lib'; lib.mkdir(); shots = os.environ.get('SHOTS')
os.environ.update(XDG_CONFIG_HOME=str(tmp / 'cfg'), XDG_DATA_HOME=str(tmp / 'data')); cfg = tmp / 'cfg/app.rayu.writer/rayu.json'
drv = subprocess.Popen(['tauri-driver'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); C, S = Keys.CONTROL, Keys.SHIFT
def launch():
    o = ArgOptions(); o.set_capability('tauri:options', {'application': app}); o.set_capability('browserName', 'wry'); d = webdriver.Remote('http://127.0.0.1:4444', options=o)
    d.execute_script("window.E=[];addEventListener('error',e=>E.push(e.message));addEventListener('unhandledrejection',e=>E.push(String(e.reason)))"); until(lambda: d.execute_script("return document.documentElement.dataset.ready") == '1'); return d
def until(f, t=8):
    end = time.time() + t; last = None
    while time.time() < end:
        try:
            if f(): return
        except Exception as e: last = e
        time.sleep(.05)
    raise AssertionError(f'timed out {last}')
q = lambda s: d.find_element(By.CSS_SELECTOR, s)
def ok(s): print('ok  ', s, flush=True)
def keys(*k): ActionChains(d).send_keys(*k).perform()
def chord(*k):
    a = ActionChains(d)
    for x in k[:-1]: a.key_down(x)
    a.send_keys(k[-1])
    for x in reversed(k[:-1]): a.key_up(x)
    a.perform()
def disk(n): return (lib / n).read_text()
def snap(n): shots and d.save_screenshot(f'{shots}/{n}.png')
def run(s): chord(C, 'k'); until(lambda: q('#palette input')); keys(s); time.sleep(.4); keys(Keys.ENTER); time.sleep(.6)
def tone(hz, secs, lead=0.0):
    b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050); w.writeframes(array.array('h', [0] * int(lead * 22050) + [int(9000 * math.sin(i * hz * 6.2832 / 22050)) for i in range(int(secs * 22050))]).tobytes()); w.close(); return base64.b64encode(b.getvalue()).decode()
def add(kind, name, b64, pack=''): return d.execute_async_script("const [k,n,b,p,done]=arguments;window.__TAURI__.core.invoke('media_add',Uint8Array.from(atob(b),c=>c.charCodeAt(0)),{headers:{kind:k,name:encodeURIComponent(n),pack:encodeURIComponent(p)}}).then(done,e=>done('error: '+e))", kind, name, b64, pack)
def call(cmd, args={}): return d.execute_async_script("const [c,a,done]=arguments;window.__TAURI__.core.invoke(c,a).then(done,e=>done('error: '+e))", cmd, args)
def record(secs, during=lambda: None):
    f = tmp / 'a.raw'; f.unlink(missing_ok=True); p = subprocess.Popen(['parec', '-d', '@DEFAULT_MONITOR@', '--format=s16le', '--rate=44100', '--channels=2', '--latency-msec=20', str(f)]); until(lambda: f.exists() and f.stat().st_size); time.sleep(.25); during(); time.sleep(secs); p.terminate(); p.wait(); b = f.read_bytes(); a = array.array('h', b[:len(b) // 4 * 4])[::2]; return a[8000:]
def level(a, hz): # how much of one pitch is in the recording
    n = min(len(a), 44100); s = sum(a[i] * math.sin(i * hz * 6.28318 / 44100) for i in range(n)); c = sum(a[i] * math.cos(i * hz * 6.28318 / 44100) for i in range(n)); return math.hypot(s, c) / n
try:
    d = launch(); time.sleep(.5); assert q('#first'); snap('first'); ok('first run asks where writing should live'); d.quit()
    old = tmp / 'cfg/app.platen.writer/platen.json'; old.parent.mkdir(parents=True); old.write_text(json.dumps({'library': str(lib)})); shutil.copy(root / 'assets/Welcome.md', lib)
    d = launch(); until(lambda: q('#title').get_attribute('value') == 'Welcome'); snap('app'); until(lambda: 'plain markdown file' in q('.entry .g').get_attribute('textContent')); ok('carries over a Platen library, and lists its sheets')
    chord(C, 'n'); until(lambda: (lib / 'Untitled.md').exists()); time.sleep(.3); keys('Draft', Keys.ENTER); until(lambda: (lib / 'Draft.md').exists()); q('.cm-content').click(); keys('# Hello', Keys.ENTER, 'Some words.', Keys.ENTER, '- [ ] first', Keys.ENTER, 'second'); until(lambda: 'second' in disk('Draft.md')); assert disk('Draft.md') == '# Hello\nSome words.\n- [ ] first\n- [ ] second', disk('Draft.md'); ok('typing saves to a plain file')
    until(lambda: q('#saved').text in ('Saved', '')); time.sleep(.6)
    with open(lib / 'Draft.md', 'a') as f: f.write('\nFrom outside')
    until(lambda: 'From outside' in q('.cm-content').text); ok('outside edits appear')
    q('[aria-label="New note or screenplay"]').click(); time.sleep(.2); d.find_elements(By.CSS_SELECTOR, '.menu button')[1].click(); until(lambda: list(lib.glob('*.fountain'))); time.sleep(.4); keys('Pilot', Keys.ENTER); until(lambda: (lib / 'Pilot.fountain').exists()); time.sleep(.3)
    keys('int. kitchen - day', Keys.ENTER); keys('Kettle on.', Keys.ENTER, Keys.TAB, 'ravi', Keys.ENTER, Keys.TAB, 'low', Keys.TAB, 'No.', Keys.ENTER, Keys.TAB, 'asha', Keys.ENTER, 'Yes.', Keys.ENTER); want = 'INT. KITCHEN - DAY\n\nKettle on.\n\nRAVI\n(low)\nNo.\n\nASHA\nYes.\n\n'; until(lambda: 'Yes.' in disk('Pilot.fountain')); time.sleep(.6); assert disk('Pilot.fountain') == want, repr(disk('Pilot.fountain')); ok('a screenplay formats itself as you type')
    for t in ('Screenwriter', 'Typewriter', 'Chronicle', 'Coder'): run(f'Theme: {t}'); snap('t-' + t)
    assert d.execute_script("return document.documentElement.dataset.theme") == 'coder'; ok('themes switch')
    fonts = call('fonts'); assert isinstance(fonts, list) and fonts, fonts; ok(f'lists this computer’s fonts ({len(fonts)})')
    assert add('loops', 'Hum.wav', tone(440, 3)) == 'Hum.wav'; assert add('keys', 'tick.wav', tone(1500, .2, lead=.3), 'Mine') == 'Mine'; assert 'error' in add('loops', 'fake.mp3', base64.b64encode(b'not a sound at all' * 50).decode()); assert add('loops', '../../x.wav', tone(99, 1)) == 'x.wav' and (tmp / 'data/app.rayu.writer/media/loops/x.wav').exists(); call('media_remove', {'kind': 'loops', 'name': 'x.wav'}); assert 'error' in str(call('media_remove', {'kind': 'loops', 'name': '../keys'})); assert call('shelf') == {'keys': ['Mine'], 'loops': ['Hum.wav'], 'pictures': []}; ok('your own sounds are kept, and broken files are refused')
    if shutil.which('parec') and subprocess.run(['pactl', 'info'], capture_output=True).returncode == 0:
        time.sleep(2); assert max(map(abs, record(1.5))) < 40; call('noise', {'name': 'Hum.wav', 'own': True, 'volume': .8}); time.sleep(2); a = record(5); one = level(a, 440); assert one > 800, one; w = [max(map(abs, a[i:i + 2205])) for i in range(0, len(a) - 2205, 2205)]; assert min(w) > max(w) * .55, (min(w), max(w)); ok('your own background loops with no gap')
        call('noise', {'name': 'rain', 'own': False, 'volume': .8}); time.sleep(1.5); a = record(1.5); both = level(a, 440); assert both > one * .6 and max(map(abs, a)) > 2500; ok('noises mix together'); call('noise', {'name': 'Hum.wav', 'own': True, 'volume': 0}); call('noise', {'name': 'rain', 'own': False, 'volume': 0}); time.sleep(3)
        call('key_pack', {'name': 'Mine'}); a = record(.6, lambda: call('strike', {'board': 'Mine', 'part': 'key', 'pan': 0, 'gain': 1})); at = next(i for i, v in enumerate(a) if abs(v) > 1500); assert max(map(abs, a)) > 4000; ok('your own key sounds play'); q('.cm-content').click(); a = record(1, lambda: keys('tap')); assert max(map(abs, a)) > 3000; ok('typing makes a sound')
    chord(C, S, 'd'); until(lambda: q('#t-time')); time.sleep(.6); d.find_elements(By.CSS_SELECTOR, '.petc')[1].click(); until(lambda: q('#pet canvas').is_displayed()); snap('desk'); d.execute_script("window.N0=Date.now"); q('.time .main').click(); until(lambda: 'Focus' in q('#clock').text); q('.cm-content').click(); before = d.execute_script("return document.querySelector('.cm-content').getBoundingClientRect().right<=document.querySelector('#desk').getBoundingClientRect().right+1"); keys(' three more words'); time.sleep(.6); assert before and d.execute_script("return document.querySelector('.cm-content').getBoundingClientRect().right<=document.querySelector('#desk').getBoundingClientRect().right+1"); d.execute_script("Date.now=()=>N0()+25*6e4"); until(lambda: 'break' in q('#toast').text.lower()); assert 'You wrote' in q('#toast').text and 'Break' in q('#clock').text, q('#toast').text; time.sleep(2.8); snap('break'); d.execute_script("Date.now=N0"); ok('the timer counts your words and moves on to a break')
    d.execute_script("window.R=0;window.__TAURI__.event.listen('alarm',()=>R++)"); call('alarm', {'ms': 300}); call('alarm', {'ms': 500}); time.sleep(1.2); assert d.execute_script('return R') == 1; call('alarm', {'ms': 300}); call('alarm', {'ms': 0}); time.sleep(.7); assert d.execute_script('return R') == 1; ok('the alarm rings once, and can be called off')
    if shutil.which('parec') and subprocess.run(['pactl', 'info'], capture_output=True).returncode == 0:
        time.sleep(4); assert max(map(abs, record(1))) < 60; a = record(1.5, lambda: call('chime', {'rest': True})); assert max(map(abs, a)) > 1500; time.sleep(4); chord(C, S, 'j'); time.sleep(4); a = record(6); w = [max(map(abs, a[i:i + 8820])) for i in range(0, len(a) - 8820, 8820)]; assert min(w) > 120 and 1200 < max(w) < 30000, (min(w), max(w)); chord(C, S, 'j'); time.sleep(4); assert max(map(abs, record(1))) < 60; ok('the chime sounds, and lo-fi plays and stops')
    d.execute_script("window.F=fetch;window.fetch=async()=>({ok:true,json:async()=>({tag_name:'v0.0.1',assets:[]})})"); run('Check for updates'); until(lambda: 'newest version' in q('#toast').text); assert not q('#update').is_displayed(); d.execute_script("window.fetch=async()=>{throw new TypeError('offline')}"); time.sleep(.3); run('Check for updates'); until(lambda: 'online' in q('#toast').text); d.execute_script("window.fetch=F")
    offer = {'v': '99.0.0', 'url': 'https://github.com/kinshuk8/rayu/releases/download/v99.0.0/Rayu-Mac.dmg'}
    def pretend(o): time.sleep(.4); d.execute_script("addEventListener('pagehide',()=>{const p=JSON.parse(localStorage['rayu.prefs']);p.offer=arguments[0];p.asked=Date.now();localStorage['rayu.prefs']=JSON.stringify(p)});location.reload()".replace('arguments[0]', json.dumps(o))); time.sleep(1); until(lambda: d.execute_script("return document.documentElement.dataset.ready") == '1'); time.sleep(.5); d.execute_script("window.E=[]")
    pretend(offer); until(lambda: q('#update').is_displayed()); assert '99.0.0 is out' in q('#update').text; snap('update'); q('#update .x').click(); time.sleep(.3); assert not q('#update').is_displayed(); pretend(offer); assert not q('#update').is_displayed(); pretend({'v': '98.0.0', 'url': 'https://evil.example/x.dmg'}); assert not q('#update').is_displayed(); ok('a newer version is offered, can be put off, and must come from Rāyu’s own page')
    r = call('read', {'path': '../../etc/x.md'}); assert 'outside' in r; ok('the page can’t read outside the library')
    print('     page errors:', d.execute_script('return E')); assert d.execute_script('return E') == []
    q('.cm-content').click(); chord(C, Keys.END); keys('Last words'); d.execute_script("window.__TAURI__.event.emit('flush')"); until(lambda: 'Last words' in disk('Pilot.fountain') or 'Last words' in disk('Draft.md')); until(lambda: subprocess.run(['pgrep', '-x', 'rayu'], capture_output=True).returncode == 1); ok('quitting mid-sentence saves first, then closes'); print('all good')
finally: drv.terminate(); subprocess.run(['pkill', '-x', 'rayu']); shutil.rmtree(tmp, ignore_errors=True)

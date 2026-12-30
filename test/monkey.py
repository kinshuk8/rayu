"""Uses the browser preview at random and checks nothing is ever lost. Needs: playwright, npm run demo.
   python3 test/monkey.py [seeds] [steps]"""
import json, pathlib, random, subprocess, sys, time
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 6; steps = int(sys.argv[2]) if len(sys.argv) > 2 else 300; PORT = 8131
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(root / 'demo')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = f'http://localhost:{PORT}/'; fails = []
THEMES = ['plain', 'night', 'novel', 'screen', 'coder', 'chronicle', 'typewriter', 'late']; WORDS = ['river ', 'రాయు ', 'the ', '# ', '**bold** ', '- [ ] ', '[[Characters]] ', '\n', '\n\n', '===\n', 'INT. ROOM - DAY\n', '`x` ', '> ', '🐈 ', '| a | b |\n', '---\n', '1. ', '日本 ', '![x](y.png) ', '```\n']
CMDS = 'n Shift+n Shift+a Shift+s Shift+d Shift+o Backslash Shift+y d Shift+m Shift+p e b i Shift+x Shift+k 1 2 3 0 Shift+t = - z Shift+z k Shift+u Shift+j Alt+n f'.split()
CHECK = """()=>{const v=document.querySelector('.cm-content'),d=document.querySelector('#desk').getBoundingClientRect(),o=[];
 if(v&&!document.querySelector('#editor').hidden){const r=v.getBoundingClientRect();if(!document.documentElement.classList.contains('carry')&&r.right>d.right+2)o.push('page runs past the desk by '+(r.right-d.right)+' '+JSON.stringify([d.width,r.left-d.left,r.width,document.documentElement.style.getPropertyValue('--w'),document.documentElement.className,document.documentElement.dataset.theme,document.querySelector('.cm-gutters')?.offsetWidth,document.querySelector('.cm-scroller').scrollLeft]))}
 if(scrollX||scrollY||document.documentElement.scrollLeft||document.querySelector('#app').scrollLeft)o.push('window scrolled'); if(document.querySelectorAll('#pet canvas').length!==1)o.push('pets: '+document.querySelectorAll('#pet canvas').length); if(document.querySelectorAll('dialog').length>1)o.push('two dialogs'); if(/NaN|undefined|null|Infinity/.test(document.querySelector('#foot').textContent+(document.querySelector('.time')?.textContent||'')))o.push('odd text: '+document.querySelector('#foot').textContent); return o}"""
def note(s, m): fails.append(m); print(f'FAIL seed {s}: {m}', flush=True)
def boot(b, prefs, w=1360, h=860):
    c = b.new_context(viewport={'width': w, 'height': h}); c.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('rayu.prefs',%s)}" % json.dumps(prefs if isinstance(prefs, str) else json.dumps(prefs))); g = c.new_page(); g.E = []; g.on('pageerror', lambda e: 'setPointerCapture' in str(e) or g.E.append((e.stack or str(e))[:500])); g.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and g.E.append('console: ' + m.text[:300])); g.on('dialog', lambda d: d.dismiss()); g.add_init_script("addEventListener('unhandledrejection',e=>console.error('unhandled '+(e.reason?.stack||e.reason)))"); g.goto(URL); g.wait_for_selector('[data-ready]', timeout=8000); return g
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required', '--mute-audio'])
    # Settings that are old, damaged, or from some other version.
    BAD = ['', 'null', '[]', '5', '{', '"x"', {}, {'theme': 'gone'}, {'theme': None, 'timer': None, 'pet': None, 'music': None, 'made': None, 'noise': None, 'mods': None, 'mine': None, 'pos': None, 'targets': None, 'closed': None}, {'timer': {'focus': 0, 'short': -5, 'long': 'abc', 'every': 0, 'auto': 1}}, {'timer': {'focus': 1e9, 'every': None}, 'panel': 'room'}, {'pet': {'kind': 'dragon', 'coat': 'plaid', 'name': 7}, 'panel': 'room'}, {'pet': 'cat'}, {'music': {'station': 'gone', 'volume': 'loud', 'on': True}, 'panel': 'sounds'}, {'noise': {'gone': 50, 'rain': 'x', 'file:lost.mp3': 40}, 'panel': 'sounds'}, {'panel': 'nowhere', 'sort': 'odd', 'last': 'gone.md', 'group': 'gone', 'board': 'gone', 'volume': 900}, {'mods': {'plain': {'size': 0, 'lead': None, 'chars': -4, 'page': 'moon', 'font': None, 'paper': 'red', 'accent': 5, 'zoom': 0}}}, {'mine': {'m1': {'name': 'x'}, 'm2': None}, 'theme': 'm1', 'panel': 'look'}, {'pos': {'Welcome.md': 1e9}, 'targets': {'Welcome.md': -3}, 'made': {'day': 3, 'rounds': 'x'}}, {'scriptPage': 'gone', 'last': 'The Night Train/The Night Train.fountain'}]
    for i, bad in enumerate(BAD):
        g = None
        try:
            g = boot(b, bad); g.wait_for_timeout(250); g.click('.cm-content'); g.keyboard.type(' ok then'); g.keyboard.press('Control+Shift+D'); g.wait_for_timeout(150); g.keyboard.press('Control+Shift+U'); g.wait_for_timeout(350)
            t = g.inner_text('#clock'); n = int(t.split('\n')[-1].split(':')[0]) if ':' in t else -1; bad_time = not 0 <= n <= 180
            for m in (g.evaluate(CHECK) and (g.wait_for_timeout(900) or g.evaluate(CHECK))) + g.E + ([f'timer says {t!r}'] if bad_time else []) + ([] if 'ok then' in g.inner_text('.cm-content') else ['typing was lost']): note(f'settings {i} {json.dumps(bad)[:90]}', m)
        except Exception as e: note(f'settings {i} {json.dumps(bad)[:90]}', f'would not start: {str(e)[:160]} {g.E if g else ""}')
        g and g.context.close()
    for seed in range(1, seeds + 1):
        r = random.Random(seed); g = boot(b, {'theme': r.choice(THEMES), 'seen': 5, 'pet': {'kind': r.choice(['cat', 'dog', 'sparrow', 'none']), 'coat': 'ink', 'name': 'Miso'}}, r.choice([1360, 900, 700]), r.choice([860, 560])); log = []; marks = []; k = 0
        try:
            for i in range(steps):
                a = r.random()
                if a < .34: w = ''.join(r.choice(WORDS) for _ in range(r.randint(1, 5))); log.append('type'); g.keyboard.type(w)
                elif a < .62: c = r.choice(CMDS); log.append(c); g.keyboard.press('Control+' + c)
                elif a < .68: c = r.choice(['Escape', 'Escape', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'Backspace', 'Control+End', 'Shift+ArrowUp', 'Control+a']); log.append(c); g.keyboard.press(c)
                elif a < .86:
                    n = g.evaluate("()=>[...document.querySelectorAll('button,input[type=checkbox],[role=option],#pet canvas')].filter(e=>e.offsetParent&&!e.closest('[inert]')&&!/Print|Delete|Add|Choose|Export|PDF|Reveal/.test(e.textContent+e.ariaLabel)&&!e.closest('dialog:not([open])')).length"); j = r.randrange(max(n, 1)); t = g.evaluate("(j)=>{const e=[...document.querySelectorAll('button,input[type=checkbox],[role=option],#pet canvas')].filter(e=>e.offsetParent&&!e.closest('[inert]')&&!/Print|Delete|Add|Choose|Export|PDF|Reveal/.test(e.textContent+e.ariaLabel)&&!e.closest('dialog:not([open])'))[j];if(!e)return '';const s=(e.ariaLabel||e.textContent||'').slice(0,30);e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));dispatchEvent(new PointerEvent('pointerup'));e.click();return s}", j); log.append(f'click {t}')
                elif a < .9: w, h = r.choice([(1360, 860), (1000, 700), (640, 480), (1900, 1000)]); log.append(f'size {w}'); g.set_viewport_size({'width': w, 'height': h})
                elif a < .93: m = r.choice([6e4, 26 * 6e4, 9e6]); log.append(f'time +{int(m / 6e4)}m'); g.evaluate("(m)=>{const n=Date.now;Date.now=()=>n()+m}", m)
                elif a < .97: # leave a mark, and make sure it reaches the file
                    g.keyboard.press('Escape'); g.keyboard.press('Escape'); g.evaluate("()=>document.querySelector('dialog')?.close()"); g.wait_for_timeout(60)
                    if g.evaluate("()=>!document.querySelector('#editor').hidden"): k += 1; m = f'mark{seed}x{k}z'; g.evaluate("()=>document.querySelector('.cm-content').focus()"); g.keyboard.press('Control+End'); g.keyboard.type(m); log.append(m); g.wait_for_timeout(700); s = g.evaluate("()=>localStorage['rayu.demo']||''"); m.lower() in s.lower() or note(seed, f'{m} never reached the file. After: {log[-14:]}')
                else: log.append('reload'); g.wait_for_timeout(500); g.reload(); g.wait_for_selector('[data-ready]', timeout=8000)
                if i % 6 == 0: g.wait_for_timeout(280)
                for m in g.E: note(seed, f'step {i} after {log[-8:]}: {m}')
                g.E.clear()
                if i % 6 == 0:
                    for m in (g.evaluate(CHECK) and (g.wait_for_timeout(900) or g.evaluate(CHECK))): note(seed, f'step {i} after {log[-8:]}: {m}')
                if len(fails) > 25: break
        except Exception as e: note(seed, f'stuck at step {i} after {log[-10:]}: {str(e)[:300]}')
        print(f'seed {seed}: {k} marks checked, {len(log)} steps', flush=True); g.context.close()
        if len(fails) > 25: break
    b.close()
srv.terminate(); print('all good' if not fails else f'{len(fails)} problems'); sys.exit(bool(fails))

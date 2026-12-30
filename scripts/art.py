"""Draws the icon and both installers' pictures, so they stay in step.
   python3 scripts/art.py     needs: npm install, pip install playwright pillow"""
import base64, pathlib
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; mods = root / 'node_modules'; icons = root / 'app/icons'; out = root / 'installer'; out.mkdir(exist_ok=True)
face = lambda name, f: f"@font-face{{font-family:'{name}';src:url(data:font/woff2;base64,{base64.b64encode((mods / f).read_bytes()).decode()})}}"
FONTS = face('Tiro', '@fontsource/tiro-telugu/files/tiro-telugu-telugu-400-normal.woff2') + face('Lit', '@fontsource-variable/literata/files/literata-latin-ext-wght-normal.woff2').replace('}', ';unicode-range:U+0100-02FF;font-weight:200 900}') + face('Lit', '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2').replace('}', ';unicode-range:U+0000-00FF,U+2000-206F;font-weight:200 900}')
INK, PAPER, BLUE, DESK = '#1c1d1f', '#fff', '#2563c4', '#e2e5e8'

# The icon: the first syllable of రాయు, just written.
ICON = f'''<div style="position:absolute;left:100px;top:100px;width:824px;height:824px;border-radius:186px;background:linear-gradient(#fff,#eef0f2);box-shadow:inset 0 0 0 3px rgb(0 0 0/.1),0 14px 26px rgb(0 0 0/.2)"></div>
<div style="position:absolute;left:100px;width:824px;top:0;height:1024px;display:flex;align-items:center;justify-content:center;gap:34px"><span id="g" style="font:560px/1 Tiro;color:{INK}">రా</span></div><div id="c" style="position:absolute;width:30px;border-radius:7px;background:{BLUE}"></div>'''
CENTRE = '''()=>{const g=document.querySelector('#g'),c=document.createElement('canvas').getContext('2d');c.font='560px Tiro';const m=c.measureText('రా'),w=m.actualBoundingBoxRight+m.actualBoundingBoxLeft,h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent,gap=46,x=512-(w+gap+30)/2,y=512-h/2;g.parentElement.remove();const v=document.createElement('canvas');v.width=v.height=1024;v.style='position:absolute;left:0;top:0';document.body.append(v);const p=v.getContext('2d');p.font='560px Tiro';p.fillStyle='#1c1d1f';p.fillText('రా',x+m.actualBoundingBoxLeft,y+m.actualBoundingBoxAscent);const k=document.querySelector('#c');document.body.append(k);k.style.left=x+w+gap+'px';k.style.top=y-34+'px';k.style.height=h+68+'px'}'''

# The Mac window, 660 by 420. Finder puts the two icons either side of the arrow: see installer/dmg.py.
# The bottom is left empty, because some Macs show a status bar there.
W, H = 660, 420
SURA = f"@font-face{{font-family:Sura;src:url(data:font/woff2;base64,{base64.b64encode((root / 'site/fonts/suravaram.woff2').read_bytes()).decode()})}}"
DMG = f'''<style>{SURA}p{{position:absolute;left:0;right:0;margin:0;text-align:center;white-space:nowrap}}</style><body style="margin:0;width:{W}px;height:{H}px;background:{DESK};font-family:Lit;color:{INK};overflow:hidden"><div style="position:absolute;left:26px;right:26px;top:24px;bottom:-20px;background:{PAPER};box-shadow:0 0 0 1px rgb(0 0 0/.06),0 2px 5px rgb(0 0 0/.07),0 12px 34px rgb(0 0 0/.1)"></div>
<p style="top:46px;font:58px/1.2 Sura">రాయు</p><p style="top:121px;font-size:17px;color:#55595e">Drag Rāyu into Applications</p>
<svg style="position:absolute;left:290px;top:228px" width="80" height="24" fill="none" stroke="{BLUE}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h73M66 3l10 9-10 9"/></svg></body>'''

SIDE = f'''<body style="margin:0;width:164px;height:314px;background:{DESK};overflow:hidden;color:{INK}"><div style="position:absolute;left:16px;top:22px;right:-6px;bottom:-6px;background:{PAPER};box-shadow:0 0 0 1px rgb(0 0 0/.07),0 5px 16px rgb(0 0 0/.12)"></div><p style="position:absolute;left:36px;top:58px;margin:0;font:40px/1.2 Tiro">రాయు</p><i style="position:absolute;left:36px;top:134px;width:96px;height:5px;background:#d5d8dc"></i><i style="position:absolute;left:36px;top:149px;width:82px;height:5px;background:#d5d8dc"></i><i style="position:absolute;left:36px;top:164px;width:40px;height:5px;background:#d5d8dc"></i><i style="position:absolute;left:81px;top:158px;width:2px;height:17px;background:{BLUE}"></i></body>'''
HEAD = f'''<body style="margin:0;width:150px;height:57px;background:#fff;overflow:hidden"><p style="position:absolute;right:20px;top:7px;margin:0;font:28px/1.4 Tiro;color:{INK}">రాయు</p><i style="position:absolute;right:14px;top:14px;width:2px;height:28px;background:{BLUE}"></i></body>'''

with sync_playwright() as p:
    b = p.chromium.launch()
    def shot(html, w, h, k=1, clear=False, after=None):
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=k); pg.set_content(f'<meta charset=utf-8><style>{FONTS}</style>' + html); pg.evaluate("Promise.all([...document.fonts].map(f=>f.load()))"); pg.wait_for_timeout(150)
        if after: pg.evaluate(after)
        im = Image.open(BytesIO(pg.screenshot(omit_background=clear))); im.load(); pg.close(); return im
    icon = shot('<style>body{margin:0}</style>' + ICON, 1024, 1024, clear=True, after=CENTRE).convert('RGBA')
    one, two = (shot(DMG, W, H, k).convert('RGB') for k in (1, 2)); side, head = shot(SIDE, 164, 314).convert('RGB'), shot(HEAD, 150, 57).convert('RGB'); b.close()
icon.save(icons / 'icon.png'); icon.save(icons / 'icon.icns'); icon.save(icons / 'icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
for s, n in ((32, '32x32'), (128, '128x128'), (256, '128x128@2x')): icon.resize((s, s), Image.LANCZOS).save(icons / f'{n}.png')
# One TIFF holding both sizes: Finder picks the sharp one on a Retina screen.
one.save(out / 'dmg.tiff', save_all=True, append_images=[two], dpi=(72, 72), compression='tiff_lzw')
with Image.open(out / 'dmg.tiff') as t: assert t.n_frames == 2
import struct
raw = bytearray((out / 'dmg.tiff').read_bytes()); end = '<' if raw[:2] == b'II' else '>'; at = struct.unpack_from(end + 'I', raw, 4)[0]; at = struct.unpack_from(end + 'I', raw, at + 2 + 12 * struct.unpack_from(end + 'H', raw, at)[0])[0] # second picture
for i in range(struct.unpack_from(end + 'H', raw, at)[0]):
    tag, kind, n, off = struct.unpack_from(end + 'HHII', raw, at + 2 + 12 * i)
    if tag in (282, 283): struct.pack_into(end + 'II', raw, off, 144, 1)
(out / 'dmg.tiff').write_bytes(raw); one.save(out / 'dmg-preview.png'); side.save(out / 'side.bmp'); head.save(out / 'head.bmp')

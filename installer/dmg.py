# The Mac installer window. Used by: dmgbuild -s installer/dmg.py -D app=<Rāyu.app> "Rāyu" <file.dmg>
# It writes the layout itself, so it needs no screen and looks the same every time.
import os, unicodedata
from mac_alias import Alias
# The packaging tool spells the disk's name one way and the path to it another, and gets lost at the ā. Give it one spelling.
if not hasattr(Alias, 'plain'):
    Alias.plain = Alias.for_file; Alias.for_file = staticmethod(lambda p: Alias.plain(unicodedata.normalize('NFC', p)))
app = defines['app']; name = os.path.basename(app.rstrip('/'))
format = 'ULFO'; filesystem = 'HFS+'
files = [app]; symlinks = {'Applications': '/Applications'}; hide_extensions = [name]
icon = 'app/icons/icon.icns'; background = 'installer/dmg.tiff'
window_rect = ((240, 160), (660, 448)); icon_size = 128; text_size = 13; default_view = 'icon-view'
# A Mac disk stores ā as a + ¯. Finder looks positions up by that spelling, so they must be saved under it.
icon_locations = {unicodedata.normalize('NFD', name): (190, 240), 'Applications': (470, 240)}
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False; arrange_by = None; label_pos = 'bottom'

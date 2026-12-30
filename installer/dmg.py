# The Mac installer window. Used by: dmgbuild -s installer/dmg.py -D app=<Rāyu.app> "Rāyu" <file.dmg>
# It writes the layout itself, so it needs no screen and looks the same every time.
import os
app = defines['app']; name = os.path.basename(app.rstrip('/'))
format = 'ULFO'; filesystem = 'HFS+'
files = [app]; symlinks = {'Applications': '/Applications'}; hide_extensions = [name]
icon = 'app/icons/icon.icns'; background = 'installer/dmg.tiff'
window_rect = ((240, 160), (720, 468)); icon_size = 104; text_size = 12; default_view = 'icon-view'
icon_locations = {name: (228, 242), 'Applications': (436, 242)}
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False; arrange_by = None; label_pos = 'bottom'

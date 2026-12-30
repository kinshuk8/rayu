<img src="app/icons/128x128@2x.png" width="112" alt="">

# Rāyu

**రాయు** is Telugu for *write*. Rāyu is a quiet writing app for prose and screenplays, for Mac and Windows. Plain files, real pages, and the sound of keys.

### [Download for Mac](https://github.com/kinshuk8/rayu/releases/latest/download/Rayu-Mac.dmg) · [Download for Windows](https://github.com/kinshuk8/rayu/releases/latest/download/Rayu-Windows-Setup.exe)

![Rāyu: folders, sheets, and a chapter open on the page](assets/screenshot.png)

- **Your library at a glance.** Folders, then sheets with their opening lines, then the page.
- **Themes for how you write.** Plain, Night, Novelist, Screenwriter, Coder, Chronicle, Typewriter and Late. Change anything and save it as your own.
- **Real pages.** A4, US Letter, A5, paperback or any size, with your margins, typeface, size and spacing.
- **Screenplays.** Type and it formats: scene headings, characters, dialogue, transitions. Exports industry-standard PDF and Final Draft (.fdx).
- **Typewriter mode.** The printing point stays still and the paper moves.
- **Sound.** Four keyboards and ten background noises to mix. Add your own recordings to both.
- **Plain files.** Markdown (`.md`) and [Fountain](https://fountain.io) (`.fountain`) in a folder you choose. No account, no uploads.
- `[[links]]`, full-text search, scene cards, focus, outline, word targets.

## First launch

Rāyu isn't signed with a paid certificate yet, so each system asks once.

- **Mac:** open System Settings → Privacy & Security and choose **Open Anyway**. Needs macOS 13 or later. Works on Apple silicon and Intel.
- **Windows:** choose **More info → Run anyway**.

## Build it yourself

You need [Node.js](https://nodejs.org) 20.11 or later and [Rust](https://rustup.rs). On a Mac, also run `xcode-select --install` if you never have.

```sh
npm install
npm run install-app   # builds it and installs it
```

`npm start` runs it without installing.

## Writing a screenplay

| Type | And it becomes |
| --- | --- |
| `int. kitchen - day` | A scene heading |
| Tab on an empty line | A character. Press again for a scene or a transition |
| Return after a name | Dialogue |
| Tab in empty dialogue | A parenthetical |
| Return after dialogue | Action |

## Shortcuts

On Windows, use Ctrl for ⌘ and Alt for ⌥.

| Press | To |
| --- | --- |
| ⌘K | Find a note, a phrase or a command |
| ⌘N / ⌘⌥N | New note / new screenplay |
| ⌘⇧A / ⌘⇧S / ⌘⇧O | Appearance / sound / outline |
| ⌘⇧P / ⌘E | Scene cards / read |
| ⌘⇧Y / ⌘D | Typewriter mode / focus |
| ⌘⇧M | Mute |
| ⌘⇧E | Export as PDF |

## Your own sounds

**Keys:** choose several short recordings at once and they take turns. Put `space`, `return` or `delete` in a file's name to use it for that key. **Background:** any WAV, MP3, FLAC, OGG or M4A up to ten minutes loops without a gap.

## How it's built

Rust handles files, search, audio, fonts and windows. The page is drawn by the web engine that ships with the system, through [Tauri](https://tauri.app). No browser is bundled.

| Path | What it does |
| --- | --- |
| `core/src/library.rs` | Every read and write in your folder |
| `core/src/synth.rs`, `ambience.rs`, `mixer.rs` | Keyboards, noises and mixing, all worked out in code |
| `app/src/` | Window, menus, sound card, your added sounds |
| `ui/themes.js` | The themes. Copy one to add your own |
| `ui/fountain.js` | Screenplay reading, page layout, PDF and .fdx |

`npm test` checks files, sound and screenplay pages. `test/app_e2e.py` drives the real app on Linux.

## Saving

Notes save a third of a second after you pause, and when you leave the window or quit. If another app changes a file while you're editing it, Rāyu keeps both versions. Deleted notes go to the Trash.

## Making a release

Push a tag and GitHub builds both installers and puts them on a release:

```sh
git tag v0.4.0 && git push origin v0.4.0
```

`installer/` holds the Mac window layout and the pictures. `python3 scripts/art.py` redraws them with the icon.

## Licence

MIT. The bundled fonts (Courier Prime, iA Writer Quattro, Literata, Atkinson Hyperlegible Next, JetBrains Mono, IM Fell English, and Tiro Telugu in the icon) are under the SIL Open Font License.

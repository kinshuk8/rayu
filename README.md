<div align="center">

<img src="app/icons/128x128@2x.png" width="128" alt="Rāyu’s icon: the Telugu letter రా with a cursor after it">

# Rāyu

**రాయు** is Telugu for *write*.<br>
A quiet writing app for prose and screenplays, on Mac and Windows.

[**Download for Mac**](https://github.com/kinshuk8/rayu/releases/latest/download/Rayu-Mac.dmg) &nbsp;•&nbsp; [**Download for Windows**](https://github.com/kinshuk8/rayu/releases/latest/download/Rayu-Windows-Setup.exe) &nbsp;•&nbsp; [Website](https://kinshuk8.github.io/rayu/) &nbsp;•&nbsp; [Try it in your browser](https://kinshuk8.github.io/rayu/try/)

<br>

<img src="site/img/novel.webp" alt="Folders, sheets with their opening lines, and a chapter open on the page">

</div>

<br>

## Set for the way you write

Each theme changes the type, the paper and how letters land. Change anything, and save it as your own.

| Screenwriter | Chronicle, for larpers and lore |
| :---: | :---: |
| <img src="site/img/screen.webp" alt="A screenplay in Courier on US Letter"> | <img src="site/img/chronicle.webp" alt="A chapter in old type on parchment"> |
| **Coder** | **Late, for 2 a.m.** |
| <img src="site/img/coder.webp" alt="Dark theme with line numbers and coloured markdown"> | <img src="site/img/late.webp" alt="Dim amber text on black"> |

There’s also Plain, Night, Novelist and Typewriter.

## The paper moves, your line doesn’t

<img src="assets/typewriter.gif" width="720" alt="Typewriter mode: letters land at a fixed point while the paper slides left, then feeds up">

<br>

<img src="site/img/desk.webp" alt="The writing timer beside a chapter, with a ginger cat at the foot of the page">

## What’s inside

- **Real pages.** A4, US Letter, A5, paperback or any size, with your margins, typeface and spacing.
- **Screenplays that format themselves.** Proper page counts, PDF, and Final Draft (`.fdx`) export.
- **Sound.** Four keyboards, ten background noises and three kinds of lo-fi, all made live by the app. Add your own recordings too.
- **A writing timer.** Pomodoro rounds that count your words, with lo-fi that stops for breaks if you like.
- **Company.** A cat, a dog or a sparrow at the foot of the page. It keeps still while you type.
- **Plain files.** Markdown and [Fountain](https://fountain.io) in a folder you choose. No account, nothing uploaded.
- **The rest.** Scene cards you can drag, `[[links]]`, full-text search, focus, outline, word targets, and Telugu that looks right in every theme.

## First launch

Rāyu isn’t signed with a paid certificate yet, so your computer asks once.

- **Mac:** open System Settings → Privacy & Security and choose **Open Anyway**. Needs macOS 13 or later, on Apple silicon or Intel.
- **Windows:** choose **More info → Run anyway**.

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
| ⌘⇧D | Timer and pet |
| ⌘⇧U | Start or pause the timer |
| ⌘⇧J | Play or stop lo-fi |
| ⌘⇧M | Mute |
| ⌘⇧E | Export as PDF |

## Your own sounds

**Keys:** choose several short recordings at once and they take turns. Put `space`, `return` or `delete` in a file's name to use it for that key. **Background:** any WAV, MP3, FLAC, OGG or M4A up to ten minutes loops without a gap.

## Build it yourself

You need [Node.js](https://nodejs.org) 20.11 or later and [Rust](https://rustup.rs). On a Mac, also run `xcode-select --install` if you never have.

```sh
npm install
npm run install-app   # builds it and installs it
npm start             # or just run it
```

## How it's built

Rust handles files, search, audio, fonts and windows. The page is drawn by the web engine that ships with the system, through [Tauri](https://tauri.app). No browser is bundled.

| Path | What it does |
| --- | --- |
| `core/src/library.rs` | Every read and write in your folder |
| `core/src/synth.rs`, `ambience.rs`, `lofi.rs`, `mixer.rs` | Keyboards, noises and mixing, all worked out in code |
| `app/src/` | Window, menus, sound card, your added sounds |
| `ui/themes.js` | The themes. Copy one to add your own |
| `ui/fountain.js` | Screenplay reading, page layout, PDF and .fdx |

`npm test` checks files, sound, the timer and screenplay pages, including long random runs. `test/app_e2e.py` drives the real app on Linux, `test/app_stress.py` mistreats it, and `test/monkey.py` uses the browser version at random.

## Saving

Notes save a third of a second after you pause, and when you leave the window or quit. If another app changes a file while you're editing it, Rāyu keeps both versions. Deleted notes go to the Trash.

## Updates

Once a day, Rāyu asks GitHub whether there’s a newer version, and shows a Download button if there is. It sends nothing about you or your writing. You can turn it off at the bottom of **Appearance**.

## Making a release

Push a tag and GitHub builds both installers and puts them on a release:

```sh
git tag v0.5.1 && git push origin v0.5.1
```

The website in `site/` updates itself on every push to `main`.

`installer/` holds the Mac window layout and the pictures. `python3 scripts/art.py` redraws them with the icon.

## Licence

MIT. The bundled fonts (Courier Prime, iA Writer Quattro, Literata, Atkinson Hyperlegible Next, JetBrains Mono, IM Fell English, Tiro Telugu, and Suravaram on the website) are under the SIL Open Font License.

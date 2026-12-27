# HibiQ

**Play a song on your PC and its lyrics come alive, in time, in 29 styles.**

![The Aurora style: a line of lyrics over mountains and northern lights](docs/pictures/aurora-wide.webp)

### [Download for Windows: 0.2.7 (Beta)](https://github.com/kirawins17/HibiQ/releases/latest)

<!-- mac -->
**[Download for Mac: 0.2 (Experimental)](https://github.com/kirawins17/HibiQ/releases/tag/mac-v0.2.0)**. It follows Apple's Music app and may not work properly. It needs macOS 14.4 or newer. The app is not signed by Apple, so after the first try, allow it in System Settings, Privacy & Security, Open Anyway. Its YouTube player and rooms with Windows are new and have not been tried on a Mac at home yet. Its source is on the [`mac` branch](https://github.com/kirawins17/HibiQ/tree/mac).
<!-- /mac -->

Website: https://hibiq.vercel.app

## What it does

- **Follows your music.** Spotify, YouTube Music in a browser, Apple Music or any other player that shows up in the Windows media controls. No login.
- **Shows the words in time.** They come from [LRCLIB](https://lrclib.net). Lines can also be spelled in English letters or shown in English.
- **Takes its colours from the cover**, with an edge light round your screen that moves with the beat.
- **Plays songs too.** Search a song or paste a YouTube playlist, and DJMIZ blends one song into the next. YouTube plays in YouTube's own player.
- **Listen together** in a room with a short code, **cast** to a Google speaker, or keep a **mini player** on top.
- **Has a few surprises**: scenes made for single songs, and two small games.

| | |
|---|---|
| ![Koi pond](docs/pictures/koi.webp) Koi pond | ![Constellation](docs/pictures/constellation.webp) Constellation |
| ![Neon](docs/pictures/neon.webp) Neon | ![Vinyl room](docs/pictures/vinyl.webp) Vinyl room |
| ![Depth](docs/pictures/depth.webp) Depth | ![Kinetic](docs/pictures/kinetic.webp) Kinetic |
| ![Whiplash](docs/pictures/ladder.webp) Whiplash | ![The menu](docs/pictures/menu.webp) The menu |
| ![Vespera](docs/pictures/vespera.webp) Vespera, a valley to walk in | ![F-67 Sim](docs/pictures/f67.webp) F-67 Sim, a small jet game |

## Before you install

HibiQ is new and not signed, so Windows may warn you about it. That warning is about an app it does not know yet. The SHA-256 of the installer is on the release page, so you can check your file:

```powershell
Get-FileHash .\the-file-you-downloaded.exe
```

If your antivirus names a specific threat, stop, do not run it, and tell us.

Both versions may have bugs. If you meet one, press the bug button at the top of the menu (**Pest control**) and tell us, or open an issue here.

## Build it yourself

You need [Node 24](https://nodejs.org). The browser version runs with:

```bash
npm ci
npm run dev
```

Then open http://127.0.0.1:5173.

Check and build the page:

```bash
npx tsc -b
npx vitest run --maxWorkers=2
npx vite build
```

The Windows app is made with [Tauri 2](https://tauri.app). It also needs [Rust](https://rustup.rs) and a portable llvm-mingw; the notes at the top of `tools/tauri-env.ps1` explain that one-time setup. Build the page first, then in PowerShell:

```powershell
. .\tools\tauri-env.ps1
cd src-tauri
cargo fetch --locked
mkdir -Force target\release
copy "$env:USERPROFILE\.cargo\registry\src\*\webview2-com-sys-*\x64\WebView2Loader.dll" target\release\
cargo check --locked
```

The copy is needed once, in a fresh folder: the installer settings name that file before the first build has made it. After that, `npm run tauri:build` in the main folder makes the program and its installer.

Good to know:

- **Pest control** in your own build says it opens soon. `VITE_PEST_URL` is optional: set it to the address of your own Supabase project (the functions are in `supabase/`) if you want reports.
- **Chillax**, one of the fonts, may not be passed on in a repository. Everything works without it, only a few words look different. [docs/fonts.md](docs/fonts.md) says where to get it.
- **Vespera** and **F-67 Sim** are here as finished files (`public/vespera`, `public/dusk`), not as source.
- The browser tests in `tests/` run against `npm run dev`, for example `node tests/search.mjs http://127.0.0.1:5173`.

## Privacy

- No account, no ads, no analytics.
- To find lyrics and covers, HibiQ sends the song's title, artist, album and length to services such as LRCLIB, iTunes and Deezer.
- YouTube, radio, rooms and casting connect only when you use them.
- Settings and saved lyrics stay on your PC. The log does too, unless you leave it switched on in a report.
- A Pest control report goes out only when you press Send, and you see it first.

All of it: https://hibiq.vercel.app/privacy and [docs/privacy.md](docs/privacy.md).

## Licence and credits

HibiQ's own code is under the [MIT licence](LICENSE). Pictures, sounds, fonts, film clips and a few pieces of code are **not**: [MEDIA-LICENSES.md](MEDIA-LICENSES.md) says which, and is open about what has no written permission. Everyone whose work is in here is named in [docs/credits.md](docs/credits.md).

HibiQ is not connected with Spotify, YouTube, Apple, Google or any artist shown.

## Help out

Ideas, fixes and bug reports are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and see [CHANGELOG.md](CHANGELOG.md) for what is new. For security problems, see [SECURITY.md](SECURITY.md).

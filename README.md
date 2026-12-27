<p align="center"><img src="docs/pictures/logo.webp" width="820" alt="HibiQ"></p>

<p align="center"><b>Play a song on your PC and its lyrics come alive, in time, in 29 styles.</b></p>

<p align="center">
<a href="https://github.com/kirawins17/HibiQ/actions/workflows/ci.yml"><img src="https://github.com/kirawins17/HibiQ/actions/workflows/ci.yml/badge.svg?branch=main" alt="Automatic tests"></a>
<a href="https://github.com/kirawins17/HibiQ/actions/workflows/codeql.yml"><img src="https://github.com/kirawins17/HibiQ/actions/workflows/codeql.yml/badge.svg?branch=main" alt="CodeQL security scan"></a>
<a href="https://discord.gg/up6vybmErc"><img src="https://img.shields.io/badge/chat-Discord-5865F2?logo=discord&logoColor=white" alt="Chat on Discord"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-2ea043" alt="Code: MIT licence"></a>
</p>

<p align="center">
<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/pictures/koi.webp">
<img src="docs/pictures/hibiq.webp" width="880" alt="HibiQ showing the same song as a koi pond, northern lights, neon signs, big moving type and a ring of words in space">
</picture>
</p>

### [Download for Windows: 0.2.7 (Beta)](https://github.com/kirawins17/HibiQ/releases/tag/v0.2.7)

**[Download for Mac: 0.2 (Experimental)](https://github.com/kirawins17/HibiQ/releases/tag/mac-v0.2.0)**: read [the Mac notes](#mac) first.

Free, with no account and no ads. Windows 10 or 11, 54 MB to download. Website: https://hibiq.vercel.app

Come and say hello [on Discord](https://discord.gg/up6vybmErc): bugs, ideas, fan art or just music.

## What it does

- **Follows your music.** Spotify, YouTube Music in a browser, Apple Music or any other player that shows up in the Windows media controls.
- **Shows the words in time.** They come from [LRCLIB](https://lrclib.net). Lines can also be spelled in English letters or shown in English.
- **Takes its colours from the cover**, with an edge light round your screen that moves with the beat.
- **Plays songs too.** Search a song or paste a YouTube playlist, and DJMIZ blends one song into the next. YouTube plays in YouTube's own player.
- **Listen together** in a room with a short code, **cast** to a Google speaker, or keep a **mini player** on top.
- **Has a few surprises**: scenes made for single songs, and two small games.

## Some of the styles

| | |
|---|---|
| ![Koi swim under a line of lyrics](docs/pictures/koi.webp) Koi pond | ![Words joined like stars](docs/pictures/constellation.webp) Constellation |
| ![Lyrics as neon signs](docs/pictures/neon.webp) Neon | ![A record player on a desk with the lyrics beside it](docs/pictures/vinyl.webp) Vinyl room |
| ![A glowing ring of words in space](docs/pictures/depth.webp) Depth | ![Large black type on yellow](docs/pictures/kinetic.webp) Kinetic |
| ![Tilted words on red contour lines](docs/pictures/ladder.webp) Whiplash | ![The red menu, open on type, timing and language](docs/pictures/menu.webp) The menu |
| ![A lake valley at night](docs/pictures/vespera.webp) Vespera, a valley to walk in | ![A pixel jet above pink clouds](docs/pictures/f67.webp) F-67 Sim, a small jet game |

The song in these pictures is made up for HibiQ's demo.

## Install on Windows

1. Download the installer from the [release page](https://github.com/kirawins17/HibiQ/releases/tag/v0.2.7) and open it.
2. HibiQ is new and not signed, so Windows may warn you that it does not know the app. **More info**, then **Run anyway** opens it.
3. Play a song in your usual player.

To check your file first, compare it with the SHA-256 on the release page:

```powershell
Get-FileHash .\the-file-you-downloaded.exe
```

If your antivirus names a specific threat, stop, do not run it, and [tell us](https://github.com/kirawins17/HibiQ/issues/new/choose).

<details>
<summary>Uninstall</summary>

Open the menu, go to **App** and press **Uninstall** at the very bottom. It asks first, then deletes the program and everything HibiQ keeps on your PC.

</details>

### Mac

The Mac version is an experiment and may not work properly. It needs macOS 14.4 or newer and follows Apple's Music app. Its YouTube player and its rooms with Windows are new, and nobody has tried them on a Mac at home yet. [Tell us](https://github.com/kirawins17/HibiQ/discussions) if you do.

Apple has not signed it. After the first try, allow it in System Settings, Privacy & Security, **Open Anyway**. Its source is on the [`mac` branch](https://github.com/kirawins17/HibiQ/tree/mac).

## Problems?

| What you see | What to try |
|---|---|
| Windows says it protected your PC | See [Install on Windows](#install-on-windows), step 2 |
| The words come too early or too late | Press `[` or `]`, or open the menu, **Words**, **Timing**. HibiQ remembers it for that song |
| No lyrics, or the wrong ones | LRCLIB may not have the song. You can add it there, for everyone |
| HibiQ follows the wrong player | Press the player's name in the player bar, and it looks again |
| It feels slow, or the fan gets loud | Menu, **App**: turn **Low power mode** on, or pick a style marked "Light load" |
| YouTube asks for a key | HibiQ finds songs without one. Your own free key adds a full YouTube search |

Something else? Ask [on Discord](https://discord.gg/up6vybmErc), or see [SUPPORT.md](SUPPORT.md). The bug button at the top of the menu (**Pest control**) sends us a report without a GitHub account.

## Questions

**Does it download music?** No. It listens to what your PC plays, and YouTube songs play in YouTube's own player.

**Does it cost anything?** No, and there are no ads.

**Is there a version for Linux or phones?** No.

**Can I use the code?** HibiQ's own code, yes: it is MIT. Some pictures, sounds and fonts are not ours to give. [MEDIA-LICENSES.md](MEDIA-LICENSES.md) says which.

## Privacy

- No account, no ads, no analytics.
- To find lyrics and covers, HibiQ sends the song's title, artist, album and length to services such as LRCLIB, iTunes and Deezer.
- YouTube, radio, rooms and casting connect only when you use them.
- Settings and saved lyrics stay on your PC. The log does too, unless you leave it switched on in a report.
- A Pest control report goes out only when you press Send, and you see it first. We delete it after 90 days.

All of it: https://hibiq.vercel.app/privacy and [docs/privacy.md](docs/privacy.md).

## Build it yourself

<details>
<summary>How it works, and how to build it</summary>

The page is React and TypeScript, drawn with canvas and WebGL. [Tauri 2](https://tauri.app) puts it in a small Rust program that reads the Windows media controls and the sound your PC plays. Windows draws it with WebView2, so there is no browser inside the download. How rooms stay on the same second is in [docs/sync.md](docs/sync.md).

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

</details>

## Licence and credits

HibiQ's own code is under the [MIT licence](LICENSE). Pictures, sounds, fonts, film clips and a few pieces of code are **not**: [MEDIA-LICENSES.md](MEDIA-LICENSES.md) says which, and is open about what has no written permission. Everyone whose work is in here is named in [docs/credits.md](docs/credits.md).

HibiQ is not connected with Spotify, YouTube, Apple, Google or any artist shown.

## Help out

Ideas, fixes and bug reports are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md), or pick a [good first issue](https://github.com/kirawins17/HibiQ/labels/good%20first%20issue). [CHANGELOG.md](CHANGELOG.md) says what is new. For security problems, see [SECURITY.md](SECURITY.md).

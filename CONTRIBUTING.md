# Working on HibiQ

## Start
1. Node 24, then `npm install` and `npm run dev`. The browser version runs at http://127.0.0.1:5173.
2. For the Windows app, set up Rust once as `tools/tauri-env.ps1` explains, then `npm run tauri:build`. For a trial build, set `CARGO_TARGET_DIR` to a folder of your own.
3. One font, Chillax, is not in the repository because of its licence, and nothing breaks without it ([docs/fonts.md](docs/fonts.md)). What is not MIT is in [MEDIA-LICENSES.md](MEDIA-LICENSES.md), and who made what is in [docs/credits.md](docs/credits.md).

## Where things live
| Folder | What is in it |
|---|---|
| `src/core` | everything without a screen: lyrics, sync, search, the mix, rooms, achievements |
| `src/state` | settings and small stores |
| `src/styles` | one file per lyric style, bigger ones with a folder of their own |
| `src/ui` | the player, menu, search and notices; `src/ui/egg` has the scenes made for single songs |
| `src/game` | F-67 Sim |
| `src-tauri` | the Windows shell: media controls, sound capture, downloads, windows |
| `supabase` | the database and functions behind Pest control |
| `tools` | scripts that build media, style packs and icons |
| `tests` | browser and app tests; unit tests sit beside the code they test |

## Before you send a change
- `npm run typecheck`, `npm test`, and `cargo test` in `src-tauri` if you touched the shell.
- The browser test nearest to your change, for example `node tests/search.mjs http://127.0.0.1:5173`.
- Tests of the app itself use a throwaway data folder (`HIBIQ_DATA_DIR`), never your own.

## House rules
- YouTube plays only in YouTube's own player. Nothing downloads, extracts or proxies its sound.
- No lyrics in the repository, in tests either. Invent the lines you need.
- No keys, tokens or personal paths in code, docs or logs.
- Anything made by someone else goes in `docs/credits.md` and `src/ui/credits.ts` with its licence.
- Aim for 60 frames a second. Animate `transform` and `opacity`, respect reduced motion, and keep flashes under 2.5 a second.
- Text in the app is short and plain.

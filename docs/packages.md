# Style packages

Every style except Messages (the default) and Karaoke (the fallback) can be left out of the exe and downloaded.

- **Make them:** `HIBIQ_PACKS_URL=https://<where the files will be> npx tauri build`. `npm run build` then runs `tools/packs.mjs`, which moves each style's own files out of `dist/` into `release/packs/`, named by their SHA-256, and writes `dist/packs.json`. Without the address nothing is taken out: every style ships in the exe, and the picker shows no downloads.
- **Host them:** upload everything in `release/packs/` to that address, flat. A plain static host over https will do. Old files can stay: names never clash between versions.
- **In the app:** `src-tauri/src/packs.rs` downloads, checks and serves them from `<data>/packs`. The hashes are inside the exe, so a changed file is refused, both when it arrives and each time it is read.
- **After an update** the files a listener had are fetched again by themselves (code files change with every build; pictures and sounds that did not change are kept).
- **A missing file does not fail:** the shell answers with the app's page. So nothing may ask for a package's files before `havePack` or `getPack` (`src/state/packs.ts`).
- **The tool stops the build** if a file that stays in the app, or another style, asks for a file only one style brings.
- Vespera (30.5 MB) is its own package behind the Click Wheel's door.

Test: `node tests/packs-exe.mjs` on a build made with `HIBIQ_PACKS_URL` set. `HIBIQ_PACKS` points it at a folder in place of the address, and only counts together with `HIBIQ_DATA_DIR`.

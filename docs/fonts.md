# Fonts

HibiQ references every typeface through a CSS token. The faces are loaded in `src/fonts.ts` (package imports) and the tokens are defined in `src/fonts.css`. Settings (`src/state/settings.ts`, `FONTS`) map each Font menu id to a token.

## Token table

| Token | Font | Package | Licence |
|---|---|---|---|
| `--font-sans` | Geist Variable | `@fontsource-variable/geist` | SIL OFL 1.1 (Vercel) |
| `--font-system` | OS UI font (SF / Segoe) | none | system |
| `--font-display` | Bricolage Grotesque | `@fontsource-variable/bricolage-grotesque` | SIL OFL 1.1 |
| `--font-serif` | Fraunces Variable | `@fontsource-variable/fraunces` | SIL OFL 1.1 |
| `--font-serif-classic` | Playfair Display Variable | `@fontsource-variable/playfair-display` | SIL OFL 1.1 |
| `--font-serif-editorial` | Instrument Serif (400, 400 italic) | `@fontsource/instrument-serif` | SIL OFL 1.1 |
| `--font-wide` | Archivo Variable | `@fontsource-variable/archivo` | SIL OFL 1.1 |
| `--font-round` | Unbounded Variable | `@fontsource-variable/unbounded` | SIL OFL 1.1 |
| `--font-mono` | JetBrains Mono Variable | `@fontsource-variable/jetbrains-mono` | SIL OFL 1.1 |
| `--font-marker` | Permanent Marker | `@fontsource/permanent-marker` | Apache 2.0 |

Permanent Marker is licensed under Apache 2.0, not OFL. Check each package's `LICENSE` in `node_modules` before adding a font.

### Chillax: fixed UI words only

Chillax (Indian Type Foundry) sets the words in the player's + menu, the menu's titles and the edge light. It is under the ITF Free Font License 2.0 (`public/fonts/chillax/FFL.txt`). An app may embed it, so the HibiQ installer has it. The licence does not let anyone hand the file out through a repository, change, subset or convert it, or offer it to users as a font to choose. So the file is **not in this repository**.

Without it everything works: `vite.config.ts` leaves its `@font-face` out and Instrument Sans or the system font is used. To build with it, get Chillax from Fontshare (https://www.fontshare.com/fonts/chillax), read its licence, and put the variable web font at `public/fonts/chillax/Chillax-Variable.woff2`. Git ignores it there. Keep it out of the Font menu and the lyric styles.

## Font menu ids

The ids are stored in saved settings and presets, so they must not be renamed.

| Id | Label | Token |
|---|---|---|
| `system` | System (SF / Segoe) | `--font-system` |
| `geist` | Geist | `--font-sans` |
| `bricolage` | Bricolage Grotesque | `--font-display` |
| `playfair` | Playfair Display | `--font-serif-classic` |
| `fraunces` | Fraunces | `--font-serif` |
| `instrument` | Instrument Serif | `--font-serif-editorial` |
| `marker` | Permanent Marker | `--font-marker` |
| `archivo` | Archivo (wide/narrow) | `--font-wide` |
| `unbounded` | Unbounded | `--font-round` |
| `mono` | JetBrains Mono | `--font-mono` |

## Which style uses which font (default)

| Font | Styles |
|---|---|
| Geist | reel, notify, lock, drive, pass, constellation, classic-reel, caredit |
| Bricolage Grotesque | ladder, karaoke, aurora, depth, classic-depth, koi |
| Fraunces | editorial, branches |
| Playfair Display | typegarden, vinyl |
| Archivo | kinetic, particles, classic-kinetic, punch |
| Unbounded | neon |
| JetBrains Mono | code |
| Permanent Marker | paint |

Users can change any style's font in the menu; the default only applies until they do.

## Swapping in your own font

1. Put the font files (woff2 preferred) and the licence into `public/fonts/custom/`.
2. In `src/fonts.css`, add an `@font-face` rule for the file, for example:

   ```css
   @font-face { font-family: 'My Font'; src: url('/fonts/custom/MyFont-Variable.woff2') format('woff2'); font-weight: 100 900; font-display: swap; }
   ```

3. Point the token at it, for example `--font-sans: 'My Font', -apple-system, system-ui, sans-serif;`.

Every style that uses that token picks up the change. To give a token a new role, change which token `FONTS` maps an id to in `src/state/settings.ts`.

Canvas code cannot read `var()`. Where canvas builds a `ctx.font` string from a font stack, use `canvasFamily(id)` from `src/state/settings.ts`, which resolves the token at runtime.

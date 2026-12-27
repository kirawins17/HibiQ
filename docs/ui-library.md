# UI libraries and inspiration sites (reference #4)

Source: @nocodealex's carousel of 21 sites. Checked 2026-12-06 with `gh api repos/<repo>/license`, the repos' READMEs and the sites' own pages. HibiQ already uses React 19, `motion`, Tailwind 4, `radix-ui` and Phosphor icons, so anything that is "copy the source into your project" on that stack drops in.

**Rule.** Usable directly means MIT, Apache-2.0 or ISC (or CC0 for assets): copy the code, keep the licence notice, and add a credit line to `docs/credits.md` and the README Credits section. Inspiration only means no licence we can rely on, a restrictive one, or a gallery of other people's work: look, then build our own.

## Table of the 21

| # | Site | What it is | Licence (verified how) | Status |
|---|---|---|---|---|
| 1 | Minimal Gallery (minimal.gallery) | Daily showcase of minimal websites, run by Piet Terheyden since 2013 | None stated | Inspiration only |
| 2 | Kage (kage.design) | UI inspiration mapped to prompts | Not found | Inspiration only |
| 3 | AppShot Gallery (appshot.gallery) | App Store screenshots filtered by category and design pattern | Not found | Inspiration only |
| 4 | Component Gallery (component.gallery) | Reference of 60 component types across 95 design systems, 2,671 examples, by Iain Bean | No licence statement on the home page | Inspiration only. Good for naming and patterns |
| 5 | DESIGN.md (google-labs-code/design.md) | Format and CLI for describing a visual identity to coding agents (YAML tokens plus prose) | **Apache-2.0** (GitHub API) | Usable directly, optional. Format is "alpha" |
| 6 | Refero Styles (styles.refero.design) | 2,000+ DESIGN.md files extracted from real product sites; free beta | Site terms only; content describes other companies' brands | Inspiration only |
| 7 | Jiro | Could not confirm a standalone site. A "Jiro Components" Chrome extension with AI prompts exists | Not found | Inspiration only, unverified |
| 8 | VibePrompt | Ready prompts for dashboards and landing pages. Could not find the site | Not found | Skip, unverified |
| 9 | 21st.dev | Community component registry | Per component; already listed "inspiration only" in HibiQ's credits | Inspiration only unless a component states MIT |
| 10 | shadcn/ui | Copy-in accessible components on Radix + Tailwind | **MIT** (GitHub API) | Usable directly |
| 11 | Aceternity UI | Animated landing-page components, free and Pro | Official pages: free components usable in personal and commercial projects; no resale or redistribution of source, no templates or libraries for sale. Custom "Aceternity License", not OSI. I could not fetch the licence text (ui.aceternity.com/licence) | Inspiration only until the text is read. Mostly landing-page effects, little fit |
| 12 | Magic UI | Animated components for React, Tailwind, motion | **MIT** (GitHub API) | Usable directly |
| 13 | Motion Primitives | Motion components built on `motion` (ibelick) | **MIT** (README and GitHub API) | Usable directly. Best stack match |
| 14 | Kinetics | Could not identify. "kinetics.dev" redirects to an unrelated browser. Similar names (Kinetik, Kinetiq, Kinetic UI) exist | Not verified | Skip, unverified |
| 15 | MicroKit UI (microkit.co) | 50+ copy-paste micro-interactions for React, CSS, Tailwind | **MIT** (GitHub API on henriquegpb/microkit) | Usable directly |
| 16 | Anime.js | Animation engine | **MIT** (GitHub API) | Usable, but redundant with `motion`. Skip unless SVG morphing is needed |
| 17 | Uiverse | Community CSS/Tailwind snippets; "galaxy" repo | **MIT** repo licence (uiverse-io/galaxy). Each snippet is by a community author | Usable directly for small items (toggles, loaders); keep the author credit shown on the snippet |
| 18 | mapcn | Map components on MapLibre, shadcn style | **MIT** (AnmolSaini16/mapcn) | Usable, but HibiQ has no map. Maybe for Drive & Listen city picker later |
| 19 | Liquid Glass | Apple-style glass refraction. Best-known React version is `rdev/liquid-glass-react` | **MIT** (GitHub API). The carousel did not say which repo; not confirmed | Usable directly, with care (see below) |
| 20 | Kitbitz (kitbitz.art) | 2,000+ hand-drawn illustrations, CC0 | **CC0** per Product Hunt and listing pages (not checked on the site) | Usable directly. Low fit for HibiQ |
| 21 | 3dicons | Free 3D icon set (realvjy/3dicons) | **CC0-1.0** (GitHub API) | Usable directly. Style clashes with Phosphor, so only for empty states |

Also already in HibiQ's credits: React Bits is MIT + Commons Clause. You may use it inside an app, but not sell or redistribute the components themselves. Keep it to the cursor ribbon and give the credit.

## What would improve each HibiQ surface

| Surface | Problem to solve | Pattern | Source (licence) |
|---|---|---|---|
| **Menu / tray panel** | Many toggles, hard to scan | Grouped dropdown and context menu with keyboard nav; sections with headers; sliding highlight on hover | shadcn/ui Dropdown Menu, Context Menu (MIT); Motion Primitives "Animated Background" for the hover pill (MIT) |
| **Style picker (27 styles)** | Long grid, no search, no preview feel | Searchable grid with category tabs (Phone UI, Type, Art, Scenes, Classics); card tilt or spotlight on hover; active card gets a soft border beam; type to filter | shadcn/ui Tabs, Toggle Group, Command (MIT); Magic UI "Border Beam" for the active card (MIT); Motion Primitives "Tilt" and "Spotlight" (MIT) |
| **Command palette (Ctrl+K)** | Hard to find a style or setting | Modal list with fuzzy search, groups (Styles, Settings, Songs, Actions), shortcut hints | shadcn/ui Command, built on `cmdk` (MIT) |
| **Player bar / capsule** | Long titles overflow; time and offset changes feel flat | Marquee for long titles; sliding number for time and offset; progressive blur at the edges of the lyric scroll; optional liquid-glass refraction on the mini capsule only | Magic UI "Marquee" (MIT); Motion Primitives "Sliding Number", "Progressive Blur" (MIT); `liquid-glass-react` (MIT) |
| **Settings** | Long page, mixed control types | Sidebar or tab layout, consistent switch/slider/select rows, inline descriptions, a "Reset" per group, Export/Import buttons | shadcn/ui Tabs, Switch, Slider, Select, Sheet, Separator (MIT); Component Gallery for naming and row patterns (inspiration) |
| **Search (lyrics lookup, style filter)** | No visible empty or loading state | Input with clear button, result list with skeleton rows, "no match" state with a Retry action; blur-fade list entry | shadcn/ui Input, Skeleton (MIT); Magic UI "Blur Fade" (MIT); Uiverse loaders (MIT) |
| **Documenting styles** | 27 styles with no machine-readable summary | One `DESIGN.md` per style family (colours, type, motion) so future agent work stays consistent | DESIGN.md format (Apache-2.0) |

### Cautions

- **Liquid glass costs GPU.** It uses SVG displacement filters. HibiQ's heavy 3D scenes already push the GPU, so use it only on the mini capsule and the player bar, and switch it off in low-power mode and with reduced motion. Electron is Chromium, so the Safari limitation of the effect does not apply.
- **Do not add a second animation library.** `motion` covers Motion Primitives and Magic UI. Anime.js would duplicate it.
- **Respect HibiQ's rules:** flashes capped at 2.5 per second, reduced motion becomes a crossfade, and every colour combination passes the contrast test. Check any copied component against those before shipping.
- Bundle size matters for an Electron app: copy single components, not whole packages, and keep `cmdk` as the only new dependency.

## Recommended short set

1. **shadcn/ui patterns (MIT)**, using the Radix primitives already installed: Command (`cmdk`), Tabs, Dropdown Menu, Switch, Slider, Skeleton. Covers menu, settings, search and palette.
2. **Motion Primitives (MIT)**: Animated Background (hover pill), Sliding Number, Progressive Blur, Tilt. Built for `motion`, so no new runtime.
3. **Magic UI (MIT)**: Border Beam (active style card), Marquee (long titles), Blur Fade (list entry). Take only these three.
4. **`liquid-glass-react` (MIT)**, optional, capsule only, behind the low-power switch.
5. **Inspiration only:** Component Gallery (names and states), Refero Styles and Minimal Gallery (layout and mood), Kage and AppShot Gallery (pattern lookups).

Credit lines to add when something is copied: `shadcn/ui (MIT, shadcn)`, `Motion Primitives (MIT, ibelick)`, `Magic UI (MIT, Magic UI)`, `cmdk (MIT)`, `liquid-glass-react (MIT, rdev)`. Keep each licence header in the copied file.

## Sources

- https://github.com/shadcn-ui/ui, https://github.com/magicuidesign/magicui, https://github.com/ibelick/motion-primitives, https://github.com/henriquegpb/microkit, https://github.com/uiverse-io/galaxy, https://github.com/juliangarnier/anime, https://github.com/AnmolSaini16/mapcn, https://github.com/rdev/liquid-glass-react, https://github.com/realvjy/3dicons, https://github.com/google-labs-code/design.md (licences via `gh api repos/<repo>/license`)
- https://component.gallery, https://styles.refero.design, https://microkit.co, https://ui.aceternity.com/pricing and ui.aceternity.com/llms-full.txt (licence text itself not retrieved), https://www.producthunt.com/products/kitbitz
- Minimal Gallery, Kage and AppShot Gallery were described from third-party roundups only (uigoodies.com, creatorstoolbox.com). Jiro, VibePrompt and Kinetics could not be confirmed.

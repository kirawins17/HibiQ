# What is not MIT

The [MIT licence](LICENSE) covers HibiQ's own code. It does not cover the things below. They keep their own terms, and where we have no written permission this page says so. The full list, with every author and link, is in [docs/credits.md](docs/credits.md).

If something here is yours and you want it gone or credited in another way, open an issue and it comes down.

## No written permission on file

HibiQ's owner has written to makers and is waiting for answers. Do not reuse these. If you make your own version of HibiQ, take them out or ask their makers first.

| Where | What | What we know |
|---|---|---|
| `public/djmiz` | 8 short DJ sounds cut from YouTube videos | Credited one by one. No permission is written down |
| `public/egg/kulosa/night.mp4` | part of a night edit by ARXEZ | Credited on screen. No permission is written down |
| `public/egg/kulosa`, the still pictures | Ryuken Ishida from Bleach by Tite Kubo | They belong to their rights holders. No permission is written down |
| `public/thumbs` | small pictures of the styles that show the cover of "Never Gonna Give You Up" by Rick Astley | The owner says it may be used if credited. There is no written proof here |
| `public/scenes/vinyl` | a Diet Coke can | The photo is public domain. The name and logo are trademarks of The Coca-Cola Company |

The red and black pictures of the Do I Wanna Know? film (`src/ui/egg/Wanna.tsx`) follow an edit by hamza.isht, with the creator's permission as confirmed by the owner. That permission was given to HibiQ, not to you.

## Code with other terms

| Where | What | Terms |
|---|---|---|
| `src/ui/CursorTrail.tsx` | adapted from "Ribbons" in React Bits, Copyright (c) 2026 David Haz | MIT with the Commons Clause ([full text](licenses/React-Bits.md)). You may use it inside an app or a website. You may **not** sell it or pass it on as a component, alone or in a bundle |
| `src/ui/water.ts` | shader and drop physics after "Waterline" (Nimbus UI) by Guglielmo Giannattasio | **Licence not confirmed.** Do not count on MIT here |
| `src/ui/Fan.tsx`, `src/ui/StyleWheel.tsx`, the album light in `src/ui/AlbumView.tsx`, `kinetic-strip-nav.tsx` and `liquid-morph-panel.tsx` in `src/components/ui`, and their CSS | rebuilt from components whose authors are not on record | **Licence not known.** Do not count on MIT here |
| `src/styles/caredit/sift.ts` | the technique of Sift by Constraint Systems | MIT, notice in the file |
| `src/styles/garden/ink.ts` | after a theme toggle by FewTone | MIT, notice in docs/credits.md |

## Media with a free licence of its own

| Where | What | Terms |
|---|---|---|
| `public/stickers` | 487 emoji from OpenMoji, recoloured | CC BY-SA 4.0. What you make from them stays under it |
| `public/stills` | car photos from Wikimedia Commons, cropped, some lettering blurred | CC0, public domain, CC BY 2.0 and 4.0, CC BY-SA 2.0 and 4.0, photo by photo |
| `public/drive/lfa-revs.webm` | Lexus LFA engine | CC BY-SA |
| `public/drive`, the other engines | engine recordings from Wikimedia Commons | CC BY 3.0. Commons had not yet checked the licence of three of them (Aventador SVJ, Lexus IS300, Skyline R34) on 3 December 2026 |
| `public/intro` | three sounds in the startup film | CC BY, as marked on YouTube |
| `public/vespera/assets/snd` | eleven nature recordings | CC BY, as marked on YouTube |
| `public/vespera/assets`, the rest | models and textures from Poly Haven and ambientCG | CC0 |
| `public/scenes` | wood, bark and stone textures, the Tetons photo by NPS / Bill Bjornstad | CC0 and public domain |
| `public/egg/film` | clips from Pexels, relit and recoloured | [Pexels licence](https://www.pexels.com/license/). Free to use and change, not to sell unchanged or offer as stock |

## Fonts

The fonts in `public` are under the SIL Open Font License 1.1, with the licence text beside them. The others come through npm with their licences. Permanent Marker is Apache-2.0.

**Chillax** is not in this repository, because its licence (ITF Free Font License 2.0) does not allow that. [docs/fonts.md](docs/fonts.md) says where to get it. HibiQ builds and runs without it.

## The owner's own things

The HibiQ name, the wordmark and the red Q (`public/brand`, `build`, `electron/*.png`, `electron/icon.ico`) and the hamsters (`public/avatars`) are the owner's. They are here so that HibiQ can be built. Please give your own version another name and logo.

Vespera (`public/vespera`) and F-67 Sim (`public/dusk`) are the owner's own games. They are here as finished files, not as source.

## Lyrics

There are no lines of real song lyrics in HibiQ's code, tests or data files. The films listen for single words and a few short phrases to choose their pictures. It looks them up on LRCLIB while a song plays, and they belong to their writers and publishers. One film clip, `public/egg/kulosa/night.mp4`, has a few sung words inside the picture, put there by the maker of the edit.

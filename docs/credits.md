# Credits and licences

HibiQ 0.2.7 (formerly Glow Lyrics), checked against the code and the files on 2026-12-25. Everything HibiQ shows or plays that it did not make itself, and under what terms. The short form is in the app: Menu, App, Credits (`src/ui/credits.ts`).

## Not settled yet
HibiQ is free and earns nothing. These points are open, and we say so. If something here is yours and you want it gone or credited in another way, open an issue and it comes down.
- **DJMIZ sounds**: the uploaders have not been asked.
- **Ku Lo Sa night edit** by ARXEZ: credited, but no permission is written down here. Its stills show a character from Bleach (Tite Kubo), credited the same way.
- **Waterline** (the water in the bars): licence not confirmed.
- **+ menu, album light and style wheel**: rebuilt from components the owner supplied; authors and licences not on record.
- **Engine sounds** of the Aventador SVJ, Lexus IS300 and Skyline R34: Wikimedia Commons' licence review was pending on 3 December 2026.
- **Style previews** (`public/thumbs`) show a real album cover.

## Footage
- **Drive & Listen** (https://driveandlisten.app) by Erkam Şeker: city list, daytime drive videos and local radio stations, used with the site owner's permission on the condition of full credit and a 3-second credit card when the style is opened.
- **Night drives** (Drive & Listen's night mode), YouTube embeds credited on screen to their creators: J Utah, Tokyo Vibes, Tokyo Ambience, Seoul Walker, Korea Drive, Hong Kong Wandering TV, PonyDrive, The Travel Docket, Dashcam Roadshow, Naqshaa, AdventureEveryDay, The Traveler : Relaxing Videos, The Laughing Lion.
- All drive footage is played in YouTube's own embedded player (muted, visible), as YouTube's embed terms allow. It is not downloaded, re-hosted or redistributed. It is not "free-to-reuse" footage, which is why it stays in YouTube's player and is credited.

## Sound
- **Engine note** (Drive & Listen): "BMW 330i - engine and exhaust sound (YouTube brjd2SF0OPM)" by Foot to Pedal (YouTube), CC BY 3.0, via Wikimedia Commons (https://commons.wikimedia.org/wiki/File:BMW_330i_-_engine_and_exhaust_sound_(YouTube_brjd2SF0OPM).opus). Four pulls (33, 45, 97 and 137 s) were levelled and re-encoded (Opus, 96 kbps) as public/drive/bmw-revs.webm.
- **Aventador SVJ engine** (Drive & Listen): "Lamborghini Aventador SVJ with Novitec exhaust - engine and exhaust sound (YouTube 0YAR7J8 mnQ)" by Bola Bala (YouTube), CC BY 3.0 as tagged on Wikimedia Commons. Six driving sections between 70 and 160 s were levelled and re-encoded (public/drive/svj-revs.webm). Exhaust crackles are synthesised by HibiQ.
- **2JZ engine** (Drive & Listen): "Lexus IS300 - engine and exhaust sound (YouTube 686ZpNvX1sY)" by Mathieu Bernier (YouTube), CC BY 3.0 as tagged on Wikimedia Commons. The IS300 left the factory with the 2JZ-GE. Seven driving sections were treated the same way (public/drive/2jz-revs.webm). The IS300 engine has no turbo: the turbo whistle and flutter are synthesised by HibiQ.
- **Lexus LFA engine** (Drive & Listen), two Wikimedia Commons recordings joined as public/drive/lfa-revs.webm:
  - Part 1: "Lexus LFA revving 1LR-GUE (2009).ogg" by Altair78, CC BY-SA 4.0 (GFDL dual), https://commons.wikimedia.org/wiki/File:Lexus_LFA_revving_1LR-GUE_(2009).ogg. Used 0.3 to 8.45 s.
  - Part 2: "Lexus LF-A.ogg" by Edvvc, CC BY-SA 3.0 / GFDL, https://commons.wikimedia.org/wiki/File:Lexus_LF-A.ogg. Used 1.45 to 5.7 s.
  - The derived lfa-revs.webm stays under CC BY-SA.
- **Honda S2000 engine** (Drive & Listen): "2002-Honda-F20C.ogg" by Tyler Riddle (Triddle), CC BY 3.0, https://commons.wikimedia.org/wiki/File:2002-Honda-F20C.ogg. Used 47.35 to 54.6 s and 111.9 to 126.1 s (public/drive/s2k-revs.webm).
- **Skyline GT-R R34 engine** (Drive & Listen): "Nissan Skyline GT-R - engine and exhaust sound (YouTube NpqxDM7pejs).opus" by LowFps (YouTube), CC BY 3.0, https://commons.wikimedia.org/wiki/File:Nissan_Skyline_GT-R_-_engine_and_exhaust_sound_(YouTube_NpqxDM7pejs).opus (public/drive/r34-revs.webm).
- **Edits to the Lexus LFA, S2000 and R34 recordings**: mono 44.1 kHz, high-pass filtered, levelled, 10 ms fades, joined, soft limit, Opus 96 kbps.
- **Licence review pending**: Commons' review of the Aventador SVJ, Lexus IS300 and Skyline R34 files was pending on 3 December 2026.
- **Local radio**: streams belong to their stations, listed by Drive & Listen.
- **DJMIZ sounds** (public/djmiz): short crops from YouTube, levelled and faded, on the owner's decision of 22 December 2026. Permission has not been asked yet; a clip is taken down when its owner asks (delete its row in src/core/djSounds.ts and its file).
  - `rewind-1.webm`: rewind, from MgLaEn (https://www.youtube.com/watch?v=pxsC1z_EYDg)
  - `scratch-1.webm`: scratch, from SFX GARF (https://www.youtube.com/watch?v=gHqYUkKXHPs)
  - `scratch-2.webm`: scratch, from SFX GARF (https://www.youtube.com/watch?v=gHqYUkKXHPs)
  - `scratch-4.webm`: scratch, from Free Sounds Collection (https://www.youtube.com/watch?v=c2xXmfb9iO8)
  - `riser-1.webm`: riser, from Sound Central (https://www.youtube.com/watch?v=Am4wYTiHHx8)
  - `riser-2.webm`: riser, from Kundu shab (https://www.youtube.com/watch?v=01nkcrZjHLU)
  - `impact-1.webm`: impact, from as production (https://www.youtube.com/watch?v=Yzq8c2Xv5IY)
  - `flex-bomb.webm`: impact, from PTW (https://www.youtube.com/watch?v=lAFZnvTfFAs)
- **Startup sound** (public/intro): cut to the startup film by HibiQ from three recordings under Creative Commons Attribution, as marked on YouTube: a whoosh by FOXITOGO (https://www.youtube.com/watch?v=IOc4Ik7-LW0), a boom by Free SFX (https://www.youtube.com/watch?v=YrSfMU45YvU) and a piano by Simple Music (https://www.youtube.com/watch?v=fuxGcEVeM6k).
- **Vespera sounds** (public/vespera/assets/snd, with their own CREDITS.md): eleven recordings under Creative Commons Attribution, as marked on YouTube on 23 December 2026, cut, filtered and looped:
  - birds, DRIESSENS (https://www.youtube.com/watch?v=Scr49nCzjVo)
  - wind, Víťa Malina (https://www.youtube.com/watch?v=YTiHfr6xJQQ)
  - stream, Justin (https://www.youtube.com/watch?v=s6nyFArmues)
  - waterfall, Virtual Ambiance (https://www.youtube.com/watch?v=_iEfr0Zxw_M)
  - crickets, Audio Wind (https://www.youtube.com/watch?v=Am7YlqM6WCc)
  - tawny owl, Marnix Roels (https://www.youtube.com/watch?v=pYb1b3GKAm0)
  - campfire, Victor Sound Effects (https://www.youtube.com/watch?v=RuS65OdbzyY)
  - cave drips (https://www.youtube.com/watch?v=BVZPSouztE0) and steps on grass (https://www.youtube.com/watch?v=hhwKKIq0fWE), Soundspace Sound Effects
  - steps on snow (https://www.youtube.com/watch?v=usV5Q-JLvLQ) and on wood (https://www.youtube.com/watch?v=5-L6LszJ5fQ), Free Sounds Library

## Fonts
All are bundled through Fontsource packages; each licence was checked in the package's own LICENSE file.
- **Geist** (The Geist Project Authors, Vercel, https://github.com/vercel/geist-font): SIL OFL 1.1.
- **Instrument Sans** (`@fontsource-variable/instrument-sans`): SIL OFL 1.1.
- **Instrument Serif** (The Instrument Serif Project Authors, https://github.com/Instrument/instrument-serif): SIL OFL 1.1.
- **Fraunces** (The Fraunces Project Authors, Undercase Type, https://github.com/undercasetype/Fraunces): SIL OFL 1.1.
- **Bricolage Grotesque** (Atelier Triay, https://github.com/ateliertriay/bricolage): SIL OFL 1.1. A 700 weight subset is also kept in `public/fonts`.
- **Playfair Display** (Claus Eggers Sorensen, https://github.com/clauseggers/Playfair-Display): SIL OFL 1.1.
- **Archivo** (Omnibus-Type, https://github.com/Omnibus-Type/Archivo): SIL OFL 1.1.
- **Unbounded** (NaN and Google Fonts, https://github.com/googlefonts/unbounded): SIL OFL 1.1.
- **JetBrains Mono** (JetBrains, https://github.com/JetBrains/JetBrainsMono): SIL OFL 1.1.
- **Permanent Marker** (Font Diner, via Google Fonts): Apache-2.0.
- **Covered By Your Grace** (Kimberly Geswein, via Google Fonts): SIL OFL 1.1. Used by Scrawl.
- **Michroma** (The Michroma Project Authors, https://github.com/googlefonts/Michroma-font, via Fontsource): SIL OFL 1.1. The menu's big words (`public/fonts/michroma`, with its licence).
- **Pirata One** (Rodrigo Fuenzalida and Nicolas Massi, via Google Fonts and Fontsource): SIL OFL 1.1, Reserved Font Name "Pirata". The line being sung on Vespera's lyric board (`public/vespera/fonts`), with its licence.
- **Playfair Display Italic** in Vespera: the same OFL font as above, a latin subset from Fontsource kept in `public/vespera/fonts` for the board's next line.
- **Chillax** (Indian Type Foundry, from Fontshare): ITF Free Font License 2.0, `FFL.txt` beside it in `public/fonts/chillax`. The font file is in the installer but not in this repository, as its licence asks (docs/fonts.md). Fixed interface words only; not offered as a choice, as its licence asks.
- **Sail** (LatinoType) and **Fraunces** in Vespera (`public/vespera/fonts`): SIL OFL 1.1.
OFL licence text: https://openfontlicense.org. HibiQ does not change any font itself. Fontsource repackages them as web fonts and splits them by alphabet, and those files ship as Fontsource publishes them.

## Images
- **Aurora and Tetons scene**: "Night Sky", Grand Teton National Park, NPS / Bill Bjornstad, public domain. Modified: hairline artefacts in `public/scenes/tetons/photo.webp` were repaired, and the sky mask (`skymask.png`) is made from it.
- **Scrawl**: the same Tetons photo, and the Car edit stills listed below.
- **Vinyl room**: American walnut veneer by Rico Cilliers, Charlotte Baglioni, Dimitrios Savva and Jenelle, CC0. Diet Coke can photo "Diet-Coke-Can.png", public domain (Wikimedia Commons); Diet Coke is a trademark of The Coca-Cola Company, shown as a prop. The turntable, tonearm, can, candle, lamp and record are our own 3D models, rendered to pictures by `tools/vinyl-scene.mjs`; the can wears that same photo.
- **Branches**: bark texture Bark007, ambientCG (https://ambientcg.com), CC0.
- **Koi pond**: the water, fish, lotus and plants are drawn in code. The stones use the texture Rock030 by ambientCG (https://ambientcg.com), CC0, restored in 3.3 as `public/scenes/koi/rock.webp`. It was removed in 3.2 and is back.
- **Vespera** (`public/vespera/assets`): CC0 models and textures from Poly Haven (https://polyhaven.com) and ambientCG, slimmed for the game. Named in its source: Bark Brown 02, Clay Roof Tiles 02, Fern 02 (Rob Tuytel and Rico Cilliers), Lantern_01, weathered planks, fir_sapling, pine_sapling_small, tree_stump_01, dead_tree_trunk, pine_roots, dry_branches_medium_01, moss_01, a rock set, a forest floor and the props around the camp (table, plates, jug, lamp, suitcase, basket, bucket, crate, stool and others); leaves from ambientCG LeafSet020 and LeafSet026. The project's README gives the same two sources for everything; the exact name of the cave wall and floor textures was not written down.
- **Hamster avatars** (`public/avatars`, 48 hamsters, WebP at 96 and 256 px): hamsters drawn by the owner, used with permission. Modified: cut from the owner's sheets and exported by `tools/hamsters.mjs` (boxes in `tools/hamsters.json`). The five backdrops behind them (Sunny, Night sky, Pastel rainbow, Neon, Cozy pink) are drawn in code (`src/ui/Avatar.tsx`).
- **HibiQ wordmark** (`public/brand`): the owner's brand, shared with the HibiQ website, used with permission. Modified: no.
- **Red Q mark** (`build/icon.ico`, `electron/icon.ico`, `electron/tray*.png`, `public/brand/hibiq-q-*.png`): the Q from the owner's HibiQ wordmark, used with permission. Modified: cut out of the wordmark with the dark background made see-through and sharpened for small sizes, by `tools/make-q-icons.mjs`.
- **Style thumbnails** (`public/thumbs`): screenshots of HibiQ's own styles, made by `tools/thumbs.mjs` (3.17). They show the title, artist and album of "Never Gonna Give You Up" by Rick Astley (from *Whenever You Need Somebody*) and its cover art, looked up on iTunes Search when the tool runs, to identify the song. The cover belongs to its rights holders; it is shown small, under the menu's red tint. One line on screen is the song's title; every other line is the demo's own words. The owner says they have permission as long as it is credited (26 December); written proof is not on file here.

## Stickers and emoji
- **CapCut edit stickers**: 487 emoji from **OpenMoji** (https://openmoji.org, by the HFG Schwaebisch Gmuend and contributors), licence CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Modified: recoloured to five print tones, outlines normalised, cropped to a square (`tools/stickers.mjs`, output in `public/stickers`). The restyled files stay under CC BY-SA 4.0. They replace the Fluent Emoji set used in 3.1, which is no longer in the repository.

## Car edit
### Edits: creator videos, played from YouTube
Car edit's Edits mode plays creator videos, embeds only and never downloaded, through YouTube's official embedded player (the IFrame Player API, from youtube-nocookie.com), muted, with the song as the soundtrack. Nothing is downloaded or bundled: each video streams from the creator's own channel, YouTube credits it in its player, and HibiQ tags it in the top right ("@creator" and the car) with a link to the video on YouTube. A 3-second card names the creators when the style is picked. The 3.3 list adds 28 calm and night-drive embeds. The list is `src/styles/caredit/editsPool.ts` (110 videos from 87 channels). Channel links are built from the handles in that file.

| Creator | YouTube channel | Videos |
|---|---|---|
| @19Bozzy92 | https://www.youtube.com/@19Bozzy92 | 1 |
| @ArkCinematics | https://www.youtube.com/@ArkCinematics | 1 |
| @Artduney | https://www.youtube.com/@Artduney | 1 |
| @BrennanxWright | https://www.youtube.com/@BrennanxWright | 2 |
| @CapturedCS | https://www.youtube.com/@CapturedCS | 1 |
| @ChrisBuissonDIY | https://www.youtube.com/@ChrisBuissonDIY | 1 |
| @ClipCarFactory | https://www.youtube.com/@ClipCarFactory | 1 |
| @Clooten_Films | https://www.youtube.com/@Clooten_Films | 1 |
| @DailyDriverMedia | https://www.youtube.com/@DailyDriverMedia | 1 |
| @DriftLibrary | https://www.youtube.com/@DriftLibrary | 1 |
| @DriftMastersGrandPrix | https://www.youtube.com/@DriftMastersGrandPrix | 2 |
| @DriftTeamMochi | https://www.youtube.com/@DriftTeamMochi | 1 |
| @FrameworkFilms | https://www.youtube.com/@FrameworkFilms | 1 |
| @Gaijin_Visuals | https://www.youtube.com/@Gaijin_Visuals | 1 |
| @GoHarderOfficial | https://www.youtube.com/@GoHarderOfficial | 2 |
| @GoPro | https://www.youtube.com/@GoPro | 1 |
| @GrandpaSStudio | https://www.youtube.com/@GrandpaSStudio | 1 |
| @HALCYONphoto | https://www.youtube.com/@HALCYONphoto | 1 |
| @HlevitskyFilms | https://www.youtube.com/@HlevitskyFilms | 2 |
| @In.Motorsport | https://www.youtube.com/@In.Motorsport | 1 |
| @JDMTOURRIKU | https://www.youtube.com/@JDMTOURRIKU | 1 |
| @JacobNord | https://www.youtube.com/@JacobNord | 1 |
| @James__Media | https://www.youtube.com/@James__Media | 1 |
| @LLMedia_NY | https://www.youtube.com/@LLMedia_NY | 2 |
| @MakuMedia | https://www.youtube.com/@MakuMedia | 1 |
| @Maxabell | https://www.youtube.com/@Maxabell | 1 |
| @MaxtonDesignOfficial | https://www.youtube.com/@MaxtonDesignOfficial | 1 |
| @Niterunfilms | https://www.youtube.com/@Niterunfilms | 1 |
| @Officialhav | https://www.youtube.com/@Officialhav | 1 |
| @OnlyTrueAztex | https://www.youtube.com/@OnlyTrueAztex | 1 |
| @OushMedia | https://www.youtube.com/@OushMedia | 2 |
| @PatrickRamdial | https://www.youtube.com/@PatrickRamdial | 2 |
| @Pauls_media | https://www.youtube.com/@Pauls_media | 1 |
| @RedBullMotorsports | https://www.youtube.com/@RedBullMotorsports | 1 |
| @SIMKYUSHA | https://www.youtube.com/@SIMKYUSHA | 2 |
| @Sagemmoore | https://www.youtube.com/@Sagemmoore | 1 |
| @ScottMitchellMedia | https://www.youtube.com/@ScottMitchellMedia | 1 |
| @SkuraWeekly | https://www.youtube.com/@SkuraWeekly | 1 |
| @Stannyco | https://www.youtube.com/@Stannyco | 1 |
| @TaylorWright | https://www.youtube.com/@TaylorWright | 1 |
| @TheNitroVision | https://www.youtube.com/@TheNitroVision | 2 |
| @VERTMEDIA | https://www.youtube.com/@VERTMEDIA | 1 |
| @VrFilmz | https://www.youtube.com/@VrFilmz | 1 |
| @WorksProductionFilms | https://www.youtube.com/@WorksProductionFilms | 1 |
| @WoyshnisMedia | https://www.youtube.com/@WoyshnisMedia | 2 |
| @Xtar-boy | https://www.youtube.com/@Xtar-boy | 1 |
| @bidscarsprod | https://www.youtube.com/@bidscarsprod | 1 |
| @bybrandonro | https://www.youtube.com/@bybrandonro | 5 |
| @byplas | https://www.youtube.com/@byplas | 1 |
| @calvindwwww | https://www.youtube.com/@calvindwwww | 1 |
| @carscenemedia | https://www.youtube.com/@carscenemedia | 1 |
| @carswithluke | https://www.youtube.com/@carswithluke | 1 |
| @chekunov_v | https://www.youtube.com/@chekunov_v | 1 |
| @dated | https://www.youtube.com/@dated | 1 |
| @davide458italia | https://www.youtube.com/@davide458italia | 1 |
| @dcexposures | https://www.youtube.com/@dcexposures | 1 |
| @ekronicstyle. | https://www.youtube.com/@ekronicstyle. | 1 |
| @emilmalikov | https://www.youtube.com/@emilmalikov | 1 |
| @envisionedbycon | https://www.youtube.com/@envisionedbycon | 1 |
| @formuladrift | https://www.youtube.com/@formuladrift | 5 |
| @gundi.studio | https://www.youtube.com/@gundi.studio | 1 |
| @hartnettmedia | https://www.youtube.com/@hartnettmedia | 3 |
| @highcompression | https://www.youtube.com/@highcompression | 1 |
| @hudsonfilmss | https://www.youtube.com/@hudsonfilmss | 1 |
| @inertiaMS | https://www.youtube.com/@inertiaMS | 1 |
| @jackprebblemedia | https://www.youtube.com/@jackprebblemedia | 1 |
| @kreonfilms | https://www.youtube.com/@kreonfilms | 1 |
| @motonagam | https://www.youtube.com/@motonagam | 1 |
| @motorbikemedias | https://www.youtube.com/@motorbikemedias | 1 |
| @mvo-productions | https://www.youtube.com/@mvo-productions | 1 |
| @neasoonhuatns | https://www.youtube.com/@neasoonhuatns | 1 |
| @noplans | https://www.youtube.com/@noplans | 2 |
| @noriyaro | https://www.youtube.com/@noriyaro | 1 |
| @ozerohundred | https://www.youtube.com/@ozerohundred | 1 |
| @panseye8931 | https://www.youtube.com/@panseye8931 | 1 |
| @pckbls | https://www.youtube.com/@pckbls | 1 |
| @remnantHTX | https://www.youtube.com/@remnantHTX | 2 |
| @rickyxblackwell | https://www.youtube.com/@rickyxblackwell | 1 |
| @rikk.visuals | https://www.youtube.com/@rikk.visuals | 1 |
| @shadrccch | https://www.youtube.com/@shadrccch | 1 |
| @smokeyhouseproductions | https://www.youtube.com/@smokeyhouseproductions | 1 |
| @speedcultureco | https://www.youtube.com/@speedcultureco | 1 |
| @taras1512s | https://www.youtube.com/@taras1512s | 1 |
| @the-lowdown | https://www.youtube.com/@the-lowdown | 2 |
| @the.magnacarter | https://www.youtube.com/@the.magnacarter | 1 |
| @weirdoWatchMovies | https://www.youtube.com/@weirdoWatchMovies | 1 |
| @xedvirtualmedia | https://www.youtube.com/@xedvirtualmedia | 1 |

Left out, on purpose:
- @hijoflacko: VHS footage with 4:3 side bars burned into the picture, so it can't fill a landscape screen at 1080p.
- @bybrandonro "REAL LIFE LIGHTNING MCQUEEN": its owner has turned off playback on other sites (YouTube error 150).
- Videos cut from films, game and sim footage, videos with burned-in bars, and Shorts and vertical videos: landscape only.

An optional "clips folder" lets you add your own video files for personal use. HibiQ ships with none and never uploads them.

The earlier Wikimedia Commons clip library and the downloaded creator reels were removed: a video bundled into an app other people install isn't allowed, even with credit.

### Still: photos
Wikimedia Commons photos under free licences, cropped to 16:9 and scaled; number plates, logos and small lettering are blurred where they could be read (modified: yes, for all of them). Credited on screen with a link. Car names identify the cars; HibiQ is not connected with their makers. The same list lives in `src/styles/caredit/stills.ts`.

| Photo | By | Licence | Source |
|---|---|---|---|
| RUF RTR | The Car Spy | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Ruf_RTR_Widebody_Rolling.jpg |
| Nissan GT-R R35, Silhouette kit | 765よっちゃん765 | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:LB-Silhouette_WORKS_GT_35GT-RR.jpg |
| Mazda RX-7, VeilSide | Tommy Wong | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:VeilsideFortuneRX7front.jpg |
| Mazda RX-7, VeilSide | Tommy Wong | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:VeilsideFortuneRX7Rear.jpg |
| Mazda RX-7, VeilSide | Pfc. Seu Chan | Public domain | https://commons.wikimedia.org/wiki/File:Cars_on_display_at_the_Car_and_Bike_show_(8964140).jpg |
| Mazda RX-7, VeilSide | Charles | CC0 | https://commons.wikimedia.org/wiki/File:Mazda_RX-7_VeilSide_Fortune_widebody_kit_(1998)_(55210662967).jpg |
| Nissan Skyline GT-R R34 | David Kernan | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:Rearview_of_a_Nissan_Skyline_in_Tokyo.jpg |
| Honda S2000 | Retired electrician | CC0 | https://commons.wikimedia.org/wiki/File:Moscow,_blue_Honda_S2000_(AP1)_with_big_wheel_camber,_June_2025_01.jpg |
| Lamborghini Aventador, Liberty Walk kit (grey) | crash71100 | CC0 | https://commons.wikimedia.org/wiki/File:Lamborghini_Avantador_Liberty_Walk_-_54151718643.jpg |
| Lamborghini Aventador, Liberty Walk kit (square) | crash71100 | CC0 | https://commons.wikimedia.org/wiki/File:Lamborghini_Avantador_Liberty_Walk.jpg |
| Ferrari 458 Spider, Liberty Walk kit | Calreyn88 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Ferrari_458_Spider_Liberty_Walk.jpg |
| Ferrari 458 Spider, widebody | Axion23 | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Widebody_Ferrari_458_Italia_Spider_(16377246215).jpg |
| Audi R8, Liberty Walk kit | Alexandre Prevot | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Audi_R8_Liberty_Walk_Widebody_(54926866952).jpg |
| Lamborghini Aventador SV, Liberty Walk kit | MrWalkr | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Lamborghini_Aventador_modified_by_Liberty_Walk_Performance.jpg |
| Nissan GT-R R35, LB Silhouette kit | Xnatedawgx | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Nissan_GT-R_(R35)_LB-Silhouette_Works_GT_Liberty_Walk,_Coffee_%26_Cars_%E2%80%93_Littleton_2016-07-04.jpg |
| Toyota GT86, Rocket Bunny kit (dust) | Shadman Samee | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Rocket_Bunny_Toyota_GT86,_Bangladesh._(39081525694).jpg |
| Toyota GT86, Rocket Bunny kit (red) | Shadman Samee | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Rocket_Bunny_Toyota_GT86,_Bangladesh._(33319616146).jpg |
| Toyota GT86, Rocket Bunny kit (blue) | Shadman Samee | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Rocket_Bunny_kitted_Toyota_GT86,_Bangladesh._(38362786782).jpg |
| Nissan Silvia S14, Rocket Bunny Boss kit | Thomas Vogt | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Nissan_Silvia_S14_with_Rocket_Bunny_Boss_Aero_Kit_(53422753557).jpg |

Licence texts: CC0 https://creativecommons.org/publicdomain/zero/1.0/, CC BY 2.0 https://creativecommons.org/licenses/by/2.0/, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/, CC BY-SA 2.0 https://creativecommons.org/licenses/by-sa/2.0/, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/.

### Sift
The Car edit's layer-split depth effect is a WebGL port of the technique in **Sift** by Grant Custer / Constraint Systems (https://github.com/constraint-systems/sift), MIT licence, Copyright (c) 2020 Constraint Systems. Only the technique is ported (`src/styles/caredit/sift.ts`, which carries the licence notice).

## Code ideas and inspiration
- **Cursor ribbon** (Aurora, Vinyl): adapted from the "Ribbons" cursor in React Bits by David Haz (reactbits.dev, MIT + Commons Clause).
- **Type Garden style** (rebuilt in 3.12): made after "Type Garden" (https://type-garden.vercel.app), a project by Akshat Agarwal (https://x.com/art_akshat). The site was looked at as a visitor; none of its code, drawings or fonts are used. The layout, vines, roses, butterfly and colour values are our own code (`src/styles/garden/`). Credited in the app: the style's colour picker, and Menu, App, Credits.

- **Constellation** (rebuilt in 0.2.7): the cover under clear water and the web of stars take after three Instagram reels the owner shared, by needlemac (https://www.instagram.com/reel/Dgv7RoERUvP/), needledesktop (https://www.instagram.com/reel/DhENgRDz-HT/) and vybora.lyrics (https://www.instagram.com/reel/Dg45G4-ozwk/). Inspiration only: none of their footage or code is used.
- **Circle player**: modelled on a "Spotify like the Moon" reel the owner shared; its maker is not on record. Inspiration only.
- **VoxelVerse** (the app in the first reference reels), **21st.dev** and **MotionSites**: looked at for ideas. Inspiration only, no code taken.
- **Stretch**: the look follows a lyric edit on Instagram the owner shared (https://www.instagram.com/reel/DhA62XTSZxD/); its maker is not on record. Inspiration only.
- **Click Wheel** (retro pocket player) style: the player is an original design drawn in code and CSS, with no brand logos or names. The world inside it is Vespera (see Images, Sound and The games).
- **Paint** style, rebuilt in 3.3 as watercolour: the layered-polygon approach is inspired by Tyler Hobbs' essay on watercolour (https://www.tylerxhobbs.com/words/a-guide-to-simulating-watercolor-paint-with-generative-art), and the pigment and glazing model by Curtis, Anderson, Seims, Fleischer and Salesin, "Computer-Generated Watercolor" (SIGGRAPH 1997). Credited as inspiration only: no code, text or images were used.
- **Message effects engine** (Messages style): original, drawn on one canvas by HibiQ's own code.

- **Whiplash style** (replaces Word Ladder in 3.4): the look (a lit lavender screen, tilted rows, tiny italic connector words, a huge red key word, motion-blur whips) is inspired by kinetic lyric edits posted by Vybora (https://www.instagram.com/vybora.lyrics/). Inspiration only: no footage, frames or assets were used; the type is Archivo (listed above).
- **Command palette, system-wide shortcuts, mini window snapping, settings backup, lyric source order, .lrc export** (3.4): feature ideas from two open-source music players. **ytm-rs** by grapedjuice (https://github.com/grapedjuice/ytm-rs, GPL-3.0) and **Nuclear** by nukeop (https://github.com/nukeop/nuclear, AGPL-3.0). Inspiration only: none of their code was copied, because their licences would require HibiQ to change its own.
- **Command palette pattern**: shadcn/ui Command (https://ui.shadcn.com, MIT, shadcn), built on **cmdk** (listed under Libraries).

## The games
- **Vespera** (`public/vespera`, called Hushfall in older versions): the valley inside the Click Wheel, the owner's own game (the hushfall-tauri project), made with three.js (MIT) and copied in by `tools/vespera.mjs`.
- **F-67 Sim** (`public/dusk`, since 3.19): the owner's own fighter-jet game (first called Dusk Sim, the dusk-sim project), its world, jet, clouds and sounds all made by its code. Type: **Jersey 10** and **DM Mono**, SIL Open Font License 1.1, licences beside the fonts.

## Libraries
Licences read from each package.
- **In the page**, MIT: React, Motion, three.js, React Three Fiber, drei, @react-three/postprocessing, Radix UI, Zustand, Tailwind CSS, Phosphor Icons, PeerJS, cmdk (Paco Coursey). Zlib: postprocessing. Apache-2.0: idb-keyval, @paper-design/shaders. Built with Vite (MIT).
- **In the program**, Apache-2.0 or MIT: Tauri and its plugins (single instance, global shortcut, autostart, dialog, opener, notification), reqwest, tiny_http, native-tls, socket2, sha2, base64, getrandom, serde, serde_json, and Microsoft's windows, windows-core and windows-future. MIT: tokio, webview2-com, rusty-leveldb.
- Electron, electron-builder and electron-updater are still named in `package.json` for the old shell. The app people install is the Tauri one and holds none of them.

## Services
Not bundled; called at runtime.
- **LRCLIB** (https://lrclib.net): synced lyrics.
- **iTunes Search API** (Apple), **MusicBrainz** (https://musicbrainz.org) and **Cover Art Archive** (https://coverartarchive.org): artwork and credits fallbacks. **Deezer** public API: popularity, and for the endless mix: artist radio, related artists, top tracks and BPM.
- **Endless mix**: **MusicBrainz** (artist lookup, data CC0) and **ListenBrainz** (https://listenbrainz.org, MetaBrainz Foundation, similar artists, data CC0). **Last.fm** similar tracks is in the code but off: it needs a key, and the app has no field for one today.
- **PeerJS** public signalling server (https://peerjs.com): connects people in a room; the music and sync messages go directly between the people.
- **Open-Meteo** (https://open-meteo.com): weather, CC BY 4.0 data.
- **YouTube IFrame Player API**: all embedded video. **YouTube Data API v3**: Old Automix, and search in the browser version, with your own API key. The desktop app searches YouTube Music's own web service instead, without a key. **Google OAuth** (YouTube read-only): only if you link your YouTube likes with your own client ID.
- **MyMemory** (https://mymemory.translated.net): English for lyric lines, only when you turn English on and neither the lyrics file nor this PC can do it.
- **GitHub**: the style packages you download. **Supabase**: keeps the Pest control reports you send.
- **Google Cast**: the speaker you pick loads Google's standard player.
- **Deezer** public search: instant song results as you type in search, and the "For you" suggestions.

## Palettes
Fixed colour sets that ship in the code, grouped by style. Album-derived colours are not listed.

### Core (`src/core/palette.ts`)
- **Default palette** (no album art): base #08070b; ambient #3a1030 #1d1745 #40210f #0f2a33; vivid #ff2a9d, #7a4bff; text #f7efe4.
- **Glow looks**: Sunset #ff7a4f #ff3d7a; Ice #8fdcff #8c9cff; Mono #f2efe9 #9b9690; Neon #3dffb0 #ff2ed1; Vapor #ff77d4 #3fd4ff.
- **Default accent and gradient** (`src/state/settings.ts`): #ff1d9e and #6b3bff.

### Type Garden (`src/styles/garden/grounds.ts`)
Ten flat grounds, values chosen here; words reach 4.5:1 or better on each (tested in `garden.test.ts`).

### Message effects (`src/styles/msgfx.tsx`, three variants each, separated by |)
- hearts: #ff3b5c #ff7a93 #ff2d55 | #ff5fa2 #c86bff #ff9ac8 | #ff6b6b #ffb36b #ff4d6d
- confetti: #ff453a #ffd60a #32d74b #0a84ff #bf5af2 #ff9f0a | #ff6bd6 #6be3ff #fff36b #a06bff | #ffd60a #ffffff #f5c542 #ff9f0a
- balloons: #ff453a #ffd60a #32d74b #0a84ff #bf5af2 | #ff7ab6 #ffb3d9 #b388ff #7ad7ff | #ffd60a #ff9f0a #ff6b35 #ffe58a
- fireworks: #ff6b4a #ffd166 #ffffff #ff3b7f | #5ec8ff #9d7bff #ffffff #62ffd8 | #ff5fa2 #ffd166 #7cffb2 #7a9bff
- lasers: #ff2bd6 #00f0ff #9d4dff | #39ff88 #00d4ff #c8ff3a | #ff3b30 #ff9f0a #ffd60a
- spotlight: #fff1cc | #cfe6ff | #ffd6ec
- neon: #ff2bd6 #00f0ff #ffe14d | #39ff88 #ffe600 #00d4ff | #ff5a36 #ffd60a #ff2bd6
- meteors: #bcd4ff #ffe2b8 #a98bff | #7fe8ff #ffffff #5e8bff | #ffb4d9 #ffd9a0 #c9a6ff
- galaxy: #b26bff #4d7bff #ff6bc8 | #4dd6ff #7a5cff #ffd27a | #ff7a59 #ff4d9e #ffd166
- rain: #7fa8ff | #9fd0ff | #c2a8ff
- snow: #dff0ff | #ffffff | #e8e0ff
- lightning: #cfe0ff #9d7bff | #bde8ff #ffffff | #d9c2ff #7fb2ff
- money: #3fae6a #ffd34d | #2f9e8f #ffe08a | #5bbf5a #ffc94d
- petals: #ffc1d6 #ff9ec0 #fff0f5 | #d6143c #ff3355 #9e0a2a | #ffd1e8 #ffffff #ffb3c7
- bubbles: #9fe6ff #ff9ee8 #fff3a8 | #a8ffdf #9fb8ff #ffffff | #ffc2a8 #ff9ee8 #c2a8ff
- glitter: #ffd76b #ff9ee8 #9fe6ff | #c9a6ff #ffffff #7fe8ff | #ff6b9e #ffd166 #ffffff
- shockwave: #7fe8ff #ff5fa2 | #ffd166 #ff6b4a | #b26bff #4dffd2
- fixed accents in `src/styles/msgfx/`: sky stars #dfe8ff, streaks #cfe0ff, night sky #07101c #0c1a2e #04060d; light fireworks sparks #ffd9a0 #ffb066 #ffe6a8, night #030308, laser split #ff3355 #33ff88 #3388ff; party coin gold #fff6c8 #ffd34d #c98a12 #8a5a06, money green #3fae6a, glints #fff4dc #ffd75e #ffd36b, bubble rainbow #ff6ad5 #ffd36b #6bffb8 #6bc8ff #b06bff.

### Paint, watercolour (`src/styles/paint-colors.ts`, `paint.css`, `Paint.tsx`)
- Paper #f3ede2; words ink #2b2520; paper-grain flecks #fffdf8 and #b9ab92.
- Wash and bleed pigments are not a fixed set: they are drawn from the album's hues, their complements, split and analogous hues, kept in a mid band of chroma and value.

### Click Wheel (`src/styles/ipod.css`, `src/styles/players/ipodScreen.ts`)
- Desk light #fbf8f3 #ece6de #cfc7bd #a89f95; polished steel rim #fdfdfe #a7adb6 #eef0f3 #7a818b #dfe3e8 #9aa1ab; face and wheel greys #f4f5f7 #f1f1ee #e8e8e6 #d8d8d5 #b9bec5 #7f848b #24262b #2a2c31 #0c0d10.
- Screen: whites #fbfcfd #f4f6f8 #e9edf1 #e4e7eb; greys #c9ced5 #9aa0a8 #7b828c #5b636d #3b4048 #2b3037 #1b1e22; dark #111316 #14161a; default accent #2f6fd6 and highlight #77a8f5 (the album replaces them); battery #b8f08a #4aa821.

### Notify (`src/styles/notify.css`)
- Back #08070b; card #171313 and #1d1819 (reduced-transparency fallback); cover caption white #ffffff.

### Neon (`src/styles/neon.css`)
- Stage #000; unlit tube text #7a7390; lit tube core #ffffff; the tube colour comes from the album accent.

### Koi (`src/styles/koi/`)
- lotus petals tip/base: #fbe3ec/#e0749c, #fdeaf1/#e8659a, #ffeef4/#ee5e96, #fff3d6/#f08aa8; lotus centre #d6e08a #8fa24a, seed #f7d55a
- maple leaves #c8401f #d9822b #a8321c #e2b23a; blossom petals #f8cfdb #f4b3c6 #fbe0e8
- pond floor #1d3a3c #10262a #071417; pad greens #9fd38a #3f7a45; lily blooms #e8836b #f0a08a #d96a7a #f2b48c #c95f5f; pebbles #b5562a #8a4a22 #c98a2e #7a3b1f

### Other styles
- **Branches**: bark fallback #6b4a2e, twig #7a5638; leaf greens #6fbf73 #4f9a5a #8fd48a, edge #0d2a12.
- **Press Run** (CapCut edit): paper #e9e4d8, ink #12100e, plus one spot colour taken from the album. Kinetic falls back to the house red #ff3b14 for grey covers.
- **Pass**: card paper #fbf7ef #f1eadd #ebe3d4, stub #f3ecdf #e4dccb, ink #17130f.
- **Edge light rainbow**: #ff5c5c #ffd65c #5cff8a #5cd6ff #a15cff.

## Interface pieces (3.8)
- **Liquid metal rim on the start button**: `@paper-design/shaders` 0.0.84 by Paper Design, Apache-2.0, unmodified, https://github.com/paper-design/shaders
- **Top bar water**: shader and drop physics adapted from "Waterline" (Nimbus UI) by Guglielmo Giannattasio, https://guglielmogiannattasio.it. Supplied by the owner; its licence is not confirmed.
- **+ menu, album light, style wheel**: rebuilt from components the owner supplied (motion-floating-action-button, spotlight-card, option-wheel). Their authors and licences are not on record.

## 3.9
- **Bottom bar water**: the same adaptation of "Waterline" (Nimbus UI) by Guglielmo Giannattasio as the top bar; its licence is not confirmed.
- **Song radio**: next-song picks read YouTube Music's own radio for the song playing (its unofficial web service, read-only, no account). Genres from iTunes Search.
- **Cast what's playing**: the idea of sending a PC's sound to a Cast speaker as live WAV follows tools such as mkchromecast and pulseaudio-dlna; no code from them is used. Google lists WAV (LPCM) among the formats Google Home speakers play (developers.google.com/cast/docs/media).

## 3.13
- **Type Garden's colour change**: the spread's outline follows the "ink" theme toggle from Fewtone UI, https://ui.fewtone.com/components/theme-toggle, rewritten for a canvas. MIT License, Copyright (c) 2026 FewTone. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
- **The Q's liquid metal**: 48 frames baked from the same `@paper-design/shaders` 0.0.84 (Paper Design, Apache-2.0) by tools/bake-metal.mjs.
- **Do I Wanna Know? takeover** (src/ui/egg/Wanna.tsx): the red and black kinetic pictures are after the edit by hamza.isht on Instagram (https://www.instagram.com/reel/DgnhiRGhkFk/), used with the creator's permission as confirmed by the owner, and credited on screen. Those pictures play in the choruses. Everything round them (wannaPlan.ts, wannaWorld.ts, WannaFilm.tsx) and every person in the film (people.ts) is drawn in code by HibiQ in the same red and black. No footage is used. The words are the synced lyrics found at play time.
- **Dooron Dooron film** (src/ui/egg/dooronPlan.ts, dooronWorld.ts, Dooron.tsx): the people, windows and city are clips from Pexels (six by Naveen G; every clip number is in public/egg/film/SOURCES.txt; Pexels License, https://www.pexels.com/license/), relit by HibiQ with tools/dooron-film.py: one person's outline is turned into light, the rest is graded in night blue. The look is inspired by a lyric video by aansh.ai (https://www.instagram.com/p/DgcyFxrE-8y/) and a reel by shefilmatic (https://www.instagram.com/reel/DcbLS6wKwLY/); nothing of theirs is included. It uses no footage, artwork or sound of the song or its video; the words are the synced lyrics found at play time. The song is by Paresh Pahuja. Type: Instrument Serif, and Inter Light (The Inter Project Authors, https://github.com/rsms/inter, SIL OFL 1.1, licence in public/fonts/inter/LICENSE.txt).
- **Ku Lo Sa takeover** (src/ui/egg/Kulosa.tsx, media in public/egg/kulosa/, built by tools/kulosa-media.py from files that are not in this repository): the night edit from 1:29.9 (night.mp4, sound removed, its late black bars cropped away) is by ARXEZ, whose mark stays visible in the picture and who is credited on screen while it plays. The edit is recut around v2's own cuts; the character stills (the .webp stills and cut-outs, still.webp, figure.webp) and the lyric look (one line, pale copies stacked above and below, wiped left to right) were chosen in the HibiQ owner's own edit; the character is Ryuken Ishida from Bleach by Tite Kubo, and the pictures of him belong to their rights holders (no permission is written down here). The words are the synced lyrics found at play time. Type: Playfair Display Italic (The Playfair Display Project Authors, SIL OFL 1.1), already shipped with HibiQ.

## Removed, and no longer credited as present
The Fluent Emoji and Wikipedia stickers, the bundled car clips, Planck.js, the Pixel Script font, the Boombox style, the earlier games (Ridgeline, Ad Break Run, FarmMan), the synthesised drums and pads, the DJ voices and three DJ sounds that could be heard as a voice, the music folder and the start page's demo (0.2.7), and the Electron shell.

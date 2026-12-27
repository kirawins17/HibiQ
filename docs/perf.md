# Performance, 0.2.7 (December 25, 2026)

Release exe, 1920x1080, Ryzen 5 3600 + Intel Arc A750, demo song, `tests/cost-exe.mjs`. RAM is what Task Manager shows for the app and its page processes; CPU is % of the whole machine (12 threads); GPU is the 3D engine and swings with the card's clock. One run each, styles one after another: RAM swings a lot between runs of the same build (Punch read 281 and 183 MB, Boarding pass 203 and 246), so take from it only that memory did not grow; CPU and GPU repeat within about 2 points, Punch GPU excepted (20 and 14).

Installer 40.4 to 30.7 MB, exe 44.7 to 35.1 MB: 14 film clips and night.mp4 went from H.264 to AV1 (the six cut-out clips, twice as tall, stay H.264: AV1 saved little there). A Mac build needs the H.264 originals, kept outside the repository.

| Style | RAM MB | CPU % | GPU % |
|---|---|---|---|
| start page | 131 to 92 | 1.4 to 1 | 4 to 3.9 |
| karaoke | 187 to 165 | 7.8 to 7.9 | 25.6 to 24.9 |
| reel | 217 to 211 | 7.2 to 5.7 | 11.6 to 11.4 |
| notify | 248 to 202 | 11.2 to 8 | 21.1 to 21.2 |
| lock | 182 to 175 | 15.1 to 5.7 | 36.7 to 11.1 |
| drive | 343 to 374 | 9.5 to 7 | 13.7 to 12.7 |
| pass | 239 to 203 | 8 to 5.8 | 11.9 to 10.8 |
| ladder | 195 to 195 | 8.8 to 6.9 | 17 to 16.6 |
| editorial | 169 to 187 | 3.4 to 3.2 | 5.8 to 5.9 |
| kinetic | 181 to 189 | 6.7 to 5.4 | 12.3 to 12.1 |
| neon | 190 to 196 | 4.4 to 5 | 6.7 to 7.8 |
| aurora | 261 to 182 | 16.1 to 8.5 | 42.9 to 32.4 |
| constellation | 205 to 189 | 5.3 to 4.9 | 10.9 to 10.4 |
| branches | 158 to 177 | 4.4 to 3 | 5.3 to 5 |
| typegarden | 167 to 158 | 3.9 to 3.2 | 4.7 to 4.4 |
| code | 201 to 175 | 4.2 to 3.6 | 7.9 to 7.8 |
| ascii | 153 to 128 | 3.2 to 2.8 | 6.8 to 6.5 |
| paint | 153 to 158 | 2.8 to 2.3 | 4 to 4.4 |
| particles | 178 to 186 | 5 to 4.7 | 9.7 to 9.7 |
| depth | 203 to 246 | 4.6 to 4.5 | 12.4 to 12.6 |
| vinyl | 186 to 197 | 8.3 to 4.7 | 8.5 to 8.5 |
| koi | 208 to 185 | 8 to 5.7 | 16.7 to 16.6 |
| caredit | 357 to 278 | 9.4 to 6.2 | 15.4 to 14 |
| stretch | 211 to 215 | 4.2 to 3.6 | 7.1 to 7 |
| scrawl | 219 to 199 | 5.6 to 4.2 | 11.4 to 9.9 |
| ipod | 200 to 184 | 4.5 to 3.8 | 9.5 to 9.8 |
| classic-reel | 249 to 233 | 4.9 to 4.3 | 8.3 to 8.2 |
| classic-kinetic | 260 to 255 | 8.3 to 6 | 14 to 11.9 |
| classic-depth | 200 to 197 | 6 to 4.1 | 13.5 to 13.1 |
| punch | 266 to 281 | 13.7 to 7.5 | 22.9 to 20.2 |

An empty page in this kind of app takes 88 MB, so memory cannot fall much further. What changed: no live backdrop-filter on raindrops; Aurora's colours change in steps instead of restyling the scene every frame; Punch's echo without blur; Classic kinetic's glow as an opacity layer; equaliser bars scale instead of changing height; a breathing edge light and Boarding pass's foil at 30 fps; the glass bend map at half size.
Tried and left: pausing the shared background behind styles that cover it (within noise), Aurora's snow light and text halo (2 to 5 points of GPU, but visible).

**After the glass buttons and the two new films (December 26).** Average of the start page and 29 styles: RAM 200 to 194 MB, frame rate unchanged, CPU 5.0 to 6.1 %, GPU 11.7 to 12.1 %. The CPU rise is mostly the PC, not the app: the build from before the size pass, run again the same night in turns with this one, had risen too. Car Edit, Lock, Aurora and Punch, two runs each: old build 16.9 % CPU, this one 9.8 %. Glass switched on and off inside this build, four rounds a style: 0 to 0.5 points of CPU. So compare builds only when run in turns on the same day. Installer 30.7 to about 37 MB: 98 film clips, one picture per sung line. The films run at the app's own speed and hold at most 2 clips (`tests/films-exe.mjs`).

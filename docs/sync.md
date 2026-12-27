# Listen together: sync

How HibiQ (formerly Glow) keeps everyone in a room on the same second, what was wrong before, and
the numbers before and after. Code: `src/core/sync.ts` (pure, unit tested), `src/core/room.ts`
(network, players), `src/core/syncSim.ts` (the simulator).

## What caused the pauses, stutter and delay (3.4)

Read from the 3.4.0 code (`src/core/room.ts` at the time) and reproduced in the
simulator, which ports that algorithm one to one:

1. **Clock offset from a single ping.** The member took the offset from the one ping with the best
   round trip, never reset between rooms. One lucky or unlucky sample shifted everyone by tens of ms.
2. **Seeking was the only correction.** Past 300 ms of drift the member seeked with a fixed +60 ms
   lead. A YouTube seek takes 180 to 420 ms to land, so the seek landed late, drift built up again,
   and it seeked again: the audible stutter. Below 300 ms nothing corrected, so the steady spread sat
   around 250 ms.
3. **Play and pause on stale state.** Members toggled play/pause from the last message, which could
   be old; with latency this fought the host.
4. **No reconnect.** A dropped connection showed "The room closed"; the member had to join again.
5. **Track changes needed a manual step.** A new song in the room showed a banner; nothing loaded.
6. **No scheduled start.** A new song started whenever each device got the message, so each start
   began 50 to 300 ms apart and then had to be seeked into place.

## What changed (3.5)

- **Shared clock, NTP style.** A burst of 6 pings 100 ms apart on join, then one every 2 s. The
  offset is the median of the fastest half of the last samples (`OffsetEstimator`), so slow or
  delayed pings do not count.
- **Host timeline.** The host broadcasts `{seq, pos, at, playing}`: song position `pos` at host
  time `at`. Every member computes the target position from its own clock; a future `at` is a
  scheduled start, so new songs start together.
- **Preload.** The next song is announced (`next`) and loaded early on a spare player; members load a
  new room song muted and hold it at 0 until the scheduled moment.
- **Drift correction by speed, not jumps.** Players that allow it run at 0.97 to 1.03 until the gap
  closes (in-app audio and the demo clock). YouTube only accepts 0.05 steps (measured:
  `setPlaybackRate(0.97)` gives 0.95, `1.03` gives 1), so it gets
  short 0.95 / 1.05 pulses. Players with no speed control get small micro-seeks. A hard seek happens
  only past 1 s, with a lead learned from how late the last seek landed.
- **Never pause the room.** Buffering on one device only makes that device catch up; the host and
  everyone else keep playing.
- **Reconnect.** A dropped member retries every 1.5 s for 30 s and keeps following the last timeline
  meanwhile, so the music does not stop. A token keeps their role.
- **Mid-song joins** land at the right position from the first timeline.

## Numbers

### Simulation (before and after on the same network)

`src/core/sync.test.ts` runs both algorithms through the same 30 minutes of playback (compressed
time): four devices (two YouTube players, two audio players), one-way latency 50 to 300 ms with
jitter, 3% loss as retransmit delay, a late join at 5 min, buffering at 7 and 15 min, a 4 s network
blip at 10 min, a 2 s disconnect and reconnect at 20 min, and a host seek at 25 min. The YouTube model uses the measured
0.05 rate steps and an assumed 180 to 420 ms seek time. Spread = latest minus
earliest listener, sampled every 100 ms.

| | p50 | p95 | max | everyone within +-100 ms | sync pauses | hard seeks |
|---|---|---|---|---|---|---|
| 3.4 | 244 ms | 429 ms | 452 ms | 25% | 0 | 12 |
| 3.5 | 51 ms | 66 ms | 90 ms | 100% | 0 | 3 |
| 3.5, playlist (new song every 3.5 min) | 52 ms | 78 ms | 88 ms | 100% | 0 | 2 |
| 3.4, worse network (150 to 300 ms, 8% loss) | 239 ms | 322 ms | 325 ms | 49% | 0 | 14 |
| 3.5, worse network | 37 ms | 59 ms | 81 ms | 100% | 0 | 3 |

Recovery (back within 100 ms and staying there), 3.5: late join 0.8 s, buffering 0 to 0.3 s,
network blip 0 s (the member kept following its last timeline), reconnect 0 s, host seek 0.7 s.
Playlist run: buffering up to 1.6 s. 3.4: the blip took 296 s (it only came back by chance, since
3.4 rarely gets within 100 ms at all), the reconnect never recovered (the member saw "The room
closed"), the host seek 96 s.

The 3.4 runs show 0 sync pauses: 3.4 did not pause either; its stutter was the repeated seeks
(12 in 30 minutes, each one a 180 to 420 ms hiccup on YouTube in the model).

### Live (3.5, three tabs)

`tests/room-sync.mjs`: three browser tabs in one room over a simulated network (BroadcastChannel,
50 to 300 ms one-way latency, jitter, 3% loss), demo playback, with a mid-song join, a 4 s network
blip, a reload-and-rejoin and a host seek. Positions are read with a common clock every 250 ms.

4 minutes, 889 samples (`tests/room-sync.mjs 4`, 2026-12-11):

| | p50 | p95 | share within 100 ms | sync pauses |
|---|---|---|---|---|
| 3.5, three tabs | 8 ms | 16 ms | 99.5% | 0 |

Recovery: join 1.3 s, mid-song join 1.6 s, 4 s network blip 0.2 s after the network came back,
reload and rejoin 1.9 s, host seek 0 s. The few samples above 100 ms are the instant the demo song
loops (one 250 ms sample while one tab has wrapped and another has not) and the first second of
each join. Each member made one hard seek and one align seek in 4 minutes.

Two fixes came out of the live runs: a follower lines up with one seek right after the room jumps
(new song, seek, loop) instead of speeding up for seconds, and members no longer chase a position
past the end of the song while the host's next timeline is on its way.

The test network gives each link the same latency both ways. With different latency each way,
any NTP-style clock is off by half the difference (here up to about 125 ms); no algorithm can see
that without an outside time reference.

A live "before" run is not possible without rebuilding 3.4's room code against the test network,
so the before numbers come from the simulator, which runs the 3.4 algorithm on the same scenario.

## Limits

- YouTube seek latency could not be measured headless (the embedded video stays unstarted without a
  real user gesture); the simulator assumes 180 to 420 ms.
- The live test uses the demo clock (fine speed control). Real YouTube members correct in 0.05
  steps; the simulator covers that case.
- Desktop-player members (Spotify and others through Windows media controls) can only seek, so they
  get micro-seeks and hard seeks past 1 s; Spotify Connect mode is not followed.

## In-app YouTube: choppy playback and unreliable song changes (3.6)

Measured with `tests/yt-switch.mjs` (Electron, fresh profile, muted, six queued videos, 20 next /
prev / pick operations in a row, then 25 s of steady playback sampled every 100 ms).

| | 3.5.0 | 3.6.0 |
|---|---|---|
| First song playing after the click | 1030 ms | 1286 ms (now also creates the visible tile) |
| Switches that landed on the right song | 20/20 | 20/20 |
| Switch time, median / p90 / max | 328 / 430 / 445 ms | 343 / 969 / 1162 ms (all under 1.5 s) |
| Seeks our code made during switches | 0 | 0 |
| Steady 25 s: stalls, buffering, jumps | 0, 0, 0 | 0, 0, 0 |

The harness path (the queue's own Next and Previous) was already fine, so the choppiness came from
the paths around it. The real causes, in the order they hurt:

1. **Next and Previous from the keyboard and the command palette seeked instead of changing song.**
   `commands.skip()` only knew two cases: the desktop bridge, or "seek 10 s". In the in-app YouTube
   player (mode `mix`) Shift+Right, Shift+Left and the palette's Next and Previous called
   `seekBy(±10 s)`. Every press was a YouTube seek (a rebuffer, the stutter) and the song never
   changed. Fixed: in mode `mix` they call the queue's `next()` / `prev()`, and the palette labels
   now say Next track / Previous track there.
2. **The endless mix could spend the whole day's YouTube quota in one song end.** With under 45 s
   left and nothing queued, a 1 s timer called `extend()` again every second it failed, and each
   try could run up to 3 `search.list` calls (100 units each). The daily budget is 10,000 units, so
   a few minutes of failures emptied it; after that search and the mix failed and switching looked
   broken. Fixed: at most 3 tries per song, 30 s apart; mix lookups go through `resolveSong()`,
   which remembers each song's video on this PC (one lookup per song, ever); and every call is
   logged per feature in `src/core/quota.ts`, which also caps the background features (mix 60 %,
   transitions 30 %, intro checks 80 % of the day) so your own searches always work.
3. **Search answers were only cached in memory for 6 hours.** Every restart paid again. Now they
   are kept on this PC for two weeks (300 queries), and `videos.list` also returns view counts and
   chapter marks for the same 1 unit.
4. **The next song was only buffered in the last 25 s.** A skip earlier than that loaded from
   scratch. Now the spare player buffers it 8 s into the current song, so Next swaps players.
5. **The player was hidden off screen** (`left: -9999px`). Besides breaking YouTube's rule (the
   player must be visible, 200 px or more, nothing over it), off screen frames are the first thing
   Chromium throttles. It is now a 356 x 200 tile in a corner (the arrow button beside it moves it),
   above everything else in the window.

Not changed, on purpose: the room host's rate pulses (0.95 / 1.05) stay as they are; they only run
for members in a listen-together room and were measured separately above.

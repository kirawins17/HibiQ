import type { Track } from './lyrics/types'

/** Original lyrics written for this demo. Exercises short/long lines, a backing line and a gap. */
export const DEMO_LRC = `[ti:Glasshouse Hours]
[ar:HibiQ demo]
[00:02.00]Streetlights hum a little out of tune
[00:06.20]I count the windows, every one a moon
[00:10.60]You said the night was only borrowed time
[00:15.00](borrowed time)
[00:17.20]So we spent it like a dime
[00:21.00]Hold still
[00:22.40]Let the city hold the light for us
[00:27.00]Glasshouse hours, nothing breaks tonight
[00:31.40]Every colour bending into white
[00:35.80]If the morning finds us, let it find us bright
[00:41.20]
[00:47.00]Radio static spelling out your name
[00:51.30]Pocket full of matches, never lit a flame
[00:55.80]We were careful, careful, careful till we weren't
[01:00.40](till we weren't)
[01:02.60]Some lessons only stay because they burn
[01:07.20]Glasshouse hours, nothing breaks tonight
[01:11.60]Every colour bending into white
[01:16.00]If the morning finds us, let it find us
[01:19.80]Bright
[01:22.00]Bright
[01:24.60]Let it find us bright
`

export const DEMO_TRACK: Track = {
  id: 'demo:glasshouse-hours',
  title: 'Glasshouse Hours',
  artist: 'HibiQ demo',
  album: 'Demo reel',
  durationMs: 96_000,
}

/** Abstract generated cover in HibiQ's red and black, with a warm glow (no real artwork is implied). */
export function demoArt(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">
<defs><radialGradient id="a" cx="30%" cy="35%" r="70%"><stop offset="0" stop-color="#ff4a3a"/><stop offset=".55" stop-color="#a8141e"/><stop offset="1" stop-color="#170506"/></radialGradient>
<radialGradient id="b" cx="78%" cy="80%" r="45%"><stop offset="0" stop-color="#ffb347" stop-opacity=".9"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>
<rect width="300" height="300" fill="url(#a)"/><rect width="300" height="300" fill="url(#b)"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

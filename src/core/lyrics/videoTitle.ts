/**
 * Turn what a browser tab or YouTube reports ("Travis Scott - FE!N (Official Music Video)" by
 * "TravisScottVEVO") into a song title and artist the lyric and cover lookups can match.
 * YouTube Music already reports clean song metadata, so this only trims light noise there.
 */

const NOISE = [
  'official\\s*(music\\s*)?video', 'official\\s*audio', 'official\\s*lyric(s)?\\s*video', 'official\\s*visuali[sz]er', 'official\\s*mv', 'official',
  'lyric(s)?\\s*video', 'lyrics?', 'visuali[sz]er', 'audio', 'music\\s*video', 'video\\s*oficial', 'video\\s*clip', 'clip\\s*officiel',
  'm\\/v', 'mv', 'hd', 'hq', '4k', 'explicit', 'clean', 'remastered', 'performance\\s*video', 'dance\\s*practice', 'live\\s*performance', 'color\\s*coded\\s*lyrics',
]
const NOISE_RE = new RegExp(`\\s*[\\[(【]\\s*(?:${NOISE.join('|')})[^\\])】]*[\\])】]`, 'gi')
const TRAIL_RE = new RegExp(`\\s*[|/]\\s*(?:${NOISE.join('|')}).*$`, 'i')
// the same noise left bare at the very end: "... 'Shut Down' M/V", "... Official Video"
const BARE_END_RE = /\s+(?:m\/v|mv|official\s*(?:music\s*)?video|lyric\s*video|visuali[sz]er|official\s*audio)\s*$/i

// labels Indian labels put before or after a film song's name
const FILM_LABEL_RE = /^(?:full\s+video|full\s+song|full\s+audio|lyrical(?:\s+video)?|video\s+song|audio\s+song|official\s+video)\s*[:：\-–]\s*/i
const FILM_TAIL_RE = /\s+(?:full\s+(?:video\s+)?song(?:\s+with\s+lyrics)?|full\s+video|video\s+song|lyrical(?:\s+video)?|with\s+lyrics)\s*$/i

/** browsers and video apps report video titles; music apps report songs */
export function isVideoSource(appId: string, appName: string) {
  return /chrome|msedge|edge|firefox|opera|brave|vivaldi|youtube|arc/i.test(`${appId} ${appName}`)
}

export function cleanChannel(c: string) {
  return c
    .replace(/vevo$/i, '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*(official|music|tv|records|channel)$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2') // TravisScott -> Travis Scott
    .trim()
}

export function parseVideoTitle(rawTitle: string, rawArtist: string): { title: string; artist: string } {
  let t = rawTitle
    .replace(NOISE_RE, '')
    .replace(TRAIL_RE, '')
    .replace(BARE_END_RE, '')
    .replace(/#\S+/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  let artist = cleanChannel(rawArtist || '')
  // Indian film style: "Full Video: Kesariya | Brahmastra | Ranbir Kapoor | Pritam | Arijit Singh".
  // The song comes first; the film and cast follow, so only the first segment is kept.
  const pipes = t.split(/\s+\|\s+/)
  if ((pipes.length >= 3 || FILM_LABEL_RE.test(t) || FILM_TAIL_RE.test(pipes[0])) &&!/['"‘“]/.test(pipes[0])) {
    const first = pipes[0].replace(FILM_LABEL_RE, '').replace(FILM_TAIL_RE, '').trim()
    const [song] = first.split(/\s+[-–—]\s+/) // "Kesariya - Brahmastra": song, then film
    if (song) return { title: song.trim(), artist }
  }
  // K-pop style: ARTIST 'Title' M/V  or  ARTIST "Title"
  const quoted = t.match(/^(.+?)\s*['"‘“](.+?)['"’”]\s*$/)
  if (quoted) return { artist: quoted[1].replace(/\s*[-–—|:]\s*$/, '').trim(), title: quoted[2].trim() }
  // "Artist - Title" (also en/em dash and pipe)
  const unquote = (x: string) => x.trim().replace(/^['"‘“](.+)['"’”]$/, '$1').trim()
  const split = t.split(/\s+[-–—|]\s+/)
  if (split.length >= 2) {
    const [left, ...rest] = split
    const right = rest.join(' - ')
    const ch = artist.toLowerCase()
    // the channel is the artist when it appears on the left; otherwise trust the title's own split
    if (!ch || left.toLowerCase().includes(ch) || ch.includes(left.toLowerCase()) || /vevo|topic/i.test(rawArtist)) return { artist: left.trim(), title: unquote(right) }
    if (right.toLowerCase().includes(ch)) return { artist: right.trim(), title: unquote(left) }
    return { artist: left.trim(), title: unquote(right) }
  }
  t = t.replace(/\s*[-–—]\s*$/, '').trim()
  return { title: t, artist }
}

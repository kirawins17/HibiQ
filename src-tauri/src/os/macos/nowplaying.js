// Runs inside Apple's own `osascript` (JavaScript for Automation). Since macOS 15.4 the system tells only programs Apple
// signed what is playing, and this is one. Every half second it writes one JSON line: {"players":[...]}, Spotify's and
// Music's own answers first. It ends when HibiQ closes its input or goes away.
ObjC.import('Foundation')
const S = (v) => { try { const u = ObjC.unwrap(v); return u === undefined ? null : u } catch (e) { return null } }
const out = $.NSFileHandle.fileHandleWithStandardOutput
const say = (o) => out.writeData($(JSON.stringify(o) + '\n').dataUsingEncoding($.NSUTF8StringEncoding))

let R = null
try {
  $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load
  R = $.NSClassFromString('MRNowPlayingRequest')
} catch (e) { say({ note: 'MediaRemote: ' + e }) }

let artKey = '', art = null
function system() {
  if (!R) return null
  const path = R.localNowPlayingPlayerPath
  if (!path || path.isNil && path.isNil()) return null
  const client = path.client, item = R.localNowPlayingItem
  const app = S(client.parentApplicationBundleIdentifier) || S(client.bundleIdentifier)
  if (!app || !item || item.isNil && item.isNil()) return null
  const info = item.nowPlayingInfo, k = (n) => info.objectForKey('kMRMediaRemoteNowPlayingInfo' + n)
  const title = S(k('Title')) || ''
  const at = k('Timestamp'), key = app + title + S(k('Artist'))
  if (key !== artKey) { artKey = key; art = null }
  if (!art) { const d = k('ArtworkData'); try { if (d && !d.isNil() && Number(d.length) < 8e6) art = 'data:' + (S(k('ArtworkMIMEType')) || 'image/jpeg') + ';base64,' + ObjC.unwrap(d.base64EncodedStringWithOptions(0)) } catch (e) { /* no cover yet */ } }
  return {
    app, title, artist: S(k('Artist')) || '', album: S(k('Album')) || '', albumArtist: S(k('AlbumArtist')) || '', playing: !!R.localIsPlaying,
    rate: Number(S(k('PlaybackRate'))) || 1, position: Number(S(k('ElapsedTime'))) || 0, duration: Number(S(k('Duration'))) || 0,
    at: at && !at.isNil() ? Number(at.timeIntervalSince1970) * 1000 : null, art,
  }
}

// asked only while they run: talking to a closed app would start it. Refused by the owner once: left alone
const refused = {}, asked = {}
function app(id, read) {
  if (refused[id]) return null
  try {
    const a = Application(id)
    if (!a.running()) return null
    // the first question makes the Mac ask the owner: HibiQ waits longer for this answer
    if (!asked[id]) { asked[id] = true; say({ note: 'asking ' + id }) }
    return Object.assign({ app: id }, read(a))
  } catch (e) {
    const n = Number(e.errorNumber)
    if (n === -1712) asked[id] = false // the question was left open: it is asked again, and waited for again
    if (n === -1743 || /-1743|not allowed|not authori[sz]ed/i.test(String(e))) { refused[id] = true; say({ note: id + ' may not be asked' }) }
    return null
  }
}
const spotify = () => app('com.spotify.client', (a) => {
  const t = a.currentTrack
  return { playing: a.playerState() === 'playing', title: t.name(), artist: t.artist(), album: t.album(), albumArtist: t.albumArtist(), duration: t.duration() / 1000, position: a.playerPosition(), at: Date.now(), volume: a.soundVolume() / 100, shuffle: a.shuffling(), repeat: a.repeating() ? 'list' : 'none', art: t.artworkUrl() || null }
})
const music = () => app('com.apple.Music', (a) => {
  const state = a.playerState()
  if (state === 'stopped') return { playing: false, title: '', position: 0 }
  const t = a.currentTrack
  return { playing: state === 'playing', title: t.name(), artist: t.artist(), album: t.album(), albumArtist: t.albumArtist(), duration: t.duration(), position: a.playerPosition(), at: Date.now(), volume: a.soundVolume() / 100, shuffle: a.shuffleEnabled(), repeat: { off: 'none', one: 'track', all: 'list' }[a.songRepeat()] || 'none' }
})

for (;;) {
  const players = [spotify(), music()].filter((p) => p && p.title)
  let sys = null
  try { sys = system() } catch (e) { sys = null }
  if (sys && sys.title) {
    const same = players.find((p) => p.app === sys.app)
    if (same) same.art = same.art || sys.art
    else players.push(sys)
  }
  say({ players })
  $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.5))
}

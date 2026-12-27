// The Mac shell's player page (src-tauri/src/os/macos/player.html), served here as the shell serves it, for one page's origin.
// kind: 'good', 'refused' (YouTube gets no address, so it answers 153) or 'dead' (the page never comes)
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
export async function macPlayer(app, kind = 'good') {
  const token = 'a'.repeat(32), html = readFileSync('src-tauri/src/os/macos/player.html', 'utf8').replaceAll('__TOKEN__', token).replaceAll('__APP__', app)
  const rules = `default-src 'none'; script-src 'nonce-${token}' https://www.youtube.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'`
  const s = createServer((q, r) => (kind === 'dead' || q.url !== '/player/x' ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': rules, 'referrer-policy': kind === 'refused' ? 'no-referrer' : 'strict-origin-when-cross-origin' }).end(html)))
  await new Promise((done) => s.listen(0, '127.0.0.1', done))
  return { url: `http://localhost:${s.address().port}/player/x`, token, close: () => s.close() }
}
/** the content rules of the Mac app (Tauri adds the page's own small scripts by itself) */
export const macRules = () => {
  const read = (f) => JSON.parse(readFileSync(`src-tauri/${f}`, 'utf8')).app.security.csp, all = { ...read('tauri.conf.json'), ...read('tauri.macos.conf.json') }
  return Object.entries(all).map(([k, v]) => `${k} ${v}${k === 'script-src' ? " 'unsafe-inline'" : ''}`).join('; ')
}
/** window.hibiq as the Mac shell gives it, with a player of our own making; runs in the page */
export const macShell = (player) => {
  if (window.top !== window) return
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 7 })); localStorage.setItem('hibiq.welcomed', '1')
  const no = () => Promise.resolve(null), off = () => () => {}
  // as the shell does, a new listener hears the newest line at once
  const subs = new Set(); let last = null
  window.__say = (l) => { last = l; subs.forEach((f) => f(l)) }
  window.__asked = []; window.__log = []
  window.hibiq = { shell: true, platform: 'darwin', player, log: (m) => window.__log.push(m), onNowPlaying: (cb) => { subs.add(cb); if (last) setTimeout(() => cb(last), 50); return () => subs.delete(cb) }, command: (c) => (window.__asked.push(c.cmd), Promise.resolve(true)), toggleMini() {}, expand() {}, publishStyles() {}, onShell: off, onDisplay: off, displayInfo: no, shellPrefs: no, setShellPrefs: no, onShellPrefs: off, battery: no, ytmSearch: no, ytmList: no, ytmRadio: no, deezer: no, logTail: () => Promise.resolve('') }
}
/** two official videos under names of our own, so that no lyrics site knows them */
export const SONGS = [{ videoId: 'TUVcZfQe-Kw', title: 'Quibbory Lanternook', artist: 'Nobbin Tweezle', durationMs: 203000 }, { videoId: '60ItHLz5WEA', title: 'Mossel Wimbry', artist: 'Nobbin Tweezle', durationMs: 212000 }].map((s) => ({ ...s, rawTitle: s.title, channel: s.artist, thumb: '' }))
/** YouTube's script played by a few lines that refuse every video (150), as a bot check does; each try is told to the page around it */
export const REFUSES = `window.YT = { PlayerState: { PLAYING: 1, ENDED: 0 }, Player: class { constructor(el, o) { this.o = o; setTimeout(() => o.events.onReady({ target: this }), 50); if (o.videoId) this.no() }
  no() { parent.postMessage({ asked: 1 }, '*'); setTimeout(() => this.o.events.onError({ target: this, data: 150 }), 150) } loadVideoById() { this.no() } cueVideoById() {} playVideo() {} pauseVideo() {} stopVideo() {} seekTo() {} mute() {} unMute() {} setVolume() {} setPlaybackRate() {} setOption() {} unloadModule() {}
  getCurrentTime() { return 0 } getDuration() { return 0 } getPlayerState() { return -1 } getPlaybackRate() { return 1 } getVideoData() { return { video_id: '', author: '', title: '' } } getAvailableQualityLevels() { return [] } getPlaybackQuality() { return '' } destroy() {} } }; setTimeout(() => window.onYouTubeIframeAPIReady?.(), 0)`

// What the page follows and shows, read twice a second by a test run on a Mac (watch.rs). `song` is the test's own song:
// its made-up words go where HibiQ keeps the lyrics it has found, since no lyrics site knows them.
(song) => {
  const w = (window.__hibiqWatch ??= { words: 'none', demo: false })
  if (song.words && w.words === 'none') {
    w.words = 'saving'
    const id = song.video ? `yt:${song.video}` : 'desktop:' + Array.from(`${song.title}|${song.artist}|${song.album}`).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36)
    const record = { id: 1, trackName: song.title, artistName: song.artist, albumName: song.album, duration: song.duration, instrumental: false, plainLyrics: null, syncedLyrics: song.words }
    const open = indexedDB.open('keyval-store')
    open.onupgradeneeded = () => open.result.createObjectStore('keyval')
    open.onerror = () => { w.words = `failed: ${open.error}` }
    open.onsuccess = () => {
      const t = open.result.transaction('keyval', 'readwrite')
      t.objectStore('keyval').put({ at: Date.now(), record }, `lrclib:v3:${id}`)
      t.oncomplete = () => { w.words = 'kept'; open.result.close() }
      t.onerror = () => { w.words = `failed: ${t.error}` }
    }
  }
  const p = window.__hibiqProbe?.()
  if (song.demo && p && !w.demo && document.querySelector('main.start')) {
    w.demo = true
    dispatchEvent(new Event('hibiq-demo'))
  }
  // a video named by the test plays the way a picked search result does, once its words are in place
  if (song.video && w.words === 'kept' && !w.asked && window.__hibiqSearch) {
    w.asked = true
    window.__hibiqSearch.playNow({ videoId: song.video, title: song.title, artist: song.artist, rawTitle: song.title, channel: song.artist, thumb: '', durationMs: song.duration * 1000 })
  }
  return JSON.stringify({ youtube: window.__hibiqYouTube, words: w.words, seen: document.visibilityState, origin: location.origin, ...p, media: p?.media?.appName ?? null, shown: document.querySelector('.stage')?.innerText.slice(0, 1500) ?? '' })
}

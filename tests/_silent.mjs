// Tests on someone's own computer make no sound. Chromium takes --mute-audio; WebKit has no switch, so every media element in
// every page and frame (YouTube's too) is really muted before it can start, while the page still reads back what it set.
const quiet = () => {
  const P = HTMLMediaElement.prototype, real = Object.getOwnPropertyDescriptor(P, 'muted'), vol = Object.getOwnPropertyDescriptor(P, 'volume'), said = new WeakMap()
  const hush = (el) => { real.set.call(el, true); vol.set.call(el, 0) }
  const of = (el) => { if (!said.has(el)) said.set(el, { muted: el.defaultMuted, volume: 1 }); return said.get(el) }
  Object.defineProperty(P, 'muted', { configurable: true, enumerable: true, get() { return of(this).muted }, set(v) { of(this).muted = !!v; hush(this) } })
  Object.defineProperty(P, 'volume', { configurable: true, enumerable: true, get() { return of(this).volume }, set(v) { of(this).volume = +v; hush(this) } })
  for (const name of ['play', 'load']) { const f = P[name]; P[name] = function () { hush(this); return f.apply(this, arguments) } }
  for (const ev of ['loadstart', 'loadedmetadata', 'play', 'playing']) document.addEventListener(ev, (e) => e.target instanceof HTMLMediaElement && hush(e.target), true)
  new MutationObserver(() => document.querySelectorAll('audio, video').forEach(hush)).observe(document, { childList: true, subtree: true })
  // sounds a page makes itself end nowhere
  for (const k of ['AudioContext', 'webkitAudioContext']) if (window[k]) window[k] = class { constructor() { throw new Error('silent test: no AudioContext') } }
  if (window.speechSynthesis) window.speechSynthesis.speak = () => {}
  /** how loud anything here really is, for the test to look at */
  window.__loud = () => [...document.querySelectorAll('audio, video')].filter((el) => !real.get.call(el) || vol.get.call(el) > 0).length
}
/** for a page or a context, before it opens anything. HibiQ's own player is at volume 0 as well */
export async function silent(where) {
  await where.addInitScript(quiet)
  await where.addInitScript(() => { try { if (window.top === window) localStorage.setItem('hibiq.search-volume', '0') } catch { /* no storage here */ } })
}
/** elements that could be heard, in every frame of these pages: has to be 0 */
export const loud = async (...pages) => (await Promise.all(pages.flatMap((p) => p.frames()).map((f) => f.evaluate(() => window.__loud?.() ?? 99).catch(() => 0)))).reduce((a, x) => a + x, 0)

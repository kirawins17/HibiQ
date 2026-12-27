// Shared bits for tests/kulosa.mjs: put the app on "KU LO SA (with Camila Cabello)" at any second, through
// the dev-only store handles (window.__playback, the clock module), with invented lines (no real lyrics).
export const COLLAB = { id: 'test:kulosa-collab', title: 'KU LO SA (with Camila Cabello)', artist: 'Oxlade', album: 'Test', durationMs: 148_800 }
export const SOLO = { id: 'test:kulosa-solo', title: 'KU LO SA', artist: 'Oxlade', album: 'Test', durationMs: 150_000 }
export const OTHER = { id: 'test:other', title: 'Glasshouse Hours', artist: 'HibiQ demo', album: 'Test', durationMs: 96_000 }

const WORDS = ['silver', 'coat', 'in', 'the', 'wind', 'paper', 'moon', 'over', 'quiet', 'street', 'hold', 'the', 'chain', 'let', 'it', 'swing', 'under', 'lamps', 'we', 'keep', 'walking', 'slow']
/** invented lines every 3.2 s, one starting at 90.35 s (where the lyric record puts the first line of the edit), a backing line now and then */
export function fakeLines() {
  const lines = []
  let t = 8000
  let i = 0
  while (t < 146_000) {
    if (t < 90_350 && t + 3225 > 90_350) t = 90_350 - 3225
    const n = 3 + (i % 5)
    const ws = Array.from({ length: n }, (_, k) => WORDS[(i * 3 + k) % WORDS.length])
    const back = i % 7 === 6
    const text = back ? `(${ws.slice(0, 2).join(' ')})` : ws.join(' ')
    const dur = 2600
    const words = text.split(' ').map((w, k, a) => ({ text: w, start: t + (k * dur) / a.length, end: t + ((k + 1) * dur) / a.length }))
    lines.push({ index: i, start: t, end: t + dur, text, words, kind: back ? 'backing' : 'main' })
    t += 3225
    i++
  }
  return lines
}

export async function boot(p) {
  await p.evaluate(async () => {
    const mod = (re, fb) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => re.test(n)).pop(); return import(u ?? fb) }
    window.__k = { clock: (await mod(/\/src\/core\/clock\.ts/, '/src/core/clock.ts')).clock, eggs: await mod(/\/src\/core\/eggs\.ts/, '/src/core/eggs.ts'), ach: await mod(/\/src\/core\/achievements\.ts/, '/src/core/achievements.ts') }
  })
}

/** play `track` from `sec` (lyrics: 'ready' with the fake lines, or 'loading' / 'none') */
export async function play(p, track, sec, lyrics = 'ready', playing = true) {
  await p.evaluate(({ track, sec, lyrics, lines, playing }) => {
    const lz = lyrics === 'ready' ? { status: 'ready', lyrics: { lines, timing: 'word', instrumental: false, source: 'demo' } } : { status: lyrics }
    window.__playback.getState().set({ mode: 'demo', transport: null, notice: null, track, lyrics: lz, playing })
    window.__k.clock.sync(sec * 1000, playing, performance.now(), true)
  }, { track, sec, lyrics, lines: fakeLines(), playing })
}
export const seek = (p, sec, playing) => p.evaluate(({ sec, playing }) => { const c = window.__k.clock; c.sync(sec * 1000, playing ?? c.isPlaying(), performance.now(), true); window.__playback.getState().set({ playing: playing ?? c.isPlaying() }) }, { sec, playing })
export const songAt = (p) => p.evaluate(() => window.__k.clock.position() / 1000)

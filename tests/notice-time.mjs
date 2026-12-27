// How long each notice under the top bar can really be read: from the moment it stands still at full
// opacity until the venom reaches for it (or it fades). Every one that leaves by itself gets 3 seconds;
// one the listener answers or closes goes at once. Runs in normal and reduced motion.
//   node tests/notice-time.mjs [url] [picture folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:5341', pics = 'reference/notice-time'] = process.argv.slice(2)
mkdirSync(pics, { recursive: true })
const NEED = 3000
let bad = 0
const check = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const errs = []

async function open(reduced) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })).newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/^https?:\/\/[^/]*(lrclib|itunes|deezer|youtube|ytimg)/, (r) => r.abort())
  await p.addInitScript(() => {
    if (parent !== window) return
    performance.setResourceTimingBufferSize(5000)
    window.WebSocket = class extends EventTarget { send() {} close() {} } // the dev server may not reload the page halfway
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, player: 'bar', style: 'karaoke', autoHide: false }, version: 6 }))
    // every frame: which notice stands, with which words, since when. One entry for each run of the same words.
    const seen = (window.__seen = [])
    window.__wrong = []
    const last = new Map()
    const KINDS = { toast: '.toast:not(.mash-ask)', lyrics: '.lyrics-pill', mix: '.mixpill', ask: '.mash-ask', radio: '.island:not(.lyrics-pill):not(.game-prompt)', room: '.room-banner', source: '.notice' }
    const look = () => {
      const now = performance.now()
      const live = new Set()
      for (const [kind, q] of Object.entries(KINDS)) for (const e of document.querySelectorAll(q)) {
        const s = getComputedStyle(e), box = e.getBoundingClientRect(), col = e.closest('.notices')
        if (e.style.pointerEvents === 'none') continue // the venom has it, or it fades
        const m = new DOMMatrix(s.transform === 'none' ? '' : s.transform)
        const was = last.get(e)
        const still = +s.opacity > 0.99 && (!col || +getComputedStyle(col).opacity > 0.99) && Math.abs(m.a - 1) < 0.015 && Math.abs(m.d - 1) < 0.015 && Math.abs(m.f) < 1 && !!was && Math.abs(was.top - box.top) < 0.6
        const text = e.innerText.replace(/\s+/g, ' ').trim()
        let r = was?.r
        if (!r || r.text !== text) seen.push((r = { kind, text, from: 0, to: 0, gap: 0 }))
        r.gap = Math.max(r.gap, now - (r.at ?? now)); r.at = now
        if (still) { r.from ||= now; r.to = now }
        last.set(e, { top: box.top, r })
        live.add(e)
        const title = window.__playback?.getState().track?.title
        if (kind === 'lyrics' && title && !text.includes(title) && !/shifted/.test(text)) window.__wrong.push(`${text} during ${title}`)
      }
      for (const e of last.keys()) if (!live.has(e)) last.delete(e)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await demo(p).click({ timeout: 60000 })
  await p.waitForTimeout(2000)
  await p.evaluate(async () => {
    const mod = (f) => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(f)); return import(u ?? f) }
    window.__m = { toast: await mod('/src/state/toast.ts'), bare: await mod('/src/state/bare.ts'), player: await mod('/src/ui/search/player.ts'), radio: await mod('/src/core/radio.ts'), room: await mod('/src/core/room.ts'), intro: await mod('/src/state/introNote.ts') }
    const words = window.__playback.getState().lyrics
    /** a made-up song, looked up for `ms` */
    window.__song = (title, status = 'ready', ms = 0, note = null) => {
      const track = { id: `t:${title}`, title, artist: 'Nobody', album: '', durationMs: 200000 }
      const answer = status === 'ready' ? words : { status }
      window.__playback.setState({ track, lyrics: { status: 'loading' } })
      // session.ts sets the two in this order, one right after the other
      setTimeout(() => { if (note) window.__m.intro.useIntroNote.setState({ note }); window.__playback.setState({ lyrics: answer }) }, ms)
    }
  })
  await p.mouse.move(640, 600)
  return p
}
const all = (p) => p.evaluate(() => window.__seen.map((r) => ({ kind: r.kind, text: r.text, ms: Math.round(r.to - r.from), gap: Math.round(r.gap), from: r.from, to: r.to })))
const wait = (p, ms) => p.waitForTimeout(ms)

/** each case has a page of its own */
const CASES = {
  async 'one pop-up'(p, say) {
    await p.evaluate(() => window.__m.toast.showToast('Saved'))
    await wait(p, 1200); await p.screenshot({ path: `${pics}/${say.at}-toast.png`, clip: { x: 340, y: 0, width: 600, height: 200 } })
    await wait(p, 5000)
    const [t] = await all(p)
    say.time('one pop-up', t)
  },
  async 'two pop-ups'(p, say) {
    await p.evaluate(() => window.__m.toast.showToast('The first one'))
    await wait(p, 700)
    await p.evaluate(() => window.__m.toast.showToast('The second one'))
    await wait(p, 10500)
    const r = (await all(p)).filter((x) => x.kind === 'toast')
    say.time('first of two pop-ups', r[0]); say.time('second of two pop-ups', r[1])
    say.ok(r.length === 2 && r[0].to < r[1].from, `${say.at}: the second comes after the first has gone`)
  },
  async 'a pile and a toggle'(p, say) {
    await p.evaluate(() => ['One', 'Two', 'Three', 'Four', 'Five'].forEach((t) => window.__m.toast.showToast(`Number ${t}`)))
    await wait(p, 15500)
    const pile = (await all(p)).filter((x) => x.kind === 'toast')
    say.ok(pile.map((x) => x.text).join() === 'Number One,Number Four,Number Five', `${say.at}: five at once: ${pile.map((x) => x.text).join(', ')}`)
    pile.forEach((x) => say.time(`piled up: ${x.text}`, x))
    for (let i = 0; i < 5; i++) { await p.evaluate((on) => window.__m.toast.showToast(`Reduced motion ${on ? 'on' : 'off'}`), i % 2 === 0); await wait(p, 160) }
    const n = await p.locator('.toast').count()
    await wait(p, 5500)
    const t = (await all(p)).filter((x) => x.text.startsWith('Reduced')).at(-1)
    say.ok(n === 1 && t.text === 'Reduced motion on' && !(await p.locator('.toast').count()), `${say.at}: a toggle pressed five times is one pop-up with the last answer`)
    say.time('toggle, last words', t)
  },
  async 'lyrics'(p, say) {
    await p.evaluate(() => window.__song('Paper Boats', 'ready', 500))
    await wait(p, 1200); await p.screenshot({ path: `${pics}/${say.at}-found.png`, clip: { x: 340, y: 0, width: 600, height: 200 } })
    await wait(p, 5000)
    let r = await all(p)
    say.time('Lyrics found', r.find((x) => /found/.test(x.text)))
    // the cover coming in later is no news about the lyrics
    const n = r.length
    await p.evaluate(() => window.__playback.setState((s) => ({ track: { ...s.track, artUrl: '/thumbs/koi.webp' } })))
    await wait(p, 900)
    say.ok((await all(p)).length === n, `${say.at}: a late cover does not say Lyrics found again`)
    await p.evaluate(() => window.__song('Glass Garden', 'none', 600))
    await wait(p, 13000)
    r = await all(p)
    say.time('No lyrics available', r.find((x) => /No lyrics/.test(x.text)))
    say.ok(!r.some((x) => x.from && /Finding/.test(x.text) && x.text.includes('Glass Garden') && r.filter((y) => y.text === x.text).length > 1), `${say.at}: one capsule through the search`)
  },
  async 'song change'(p, say) {
    await p.evaluate(() => window.__song('Paper Boats', 'ready', 500))
    await wait(p, 1000)
    await p.evaluate(() => { window.__song('Tin Moon', 'ready', 50) }) // answered from the cache
    await wait(p, 5500)
    const wrong = await p.evaluate(() => [...new Set(window.__wrong)])
    say.ok(!wrong.length, `${say.at}: never a wrong song's title ${wrong.join('; ')}`)
    const r = (await all(p)).filter((x) => x.kind === 'lyrics' && x.from)
    say.time('Lyrics found, after a song change', r.at(-1))
    // no words in an instrumental: the search still says how it ended
    await p.evaluate(() => window.__song('Slow Kettle', 'instrumental', 600))
    await wait(p, 6000)
    say.time('the last words for an instrumental', (await all(p)).filter((x) => x.kind === 'lyrics').at(-1))
    // the music goes away
    await p.evaluate(() => window.__song('Last Lamp', 'ready', 500)); await wait(p, 900)
    await p.evaluate(() => window.__playback.setState({ track: null, lyrics: { status: 'idle' } })); await wait(p, 1100)
    say.ok(!(await p.locator('.lyrics-pill').count()), `${say.at}: no song, no lyrics notice`)
  },
  async 'intro shift'(p, say) {
    await p.evaluate(() => window.__song('Paper Boats', 'ready', 500, { id: 't:Paper Boats', ms: 4000, sure: true, at: Date.now() }))
    await wait(p, 10500)
    say.time('Lyrics shifted (8 s with Undo)', (await all(p)).find((x) => /shifted/.test(x.text)), 7000)
    await p.evaluate(() => window.__m.intro.useIntroNote.setState({ note: { id: 't:Paper Boats', ms: 4000, sure: true, at: Date.now() } }))
    await wait(p, 900); await p.getByRole('button', { name: 'Undo' }).click(); await wait(p, 200)
    say.ok(await p.locator('.lyrics-pill').evaluateAll((l) => l.every((e) => e.style.pointerEvents === 'none')), `${say.at}: Undo sends it away at once`)
  },
  async 'mix'(p, say) {
    const song = (id, title) => ({ qid: id, videoId: id, title, artist: 'Nobody', thumb: '/thumbs/koi.webp', durationMs: 200000 })
    const set = (s) => p.evaluate((s) => window.__m.player.usePlayer.setState(s), s)
    const A = song('a', 'Paper Boats'), B = song('b', 'Tin Moon')
    await set({ active: true, queue: [A, B], index: 0, blend: { phase: 'finding', from: A } }); await wait(p, 300)
    await set({ blend: { phase: 'off' } }); await wait(p, 5000)
    say.time('Finding your next song (found in 0.3 s)', (await all(p)).find((x) => /Finding your/.test(x.text)))
    await set({ blend: { phase: 'blending', from: A, to: B, fade: 1200, matched: true, bpm: [120, 121] } }); await wait(p, 1200)
    await set({ index: 1, blend: { phase: 'off' } }); await wait(p, 300)
    await p.screenshot({ path: `${pics}/${say.at}-mix.png`, clip: { x: 340, y: 0, width: 600, height: 200 } })
    await wait(p, 4500)
    say.time('Mixing (a 1.2 s blend)', (await all(p)).find((x) => /Mixing/.test(x.text)))
    await set({ index: 0, blend: { phase: 'finding', from: A } }); await wait(p, 900)
    await set({ blend: { phase: 'blending', from: A, to: B, fade: 1200, matched: true, bpm: [120, 121] } }); await wait(p, 1200)
    await set({ index: 1, blend: { phase: 'off' } }); await wait(p, 10500)
    say.time('Finding, then a mix right behind it: Finding', (await all(p)).filter((x) => /Finding your/.test(x.text)).at(-1))
    await set({ index: 0, blend: { phase: 'blending', from: A, to: B, fade: 1200 } }); await wait(p, 900)
    await set({ queue: [A, B, song('c', 'Glass Garden')], index: 2, blend: { phase: 'off' } }); await wait(p, 200)
    say.ok(await p.locator('.mixpill').evaluateAll((l) => l.every((e) => e.style.pointerEvents === 'none')), `${say.at}: skipped to another song: the mix notice does not name the wrong one`)
  },
  async 'mashup and radio'(p, say) {
    const ask = () => p.evaluate(() => window.__m.player.usePlayer.setState({ mashAsk: { for: 'a', key: 'k', mashup: {}, partner: {} } }))
    await ask(); await wait(p, 900)
    await p.getByRole('button', { name: 'No', exact: true }).click(); await wait(p, 200)
    say.ok(await p.locator('.mash-ask').evaluateAll((l) => l.every((e) => e.style.pointerEvents === 'none')), `${say.at}: an answered question leaves at once`)
    await p.evaluate(() => window.__m.radio.useRadio.setState({ status: 'paused', city: 'Toronto', station: { n: 'Test station', u: '' } })); await wait(p, 4500)
    say.time('radio (stays until it is stopped)', (await all(p)).find((x) => x.kind === 'radio'))
    await p.locator('.island:not(.lyrics-pill)').hover(); await wait(p, 900) // it opens under the pointer first
    await p.getByRole('button', { name: 'Turn local radio off' }).click(); await wait(p, 200)
    say.ok(await p.locator('.island:not(.lyrics-pill)').evaluateAll((l) => l.every((e) => e.style.pointerEvents === 'none')), `${say.at}: a stopped radio leaves at once`)
  },
  async 'room'(p, say) {
    const set = (s) => p.evaluate((s) => window.__m.room.useRoom.setState(s), s)
    const X = { title: 'Tin Moon', artist: 'Nobody', durationMs: 200000 }
    await set({ status: 'live', code: 'ABCDEF', members: [], mismatch: X }); await wait(p, 500)
    await set({ mismatch: null }); await wait(p, 5000)
    say.time('room: another song is on (matched after 0.5 s)', (await all(p)).find((x) => x.kind === 'room'))
    await set({ mismatch: X }); await wait(p, 900)
    await set({ status: 'idle', mismatch: null }); await wait(p, 700)
    say.ok(!(await p.locator('.room-banner').count()), `${say.at}: leaving the room takes its notice along`)
  },
  async 'everything hidden'(p, say) {
    await p.evaluate(() => window.__m.toast.showToast('Something else first')); await wait(p, 700)
    await p.mouse.move(640, 40) // the pointer rests right where the hint comes
    await p.evaluate(() => window.__m.bare.setBare(true)); await wait(p, 1500)
    await p.screenshot({ path: `${pics}/${say.at}-hint.png` })
    await wait(p, 4000)
    say.time('Press H to bring it back', (await all(p)).find((x) => /Press H/.test(x.text)))
    say.ok(await p.evaluate(() => getComputedStyle(document.querySelector('.notices')).visibility === 'hidden' && !document.querySelector('.toast')), `${say.at}: and the hint clears, with the pointer on it`)
    await p.evaluate(() => { window.__m.bare.setBare(false); window.__m.bare.setBare(true) }); await wait(p, 900)
    await p.evaluate(() => window.__m.bare.setBare(false)); await wait(p, 1200)
    say.ok(!(await p.locator('.toast').count()), `${say.at}: H again takes the hint away at once`)
  },
  async 'source note'(p, say) {
    await p.evaluate(() => window.__playback.setState({ notice: 'This player is not reporting its position' })); await wait(p, 400)
    await p.evaluate(() => window.__playback.setState({ notice: null })); await wait(p, 5000)
    say.time('note from the music source (gone after 0.4 s)', (await all(p)).find((x) => x.kind === 'source'))
  },
}
const only = process.env.ONLY
const jobs = ['normal', 'reduced'].flatMap((at) => Object.entries(CASES).filter(([n]) => !only || n.includes(only)).map(([name, run]) => async () => {
  for (let go = 1; ; go++) {
    const out = []
    let jam = 0 // the longest frame during a notice that came out too short
    const ok = (c, m) => out.push([c, m])
    const time = (what, r, need = NEED) => {
      ok((r?.ms ?? 0) >= need, `${at}: ${what}: readable for ${r?.ms ?? 0} ms`)
      if ((r?.ms ?? 0) < need) jam = Math.max(jam, r?.gap ?? 0)
    }
    const p = await open(at === 'reduced')
    await run(p, { at, time, ok }).catch((e) => ok(false, `${at}: ${name} stopped: ${e.message.split('\n')[0]}`))
    await p.context().close()
    // a page that stood still for a while (this PC was busy) says nothing about the times: once more
    if (jam > 150 && go < 3) { console.log(`     ${at}: ${name}: the page stuttered (${Math.round(jam)} ms), once more`); continue }
    return out.forEach(([c, m]) => check(c, m))
  }
}))
// three pages at a time: more, and the pages stutter and the times say nothing
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()() }))
check(!errs.length, `no page errors ${[...new Set(errs)].join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)

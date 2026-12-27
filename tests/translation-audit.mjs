// Audit: for every style, does the shared romanised subtitle or a style's own translation line land on the lyric?
// Loads tests/fixtures/tokyo-drift.lrc, jumps to the 'This is Tokyo' line (kana plus two translation lines),
// reports DOM text rects that overlap .romanised p or each other, and saves reference/audit/<id>.png to look at.
//   URL=http://127.0.0.1:5180 node tests/translation-audit.mjs [styleId ...]
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
const URL = process.env.URL ?? 'http://127.0.0.1:5180'
mkdirSync('reference/audit', { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ALL = 'reel notify lock drive pass ladder karaoke editorial kinetic neon aurora constellation branches typegarden code paint particles depth vinyl koi caredit punch'.split(' ')
const ids = process.argv.length > 2 ? process.argv.slice(2) : ALL
for (const id of ids) {
  let ctx, p
  // an HMR reload from another editor can drop the page back to the start: try again
  for (let tries = 0; tries < 3; tries++) {
    ctx = await b.newContext({ viewport: { width: 1600, height: 900 } })
    p = await ctx.newPage()
    await p.addInitScript((id) => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id, romanize: true }, version: 5 })) }, id)
    await p.goto(URL)
    const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
    await ch.setFiles([resolve('tests/fixtures/tokyo-drift.lrc')])
    const got = await p.waitForFunction(() => window.__hibiqProbe?.().position > 21800 && window.__hibiqProbe().position < 25500, null, { timeout: 40000, polling: 200 }).then(() => true, () => false)
    if (got) break
    await ctx.close()
  }
  await p.waitForTimeout(1200)
  const r = await p.evaluate(() => {
    const out = []
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n; (n = w.nextNode()); ) {
      const t = n.textContent.trim(); const e = n.parentElement
      if (!t || !e || e.closest('.sr-only, script, style, .transport, .menu, [aria-hidden="true"]:not(.ed-line)') && !e.closest('.romanised')) continue
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0 || cs.display === 'none') continue
      const rg = document.createRange(); rg.selectNodeContents(n); const q = rg.getBoundingClientRect()
      if (q.width < 2 || q.height < 2 || q.bottom < 0 || q.top > innerHeight) continue
      out.push({ t: t.slice(0, 32), l: q.left, r: q.right, tp: q.top, bt: q.bottom, rom: !!e.closest('.romanised') })
    }
    return out
  })
  const rom = r.filter((x) => x.rom)
  const hits = []
  for (const a of rom) for (const c of r) if (!c.rom && a.l < c.r && a.r > c.l && a.tp < c.bt && a.bt > c.tp) hits.push(`"${a.t}" over "${c.t}"`)
  console.log(id.padEnd(14), `text nodes ${r.length}`, rom.length ? `romanised shown` : 'romanised hidden', hits.length ? 'OVERLAP ' + hits.slice(0, 3).join('; ') : 'no DOM overlap')
  await p.screenshot({ path: `reference/audit/${id}.png` })
  await ctx.close()
}
await b.close()

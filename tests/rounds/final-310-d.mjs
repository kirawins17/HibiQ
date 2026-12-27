// final-310 item 8: Code zoom and follow
import { demo } from '../_demo.mjs'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir, DANCE } from './final-310-lib.mjs'
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310g-'))
let S = await start(dd)
const sampler = () => {
  window.__zs = []; window.__zrun = true
  let prev = null
  const f = () => {
    const pane = document.querySelector('.ide-code')?.getBoundingClientRect(); const sc = document.querySelector('.ide-scroll')
    if (pane && sc) {
      const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(sc).transform); const p = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0]
      let minL = Infinity; for (const e of document.querySelectorAll('.code-row')) { const b = e.getBoundingClientRect(); if (b.bottom > pane.top && b.top < pane.bottom && b.width) minL = Math.min(minL, b.left) }
      const c = document.querySelector('.ide-crumbs')?.getBoundingClientRect(), st = document.querySelector('.ide-status')?.getBoundingClientRect()
      window.__zs.push({ s: p[0], x: p[4], y: p[5], minL: minL - pane.left, paneL: pane.left, crumbs: c && [c.left, c.top, c.width, c.height].map(Math.round).join(), status: st && [st.left, st.top, st.width, st.height].map(Math.round).join() })
    }
    if (window.__zrun) requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}
const summarize = (zs) => {
  let jmp = 0, sj = 0; for (let i = 1; i < zs.length; i++) { jmp = Math.max(jmp, Math.abs(zs[i].x - zs[i - 1].x), Math.abs(zs[i].y - zs[i - 1].y)); sj = Math.max(sj, Math.abs(zs[i].s - zs[i - 1].s)) }
  const scales = zs.map((z) => z.s)
  return { frames: zs.length, scale: [Math.min(...scales).toFixed(2), Math.max(...scales).toFixed(2)], maxStepPx: jmp.toFixed(1), maxScaleStep: sj.toFixed(3), worstRowLeftVsPane: Math.min(...zs.map((z) => z.minL)).toFixed(1), framesCrossingLeft: zs.filter((z) => z.minL < -0.5).length, crumbsDistinct: new Set(zs.map((z) => z.crumbs)).size, statusDistinct: new Set(zs.map((z) => z.status)).size }
}
try {
  let { w, errs, setSize, shot, openMenu, closeMenu } = S
  await setSize(1280, 800)
  await w.evaluate((a) => window.__hibiqSearch.playNow(a), DANCE); await sleep(8000)
  await w.evaluate(() => window.__hibiqSetStyle('code')); await sleep(3000)
  await openMenu(); await w.getByRole('tab', { name: 'Words', exact: true }).click(); await sleep(700)
  let sw = w.getByRole('switch', { name: /Zoom and follow/i })
  console.log('switch count', await sw.count(), 'default aria-checked', await sw.getAttribute('aria-checked'))
  await shot('code-menu-text-default')
  console.log('switch within Text tab:', await w.evaluate(() => { const e = [...document.querySelectorAll('[role=switch]')].find((x) => /Zoom and follow/i.test(x.getAttribute('aria-label') || x.innerText)); return !!e?.closest('[role=tabpanel]') && document.querySelector('[role=tab][aria-selected=true]')?.textContent })) 
  await sw.click(); await sleep(400); console.log('after click', await sw.getAttribute('aria-checked'))
  await closeMenu()
  for (const [sx, sy] of [[1280, 800], [900, 600]]) {
    await setSize(sx, sy); await sleep(1500)
    await w.evaluate(sampler); await sleep(16000)
    const zs = await w.evaluate(() => { window.__zrun = false; return window.__zs })
    await shot(`code-zoom-${sx}x${sy}`)
    console.log('ZOOM', sx, sy, JSON.stringify(summarize(zs)))
  }
  // reduced motion
  await w.emulateMedia({ reducedMotion: 'reduce' }); await sleep(2500)
  await w.evaluate(sampler); await sleep(6000)
  const zr = await w.evaluate(() => { window.__zrun = false; return window.__zs }); await shot('code-zoom-reduced')
  console.log('ZOOM reduced', JSON.stringify(summarize(zr)), 'app.reduced', await w.evaluate(() => !!document.querySelector('.app.reduced')))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('errors', JSON.stringify(errs.filter((e) => !/plugins|503|pagead|ERR_FAILED|compute-pressure/.test(e))))
  await S.close()
  // persistence
  S = await start(dd); ({ w, setSize, openMenu, closeMenu, shot } = S)
  await setSize(1280, 800); await demo(w).click(); await sleep(4000)
  await w.evaluate(() => window.__hibiqSetStyle('code')); await sleep(2500)
  await openMenu(); await w.getByRole('tab', { name: 'Words', exact: true }).click(); await sleep(700)
  sw = w.getByRole('switch', { name: /Zoom and follow/i }); console.log('after restart aria-checked', await sw.getAttribute('aria-checked'))
  await sw.click(); await sleep(300); console.log('toggled off', await sw.getAttribute('aria-checked'))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }

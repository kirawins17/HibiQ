import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'circle', weatherCity: 'Toronto' }, version: 5 })) } })
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.waitForTimeout(1500)
await p.evaluate(() => {
  const h = window.__hibiqHistory
  const cur = h.getState().list
  h.setState({ list: [...cur, { id: 'a', title: 'Midnight City', artist: 'M83' }, { id: 'b', title: 'Redbone', artist: 'Childish Gambino' }, { id: 'c', title: 'Do I Wanna Know?', artist: 'Arctic Monkeys' }, { id: 'd', title: 'Heartbeats', artist: 'The Knife' }] })
})
await p.mouse.move(800, 400); await p.waitForTimeout(800)
await p.screenshot({ path: 'reference/shot-circle-q.png' })
await p.getByRole('button', { name: /Pause|Play/ }).first().click()
console.log(errs.join('\n') || 'no errors')
await b.close()

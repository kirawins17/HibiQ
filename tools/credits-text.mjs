// HibiQ Credits.txt, written from the app's own Credits page.      node tools/credits-text.mjs <file> [dev server]
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const [out, url = 'http://127.0.0.1:5341'] = process.argv.slice(2)
const b = await chromium.launch(), p = await b.newPage(); await p.route(/__nowplaying/, (r) => r.abort()); await p.goto(url)
const text = await p.evaluate(async () => {
  const [{ STYLE_CREDITS, OTHER_CREDITS }, { STYLES }] = await Promise.all([import('/src/ui/credits.ts'), import('/src/styles/index.ts')])
  const one = (title, c) => [title, ...c.who.map((w) => `  ${w.name}${w.href ? `  ${w.href}` : ''}`), `  ${c.note}`, ''].join('\n')
  return ['HibiQ 0.2.7: credits', '', 'Thank you to everyone here.', '', 'STYLES', '', ...STYLES.map((s) => one(s.name, STYLE_CREDITS[s.id])), 'SONGS, SOUNDS, TYPE AND CODE', '', ...OTHER_CREDITS.map((g) => one(g.title, g.credit))].join('\n')
})
await b.close(); writeFileSync(out, text.replace(/\n/g, '\r\n')); console.log(text.split('\n').length, 'lines', /Rick Astley/.test(text), /[\u2013\u2014]/.test(text))

// Real YouTube in a browser -> Windows media controls -> HibiQ's bridge -> clean song + artist.
// The video plays MUTED in a window parked off-screen, so nothing is heard.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const ctx = await chromium.launchPersistentContext('', { headless: false, channel: 'msedge', args: ['--window-position=-2400,0', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
const p = ctx.pages()[0] ?? (await ctx.newPage())
await p.goto('https://www.youtube.com/watch?v=4NRXx6U8ABQ') // The Weeknd - Blinding Lights (Official Video)
await p.waitForTimeout(6000)
await p.evaluate(() => { const v = document.querySelector('video'); if (v) { v.muted = true; void v.play() } })
await p.waitForTimeout(4000)
// start the bridge like HibiQ does (stdin kept open) and take its first status line
const msg = await new Promise((resolve, reject) => {
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/smtc-bridge.ps1', '-App', 'Edge'], { stdio: ['pipe', 'pipe', 'inherit'] })
  let buf = ''
  ps.stdout.on('data', (d) => {
    buf += d
    const line = buf.split(/\r?\n/).find((l) => l.trim().startsWith('{') && l.includes('"title"'))
    if (line) { ps.kill(); resolve(JSON.parse(line)) }
  })
  setTimeout(() => { ps.kill(); reject(new Error('no media session seen: ' + buf.slice(0, 300))) }, 20000)
})
console.log('bridge saw:', JSON.stringify({ app: msg.appName, title: msg.title, artist: msg.artist }))
const { parseVideoTitle, isVideoSource } = await import('../src/core/lyrics/videoTitle.ts')
console.log('video source:', isVideoSource(msg.appId ?? '', msg.appName ?? ''), '-> parsed:', JSON.stringify(parseVideoTitle(msg.title, msg.artist)))
await ctx.close()

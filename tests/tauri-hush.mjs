// The "pause other players" command goes page > shell > bridge script in the built app. The bridge is
// held to a player that doesn't exist, so nothing on this PC is touched.
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await sleep(2500)
const r = await w.evaluate(async () => {
  const lines = []
  const off = window.hibiq.onNowPlaying((l) => lines.push(l))
  for (let i = 0; i < 40 && !lines.length; i++) await new Promise((r) => setTimeout(r, 300))
  const sent = await window.hibiq.command({ cmd: 'hush' })
  await new Promise((r) => setTimeout(r, 2500))
  off()
  return { sent, acks: lines.filter((l) => /"ack"/.test(l)), n: lines.length }
})
await app.close()
console.log(JSON.stringify(r))
console.log(r.sent === true ? 'PASS' : 'FAIL', 'hush is accepted by the shell')
process.exit(r.sent === true ? 0 : 1)

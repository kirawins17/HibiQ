// Development: start Vite in-process, then launch Electron pointed at it. Ctrl+C stops both.
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'vite'

const server = await createServer({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)) })
await server.listen()
const url = `http://127.0.0.1:${server.config.server.port}`
const electron = createRequire(import.meta.url)('electron') // path to the binary
const child = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, HIBIQ_DEV_URL: url } })
child.on('exit', async (code) => {
  await server.close()
  process.exit(code ?? 0)
})

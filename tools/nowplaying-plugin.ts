/**
 * Vite plugin: the Windows media bridge for the browser build (`vite` and `vite preview`).
 * GET  /__nowplaying      Server-Sent Events: a hello with a per-server token, then bridge lines.
 * POST /__nowplaying/cmd  playback commands; same-origin only and must carry the token.
 * The Electron app uses the same bridge over IPC instead.
 */
import { randomBytes } from 'node:crypto'
import type { Connect, Plugin } from 'vite'
import { createBridge } from './bridge.mjs'

export function nowPlaying(): Plugin {
  const bridge = createBridge({ app: process.env.HIBIQ_BRIDGE_APP || '' })
  const token = randomBytes(18).toString('base64url')

  const handler: Connect.NextHandleFunction = (req, res, next) => {
    if (!req.url?.startsWith('/__nowplaying')) return next()
    if (!bridge.supported) {
      res.statusCode = 501
      return res.end('The media bridge needs Windows')
    }

    if (req.url.startsWith('/__nowplaying/cmd')) {
      const host = req.headers.host ?? ''
      const origin = req.headers.origin ?? ''
      const sameOrigin = origin === `http://${host}` && /^(127\.0\.0\.1|\[::1\]|localhost)(:\d+)?$/.test(host)
      if (req.method !== 'POST' || !sameOrigin || req.headers['x-hibiq-token'] !== token) {
        res.statusCode = 403
        return res.end('forbidden')
      }
      let body = ''
      req.on('data', (c) => {
        body += c
        if (body.length > 2048) req.destroy()
      })
      req.on('end', () => {
        let ok = false
        try {
          ok = bridge.command(JSON.parse(body))
        } catch {
          ok = false
        }
        res.statusCode = ok ? 204 : 400
        res.end()
      })
      return
    }

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
    res.write('retry: 2000\n\n')
    res.write(`data: ${JSON.stringify({ type: 'hello', token })}\n\n`)
    const unsubscribe = bridge.subscribe((line: string) => res.write(`data: ${line}\n\n`))
    req.on('close', unsubscribe)
  }

  return {
    name: 'hibiq-nowplaying',
    configureServer: (s) => void s.middlewares.use(handler),
    configurePreviewServer: (s) => void s.middlewares.use(handler),
  }
}

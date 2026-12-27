// Optional: link the owner's YouTube account (read-only) so the mix can learn from their liked
// videos. Only runs when the owner typed their own Google OAuth "Desktop app" client ID into
// HibiQ; HibiQ never creates Google Cloud credentials. Installed-app flow with PKCE and a
// loopback redirect on 127.0.0.1 (a random free port), scope youtube.readonly only. The tokens
// go back to the page, which keeps them in its own local storage on this PC.
import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'

const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly'

/** opens the consent page in the browser; resolves with the token response or { error } */
export function linkYouTube({ clientId, clientSecret }, openExternal, fetchImpl = fetch) {
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId ?? '')) return Promise.resolve({ error: 'That does not look like a Google OAuth client ID.' })
  const verifier = b64url(randomBytes(48))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  const state = b64url(randomBytes(16))
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (u.pathname !== '/') return res.writeHead(404).end()
      const done = (msg) => {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>HibiQ</title><p style="font:16px system-ui;padding:2em">${msg} You can close this tab.</p>`)
        server.close()
      }
      if (u.searchParams.get('state') !== state || !u.searchParams.get('code')) {
        done('YouTube was not linked.')
        return resolve({ error: u.searchParams.get('error') ?? 'cancelled' })
      }
      try {
        const r = await fetchImpl('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}), code: u.searchParams.get('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect }),
        })
        const j = await r.json()
        done(j.access_token ? 'YouTube is linked to HibiQ.' : 'YouTube was not linked.')
        resolve(j.access_token ? { access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in } : { error: j.error ?? 'token' })
      } catch {
        done('YouTube was not linked.')
        resolve({ error: 'network' })
      }
    })
    let redirect = ''
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}/`
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent' })
      void openExternal(`https://accounts.google.com/o/oauth2/v2/auth?${q}`)
    })
    // give up after 5 minutes
    setTimeout(() => { server.close(); resolve({ error: 'timeout' }) }, 300_000).unref()
  })
}

/** a fresh access token from the refresh token */
export async function refreshYouTube({ clientId, clientSecret, refreshToken }, fetchImpl = fetch) {
  try {
    const r = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}), refresh_token: refreshToken, grant_type: 'refresh_token' }),
    })
    const j = await r.json()
    return j.access_token ? { access_token: j.access_token, expires_in: j.expires_in } : { error: j.error ?? 'token' }
  } catch {
    return { error: 'network' }
  }
}

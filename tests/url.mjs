// One place where browser tests learn which HibiQ to open. Order: a URL on the command line
// (node tests/x.mjs http://127.0.0.1:5196), then BASE, URL or HIBIQ_URL, then PORT on 127.0.0.1,
// then the Vite default 5173. Always returned without a trailing slash.
export function baseUrl(fallbackPort = 5173) {
  const arg = process.argv.slice(2).find((a) => /^https?:\/\//.test(a))
  const env = process.env.BASE || process.env.URL || process.env.HIBIQ_URL
  const raw = arg || env || `http://127.0.0.1:${process.env.PORT || fallbackPort}`
  return raw.replace(/\/+$/, '')
}

export const BASE = baseUrl()
/** Positional arguments that are not the URL (style ids, seconds, modes). */
export const args = process.argv.slice(2).filter((a) => !/^https?:\/\//.test(a))

import { useEffect, useState } from 'react'

/** what to cut off each side of a picture to leave only the cover, as fractions of its size */
export type Box = { t: number; r: number; b: number; l: number }

const N = 100
const near = (a: number, b: number) => Math.abs(a / b - 1) < 0.09

/**
 * Players do not always hand over a clean cover: video thumbnails carry black bars, and Windows' media picture can
 * be a smaller cover on a black, coloured or see-through square, sometimes with the player's logo in a strip under
 * it. Finds the cover in an `n` by `n` sample of a picture `aspect` wide; null when there is nothing to cut.
 */
export function artBox(d: ArrayLike<number>, n: number, aspect: number): Box | null {
  const at = (x: number, y: number) => (y * n + x) * 4
  const corners = [at(1, 1), at(n - 2, 1), at(1, n - 2), at(n - 2, n - 2)]
  const same = (i: number, j: number) => (d[i + 3] < 40 && d[j + 3] < 40) || (d[i + 3] >= 40 && d[j + 3] >= 40 && Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])) < 22)
  if (!corners.every((c) => same(c, corners[0]))) return null
  const pad = (x: number, y: number) => same(at(x, y), corners[0])
  const rowFill = (y: number, x0 = 0, x1 = n) => { let k = 0; for (let x = x0; x < x1; x++) k += +!pad(x, y); return k / (x1 - x0) }
  const colFill = (x: number, y0: number, y1: number) => { let k = 0; for (let y = y0; y < y1; y++) k += +!pad(x, y); return k / (y1 - y0) }

  // the tallest block of rows with something in them is the cover; a logo strip is a shorter one
  let y0 = 0, y1 = 0
  for (let y = 0, from = -1; y <= n; y++) {
    const on = y < n && rowFill(y) > 0.03
    if (on && from < 0) from = y
    if (!on && from >= 0) { if (y - from > y1 - y0) [y0, y1] = [from, y]; from = -1 }
  }
  if (y1 - y0 < n * 0.5) return null
  let x0 = 0, x1 = n
  while (x0 < x1 && colFill(x0, y0, y1) <= 0.03) x0++
  while (x1 > x0 && colFill(x1 - 1, y0, y1) <= 0.03) x1--
  if (x1 - x0 < n * 0.5 || (x1 - x0 === n && y1 - y0 === n)) return null

  // a picture on padding has straight, filled sides and a known shape; a drawing on a plain sleeve does not
  const solid = [y0 && rowFill(y0 + 1, x0, x1), y1 < n && rowFill(y1 - 2, x0, x1), x0 && colFill(x0 + 1, y0, y1), x1 < n && colFill(x1 - 2, y0, y1)]
  if (solid.some((f) => typeof f === 'number' && f > 0 && f < 0.7)) return null
  const shape = ((x1 - x0) / (y1 - y0)) * aspect
  if (![1, 4 / 3, 16 / 9].some((s) => near(shape, s)) || Math.abs(x0 - (n - x1)) > n * 0.04) return null

  // the outermost sample is half padding, so it goes too
  const cut = (v: number) => (v ? (v + 1) / n : 0)
  return { t: cut(y0), r: cut(n - x1), b: cut(n - y1), l: cut(x0) }
}

const known = new Map<string, Box | null>()

/** only the player's own picture and video thumbnails: a looked-up sleeve with a plain border is meant to have it */
const suspect = (url: string) => /^data:image\/(?!svg\+xml;charset)|^https:\/\/i\d*\.ytimg\.com\//.test(url)

export function findArtBox(img: HTMLImageElement, url: string): Box | null {
  if (!suspect(url)) return null
  const hit = known.get(url)
  if (hit !== undefined) return hit
  let box: Box | null = null
  try {
    const c = document.createElement('canvas')
    c.width = c.height = N
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0, N, N)
    box = artBox(g.getImageData(0, 0, N, N).data, N, img.naturalWidth / Math.max(1, img.naturalHeight))
  } catch { /* a picture the page may not read is shown whole */ }
  if (known.size > 60) known.clear()
  known.set(url, box)
  return box
}

/** the style that shows only the cover inside `url`'s picture; works with any object-fit */
export function useArtCrop(url?: string): React.CSSProperties | undefined {
  const [, bump] = useState(0)
  const box = url ? known.get(url) : undefined
  useEffect(() => {
    if (!url || known.has(url) || !suspect(url)) return
    let live = true
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => { if (live && findArtBox(im, url)) bump((n) => n + 1) }
    im.src = url
    return () => { live = false }
  }, [url])
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`
  return box ? ({ objectViewBox: `inset(${pc(box.t)} ${pc(box.r)} ${pc(box.b)} ${pc(box.l)})` } as React.CSSProperties) : undefined
}

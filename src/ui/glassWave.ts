/** One album switch's wave: where it starts, how it leans and what its bands look like. Never the same twice. */
export interface GlassWave {
  /** 0..7, the way the wave travels in steps of 45 degrees: 0 to the right, 2 down, 4 left, 6 up */
  dir: number
  /** the exact heading in degrees, a little off the step */
  angle: number
  /** the heading as a unit vector */
  ux: number
  uy: number
  /** turbulence: swells lie across the heading */
  freq: string
  seed: number
  mask: string
}

export function newWave(not = -1, rand: () => number = Math.random): GlassWave {
  // never the side it came from last time
  let dir = Math.floor(rand() * 8)
  if (dir === not) dir = (dir + 3) % 8
  const angle = dir * 45 + (rand() - 0.5) * 22
  const ux = Math.cos((angle * Math.PI) / 180), uy = Math.sin((angle * Math.PI) / 180)
  // tight along the heading, long across it
  const along = 0.006 + rand() * 0.0025, across = 0.0024 + rand() * 0.0014
  const fx = Math.hypot(along * ux, across * uy), fy = Math.hypot(along * uy, across * ux)
  return { dir, angle, ux, uy, freq: `${fx.toFixed(4)} ${fy.toFixed(4)}`, seed: 1 + Math.floor(rand() * 900), mask: bandMask(rand) }
}

/** Two to four frost bands with wavy, soft edges, as a data-URL mask (white is frost). They travel along x. */
function bandMask(rand: () => number): string {
  const n = 2 + Math.floor(rand() * 3)
  const slot = 860 / n
  const edge = (x: number, amp: number) => {
    const ph = rand() * 6.28, long = 13 + rand() * 9, short = 6 + rand() * 4
    const pts: string[] = []
    for (let y = 0; y <= 100; y += 4) pts.push(`${(x + amp * Math.sin(y / long + ph) + amp * 0.35 * Math.sin(y / short + ph * 2)).toFixed(1)},${y}`)
    return pts
  }
  const paths = Array.from({ length: n }, (_, i) => {
    const width = slot * (0.42 + rand() * 0.34)
    const l = 70 + i * slot + rand() * (slot - width) * 0.8, amp = 18 + rand() * 20
    return `<path d="M${edge(l, amp).join(' L')} L${edge(l + width, amp).reverse().join(' L')} Z"/>`
  }).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 100" preserveAspectRatio="none"><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="19 3"/></filter><g fill="white" filter="url(#s)">${paths}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

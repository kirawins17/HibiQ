import { hashText, mulberry32 } from './constellationSky'

/** How one song's sign is made and hung. Seeded by the song, so it always looks the same. */
export interface SignLook {
  side: -1 | 1 // the cover floats left (-1) or right (1) of the sign when there is room beside it
  tube: 'solid' | 'outline' | 'duo' // filled tubes, hollow double-walled tubes, or words in alternating gas
  frame: 'single' | 'double' | 'open' // the tube bent around the cover
  tilt: number // degrees
  coverTilt: number
  dx: number // -1..1, how far off centre the whole set hangs
  dy: number // -1..1, how far the sign and the cover are staggered
  size: number // cover size factor
  ph: [number, number, number, number] // float phases
}

export function signLook(id: string): SignLook {
  const r = mulberry32(hashText('neon ' + id))
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]
  const span = (v: number) => (r() * 2 - 1) * v
  return {
    side: r() < 0.5 ? -1 : 1,
    tube: pick(['solid', 'outline', 'duo'] as const),
    frame: pick(['single', 'double', 'open'] as const),
    tilt: span(2.4), coverTilt: span(5), dx: span(1), dy: span(1), size: 0.88 + r() * 0.22,
    ph: [r() * 6.283, r() * 6.283, r() * 6.283, r() * 6.283],
  }
}

export interface Box { x: number; y: number; w: number; h: number } // centre and size, px
/**
 * Where the cover and the sign go in the dark above the water. Side by side when the window is wide, the
 * cover over the sign when it is not; nothing reaches the top bar or the water.
 */
export function hang(W: number, H: number, top: number, floor: number, look: SignLook): { cover: Box; sign: Box } {
  const pad = Math.max(18, W * 0.045)
  const iw = W - pad * 2, ih = Math.max(120, floor - top)
  if (W / H > 1.15) {
    const c = Math.min(ih * 0.62, iw * 0.24, 380) * look.size
    const gap = c * 0.13 + Math.max(34, iw * 0.05) // the tube stands off the cover, and both lean
    const sw = iw - c - gap
    const slack = Math.max(0, Math.min(iw * 0.05, (ih - c) / 2))
    const cx = pad + c / 2 + (look.dx + 1) * 0.5 * iw * 0.05
    const cover: Box = { x: look.side < 0 ? cx : W - cx, y: top + ih / 2 + look.dy * slack * 0.6, w: c, h: c }
    const sx = pad + c + gap + sw / 2
    return { cover, sign: { x: look.side < 0 ? sx : W - sx, y: top + ih / 2 - look.dy * ih * 0.04, w: sw, h: ih * 0.92 } }
  }
  const c = Math.min(ih * 0.4, iw * 0.46, 320) * look.size
  const gap = c * 0.2 + Math.max(18, ih * 0.05)
  return {
    cover: { x: W / 2 + look.dx * (iw - c) * 0.22, y: top + c * 0.6, w: c, h: c },
    sign: { x: W / 2, y: top + c + gap + (ih - c - gap) / 2, w: iw, h: ih - c - gap },
  }
}

/** Gentle drift of something hanging in nothing: never repeats exactly, a few pixels either way. Degrees for r. */
export function drift(sec: number, p: number, q: number, size: number) {
  return {
    x: (Math.sin(sec * 0.31 + p) * 0.6 + Math.sin(sec * 0.17 + q) * 0.4) * size * 0.011,
    y: (Math.sin(sec * 0.43 + q) * 0.65 + Math.sin(sec * 0.23 + p) * 0.35) * size * 0.014,
    r: Math.sin(sec * 0.27 + p * 1.7) * 0.55,
  }
}

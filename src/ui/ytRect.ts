/**
 * Where the YouTube video tile is, shared with the CSS of everything that must keep out of it (the
 * menu, the Ctrl+K palette, the Cast dialog). The tile (z 95) is never hidden or moved under
 * anything, so the others make room. YtTile.tsx publishes; the rules live in menu.css,
 * command-palette.css and castpanel.css. The notices do not use these variables: they measure
 * the tile on their own (Notices.tsx).
 *
 * On the document root:
 *   --yt-x, --yt-y, --yt-w, --yt-h   the tile's rect in px (0px when there is no tile)
 *   --yt-pad-l/r/t/b                 how far in from each window edge to stay, on ONE side only (0px elsewhere)
 *   data-yt-corner                   tl | tr | bl | br, absent when there is no tile
 *   data-yt-axis                     x (keep to the free side) or y (keep above or below), absent when none
 */
export interface Box { x: number; y: number; w: number; h: number }
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
export interface KeepOut { corner: Corner | ''; axis: 'x' | 'y' | ''; l: number; r: number; t: number; b: number }

const GAP = 12
const NONE: KeepOut = { corner: '', axis: '', l: 0, r: 0, t: 0, b: 0 }

/** the corner a rect sits in, by its centre */
export function cornerOfBox(box: Box, vw: number, vh: number): Corner {
  return `${box.y + box.h / 2 < vh / 2 ? 't' : 'b'}${box.x + box.w / 2 < vw / 2 ? 'l' : 'r'}` as Corner
}

/**
 * The space an overlay gives up for the tile: beside it (the whole strip from the tile's far edge to
 * the window edge) or above or below it, whichever leaves the overlay the bigger area.
 */
export function keepOut(box: Box | null, vw: number, vh: number): KeepOut {
  if (!box || box.w < 4 || box.h < 4) return NONE
  const corner = cornerOfBox(box, vw, vh)
  const left = corner.endsWith('l')
  const top = corner.startsWith('t')
  const sideX = Math.max(0, Math.min(vw, left ? box.x + box.w + GAP : vw - box.x + GAP))
  const sideY = Math.max(0, Math.min(vh, top ? box.y + box.h + GAP : vh - box.y + GAP))
  const axis = (vw - sideX) * vh >= vw * (vh - sideY) ? 'x' : 'y'
  const r = Math.round
  return axis === 'x'
    ? { corner, axis, l: left ? r(sideX) : 0, r: left ? 0 : r(sideX), t: 0, b: 0 }
    : { corner, axis, l: 0, r: 0, t: top ? r(sideY) : 0, b: top ? 0 : r(sideY) }
}

interface Root {
  style: { setProperty(k: string, v: string): void }
  setAttribute(k: string, v: string): void
  removeAttribute(k: string): void
}
/** write the tile's rect (null: no tile, or tucked away) to the document root */
export function publishKeepOut(root: Root, box: Box | null, vw = innerWidth, vh = innerHeight): KeepOut {
  const k = keepOut(box, vw, vh)
  const px = (n: number) => `${Math.round(n)}px`
  const b = k.corner ? box! : { x: 0, y: 0, w: 0, h: 0 }
  root.style.setProperty('--yt-x', px(b.x))
  root.style.setProperty('--yt-y', px(b.y))
  root.style.setProperty('--yt-w', px(b.w))
  root.style.setProperty('--yt-h', px(b.h))
  root.style.setProperty('--yt-pad-l', px(k.l))
  root.style.setProperty('--yt-pad-r', px(k.r))
  root.style.setProperty('--yt-pad-t', px(k.t))
  root.style.setProperty('--yt-pad-b', px(k.b))
  if (k.corner) { root.setAttribute('data-yt-corner', k.corner); root.setAttribute('data-yt-axis', k.axis) }
  else { root.removeAttribute('data-yt-corner'); root.removeAttribute('data-yt-axis') }
  return k
}

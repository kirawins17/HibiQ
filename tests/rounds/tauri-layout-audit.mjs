// In-page layout audit for the Tauri round tests. Runs inside the page (page.evaluate(layoutAudit, opts)).
// Compares the bounding rects of visible text and controls with each other, with the 36 px title area
// and the drawn window buttons, with the bottom player bar, with the window edges, and checks text
// that overflows or is cut off inside its own box. Returns plain data; nothing in the page changes.
export function layoutAudit(opts = {}) {
  const titleH = opts.titleH ?? 36
  const vw = innerWidth, vh = innerHeight
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, [role="button"], [role="slider"], [role="tab"], [role="switch"], [role="option"], [role="radio"], [role="checkbox"], [role="menuitem"], [role="combobox"]'
  const CHROME = '.transport, .dock-nav, .qtab-btn, .retro-deck, #hibiq-menu, .sp-sheet, .sp-queue, .toast, #menu-btn, .sp-open, .room-chip, .drive-chip, .cp-buttons, .dlg, [role="dialog"], #hibiq-caption, .connect, .mini, nav, header'
  const BARS = '.transport, .retro-deck'
  const NAV = '.dock-nav'
  const caption = document.getElementById('hibiq-caption')
  const cr = caption?.getBoundingClientRect()
  const capRect = cr && cr.width ? { l: cr.left, t: cr.top, r: cr.right, b: cr.bottom } : null

  const R = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })
  const area = (r) => Math.max(0, r.r - r.l) * Math.max(0, r.b - r.t)
  const inter = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) })
  const round = (r) => [Math.round(r.l), Math.round(r.t), Math.round(r.r - r.l), Math.round(r.b - r.t)]
  const cache = new Map()
  const cs = (e) => { let s = cache.get(e); if (!s) { s = getComputedStyle(e); cache.set(e, s) } return s }
  const opacityOf = (el) => {
    let o = 1
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = cs(e)
      if (s.display === 'none') return 0
      if (/inset\(50%/.test(s.clipPath)) return 0 // visually hidden (sr-only)
      o *= parseFloat(s.opacity)
      if (o < 0.02) return 0
    }
    return cs(el).visibility === 'hidden' ? 0 : o
  }
  const clipOf = (el) => {
    const c = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 }
    // a fixed element escapes the overflow clipping of ancestors, up to one with a transform or filter
    let escaping = cs(el).position === 'fixed'
    for (let e = el.parentElement; e && e !== document.documentElement && e !== document.body; e = e.parentElement) {
      const s = cs(e)
      if (escaping) {
        if (s.transform === 'none' && s.filter === 'none' && !/paint|layout|strict|content/.test(s.contain)) continue
        escaping = false
      }
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const b = e.getBoundingClientRect()
        if (s.overflowX !== 'visible') { c.l = Math.max(c.l, b.left); c.r = Math.min(c.r, b.right) }
        if (s.overflowY !== 'visible') { c.t = Math.max(c.t, b.top); c.b = Math.min(c.b, b.bottom) }
      }
      if (s.position === 'fixed') escaping = true
    }
    return c
  }
  const label = (el) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter((c) => c && !/^(on|off|active|open|show|is-)/.test(c)).slice(0, 2).join('.') : ''
    const a = el.getAttribute('aria-label')
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (a ? `[${a.slice(0, 30)}]` : '')
  }
  const textOf = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50)

  // text items: union of each element's own text-node line boxes
  const items = new Map()
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.nodeValue.trim()) continue
    const p = n.parentElement
    if (!p || p.closest('script, style, noscript, svg title, template')) continue
    range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5)
    if (!rects.length) continue
    let u = items.get(p)?.rect
    for (const r of rects) u = u ? { l: Math.min(u.l, r.left), t: Math.min(u.t, r.top), r: Math.max(u.r, r.right), b: Math.max(u.b, r.bottom) } : R(r)
    items.set(p, { el: p, kind: 'text', rect: u })
  }
  for (const el of document.querySelectorAll(CONTROL)) {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    items.set(el, { el, kind: 'control', rect: R(r) })
  }

  const vp = { l: 0, t: 0, r: vw, b: vh }
  const LAYER = '[role="dialog"], [aria-modal="true"], [class*="backdrop"], [class*="scrim"], [class*="overlay"], .menu-reveal, .sp-sheet, [cmdk-root], .dlg'
  // every sample point of the element is covered by a different dialog-like layer
  const coveredByLayer = (el, r) => {
    const pts = [[0.5, 0.5], [0.2, 0.25], [0.8, 0.25], [0.2, 0.75], [0.8, 0.75]]
    for (const [fx, fy] of pts) {
      const x = r.l + (r.r - r.l) * fx, y = r.t + (r.b - r.t) * fy
      const top = document.elementFromPoint(x, y)
      if (!top || top === el || el.contains(top) || top.contains(el)) return false
      const layer = top.closest(LAYER)
      if (!layer || layer.contains(el)) return false
    }
    return true
  }
  const list = []
  const vpArea = vw * vh
  for (const it of items.values()) {
    if (caption && caption.contains(it.el)) continue
    // the body of a closed <details> is not drawn, though it still reports a rect
    const det = it.el.closest('details:not([open])')
    if (det && !it.el.closest('summary')) continue
    // a click target the size of the whole stage (a "tap anywhere" layer) sits under everything by design
    if (it.kind === 'control' && area(it.rect) > 0.6 * vpArea) continue
    const op = opacityOf(it.el)
    if (op < 0.15) continue
    const clip = clipOf(it.el)
    let vis = inter(it.rect, clip)
    const own = cs(it.el)
    if (it.kind === 'text' && (own.overflowX !== 'visible' || own.overflowY !== 'visible')) vis = inter(vis, R(it.el.getBoundingClientRect()))
    if (area(vis) < 4) continue
    const onScreen = inter(vis, vp)
    if (area(onScreen) < 1) continue // fully off-screen: parked out of view on purpose
    if (coveredByLayer(it.el, onScreen)) continue // behind an open dialog, sheet or its backdrop
    it.op = op
    it.vis = vis
    it.cat = it.el.closest(CHROME) ? 'chrome' : 'stage'
    it.ctl = it.kind === 'control' || !!it.el.closest(CONTROL)
    it.text = textOf(it.el)
    list.push(it)
  }

  const issues = []
  const add = (kind, a, b, extra = {}) => issues.push({ kind, cat: a.cat, a: label(a.el), at: a.text, ar: round(a.vis), ...(b && { b: label(b.el), bt: b.text, br: round(b.vis) }), ...extra })

  // a bar counts only where it is on top: one hidden under an open menu or dialog covers nothing
  const onTop = (el, r) => [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5]].some(([fx, fy]) => {
    const t = document.elementFromPoint(r.l + (r.r - r.l) * fx, r.t + (r.b - r.t) * fy)
    return !!t && (el.contains(t) || t.contains(el))
  })
  const barsOf = (sel, kind) => [...document.querySelectorAll(sel)].filter((b) => opacityOf(b) > 0.3).map((b) => ({ el: b, kind, rect: R(b.getBoundingClientRect()) })).filter((b) => area(b.rect) > 100 && onTop(b.el, b.rect))
  const bars = [...barsOf(BARS, 'under-bottom-bar'), ...barsOf(NAV, 'under-top-nav')]

  for (const it of list) {
    const a = area(it.vis)
    // window buttons and the 36 px title area
    if (capRect && area(inter(it.vis, capRect)) > 1) add('under-window-buttons', it, null)
    else if (it.vis.t < titleH - 1 && it.kind === 'control') add('control-in-title-area', it, null)
    // bottom player bar
    for (const bar of bars) {
      if (it.op < 0.35 || bar.el.contains(it.el) || it.el.contains(bar.el)) continue
      const x = area(inter(it.vis, bar.rect))
      if (x > 0.15 * a && x > 4) add(bar.kind, it, null, { bar: label(bar.el), frac: +(x / a).toFixed(2) })
    }
    // cut by the window edge
    const out = Math.max(-it.vis.l, -it.vis.t, it.vis.r - vw, it.vis.b - vh)
    if (out > 2) add('cut-by-window-edge', it, null, { px: Math.round(out) })
  }

  // text that overflows its own box, or is cut inside it with no ellipsis
  for (const it of list) {
    if (it.kind !== 'text') continue
    const el = it.el, s = cs(el)
    if (s.display === 'inline' || el.clientWidth <= 2 || el.clientHeight <= 2) continue
    const dx = el.scrollWidth - el.clientWidth, dy = el.scrollHeight - el.clientHeight
    if (dx > 2) {
      if (s.overflowX === 'visible') add('text-overflows-box', it, null, { px: dx })
      else if (s.textOverflow !== 'ellipsis' && s.overflowX !== 'auto' && s.overflowX !== 'scroll') add('text-cut-no-ellipsis', it, null, { px: dx })
    }
    if (dy > 3 && (s.overflowY === 'hidden' || s.overflowY === 'clip') && s.webkitLineClamp === 'none' && !el.closest('[class*="marquee"],[class*="ticker"]')) add('text-cut-vertically', it, null, { px: dy })
  }

  // pairwise overlap
  const vis = list.filter((x) => x.op > 0.35)
  if (vis.length < 700) {
    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j]
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue
        const x = area(inter(a.vis, b.vis))
        if (x < 4) continue
        const small = Math.min(area(a.vis), area(b.vis))
        if (a.kind === 'text' && b.kind === 'text' && !a.ctl && !b.ctl) {
          if (a.text && a.text === b.text) continue // a glow or shadow copy of the same words
          if (x > 0.2 * small) add('text-overlaps-text', a, b, { frac: +(x / small).toFixed(2) })
        } else if (a.kind === 'control' && b.kind === 'control') {
          if (x > 0.1 * small) add('control-overlaps-control', a, b, { frac: +(x / small).toFixed(2) })
        } else {
          const t = a.kind === 'text' ? a : b, c = a.kind === 'text' ? b : a
          if (t.ctl) continue // the control's own label
          if (x > 0.2 * area(t.vis)) add('text-overlaps-control', t, c, { frac: +(x / area(t.vis)).toFixed(2) })
        }
      }
    }
  }
  return { vw, vh, dpr: devicePixelRatio, counted: list.length, issues }
}

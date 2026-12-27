import { useEffect, useMemo, useRef } from 'react'
import { quality } from '@/core/gpu'
import { lowPower } from '@/core/screen'
import { analyze } from '@/core/lyrics/analysis'
import { canvasFamily } from '@/state/settings'
import { accentColor, baseVars, textColor, useActiveIndex, useFrame, type StyleProps } from './shared'
import { buildLimbs, buildTrunk, FONT, type Twig } from './branches-geo'
import {
  BUSHY_DONE, LEAFY_DONE, barkPatterns, ease, layoutWords, paintTrunk, paintTwig, paintWord, prog, settled,
  type Anim, type Bark, type Look, type View, type Word,
} from './branches-draw'
import './branches.css'

/** a baked piece of the picture: its world rectangle and the pixels */
interface Sprite { c: HTMLCanvasElement; x: number; y: number; w: number; h: number }
/** what the painter remembers about one twig between frames */
interface Rt {
  leafAt: number | null // wall time the leaves started sprouting
  bushAt: number | null // wall time the line was sung
  wordAt: (number | null)[]
  on: number // words showing
  body: Sprite | null
  bodyBushy: boolean
  words: (Sprite | undefined)[]
  layout: Word[] | null
  cur: boolean // whether the words were laid out as the line being sung
  alpha: number
}

const bake = (V: View, box: [number, number, number, number], paint: (g: CanvasRenderingContext2D, V: View) => void): Sprite => {
  const [x0, y0, x1, y1] = box
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil((x1 - x0) * V.S))
  c.height = Math.max(1, Math.ceil((y1 - y0) * V.S))
  paint(c.getContext('2d')!, { S: V.S, tx: -x0 * V.S, ty: -y0 * V.S })
  return { c, x: x0, y: y0, w: c.width / V.S, h: c.height / V.S }
}
const blit = (g: CanvasRenderingContext2D, V: View, s: Sprite, alpha: number) => {
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalAlpha = alpha
  g.drawImage(s.c, s.x * V.S + V.tx, s.y * V.S + V.ty)
}

/**
 * Branches: the song grows as a tree. Each line is a limb off the trunk, alternating sides; a long
 * line splits into sub-branches that fork off its limb, like a real tree, so every word fits on
 * screen. Text always reads left to right. Words appear on their branch as they are sung, the limb
 * grows out from the trunk ahead of them and leaves sprout all along it. When the line has been
 * sung, its leaves swell into a full bush that grows over the words, so the lyric fades into the
 * tree. The view climbs with it.
 *
 * Drawn on one canvas. Only what is moving is painted live; settled branches are baked into
 * sprites once, and when nothing moves a frame costs nothing.
 */
export default function Branches({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const canvas = useRef<HTMLCanvasElement>(null)
  const limbs = useMemo(() => buildLimbs(lines, cues), [lines, cues])
  const trunk = useMemo(() => {
    const t = buildTrunk(limbs)
    return { body: new Path2D(t.body), roots: t.roots.map((d) => new Path2D(d)) }
  }, [limbs])

  const lean = lowPower() || quality.tier === 2
  const accent = accentColor(settings, palette)
  const look = useMemo<Look>(
    () => ({
      fills: [`color-mix(in oklab, ${accent} 45%, #6fbf73)`, `color-mix(in oklab, ${accent} 30%, #4f9a5a)`, `color-mix(in oklab, ${accent} 25%, #8fd48a)`],
      edge: 'color-mix(in oklab, #0d2a12 55%, transparent)',
      text: textColor(settings, palette),
      glow: `color-mix(in oklab, ${accent} 60%, transparent)`,
      glowPx: 10 * settings.glow,
      weight: settings.weight,
      cur: 650,
      stack: canvasFamily(settings.font),
      lean,
    }),
    [accent, settings, palette, lean],
  )

  const st = useRef({
    rt: new Map<string, Rt>(),
    bark: null as Bark | null,
    camY: NaN,
    size: '',
    safe: 132, // px above the bottom that belong to the player (and a caption)
    safeAt: -1e9,
    dirty: true,
    lastActive: -1,
    fontsReady: false,
  })
  // anything the sprites were baked from changed: start over
  useEffect(() => {
    const s = st.current
    s.rt.clear()
    s.dirty = true
    if (s.bark) return
    const img = new Image()
    img.onload = () => {
      const g = canvas.current?.getContext('2d')
      if (g) st.current.bark = barkPatterns(img, g)
      st.current.rt.clear()
      st.current.dirty = true
    }
    img.src = '/scenes/branches/bark.webp'
  }, [look, limbs])
  // words are laid out and baked only once every weight in use is loaded; then everything is redone
  useEffect(() => {
    const s = st.current
    s.fontsReady = false
    let live = true
    if (!document.fonts) { s.fontsReady = true; return }
    void Promise.all([look.weight, look.cur].map((w) => document.fonts.load(`${w} ${FONT}px ${look.stack}`, 'Streetlights hum a'))).then(() => document.fonts.ready).then(() => {
      if (!live) return
      s.fontsReady = true
      s.rt.clear()
      s.dirty = true
    })
    return () => void (live = false)
  }, [look.stack, look.weight, look.cur])

  useFrame((t) => {
    const cv = canvas.current
    const g = cv?.getContext('2d')
    const s = st.current
    if (!cv || !g) return
    const now = performance.now()
    const cw = cv.clientWidth, chh = cv.clientHeight
    if (!cw || !chh) return
    const dpr = Math.min(devicePixelRatio || 1, lean ? 1.5 : 2)
    const size = `${cw}x${chh}@${dpr}`
    if (size !== s.size) {
      s.size = size
      cv.width = Math.round(cw * dpr)
      cv.height = Math.round(chh * dpr)
      s.rt.clear()
      s.dirty = true
    }
    if (now - s.safeAt > 500) {
      s.safeAt = now
      const safe = parseFloat(getComputedStyle(cv).getPropertyValue('--bar-safe')) || 132
      if (safe !== s.safe) (s.safe = safe), (s.dirty = true)
    }
    // climb: keep the newest limb a little below the middle
    const lim = limbs[Math.max(0, active)]
    const target = -(lim?.y ?? 0) - 120 - (lim ? (lim.twigs.length - 1) * 44 : 0)
    const cur = Number.isNaN(s.camY) ? target : s.camY
    const camY = reduced || Math.abs(target - cur) < 0.4 ? target : cur + (target - cur) * 0.05
    if (camY !== s.camY || active !== s.lastActive) s.dirty = true
    s.camY = camY
    s.lastActive = active
    const k = Math.min(cw / 1400, chh / 900)
    const S = k * dpr
    const V: View = { S, tx: ((cw - 1400 * k) / 2 + 700 * k) * dpr, ty: ((chh - 900 * k) / 2 + 600 * k + camY * k) * dpr }
    const bark = s.bark

    const lo = Math.max(0, active - 5)
    const todo: { tw: Twig; rt: Rt; an: Anim; live: boolean; words: boolean; fade: number; i: number }[] = []
    const keepKeys = new Set<string>()
    for (let i = lo; i <= active + 1 && i < lines.length; i++) {
      const l = lines[i]
      limbs[i].twigs.forEach((tw, n) => {
        const key = `${i}-${n}`
        keepKeys.add(key)
        let rt = s.rt.get(key)
        if (!rt) s.rt.set(key, (rt = { leafAt: null, bushAt: null, wordAt: [], on: 0, body: null, bodyBushy: false, words: [], layout: null, cur: false, alpha: -1 }))
        // the branch shoots out first, just ahead of its first word, then the words land on it
        const grow = Math.min(1, Math.max(0, (t - tw.start + 420) / 520))
        rt.leafAt = grow >= 1 ? (rt.leafAt ?? now) : null
        const bushy = !reduced ? i < active || t > l.end + 700 : i < active
        rt.bushAt = bushy ? (rt.bushAt ?? now) : null
        const leafAge = rt.leafAt === null ? -1 : now - rt.leafAt
        const bushAge = rt.bushAt === null ? -1 : now - rt.bushAt
        let on = 0, fading = false
        tw.words.forEach((w, j) => {
          const isOn = t >= l.words[w].start - 30
          rt.wordAt[j] = isOn ? (rt.wordAt[j] ?? now) : null
          if (isOn) {
            on++
            if (now - rt.wordAt[j]! < 300) fading = true
          }
        })
        if (on !== rt.on) (rt.on = on), (s.dirty = true)
        const alpha = i <= active ? Math.max(0.45, 1 - Math.max(0, active - i) * 0.1) : 1
        if (alpha !== rt.alpha) (rt.alpha = alpha), (s.dirty = true)
        // a branch that has not started growing paints nothing, so it costs nothing
        const live = grow > 0 && (grow < 1 || leafAge < LEAFY_DONE || (bushAge >= 0 && bushAge < BUSHY_DONE))
        const fade = bushAge < 0 ? 1 : 1 - ease(prog(bushAge, 300, 1600))
        if (live || (fading && fade > 0)) s.dirty = true
        todo.push({ tw, rt, an: { grow, leafAge, bushAge, alpha: 1 }, live, words: fade > 0.002 && on > 0, fade, i })
      })
    }
    s.rt.forEach((_, key) => keepKeys.has(key) || s.rt.delete(key))
    if (!s.dirty) return
    s.dirty = false

    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.clearRect(0, 0, cv.width, cv.height)
    paintTrunk(g, V, trunk, bark)
    let bakes = 1
    for (const { tw, rt, an, live, words, fade, i } of todo) {
      const bushy = an.bushAge >= 0
      const cur = i === active
      if (an.grow <= 0) continue
      if (live) {
        paintTwig(g, V, tw, { ...an, alpha: rt.alpha }, look, bark)
      } else if (rt.body && rt.bodyBushy === bushy) {
        blit(g, V, rt.body, rt.alpha)
      } else if (bakes-- > 0) {
        const a = settled(bushy)
        rt.body = bake(V, tw.box, (c, v) => paintTwig(c, v, tw, a, look, bark))
        rt.bodyBushy = bushy
        blit(g, V, rt.body, rt.alpha)
      } else {
        // one bake per frame keeps a slow machine from hitching; this one waits a frame
        paintTwig(g, V, tw, { ...settled(bushy), alpha: rt.alpha }, look, bark)
        s.dirty = true
      }
      if (!words || !s.fontsReady) continue
      // words: layout once, one glowing sprite per word, faded in as it is sung
      // the weight (and glow) a line is laid out with is the one it is baked with, even after it stops being current
      if (!rt.layout) rt.cur = cur
      const weight = rt.cur ? look.cur : look.weight
      rt.layout ??= layoutWords(g, tw, tw.words.map((w) => lines[i].words[w].text), look, weight)
      tw.words.forEach((_, j) => {
        const at = rt.wordAt[j]
        if (at === null || at === undefined) return
        const w = rt.layout![j]
        if (!w.glyphs.length) return
        if (!rt.words[j] && bakes-- <= 0) return void (s.dirty = true)
        const sp = (rt.words[j] ??= bake(V, w.box, (c, v) => paintWord(c, v, w, { ...look, glowPx: rt.cur ? look.glowPx : 0 }, weight)))
        // an older line sinks behind the player: its words go out before they get there
        const clear = Math.min(1, Math.max(0, (chh - s.safe - ((sp.y + sp.h) * V.S + V.ty) / dpr) / 24 + 1))
        if (clear > 0) blit(g, V, sp, rt.alpha * ease(prog(now - at, 0, 260)) * fade * clear)
      })
    }
    g.globalAlpha = 1
  })

  return (
    <div className="branches" style={baseVars(settings, palette)}>
      <canvas ref={canvas} className="br-canvas" role="img" aria-label="Lyrics growing as a tree" />
    </div>
  )
}

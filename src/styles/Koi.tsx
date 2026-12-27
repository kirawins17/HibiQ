import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { levels } from '@/core/audio'
import { clock } from '@/core/clock'
import { onQuality, quality } from '@/core/gpu'
import { lowPower } from '@/core/screen'
import { baseVars, useActiveIndex, type StyleProps } from './shared'
import { BREEDS, drawFish, bodyPath, JUVENILE, layOut, makeFish, N, BEND, rebake, type Fish } from './koi/fish'
import { paintCaustics, paintFloor } from './koi/floor'
import { layoutRocks, paintRocks, type RockLayout } from './koi/rocks'
import { paintGrass } from './koi/bank'
import { createLife, makeLotus, makePad, type PadSprite } from './koi/surface'
import { clamp, rng, tick, wrap } from './koi/util'
import { createWater, type Water } from './koi/water'
import { heightAt, KINDS, packRipples, surf, type Ripple } from './koi/waves'
import { createWeeds } from './koi/weed'
import './koi.css'

interface Pellet {
  x: number
  y: number
  vx: number
  vy: number
  s: number
  born: number
  /** height on the waves, set while it floats */
  bob?: number
}


/**
 * Koi pond at night, seen from above. Up to twenty-one fish of real koi breeds (kohaku, sanke, showa,
 * tancho, gold and platinum ogon, asagi, chagoi, long-finned butterfly koi) plus two catfish, big
 * and small, swim on a bend-limited, follow-the-leader spine. Each has a baked, scaled skin in its
 * breed's pattern, with lagging, translucent fins and tail. A large rock formation, painted once in
 * the pond's own painterly style, holds the left bank. Everything is built and the GL pass warmed
 * while the pond is hidden, then the whole pond fades in at once.
 * Some swim deep (under a layer of water tint), all cast soft shadows on the floor of stones and
 * swaying weed. Moonlight shimmers on the surface, caustics play on the floor, lily pads with lotus
 * drift on top, and rings ripple out on the beat (or on the sung words when there is no audio).
 * Click or tap the water to drop a pinch of food: the fish nearby notice (the nearer, the sooner),
 * race over at about three times their cruising speed, the first to arrive eats it, and they ease
 * back to a calm cruise.
 *
 * Drawing is batched (weed, food and eyes are one path per colour) and allocation-free per frame;
 * counts and resolution follow the shared quality tier.
 */
export default function Koi({ lyrics, settings, palette, reduced }: StyleProps) {
  const active = useActiveIndex(lyrics.lines)
  const canvas = useRef<HTMLCanvasElement>(null)
  const glCanvas = useRef<HTMLCanvasElement>(null)
  const topCanvas = useRef<HTMLCanvasElement>(null)
  const props = useRef({ palette, reduced, lyrics })
  props.current = { palette, reduced, lyrics }

  useEffect(() => {
    const c = canvas.current!
    // the canvas is fully covered by the floor every frame, so it can be opaque (cheaper to composite)
    const g = c.getContext('2d', { alpha: false })!
    const glC = glCanvas.current!, top = topCanvas.current!
    // the surface layer (pads, leaves, food) sits above the water and is never refracted
    const tg = top.getContext('2d')!
    const low = lowPower()
    let dead = false
    let W = 0, H = 0, dpr = 1
    let floor: HTMLCanvasElement | ImageBitmap | null = null
    let overlayBmp: ImageBitmap | null = null
    // nothing is simulated or shown until every layer is built and the GL pass is warm
    let built = false
    let revealed = false
    let warm = 0
    const caus = paintCaustics(384)
    const overlay = document.createElement('canvas')
    // the slow background (floor, weed, caustics) lives in its own opaque canvas
    const bgC = document.createElement('canvas')
    const bgG = bgC.getContext('2d', { alpha: false })!
    let bgAt = 0
    const shadowC = document.createElement('canvas')
    const sg = shadowC.getContext('2d')!
    let causPat: CanvasPattern | null = null
    let fish: Fish[] = []
    const ripples: Ripple[] = []
    let pads: { x: number; y: number; r: number; a: number; notch: number; flower: boolean; vx: number; vy: number; spr?: PadSprite; fl?: PadSprite }[] = []
    let padShadow: HTMLCanvasElement | null = null
    // the WebGL water pass: used when there is a GPU to spare, else the 2D look below
    const water: Water | null = low ? null : createWater(glC)
    let glOn = false
    const rA = new Float32Array(64), rB = new Float32Array(64)
    const wakes: Ripple[] = []
    const lists = [ripples, wakes]
    const wantGl = () => !!water && !low && quality.tier < 2
    const dprNow = () => {
      const d = Math.min(1.75, low ? 1 : quality.dpr())
      return wantGl() ? Math.max(0.5, Math.min(d, 1600 / innerWidth)) : d
    }
    let calm = 1
    let edge = (_y: number) => 0
    let rocks: RockLayout | null = null
    const weeds = createWeeds()
    // the stones' texture (ambientCG Rock030, CC0); the pond waits for it while it is still hidden
    const rockImg = new Image()
    rockImg.src = '/scenes/koi/rock.webp'
    const pond = c.parentElement!
    const food: Pellet[] = []

    // how many of the fish, ripples this machine can afford right now
    const budget = () => (low ? 0.35 : quality.budget)
    let nFish = BREEDS.length, nWeed = 24, maxRipples = 30
    const applyBudget = () => {
      const b = budget()
      // fifteen at most, so the pond stays calm
      nFish = Math.min(15, Math.max(8, Math.round(BREEDS.length * b)))
      nWeed = Math.max(10, Math.round(24 * b))
      maxRipples = Math.max(8, Math.round(30 * b))
    }
    applyBudget()

    /** a ring spreading from a point */
    const ring = (x: number, y: number, now: number, big: boolean, kind = big ? 0 : 1, s = 1) => {
      const list = kind === 2 ? wakes : ripples
      if (list.length >= (kind === 2 ? 8 : maxRipples)) list.shift()
      list.push({ x, y, born: now, big, kind, s })
    }
    const life = createLife({
      W: () => W, H: () => H, dpr: () => dpr, edge: (y) => edge(y), reduced: () => props.current.reduced, low: () => low,
      land: (x, y, now) => ring(x, y, now, false, 4),
      lists: () => lists,
    })
    /** a ripple on the beat: nearby fish nudge their heading, but never change speed */
    const beatRipple = (x: number, y: number, now: number) => {
      ring(x, y, now, true, 3)
      for (let i = 0; i < nFish; i++) {
        const f = fish[i]
        if (Math.hypot(f.x - x, f.y - y) < W * 0.25) f.turn += Math.sign(Math.sin(Math.atan2(f.y - y, f.x - x) - f.h)) * 0.5
      }
    }
    /** pond -> leaving (swim off an edge) -> away (a while out of frame) -> entering -> pond */
    const roam = (f: Fish, dt: number, busy: boolean) => {
      f.timer -= dt
      const out = f.L * 1.3
      if (f.mode === 'pond' && f.roam && f.timer <= 0 && !busy) {
        const side = Math.floor(Math.random() * 3) // right, top, bottom: never through the rock bank
        f.goal = side === 0 ? [W + out * 2, f.y + (Math.random() - 0.5) * H * 0.4] : [f.x + (Math.random() - 0.3) * W * 0.3, side === 1 ? -out * 2 : H + out * 2]
        f.mode = 'leaving'
      } else if (f.mode === 'leaving' && (f.x > W + out || f.y < -out || f.y > H + out)) {
        f.mode = 'away'
        f.timer = 4 + Math.random() * 10
      } else if (f.mode === 'away' && f.timer <= 0) {
        const side = Math.floor(Math.random() * 3)
        const x = side === 0 ? W + out : W * (0.35 + Math.random() * 0.55)
        const y = side === 0 ? H * (0.15 + Math.random() * 0.7) : side === 1 ? -out : H + out
        f.x = x
        f.y = y
        f.goal = [W * (0.4 + Math.random() * 0.4), H * (0.25 + Math.random() * 0.5)]
        f.h = Math.atan2(f.goal[1] - y, f.goal[0] - x)
        f.w = 0
        layOut(f, x, y, f.h)
        f.mode = 'entering'
      } else if (f.mode === 'entering' && f.x > edge(f.y) + f.L && f.x < W - f.L && f.y > f.L && f.y < H - f.L) {
        f.mode = 'pond'
        f.timer = 25 + Math.random() * 50
      }
    }
    // click or tap: a pinch of food lands on the water with a small plop
    const onTap = (e: PointerEvent) => {
      const b = c.getBoundingClientRect()
      const x = ((e.clientX - b.left) / b.width) * W, y = ((e.clientY - b.top) / b.height) * H
      if (rocks?.solid(x, y)) return // that's stone, not water
      const now = performance.now()
      ring(x, y, now, true, 0, 1.15)
      ring(x, y, now + 160, false, 1, 0.8)
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2, sp = (10 + Math.random() * 35) * dpr
        if (food.length >= 60) food.shift()
        food.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: (2.4 + Math.random() * 1.6) * dpr, born: now })
      }
    }
    c.addEventListener('pointerdown', onTap)
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, unknown>
      w.__koiFood = food
      // a read-only look at the pond for tests, in CSS pixels
      w.__koi = {
        get dpr() { return dpr },
        get W() { return W / dpr },
        get H() { return H / dpr },
        fish: () => fish.slice(0, nFish).map((f) => ({ x: f.x / dpr, y: f.y / dpr, v: f.v / dpr, h: f.h, L: f.L / dpr, rush: f.rush, mode: f.mode, breed: f.breed })),
        food: () => food.map((p) => ({ x: p.x / dpr, y: p.y / dpr })),
        ripples: () => ripples.length,
        get ready() { return revealed },
        counts: () => ({ fish: nFish, ripples: ripples.length, food: food.length }),
        /** the sharpest bend at any joint, in radians, over all visible fish */
        maxBend: () => {
          let m = 0
          for (let i = 0; i < nFish; i++) {
            const f = fish[i]
            if (f.mode === 'away') continue
            for (let k = 2; k < N; k++) m = Math.max(m, Math.abs(wrap(f.sa[k] - f.sa[k - 1])))
          }
          return m
        },
      }
    }

    let lastW = 0, lastH = 0
    let gen = 0
    let building = false
    let again = false
    const mkLily = (r: () => number, fx: number, fy: number, s = 1) => {
      const cx = W * fx, cy = H * fy, k = (W / 1600) * s
      return [
        { x: cx, y: cy, r: 52 * k, a: r() * 6.28, notch: 0.55, flower: true, vx: 0, vy: 0 },
        { x: cx + 70 * k, y: cy + 34 * k, r: 40 * k, a: r() * 6.28, notch: 0.6, flower: false, vx: 0, vy: 0 },
        { x: cx - 48 * k, y: cy + 58 * k, r: 32 * k, a: r() * 6.28, notch: 0.5, flower: false, vx: 0, vy: 0 },
      ]
    }
    /**
     * Build every baked layer for the current size: floor, rock formation, overlay, fish skins, pads,
     * petals. The first build yields between steps (the pond is hidden, so the page stays smooth), a
     * resize runs in one go. Nothing here is deferred: when it returns, the pond is complete.
     */
    const build = async (first: boolean) => {
      building = true
      const my = ++gen
      const pause = first ? tick : () => Promise.resolve()
      dpr = dprNow()
      W = Math.round(innerWidth * dpr)
      H = Math.round(innerHeight * dpr)
      c.width = W
      c.height = H
      top.width = W
      top.height = H
      water?.resize(W, H)
      bgC.width = W
      bgC.height = H
      bgAt = 0
      const lay = layoutRocks(W, H)
      rocks = lay
      edge = lay.edge
      await pause()
      if (dead) return
      const floorC = paintFloor(W, H, props.current.palette.vivid, lay)
      floor = floorC
      await pause()
      if (dead) return
      await rockImg.decode().catch(() => {})
      if (dead) return
      const { above, under } = paintRocks(W, H, lay, rockImg.naturalWidth ? rockImg : null)
      // what is under the surface lies on the floor, where the water refracts it: the drowned part of each
      // stepping stone (dimmed and tinted by the water), and a soft dark skirt round every stone's foot
      const fg = floorC.getContext('2d')!
      const kk = W / 1600
      fg.save()
      fg.filter = `blur(${Math.round(9 * kk + 3)}px) brightness(0.45) saturate(0.7)`
      fg.globalAlpha = 0.7
      fg.drawImage(above, 18 * kk, 10 * kk)
      fg.filter = `blur(${Math.max(1, Math.round(1.5 * kk))}px) brightness(0.8) saturate(0.8)`
      fg.globalAlpha = 1
      fg.drawImage(under, 0, 0)
      fg.restore()
      await pause()
      if (dead) return
      // the overlay sits above the water: moon glow, light shafts, the rock formation, the dark rim
      overlay.width = W
      overlay.height = H
      const og = overlay.getContext('2d')!
      const mg0 = og.createRadialGradient(W * 0.76, H * 0.22, 0, W * 0.76, H * 0.22, W * 0.45)
      mg0.addColorStop(0, 'rgba(190,215,255,0.18)')
      mg0.addColorStop(1, 'rgba(190,215,255,0)')
      og.fillStyle = mg0
      og.fillRect(0, 0, W, H)
      og.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 5; i++) {
        const x = W * (0.45 + i * 0.13)
        const sg = og.createLinearGradient(x, 0, x - W * 0.25, H)
        sg.addColorStop(0, 'rgba(200,225,255,0.06)')
        sg.addColorStop(1, 'rgba(200,225,255,0)')
        og.fillStyle = sg
        og.beginPath()
        og.moveTo(x, 0)
        og.lineTo(x + W * 0.04, 0)
        og.lineTo(x - W * 0.22, H)
        og.lineTo(x - W * 0.3, H)
        og.fill()
      }
      og.globalCompositeOperation = 'source-over'
      og.drawImage(above, 0, 0)
      paintGrass(og, W, H)
      const vg0 = og.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75)
      vg0.addColorStop(0, 'rgba(0,0,0,0)')
      vg0.addColorStop(1, 'rgba(0,6,8,0.7)')
      og.fillStyle = vg0
      og.fillRect(0, 0, W, H)
      // hand the static layers to the GPU once, instead of re-uploading them every frame
      const hand = (src: HTMLCanvasElement, set: (b: ImageBitmap) => void) =>
        createImageBitmap(src).then((b) => (dead || my !== gen ? b.close() : set(b)))
      const done = [
        hand(floorC, (b) => { if (floor && 'close' in floor) floor.close(); floor = b }),
        hand(overlay, (b) => { overlayBmp?.close(); overlayBmp = b }),
      ]
      if (first) await Promise.all(done)
      await pause()
      if (dead) return
      shadowC.width = Math.ceil(W / 4)
      shadowC.height = Math.ceil(H / 4)
      causPat = g.createPattern(caus, 'repeat')
      const r = rng(1234)
      weeds.build(W, H, lay, rng(321))
      if (fish.length === 0) {
        fish = BREEDS.map((b, i) => makeFish(b, r, W, H, JUVENILE.has(i)))
      } else {
        // the pond was resized or re-rendered: carry every fish over to the same place in the new frame
        const sx = W / lastW, sy = H / lastH, sl = Math.min(sx, sy)
        for (const f of fish) {
          f.x *= sx
          f.y *= sy
          f.L *= sl
          f.v *= sl
          f.goal = [f.goal[0] * sx, f.goal[1] * sy]
          layOut(f, f.x, f.y, f.h)
          rebake(f)
        }
        for (const p of food) {
          p.x *= sx
          p.y *= sy
          p.s *= sl
        }
        ripples.length = 0
        wakes.length = 0
      }
      lastW = W
      lastH = H
      await pause()
      if (dead) return
      // two water lilies, off-centre (a third of the way in), each a small group of pads around a flower,
      // and a smaller one sheltering in the bay between the stones
      const bayY = 0.44
      pads = [...mkLily(r, 0.66, 0.27), ...(low ? [] : [...mkLily(r, 0.38, 0.76), ...mkLily(r, (edge(H * bayY) + 70 * (W / 1600)) / W, bayY, 0.72)])]
      pads.forEach((p, i) => {
        p.spr = makePad(p.r, 11 + i * 7, p.a, p.notch)
        if (p.flower) p.fl = makeLotus(p.r * 0.98, 31 + i)
      })
      padShadow = document.createElement('canvas')
      padShadow.width = padShadow.height = 96
      const pq = padShadow.getContext('2d')!
      const pgr = pq.createRadialGradient(48, 48, 14, 48, 48, 48)
      pgr.addColorStop(0, 'rgba(0,8,8,0.5)')
      pgr.addColorStop(0.7, 'rgba(0,8,8,0.28)')
      pgr.addColorStop(1, 'rgba(0,8,8,0)')
      pq.fillStyle = pgr
      pq.fillRect(0, 0, 96, 96)
      life.build()
      life.reset()
      // the GL pass: wait for its shader (compiled off the main thread), so the water never switches on later
      if (first && water && wantGl()) for (let i = 0; i < 100 && !water.ready(); i++) await new Promise((res) => setTimeout(res, 30))
      if (dead) return
      glOn = wantGl() && water!.ready()
      glC.style.opacity = glOn ? '1' : '0'
      top.style.display = glOn ? 'block' : 'none'
      building = false
      if (again) {
        again = false
        void build(false)
      }
    }
    let resizeT = 0
    const onResize = () => {
      clearTimeout(resizeT)
      resizeT = window.setTimeout(() => {
        if (dead) return
        if (building) again = true
        else void build(false)
      }, 150)
    }
    addEventListener('resize', onResize)
    // a weaker (or recovered) machine changes the counts at once, and the resolution when it changes
    const offQuality = onQuality(() => {
      applyBudget()
      if (dprNow() !== dpr) {
        if (building) again = true
        else void build(false)
      }
    })

    let raf = 0
    let last = performance.now()
    let lastBeat = 0
    let lastWord = -1

    /** one fish for one frame: notice food, steer, speed up or ease off, then drag the spine along */
    const swim = (f: Fish, dt: number, now: number) => {
      f.turn += (Math.random() - 0.5) * dt * 2.2
      f.turn *= Math.exp(-dt * 1.8)
      roam(f, dt, food.length > 0)
      if (f.mode === 'away') return
      f.bite -= dt
      // stay in the pond: steer toward the middle near the banks and away from the rocks; a fish
      // on its way out (or back in) steers for its goal instead
      const rockX = edge(f.y) + f.L * 0.5
      const cx = (rockX + W) / 2
      let mx = cx - f.x, my = H * 0.5 - f.y
      let pull = Math.max(0, Math.max(Math.abs(mx) / ((W - rockX) * 0.5), Math.abs(my) / (H * 0.5)) - 0.72)
      if (f.mode !== 'pond') {
        mx = f.goal[0] - f.x
        my = f.goal[1] - f.y
        pull = 0.9
      }
      // food: the nearest pellet this fish has noticed. The nearer the food, the sooner it notices;
      // past the radius it never does.
      let arrive = 1
      let hunting = false
      if (f.mode === 'pond' && food.length) {
        const R = W * 0.36
        let bi = -1, bd = R
        for (let q = 0; q < food.length; q++) {
          const p = food[q]
          const d = Math.hypot(p.x - f.x, p.y - f.y)
          if (d < bd && (now - p.born) / 1000 >= (d / R) * 0.8) {
            bd = d
            bi = q
          }
        }
        if (bi >= 0) {
          hunting = true
          const p = food[bi]
          mx = p.x - f.x
          my = p.y - f.y
          pull = 2.4
          arrive = clamp(bd / (f.L * 1.1), 0.5, 1) // ease off as it closes in, so it doesn't orbit the food
          if (bd < f.L * 0.2 && f.bite <= 0) {
            ring(p.x, p.y, now, false, 1) // gulp
            ring(p.x, p.y, now + 90, false, 4, 1.4)
            food.splice(bi, 1)
            f.bite = 0.35
          }
        }
      }
      if (f.x < rockX) pull = Math.max(pull, 1.4) // never into the stone
      // and round the stones in the far corner
      const isles = rocks?.isles
      if (isles) for (let q = 0; q < isles.length; q += 3) {
        const ox = f.x - isles[q], oy = f.y - isles[q + 1], d = Math.hypot(ox, oy)
        if (d < isles[q + 2] + f.L * 0.6) {
          mx = ox
          my = oy
          pull = Math.max(pull, 1.6)
        }
      }
      // excitement builds fast on the scent of food and fades over ~2 s once there is none
      f.rush = hunting ? Math.min(1, f.rush + dt / 0.3) : Math.max(0, f.rush - dt / 1.8)
      // seek: head for the target at a turn rate limited by max speed and max force (angular acceleration)
      const dh = wrap(Math.atan2(my, mx) - f.h)
      const maxW = 0.9 + f.rush * 1.7
      const wantW = clamp(dh * pull * 3 + f.turn, -maxW, maxW)
      const maxA = 2.6 + f.rush * 6
      f.w += clamp(wantW - f.w, -maxA * dt, maxA * dt)
      f.h += f.w * dt
      // speed: a calm, steady cruise; racing is ~2.5 to 3.5x that, set by this fish's own rk
      const cruise = f.L * (f.breed === 'catfish' ? 0.15 : 0.24)
      const target = cruise * (1 + 2 * f.rk * f.rush) * arrive
      f.v += (target - f.v) * (1 - Math.exp(-dt * (target > f.v ? 6 : 3)))
      // swimming undulation: the head swings side to side, faster when racing
      f.wagPh += dt * (3 + f.rush * 6)
      f.tailPh += dt * (3.4 + f.rush * 7)
      f.finPh += dt * 2.4
      const wag = Math.sin(f.wagPh + f.phase) * 0.35
      f.x += Math.cos(f.h + wag * 0.25) * f.v * dt
      f.y += Math.sin(f.h + wag * 0.25) * f.v * dt
      // a fish racing near the surface leaves small rings behind its head, which spread into a V
      if (f.mode === 'pond' && !f.deep && f.rush > 0.4 && f.v > cruise * 1.8 && now - f.wakeAt > 130) {
        f.wakeAt = now
        ring(f.x + Math.cos(f.h) * f.L * 0.12, f.y + Math.sin(f.h) * f.L * 0.12, now, false, 2, 0.6 + f.L / (H * 0.3))
      }
      // follow-through: fins and tail swing opposite to the turn, arriving a beat late
      const k = 1 - Math.exp(-dt * 4.5)
      f.finSw += (-f.w * 0.3 - f.finSw) * k
      f.tailLag += (-f.w * 0.45 - f.tailLag) * k
      // follow-the-leader spine: each joint is pulled to a fixed distance behind the one ahead, and
      // its segment may bend at most BEND from the one before, so tight turns curve smoothly and the
      // body can never kink or cross itself
      const sp = f.sp, sa = f.sa
      sp[0] = f.x
      sp[1] = f.y
      const seg = f.L / (N - 1)
      for (let j = 1; j < N; j++) {
        const px = sp[2 * j - 2], py = sp[2 * j - 1]
        const dx = sp[2 * j] - px, dy = sp[2 * j + 1] - py
        let a = dx * dx + dy * dy > 1e-8 ? Math.atan2(dy, dx) : sa[j]
        // a travelling wave down the body, stronger toward the tail
        a += Math.sin(f.wagPh + f.phase - j * 0.55) * dt * 0.55 * (0.3 + j / N) * (1 + f.rush)
        const ref = j === 1 ? f.h + Math.PI : sa[j - 1]
        const lim = (j === 1 ? 0.4 : BEND) + (j / N) * 0.08
        a = ref + clamp(wrap(a - ref), -lim, lim)
        sa[j] = a
        sp[2 * j] = px + Math.cos(a) * seg
        sp[2 * j + 1] = py + Math.sin(a) * seg
      }
    }

    /** floating food: bobbing on the waves. Shadows, pellets and glints are each one path. */
    const drawFood = (ctx: CanvasRenderingContext2D, now: number, t: number) => {
      if (!food.length) return
      if (ctx === tg) for (const p of food) {
        heightAt(lists, now, t, calm, H, p.x, p.y)
        p.bob = surf[0] * H * 0.9
      }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      ctx.beginPath()
      for (const p of food) {
        ctx.moveTo(p.x - 1.5 * dpr + p.s, p.y + 2 * dpr)
        ctx.arc(p.x - 1.5 * dpr, p.y + 2 * dpr, p.s, 0, Math.PI * 2)
      }
      ctx.fill()
      ctx.fillStyle = '#c9893f'
      ctx.beginPath()
      for (let q = 0; q < food.length; q++) {
        const p = food[q], by = p.y + (p.bob ?? 0) + Math.sin(now / 400 + q) * 0.6
        ctx.moveTo(p.x + p.s, by)
        ctx.arc(p.x, by, p.s, 0, Math.PI * 2)
      }
      ctx.fill()
      ctx.fillStyle = 'rgba(255,220,170,0.6)'
      ctx.beginPath()
      for (const p of food) ctx.rect(p.x - p.s * 0.4, p.y + (p.bob ?? 0) - p.s * 0.5, p.s * 0.5, p.s * 0.4)
      ctx.fill()
    }
    /** lily pads and lotus: they rise and tilt a little as ripples pass under them */
    const drawPads = (ctx: CanvasRenderingContext2D, now: number, t: number) => {
      for (const p of pads) {
        if (!p.spr) continue
        heightAt(lists, now, t, calm, H, p.x, p.y)
        const sc = 1 + surf[0] * 30, dx = surf[1] * p.r * 0.14, dy = -surf[2] * p.r * 0.14
        if (padShadow) {
          const sr = p.r * 1.22
          ctx.drawImage(padShadow, p.x - sr - p.r * 0.1, p.y - sr + p.r * 0.16, sr * 2, sr * 2)
        }
        const hs = p.spr.hs * sc
        ctx.drawImage(p.spr.img, p.x + dx - hs, p.y + dy - hs, hs * 2, hs * 2)
        if (p.fl) {
          const fs = p.fl.hs * (1 + surf[0] * 45)
          ctx.drawImage(p.fl.img, p.x + dx * 1.8 + p.r * 0.03 - fs, p.y + dy * 1.8 - p.r * 0.03 - fs, fs * 2, fs * 2)
        }
      }
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!built) return
      const { reduced: rm, lyrics: ly } = props.current
      const dt = Math.min(0.05, (now - last) / 1000) * (rm ? 0.35 : 1)
      last = now
      const t = now / 1000
      // the beat: live audio, or the sung words when there's none
      const live = levels.energy > 0.02
      let beat = false
      if (live) beat = levels.beat > 0.9 && now - lastBeat > 700
      else {
        const lt = clock.now()
        const li = ly.lines.findLastIndex((l) => l.start <= lt)
        const wi = li >= 0 ? ly.lines[li].words.findLastIndex((w) => w.start <= lt) : -1
        const key = li * 1000 + wi
        if (key !== lastWord && wi === 0) beat = now - lastBeat > 700 // ripple on each line's first word
        lastWord = key
      }
      if (beat && !rm) {
        lastBeat = now
        beatRipple(W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.7), now)
      }
      if (!rm && Math.random() < dt * 0.12) ring(Math.random() * W, Math.random() * H, now, false)

      // --- swim ---
      for (let i = 0; i < nFish; i++) swim(fish[i], dt, now)
      calm = rm ? 0.35 : 1
      const glNow = wantGl() && water!.ready()
      if (glNow !== glOn) {
        glOn = glNow
        glC.style.opacity = glOn ? '1' : '0'
        top.style.display = glOn ? 'block' : 'none'
        bgAt = 0
      }
      for (const l of lists) for (let i = l.length - 1; i >= 0; i--) if (now - l[i].born > KINDS[l[i].kind].life * 1000 + 200) l.splice(i, 1)
      life.update(dt, now, t, calm)

      // --- background layer: floor, weed, caustics. All of it moves slowly, so it is repainted at ~20 Hz into
      // its own canvas and just blitted on the other frames ---
      if (now - bgAt > 48) {
        bgAt = now
        const b = bgG
        if (floor) b.drawImage(floor, 0, 0)
        weeds.draw(b, t, nWeed, dpr)
        if (causPat && !low && quality.tier < 2 && !glOn) {
          b.globalCompositeOperation = 'lighter'
          b.save()
          b.globalAlpha = 0.09
          b.translate((t * 18) % 384, (t * 18 * 0.6) % 384)
          b.fillStyle = causPat
          b.fillRect(-384, -384, W + 768, H + 768)
          b.restore()
          b.globalCompositeOperation = 'source-over'
        }
  
      }
      g.drawImage(bgC, 0, 0)

      // --- fish: shadows, deep fish, water layer, shallow fish ---
      // shadows: silhouettes drawn at quarter resolution, then scaled up; the upscale is the blur
      sg.setTransform(1, 0, 0, 1, 0, 0)
      sg.clearRect(0, 0, shadowC.width, shadowC.height)
      sg.fillStyle = '#000'
      for (let i = 0; i < nFish; i++) {
        const f = fish[i]
        if (f.mode === 'away') continue
        const off = (f.deep ? 10 : 26) * dpr
        sg.setTransform(0.25, 0, 0, 0.25, (-off * 0.6) / 4, off / 4)
        bodyPath(sg, f)
        sg.fill()
      }
      g.globalAlpha = 0.42
      g.imageSmoothingQuality = 'low' // the upscale is the blur; no need for the slow filter
      g.drawImage(shadowC, 0, 0, W, H)
      g.globalAlpha = 1
      for (let i = 0; i < nFish; i++) if (fish[i].deep) drawFish(g, fish[i], t)
      g.fillStyle = 'rgba(12,40,46,0.42)'
      g.fillRect(0, 0, W, H)
      for (let i = 0; i < nFish; i++) if (!fish[i].deep) drawFish(g, fish[i], t)
      // food drifts and slows, and dissolves after a minute if nobody eats it
      if (food.length) {
        const drag = Math.exp(-dt * 2.5)
        for (let q = food.length - 1; q >= 0; q--) {
          const p = food[q]
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vx *= drag
          p.vy *= drag
          if (now - p.born > 60000) food.splice(q, 1)
        }
      }
      // a few frames drawn while hidden warm the GPU caches; then the whole pond fades in together
      if (!revealed && ++warm >= 4) {
        revealed = true
        pond.dataset.ready = ''
      }
      if (glOn) {
        // the water pass: the pond so far is its floor, and the rings are its waves
        packRipples(rA, rB, ripples, wakes, now, H)
        water!.render(c, t, calm, rA, rB)
        tg.clearRect(0, 0, W, H)
        drawFood(tg, now, t)
        drawPads(tg, now, t)
        life.draw(tg, now, t, calm)
        tg.drawImage(overlayBmp ?? overlay, 0, 0)
        return
      }
      // --- no WebGL (or low power): the 2D surface ---
      drawFood(g, now, t)
      drawPads(g, now, t)
      life.draw(g, now, t, calm)
      // moonlight: a cool glow and a broken, shimmering reflection on the surface. One colour, with
      // the strength set by globalAlpha, so there are no per-frame style strings.
      const mx = W * 0.76, my = H * 0.22
      g.globalCompositeOperation = 'lighter'
      g.fillStyle = 'rgb(235,245,255)'
      for (let i = 0; i < 16; i++) {
        const jitter = Math.sin(t * 1.7 + i * 2.3) * W * 0.012
        const yy = my + (i - 8) * H * 0.012
        const ww = W * (0.05 - Math.abs(i - 8) * 0.004) * (0.7 + 0.3 * Math.sin(t * 2.3 + i))
        if (ww <= 0) continue
        g.globalAlpha = 0.35 - Math.abs(i - 8) * 0.035
        g.beginPath()
        g.ellipse(mx + jitter, yy, ww, H * 0.0035, 0, 0, Math.PI * 2)
        g.fill()
      }
      // ripples
      g.strokeStyle = 'rgb(220,240,255)'
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]
        const age = (now - rp.born) / 1000
        if (age < 0) continue
        g.globalAlpha = Math.max(0, 1 - age / 3.2) * (rp.big ? 0.32 : 0.18)
        g.lineWidth = (rp.big ? 2.2 : 1.4) * dpr
        g.beginPath()
        for (let k = 0; k < (rp.big ? 3 : 2); k++) {
          const rr = (age * (rp.big ? 120 : 70) - k * 18) * dpr
          if (rr <= 0) continue
          g.moveTo(rp.x + rr, rp.y)
          g.arc(rp.x, rp.y, rr, 0, Math.PI * 2)
        }
        g.stroke()
      }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.drawImage(overlayBmp ?? overlay, 0, 0)
    }
    void build(true).then(() => {
      if (dead) return
      built = true
      last = performance.now()
      raf = requestAnimationFrame(frame)
    })
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      clearTimeout(resizeT)
      offQuality()
      removeEventListener('resize', onResize)
      c.removeEventListener('pointerdown', onTap)
      water?.dispose()
      overlayBmp?.close()
      overlayBmp = null
      if (floor && 'close' in floor) floor.close()
      floor = null
      if (import.meta.env.DEV) {
        const w = window as unknown as Record<string, unknown>
        delete w.__koi
        delete w.__koiFood
      }
    }
  }, [])

  const line = lyrics.lines[active]
  return (
    <div className="koi" style={baseVars(settings, palette)}>
      <div className="koi-pond">
        <canvas ref={canvas} className="koi-canvas" aria-label="Koi pond. Click the water to drop food." />
        <canvas ref={glCanvas} className="koi-gl" aria-hidden="true" />
        <canvas ref={topCanvas} className="koi-top" aria-hidden="true" />
      </div>
      <div className="koi-text">
        <AnimatePresence mode="popLayout" initial={false}>
          {line && (
            <motion.p
              key={active}
              className="koi-line"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.04, filter: 'blur(10px)' }}
              transition={{ duration: 1.1 * settings.motion ** -1, ease: [0.22, 1, 0.36, 1] }}
            >
              {line.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

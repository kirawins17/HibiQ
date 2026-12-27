import { describe, expect, it } from 'vitest'
import { Camera, KINDS, MIN_GAP, WHIP_MS, apply, cameraCss, fits, mustSee, onScreen, planShots, poseFor, project, safeBox, seedOf, shotAt, type PlanLine, type Shot, type View } from './codeCamera'

// stages like the app's: 1280x800, 1920x1080, the small 900x600 and a tall narrow 600x900. The insets
// are Code's own padding: the top clears the 36 px title area and the nav (its bottom at 92 px) plus a
// gap, the bottom clears the player bar (--bar-safe, larger from 1900 px wide). The editor window is
// laid out as Code does it (96vw wide, 86vh tall at most, centred).
const stage = (w: number, h: number, charW = 8): View => {
  const top = 104, bottom = w >= 1900 ? 156 : 132
  const bw = Math.min(1380, w * 0.96), bh = Math.min(820, h * 0.86, h - top - bottom)
  return { w, h, top, bottom, charW, box: { x: (w - bw) / 2, y: top + (h - top - bottom - bh) / 2, w: bw, h: bh } }
}
const VIEWS = [stage(1280, 800), stage(900, 600, 7.5), stage(600, 900, 7), stage(1920, 1080, 10)]
// the caret near the start, the middle and the far end of a long line, on the line at 58% of the code area
const carets = (v: View) => [0.22, 0.45, 0.8].map((fx) => ({ x: v.box.x + v.box.w * fx, y: v.box.y + v.box.h * 0.62 }))
// lines of a song: a section start every few lines, words every 300 to 700 ms, 2 to 7 s long
const song = (n: number, every = 6, seed = 1): PlanLine[] => {
  let a = seed
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: n }, (_, i) => {
    const dur = 2000 + r() * 5000, words: number[] = []
    for (let t = 0; t < dur - 200; t += 300 + r() * 400) words.push(Math.round(t))
    return { section: i > 0 && i % every === 0, words, dur }
  })
}
const flat = (seed: number, lines: PlanLine[]) => planShots(seed, lines).flatMap((l) => l.map((x) => x.shot))
const shotOf = (kind: Shot['kind'], seed: number) => flat(seed, song(400)).find((s) => s.kind === kind)!

describe('the shot plan', () => {
  it('is the same every time for one seed, and differs between songs', () => {
    const lines = song(80)
    expect(planShots(seedOf('track-a'), lines)).toEqual(planShots(seedOf('track-a'), lines))
    expect(flat(seedOf('track-b'), lines).map((s) => s.kind)).not.toEqual(flat(seedOf('track-a'), lines).map((s) => s.kind))
  })
  it('never uses the same kind of shot twice in a row', () => {
    for (let seed = 1; seed < 200; seed++) {
      const shots = flat(seed * 7919, song(40, 5, seed))
      for (let i = 1; i < shots.length; i++) {
        expect(shots[i].kind).not.toBe(shots[i - 1].kind)
        expect(shots[i].id).toBe(shots[i - 1].id + 1)
      }
    }
  })
  it('opens every line on a new shot, and cuts inside long lines only on a word start, at least 1.3 s apart', () => {
    const lines = song(300, 8, 3)
    const plan = planShots(seedOf('demo'), lines)
    for (const [i, l] of plan.entries()) {
      expect(l[0].at).toBe(0)
      if (i > 0) expect(l[0].shot.id).toBe(plan[i - 1].at(-1)!.shot.id + 1)
      for (let j = 1; j < l.length; j++) {
        expect(lines[i].words).toContain(l[j].at)
        expect(l[j].at - l[j - 1].at).toBeGreaterThanOrEqual(MIN_GAP)
        expect(l[j].at).toBeLessThanOrEqual(lines[i].dur - 700)
        expect(l[j].shot.kind).not.toBe('wide') // the pull-back only opens a line
      }
    }
    // a 7 s line gets several angles; shotAt picks the one on screen
    expect(plan.some((l) => l.length >= 3)).toBe(true)
    const l = plan.find((x) => x.length >= 2)!
    expect(shotAt(l, 0)).toBe(l[0].shot)
    expect(shotAt(l, l[1].at)).toBe(l[1].shot)
    expect(shotAt(l, l[1].at - 1)).toBe(l[0].shot)
  })
  it('holds the shot once the last word is typed, however long the gap before the next line', () => {
    const line: PlanLine = { section: false, words: [0, 400, 800, 1200], dur: 1500, span: 9000 }
    for (let seed = 1; seed < 50; seed++) expect(planShots(seed, [line])[0]).toHaveLength(1)
  })
  it('uses every kind, pulls back wide now and then, mostly at section starts', () => {
    const lines = song(300, 8, 5)
    const plan = planShots(seedOf('wide'), lines)
    const shots = plan.flatMap((l) => l.map((x) => x.shot))
    for (const k of KINDS) expect(shots.some((s) => s.kind === k)).toBe(true)
    const wide = shots.filter((s) => s.kind === 'wide').length / shots.length
    expect(wide).toBeGreaterThan(0.02)
    expect(wide).toBeLessThan(0.15)
    const atStarts = plan.filter((_, i) => i > 0 && i % 8 === 0).filter((l) => l[0].shot.kind === 'wide').length / plan.filter((_, i) => i > 0 && i % 8 === 0).length
    expect(atStarts).toBeGreaterThan(wide * 2)
  })
  it('films close: most shots are 2.5x or more', () => {
    const shots = flat(seedOf('close'), song(300))
    expect(shots.filter((s) => s.z >= 2.5).length / shots.length).toBeGreaterThan(0.75)
  })
})

describe('the caret and the word being typed stay on screen', () => {
  it('for every shot kind, at every stage size, wherever the caret is on its line', () => {
    for (const v of VIEWS) for (const kind of KINDS) for (let seed = 1; seed <= 12; seed++) {
      const shot = shotOf(kind, seed * 104729)
      for (const c of carets(v)) {
        const pose = poseFor(shot, v, c)
        for (const p of mustSee(v, c)) expect(onScreen(project(pose, c, p), v), `${kind} ${v.w}x${v.h} seed ${seed}`).toBe(true)
        // the lens never passes through the window (a corner behind it would flip the picture)
        for (const corner of [{ x: v.box.x, y: v.box.y }, { x: v.box.x + v.box.w, y: v.box.y + v.box.h }, { x: v.box.x, y: v.box.y + v.box.h }, { x: v.box.x + v.box.w, y: v.box.y }]) {
          expect(project(pose, c, corner).w).toBeGreaterThan(0.2)
        }
      }
    }
  })
  it('the caret lands exactly on the shot anchor', () => {
    const v = VIEWS[0], c = carets(v)[1], pose = poseFor(shotOf('road', 3), v, c)
    const p = project(pose, c, c)
    expect(p.x).toBeCloseTo(pose.ax, 6)
    expect(p.y).toBeCloseTo(pose.ay, 6)
  })
  it('the CSS matrix draws the same picture the tests check', () => {
    const v = VIEWS[1], c = carets(v)[2], pose = poseFor(shotOf('side', 5), v, c)
    const m = cameraCss(pose, c, v.box).match(/matrix3d\((.*)\)/)![1].split(',').map(Number)
    for (const p of mustSee(v, c)) {
      // the element's own coordinates, transformed by the CSS matrix, then put back on the stage
      const local = apply(m, { x: p.x - v.box.x, y: p.y - v.box.y })
      const want = project(pose, c, p)
      expect(local.x + v.box.x).toBeCloseTo(want.x, 1)
      expect(local.y + v.box.y).toBeCloseTo(want.y, 1)
    }
  })
  it('a narrow stage leans back instead of losing the word', () => {
    const v = stage(420, 640, 7), c = { x: v.box.x + v.box.w * 0.7, y: v.box.y + v.box.h * 0.6 }
    const pose = poseFor(shotOf('close', 9), v, c)
    expect(fits(pose, v, c)).toBe(true)
    expect(pose.z).toBeLessThanOrEqual(shotOf('close', 9).z)
  })
})

describe('within a shot the camera holds', () => {
  const run = (shots: Shot[], ms: number, caretAt: (t: number) => { x: number; y: number }, v = VIEWS[0]) => {
    const cam = new Camera()
    const out = []
    for (let t = 0; t <= ms; t += 1000 / 60) out.push(cam.update(t, shots[Math.min(shots.length - 1, Math.floor(t / 4000))], v, caretAt(t)))
    return out
  }
  it('zoom and angles do not move while the caret types across the line: no in and out pumping', () => {
    const v = VIEWS[0]
    const plan = flat(seedOf('hold'), song(40))
    const frames = run([plan[0]], 6000, (t) => ({ x: v.box.x + 200 + t * 0.05, y: v.box.y + 420 }))
    const z = frames.map((f) => f.pose.z), rx = frames.map((f) => f.pose.rx), rz = frames.map((f) => f.pose.rz)
    expect(Math.max(...z) - Math.min(...z)).toBe(0)
    expect(Math.max(...rx) - Math.min(...rx)).toBe(0)
    expect(Math.max(...rz) - Math.min(...rz)).toBe(0)
    // and the caret it follows stays on screen the whole time, though it travels 300 px
    for (const [i, f] of frames.entries()) {
      const c = { x: v.box.x + 200 + i * (1000 / 60) * 0.05, y: v.box.y + 420 }
      expect(onScreen(project(f.pose, f.focus, c), v, 4)).toBe(true)
    }
  })
  it('a whip moves to the new shot in about a quarter second with a one-axis blur, then holds', () => {
    const v = VIEWS[0]
    const plan = flat(seedOf('whip'), song(40))
    const a = plan[0]
    const b: Shot = { ...plan.find((s) => s.kind !== a.kind)!, id: a.id + 1, enter: 'whip' }
    const c = { x: v.box.x + 300, y: v.box.y + 420 }
    const cam = new Camera()
    for (let t = 0; t < 1000; t += 16) cam.update(t, a, v, c)
    expect(cam.update(1000, b, v, c).settled).toBe(false) // the whip starts here
    const mid = cam.update(1000 + WHIP_MS / 2, b, v, c)
    const midNext = cam.update(1000 + WHIP_MS / 2 + 16, b, v, c)
    expect(mid.settled || midNext.settled).toBe(false)
    expect(midNext.blur.x === 0 || midNext.blur.y === 0).toBe(true)
    expect(midNext.blur.x + midNext.blur.y).toBeGreaterThan(2)
    const after = cam.update(1000 + WHIP_MS + 40, b, v, c)
    expect(after.settled).toBe(true)
    expect(after.blur).toEqual({ x: 0, y: 0 })
    expect(after.pose.z).toBeCloseTo(poseFor(b, v, c).z, 6)
  })
  it('a cut changes the framing on the very next frame', () => {
    const v = VIEWS[0]
    const plan = flat(seedOf('cut'), song(40))
    const a = plan[0], b: Shot = { ...plan.find((s) => s.kind !== a.kind)!, id: a.id + 1, enter: 'cut' }
    const c = { x: v.box.x + 300, y: v.box.y + 420 }
    const cam = new Camera()
    cam.update(0, a, v, c)
    const f = cam.update(16, b, v, c)
    expect(f.pose.z).toBeCloseTo(poseFor(b, v, c).z, 6)
    expect(f.blur).toEqual({ x: 0, y: 0 })
  })
})

describe('every frame, not only at the cut, the caret and its word stay in the safe box', () => {
  // the safe box excludes the title area and the nav (top) and the player bar (bottom)
  const inBox = (p: { x: number; y: number; w: number }, v: View) => {
    const b = safeBox(v)
    return p.w > 0.05 && p.x >= b.l - 0.5 && p.x <= b.r + 0.5 && p.y >= b.t - 0.5 && p.y <= b.b + 0.5
  }
  const hold = (v: View, shot: Shot, caretAt: (t: number) => { x: number; y: number }, ms: number) => {
    const cam = new Camera()
    const bad: string[] = []
    for (let t = 0; t <= ms; t += 1000 / 60) {
      const c = caretAt(t)
      const f = cam.update(t, shot, v, c)
      for (const p of mustSee(v, c)) if (!inBox(project(f.pose, f.focus, p), v)) bad.push(`${t.toFixed(0)}ms ${JSON.stringify(project(f.pose, f.focus, p))}`)
    }
    return bad
  }
  it('a long line typed to the end inside one held shot, every kind, at all 4 sizes', () => {
    for (const v of VIEWS) for (const kind of KINDS) for (let seed = 1; seed <= 8; seed++) {
      const shot = shotOf(kind, seed * 7907)
      // from the start of the statement to past the editor's right edge, 7 s, 14 characters a second
      const x0 = v.box.x + v.box.w * 0.12, x1 = v.box.x + v.box.w * 1.05, y = v.box.y + v.box.h * 0.58
      const bad = hold(v, shot, (t) => ({ x: x0 + (x1 - x0) * Math.min(1, t / 7000), y }), 7500)
      expect(bad, `${kind} ${v.w}x${v.h} seed ${seed}: ${bad[0]}`).toEqual([])
    }
  })
  it('a caret that jumps back along the line (a re-layout mid-shot) is pulled back in on the same frame', () => {
    for (const v of VIEWS) for (const kind of KINDS) {
      const shot = shotOf(kind, 31)
      const y = v.box.y + v.box.h * 0.58
      const bad = hold(v, shot, (t) => ({ x: t < 2000 ? v.box.x + v.box.w * 0.85 : v.box.x + v.box.w * 0.1, y }), 4000)
      expect(bad, `${kind} ${v.w}x${v.h}: ${bad[0]}`).toEqual([])
    }
  })
  it('the hold still holds: the box shift never changes zoom or angles inside a shot', () => {
    const v = VIEWS[2], shot = shotOf('side', 4), cam = new Camera()
    const zs = new Set<number>(), rys = new Set<number>()
    for (let t = 0; t <= 6000; t += 1000 / 60) {
      const f = cam.update(t, shot, v, { x: v.box.x + v.box.w * (0.1 + t / 6000), y: v.box.y + v.box.h * 0.6 })
      zs.add(f.pose.z); rys.add(f.pose.ry)
    }
    expect(zs.size).toBe(1)
    expect(rys.size).toBe(1)
  })
})

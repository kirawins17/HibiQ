import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { STYLES } from '.'
import { STYLE_DEFAULTS, STYLE_IDS, effective } from '@/state/settings'
import { lyricsFromLrc } from '@/core/lyrics/lrc'
import { DEFAULT_PALETTE } from '@/core/palette'
import { STILLS } from './caredit/stills'
import { Deck } from './caredit/pool'
// @ts-expect-error node types aren't part of the app's own type set
import { existsSync } from 'node:fs'

// styles that need a real GPU are covered by tests/spiral.mjs and tests/gpu-check.mjs in Chromium
const GPU = new Set(['depth', 'classic-depth', 'aurora', 'constellation', 'particles', 'koi', 'paint', 'branches', 'vinyl'])

beforeAll(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  Element.prototype.animate = vi.fn(() => ({ cancel() {}, finished: Promise.resolve(), onfinish: null })) as never
  Element.prototype.scrollTo = vi.fn() as never
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never
  HTMLCanvasElement.prototype.getContext = (() => null) as never
})

describe('style registry', () => {
  it('has one definition and one set of defaults per id', () => {
    expect(STYLES.map((s) => s.id).toSorted()).toEqual([...STYLE_IDS].toSorted())
    for (const id of STYLE_IDS) expect(STYLE_DEFAULTS[id]).toBeTruthy()
  })
  it('has a thumbnail for each', () => {
    for (const s of STYLES) expect(existsSync(`public/thumbs/${s.id}.webp`) || existsSync(`public/thumbs/${s.id}.jpg`) || existsSync(`public/thumbs/${s.id}.png`), s.id).toBe(true)
  })
  it('loads every code-split style', async () => {
    for (const s of STYLES) if (s.preload) {
      await s.preload()
      expect(s.loaded!(), s.id).toBe(true)
    }
  })
  const lyrics = lyricsFromLrc('[00:00.00]hello bright world\n[00:04.00]car in the rain\n[00:08.00]bye', 'local', 12000)
  const track = { id: 't', title: 'T', artist: 'A', album: 'B', durationMs: 12000 } as never
  it.each(STYLES.filter((s) => !GPU.has(s.id)).map((s) => [s.id, s] as const))('%s mounts, unmounts and stops its frame loops', async (id, s) => {
    await s.preload?.()
    const live = new Map<number, FrameRequestCallback>()
    let n = 1e6
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => (live.set(++n, cb), n))
    const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((i) => void live.delete(i))
    const el = document.body.appendChild(document.createElement('div'))
    const root = createRoot(el)
    await act(async () => root.render(createElement(s.Component as never, { lyrics, track, settings: effective(id, {}), palette: DEFAULT_PALETTE, reduced: false })))
    expect(el.innerHTML.length).toBeGreaterThan(20)
    await act(async () => root.unmount())
    // whatever is left must not re-arm itself
    for (let i = 0; i < 4; i++) {
      const left = [...live.values()]
      live.clear()
      left.forEach((f) => f(performance.now() + i * 16))
    }
    expect(live.size, 'frame loops left running').toBe(0)
    expect(el.innerHTML).toBe('')
    raf.mockRestore()
    caf.mockRestore()
  })
})

describe('Still', () => {
  it('ships every photo it lists, each credited', () => {
    for (const s of STILLS) {
      expect(existsSync(`public/stills/${s.id}.webp`)).toBe(true)
      expect(s.by && s.licence && s.page.startsWith('https://commons.wikimedia.org/wiki/File:')).toBeTruthy()
    }
  })
  it('never shows the same photo twice in a row', () => {
    const d = new Deck(STILLS.map((s) => s.id), 'test.stills')
    let last = ''
    for (let i = 0; i < 500; i++) {
      const id = d.next()
      expect(id).not.toBe(last)
      last = id
    }
  })
})

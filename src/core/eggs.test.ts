import { beforeEach, describe, expect, it } from 'vitest'
import { EggLatch, IDLE_RESET_MS, MIN_PLAY_MS, TARGET, TrackCounter, bestPartMs, matchEgg, useEggStage } from './eggs'
import { ACHIEVEMENTS, ACHIEVEMENTS_KEY, readUnlocked, resetAchievements, unlock, unlockedCount, useAchievements } from './achievements'
import { chimeMs, chimeNotes } from './chime'
import { creditFrom, keyOf, pickFiles } from './eggMedia'
import type { Line } from './lyrics/types'

const line = (i: number, start: number, text: string, kind: 'main' | 'backing' = 'main'): Line => ({ index: i, start, end: start + 2000, text, words: [], kind })

/** play `n` songs of `secs` each, one tick a second; returns how many ticks fired */
function playSongs(c: TrackCounter, t: { now: number }, from: number, n: number, secs = 31) {
  let fired = 0
  for (let s = 0; s < n; s++) for (let k = 0; k <= secs; k++) { if (c.feed(t.now, `s${from + s}`, true)) fired++; t.now += 1000 }
  return fired
}

describe('matching', () => {
  it('Dooron Dooron by Paresh Pahuja, as released', () => {
    expect(matchEgg('Dooron Dooron', 'Paresh Pahuja')).toBe('dooron-dooron')
    expect(matchEgg('Dooron Dooron (feat. Harleen Sethi)', 'Paresh Pahuja')).toBe('dooron-dooron')
    expect(matchEgg('Paresh Pahuja - Dooron Dooron (Official Video) ft. Harleen Sethi', 'Some Channel')).toBe('dooron-dooron')
    expect(matchEgg('Dooron Dooron', 'Someone Else')).toBeNull()
    for (const t of ['Dooron Dooron (Slowed + Reverb)', 'Dooron Dooron - Remix', 'Dooron Dooron (Live)', 'Dooron Dooron Lofi']) expect(matchEgg(t, 'Paresh Pahuja')).toBeNull()
  })
  it('Ku Lo Sa only as the collab with Camila Cabello', () => {
    expect(matchEgg('KU LO SA (with Camila Cabello)', 'Oxlade')).toBe('ku-lo-sa')
    expect(matchEgg('Oxlade, Camila Cabello - KU LO SA (Official Video)', 'OxladeVEVO')).toBe('ku-lo-sa')
    expect(matchEgg('KU LO SA', 'Oxlade', ['Oxlade', 'Camila Cabello'])).toBe('ku-lo-sa')
    expect(matchEgg('Ku Lo Sa ft. Camila Cabello', 'Oxlade')).toBe('ku-lo-sa')
    expect(matchEgg('Kulosa', 'Oxlade & Camila Cabello')).toBe('ku-lo-sa')
    expect(matchEgg('KU LO SA - Remastered', 'Oxlade, Camila Cabello')).toBe('ku-lo-sa')
  })
  it('not the solo song, and no other cut of the collab', () => {
    expect(matchEgg('KU LO SA', 'Oxlade')).toBeNull()
    expect(matchEgg('KU LO SA - A COLORS SHOW', 'Oxlade')).toBeNull()
    expect(matchEgg('Oxlade - KU LO SA (Official Video)', 'Oxlade')).toBeNull()
    for (const t of ['KU LO SA (with Camila Cabello) - Sped Up', 'KU LO SA (with Camila Cabello) [Slowed + Reverb]', 'KU LO SA (with Camila Cabello) (Remix)', 'KU LO SA (with Camila Cabello) - Live', 'KU LO SA (with Camila Cabello) cover', 'KU LO SA (with Camila Cabello) nightcore'])
      expect(matchEgg(t, 'Oxlade')).toBeNull()
    expect(matchEgg('Ku Lo Sa Remix Pack', 'Oxlade', ['Camila Cabello'])).toBeNull()
    expect(matchEgg('Havana', 'Camila Cabello')).toBeNull()
  })
  it('the others need the artist', () => {
    expect(matchEgg('Still D.R.E.', 'Dr. Dre')).toBe('still-dre')
    expect(matchEgg('Still D.R.E. (feat. Snoop Dogg)', 'Dr. Dre', ['Snoop Dogg'])).toBe('still-dre')
    expect(matchEgg('Still D.R.E.', 'Someone Else')).toBeNull()
    expect(matchEgg('Beat It', 'Michael Jackson')).toBe('beat-it')
    expect(matchEgg('Beat It - 2012 Remaster', 'Michael Jackson')).toBe('beat-it')
    expect(matchEgg('Beat It', 'Fall Out Boy')).toBeNull()
    expect(matchEgg('Beat It Up', 'Michael Jackson')).toBeNull()
    expect(matchEgg('Tokyo Drift (Fast & Furious)', 'Teriyaki Boyz')).toBe('tokyo-drift')
    expect(matchEgg('Tokyo Drift', 'Someone')).toBeNull()
  })
})

describe('once per play', () => {
  it('fires once, not again for the same song or its video swap, and again after another song', () => {
    const l = new EggLatch()
    expect(l.arm('a', 'beat-it')).toBe(true)
    expect(l.arm('a', 'beat-it')).toBe(false)
    expect(l.arm('yt:b', 'beat-it')).toBe(false)
    expect(l.arm('c', null)).toBe(false)
    expect(l.arm('d', 'beat-it')).toBe(true)
  })
})

describe('the best part', () => {
  it('is the first time the most repeated line is sung', () => {
    const ls = [line(0, 1000, 'Verse one goes here'), line(1, 9000, 'Hold on to the night'), line(2, 12000, 'Another verse line'), line(3, 20000, 'Hold on to the night!'), line(4, 30000, 'Hold on to the night')]
    expect(bestPartMs(ls)).toBe(9000)
  })
  it('without a repeat it is a line a third in, and without lyrics null', () => {
    const ls = [line(0, 0, 'First line here'), line(1, 5000, 'Second line here'), line(2, 10000, 'Third line here')]
    expect(bestPartMs(ls)).toBe(5000)
    expect(bestPartMs([])).toBeNull()
  })
  it('ignores backing lines', () => {
    expect(bestPartMs([line(0, 0, 'oh oh oh oh', 'backing'), line(1, 3000, 'oh oh oh oh', 'backing')])).toBeNull()
  })
})

describe('the 69 counter', () => {
  it('fires when the 69th song starts, once', () => {
    const c = new TrackCounter(), t = { now: 1_000_000 }
    expect(playSongs(c, t, 0, TARGET - 1)).toBe(0)
    expect(c.count).toBe(TARGET - 1)
    expect(c.feed(t.now, 's68', true)).toBe(true)
    t.now += 1000
    expect(playSongs(c, t, 100, 3)).toBe(0)
  })
  it('a song needs 30 s to count; skipped ones do not', () => {
    const c = new TrackCounter(), t = { now: 0 }
    for (let s = 0; s < 10; s++) { c.feed(t.now, `x${s}`, true); t.now += 1000; c.feed(t.now, `x${s}`, true); t.now += (MIN_PLAY_MS / 2) }
    expect(c.count).toBe(0)
    // exactly the minimum
    const d = new TrackCounter(); t.now = 0
    d.feed(0, 'a', true)
    for (let s = 1; s < 30; s++) d.feed(s * 1000, 'a', true)
    expect(d.count).toBe(0)
    d.feed(30_000, 'a', true)
    expect(d.count).toBe(1)
    d.feed(31_000, 'a', true)
    expect(d.count).toBe(1)
  })
  it('paused time does not count', () => {
    const c = new TrackCounter()
    c.feed(0, 'a', true)
    for (let s = 1; s < 100; s++) c.feed(s * 1000, 'a', false)
    c.feed(100_000, 'a', true)
    expect(c.count).toBe(0)
  })
  it('resets after 30 minutes with nothing playing, but not after 29', () => {
    const t = { now: 0 }
    let c = new TrackCounter()
    playSongs(c, t, 0, 5)
    const stop = t.now
    c.feed(stop, null, false)
    c.feed(stop + IDLE_RESET_MS - 1000, null, false)
    c.feed(stop + IDLE_RESET_MS - 500, 'next', true)
    expect(c.count).toBe(5)
    c = new TrackCounter(); t.now = 0
    playSongs(c, t, 0, 5)
    const s2 = t.now
    c.feed(s2, null, false)
    c.feed(s2 + IDLE_RESET_MS, 'next', true)
    expect(c.count).toBe(0)
  })
  it('a reset session can reach 69 again', () => {
    const c = new TrackCounter(), t = { now: 0 }
    playSongs(c, t, 0, TARGET - 1)
    expect(c.feed(t.now, 'z', true)).toBe(true)
    c.feed(t.now += 1000, null, false)
    t.now += IDLE_RESET_MS
    c.feed(t.now, null, false)
    expect(c.count).toBe(0)
    expect(playSongs(c, t, 500, TARGET - 1)).toBe(0)
    expect(c.feed(t.now, 'again', true)).toBe(true)
  })
})

describe('achievements', () => {
  beforeEach(() => resetAchievements())
  it('has the eight ids', () => {
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual(['pest-control', 'run-it-back', 'ku-lo-sa', 'still-dre', 'beat-it', 'tokyo-drift', 'do-i-wanna-know', 'dooron-dooron'])
  })
  it('shows the big badge for every one of them, once', () => {
    for (const a of ACHIEVEMENTS) {
      useEggStage.setState({ badge: null })
      unlock(a.id)
      expect(useEggStage.getState().badge).toBe(a.id)
      useEggStage.setState({ badge: null })
      unlock(a.id)
      expect(useEggStage.getState().badge).toBeNull()
    }
  })
  it('unlocks once and persists', () => {
    expect(unlockedCount()).toBe(0)
    expect(unlock('beat-it')).toBe(true)
    const at = useAchievements.getState().unlocked['beat-it']
    expect(unlock('beat-it')).toBe(false)
    expect(useAchievements.getState().unlocked['beat-it']).toBe(at)
    expect(unlockedCount()).toBe(1)
    expect(readUnlocked(localStorage.getItem(ACHIEVEMENTS_KEY))).toEqual({ 'beat-it': at })
  })
  it('ignores junk in storage', () => {
    expect(readUnlocked('nope')).toEqual({})
    expect(readUnlocked('{"beat-it":"x","bogus":5,"ku-lo-sa":7}')).toEqual({ 'ku-lo-sa': 7 })
  })
})

describe('chime and egg files', () => {
  it('the double chime is two notes, twice is four', () => {
    expect(chimeNotes(1)).toHaveLength(2)
    expect(chimeNotes(2)).toHaveLength(4)
    expect(chimeMs(2)).toBeGreaterThan(chimeMs(1))
  })
  it('finds an egg\'s files by name', () => {
    const names = ['Tokyo Drift 2.mp4', 'tokyo-drift-1.MP4', 'tokyo-drift.txt', 'beat-it.gif', 'beat-it-old.txt', 'tokyo-driftwood.mp4']
    expect(pickFiles(names, 'tokyo-drift')).toEqual(['tokyo-drift-1.MP4', 'Tokyo Drift 2.mp4'])
    expect(pickFiles(names, 'beat-it')).toEqual(['beat-it.gif'])
    expect(keyOf('Beat It.GIF')).toBe('beat-it')
  })
  it('credit comes from the text file, else the file name', () => {
    expect(creditFrom('\n @someone on Instagram\nmore', 'tokyo-drift-1.mp4')).toBe('@someone on Instagram')
    expect(creditFrom(undefined, 'tokyo-drift-1.mp4')).toBe('tokyo drift 1')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SWALLOW_MS } from '@/ui/swallow'
import { readyText } from '@/ui/StyleStore'
import { GAP, HOLD, LATE } from './noticeTime'
import { clearToasts, reading, settled, showToast, useToast } from './toast'

const now = () => useToast.getState().toast?.text ?? null
const id = () => useToast.getState().toast?.id
beforeEach(() => void vi.useFakeTimers())
afterEach(() => { clearToasts(); vi.runAllTimers(); vi.useRealTimers() })

describe('the pop-ups', () => {
  it('count their time from when they stand still', () => {
    showToast('One'); vi.advanceTimersByTime(1400); settled()
    vi.advanceTimersByTime(HOLD - 1)
    expect(now()).toBe('One')
    vi.advanceTimersByTime(1)
    expect(now()).toBe(null)
  })
  it('a brief one leaves under the pointer too', () => {
    showToast('A longer line that would take a while to read through', { now: true, brief: true }); settled()
    reading.now = () => true
    vi.advanceTimersByTime(HOLD)
    reading.now = () => false
    expect(now()).toBe(null)
  })
  it('stay their time when nothing reports them settled, and the next one waits until the last is gone', () => {
    showToast('One'); showToast('Two')
    vi.advanceTimersByTime(LATE + HOLD - 1)
    expect(now()).toBe('One')
    vi.advanceTimersByTime(1)
    expect(now()).toBe(null)
    vi.advanceTimersByTime(GAP - 1)
    expect(now()).toBe(null)
    vi.advanceTimersByTime(1)
    expect(now()).toBe('Two')
    vi.advanceTimersByTime(LATE + HOLD - 1)
    expect(now()).toBe('Two')
  })
  it('that come while one is being taken wait for it too', () => {
    showToast('One'); vi.advanceTimersByTime(LATE + HOLD); showToast('Two')
    expect(now()).toBe(null)
    vi.advanceTimersByTime(GAP)
    expect(now()).toBe('Two')
  })
  it('keep the queue short: the oldest waiting ones go', () => {
    for (const t of ['One', 'Two', 'Three', 'Four', 'Five']) showToast(t)
    const seen = [now()]
    for (let i = 0; i < 4; i++) { vi.advanceTimersByTime(LATE + HOLD + GAP); seen.push(now()) }
    expect(seen).toEqual(['One', 'Four', 'Five', null, null])
  })
  it('about the same thing change the words in place, with their time back', () => {
    showToast('Reduced motion on')
    const was = id()
    settled(); vi.advanceTimersByTime(2900); showToast('Reduced motion off')
    expect([now(), id()]).toEqual(['Reduced motion off', was])
    vi.advanceTimersByTime(2900)
    expect(now()).toBe('Reduced motion off')
    vi.advanceTimersByTime(5000)
    expect(now()).toBe(null)
  })
  it('a toggle that waits is only told once, as it ended', () => {
    showToast('One'); showToast('Reduced motion on'); showToast('Two'); showToast('Reduced motion off')
    vi.advanceTimersByTime(LATE + HOLD + GAP)
    expect(now()).toBe('Two')
    vi.advanceTimersByTime(LATE + HOLD + GAP)
    expect(now()).toBe('Reduced motion off')
  })
  it('one that has to be seen now takes over, and clearing takes everything', () => {
    showToast('One'); showToast('Two'); showToast('Hint', { now: true })
    expect(now()).toBe('Hint')
    showToast('Three'); clearToasts()
    expect(now()).toBe(null)
    vi.advanceTimersByTime(9000)
    expect(now()).toBe(null)
  })
  it('stay while the pointer rests on them', () => {
    showToast('One')
    reading.now = () => true
    vi.advanceTimersByTime(20_000)
    expect(now()).toBe('One')
    reading.now = () => false
    vi.advanceTimersByTime(700)
    expect(now()).toBe(null)
  })
  it('leave room for the way out', () => expect(GAP).toBeGreaterThanOrEqual(SWALLOW_MS))
})

it('the restart banner names one or two styles and counts more', () => {
  expect(readyText(['Neon'])).toBe('Neon is ready.')
  expect(readyText(['Neon', 'Koi'])).toBe('Neon and Koi are ready.')
  expect(readyText(['Neon', 'Koi', 'Vinyl'])).toBe('3 styles are ready.')
})

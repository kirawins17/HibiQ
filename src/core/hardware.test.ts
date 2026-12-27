import { describe, expect, it } from 'vitest'
import { cameraShape, type CameraOpts, type DisplayInfo } from './hardware'

const o: CameraOpts = { camera: 'auto', camPos: 'center', camOffset: 0, camSize: 1, notch: false }
const base = { id: 1, platform: 'darwin', scaleFactor: 2, displays: 1, cornerRadius: 10 }
// 14-inch MacBook Pro at its default 1512x982: AppKit reports a 32 pt top inset and a ~192 pt notch
const mbp: DisplayInfo = { ...base, internal: true, bounds: { x: 0, y: 0, width: 1512, height: 982 }, window: { x: 0, y: 0, width: 1512, height: 982 }, notch: { x: 660, width: 192, height: 32 }, camera: 'notch' }
const winLaptop: DisplayInfo = { ...base, platform: 'win32', cornerRadius: 0, internal: true, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, window: { x: 0, y: 0, width: 1920, height: 1080 }, notch: null, camera: 'bezel' }
const external: DisplayInfo = { ...winLaptop, id: 2, internal: false, bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, window: { x: 0, y: 0, width: 2560, height: 1440 }, camera: 'none', displays: 2 }

describe('camera glow placement', () => {
  it('wraps a detected Mac notch exactly', () => {
    expect(cameraShape(o, mbp, { w: 1512, h: 982 })).toEqual({ kind: 'notch', cx: 756, w: 192, h: 32, detected: true })
  })
  it('follows the notch when the window is offset on its display', () => {
    const s = cameraShape(o, { ...mbp, window: { x: 100, y: 0, width: 1000, height: 900 } }, { w: 1000, h: 900 })
    expect(s.kind === 'notch' && s.cx).toBe(656)
  })
  it('puts a halo at the top-centre bezel of a laptop without a notch', () => {
    const s = cameraShape(o, winLaptop, { w: 1920, h: 1080 })
    expect(s.kind).toBe('halo')
    expect(s.kind === 'halo' && s.cx).toBe(960)
  })
  it('leaves external screens to the edge glow unless turned on', () => {
    expect(cameraShape(o, external, { w: 2560, h: 1440 }).kind).toBe('none')
    expect(cameraShape({ ...o, camera: 'on' }, external, { w: 2560, h: 1440 }).kind).toBe('halo')
  })
  it('nudges and resizes', () => {
    const s = cameraShape({ ...o, camPos: 'left', camOffset: 40, camSize: 1.5 }, winLaptop, { w: 1920, h: 1080 })
    expect(s.kind === 'halo' && [s.cx, s.w]).toEqual([1920 * 0.2 + 40, 225])
  })
  it('falls back to no notch when nothing is detected, with manual placement available', () => {
    expect(cameraShape(o, null, { w: 1600, h: 900 }).kind).toBe('none')
    expect(cameraShape({ ...o, notch: true }, null, { w: 1600, h: 900 }).kind).toBe('notch')
    expect(cameraShape({ ...o, camera: 'on' }, null, { w: 1600, h: 900 }).kind).toBe('halo')
  })
  it('hides when the window does not reach the top of its display', () => {
    expect(cameraShape(o, { ...mbp, window: { x: 0, y: 200, width: 800, height: 600 } }, { w: 800, h: 600 }).kind).toBe('none')
  })
  it('turns off', () => expect(cameraShape({ ...o, camera: 'off' }, mbp, { w: 1512, h: 982 }).kind).toBe('none'))
})

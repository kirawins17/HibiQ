import { afterEach, describe, expect, it, vi } from 'vitest'

const on = async (platform: string) => {
  vi.resetModules()
  ;(window as { hibiq?: unknown }).hibiq = { platform }
  return import('./platform')
}
afterEach(() => void delete (window as { hibiq?: unknown }).hibiq)
describe('platform', () => {
  it('speaks the way each system does', async () => {
    const mac = await on('darwin')
    expect([mac.COMPUTER, mac.TRAY, mac.keys('Ctrl Alt L'), mac.keys('Ctrl K')]).toEqual(['Mac', 'menu bar', 'Control Option L', 'Cmd K'])
    const win = await on('win32')
    expect([win.COMPUTER, win.TRAY, win.keys('Ctrl Alt L')]).toEqual(['PC', 'tray', 'Ctrl Alt L'])
  })
})

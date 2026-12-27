import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import PestControl from './PestControl'
import Achievements from './Achievements'
import { ACHIEVEMENTS, unlock } from '@/core/achievements'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const mount = (el: React.ReactElement) => {
  const host = document.createElement('div')
  act(() => createRoot(host).render(el))
  return host
}

describe('menu header panels', () => {
  it('Pest control shows the ID with a copy button and the calm state while it has no address', () => {
    const h = mount(<PestControl active={false} />)
    expect(h.textContent).toMatch(/HQ-[0-9A-Z]{10}/)
    expect(h.querySelector('[aria-label="Copy report ID"]')).toBeTruthy()
    expect(h.textContent).toContain('Pest control opens soon')
  })
  it('Achievements lists all, dimmed until earned', () => {
    unlock('pest-control')
    const h = mount(<Achievements />)
    expect(h.querySelectorAll('.ach-item')).toHaveLength(ACHIEVEMENTS.length)
    expect(h.querySelectorAll('.ach-item.on').length).toBeGreaterThanOrEqual(1)
    expect(h.textContent).toContain('A song unlocks this.')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary, { isGlLoss } from './ErrorBoundary'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function run(failures: number, msg: string) {
  // the boundary logs once per error it catches; the child heals after `failures` of them
  let caught = 0
  ;(window as unknown as { hibiq: unknown }).hibiq = { log: () => void caught++ }
  const Flaky = () => {
    if (caught < failures) throw new Error(msg)
    return <p>fine</p>
  }
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  act(() => root.render(<ErrorBoundary what="Neon stopped working" action="Switch" onAction={() => {}}><Flaky /></ErrorBoundary>))
  return host
}

describe('error boundary', () => {
  it('recognises context loss errors', () => {
    expect(isGlLoss(new Error('Error creating WebGL context.'))).toBe(true)
    expect(isGlLoss(new Error('x is undefined'))).toBe(false)
  })
  it('starts a style again once after a context loss', () => {
    expect(run(1, 'Error creating WebGL context.').textContent).toBe('fine')
  })
  it('shows the message when it fails again', () => {
    expect(run(2, 'Error creating WebGL context.').textContent).toContain('stopped working')
  })
  it('shows the message at once for other errors', () => {
    expect(run(1, 'boom').textContent).toContain('stopped working')
  })
})

/** The light on a glass button follows the pointer (glass.css). One listener for the whole app. */
export function followLight() {
  const move = (e: PointerEvent) => {
    const b = (e.target as Element | null)?.closest?.('button')
    if (!b || getComputedStyle(b).getPropertyValue('--glass') === '') return
    const r = b.getBoundingClientRect()
    b.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`)
    b.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`)
  }
  addEventListener('pointermove', move, { passive: true })
  return () => removeEventListener('pointermove', move)
}

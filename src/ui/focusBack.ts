import { useEffect, useState } from 'react'

/** when this goes away and focus is left nowhere, hand it back to whatever had it before */
export function useFocusBack() {
  const [was] = useState(() => document.activeElement)
  useEffect(() => () => {
    requestAnimationFrame(() => {
      const now = document.activeElement
      if ((!now || now === document.body) && was instanceof HTMLElement && was !== document.body && was.isConnected) was.focus({ preventScroll: true })
    })
  }, [was])
}

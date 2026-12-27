import { useEffect, useState } from 'react'
import { useSettings } from './settings'

/** the app's own answer: the setting, or what Windows asks for */
export function useReducedMotion() {
  const pref = useSettings((s) => s.reducedMotion)
  const [sys, setSys] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setSys(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return pref === 'on' || (pref === 'system' && sys)
}

import { useEffect, useState } from 'react'

interface Battery extends EventTarget { charging: boolean; level: number }
/** this computer's battery: whether it runs on it, and how much is left (plugged in and full where that can't be known) */
export function useBattery() {
  const [now, setNow] = useState({ onBattery: false, level: 1 })
  useEffect(() => {
    let b: Battery | null = null
    let live = true
    const read = () => { if (live && b) setNow({ onBattery: !b.charging, level: b.level }) }
    void (navigator as unknown as { getBattery?: () => Promise<Battery> }).getBattery?.().then((x) => {
      if (!live) return
      b = x
      read()
      b.addEventListener('chargingchange', read)
      b.addEventListener('levelchange', read)
    }).catch(() => {})
    return () => {
      live = false
      b?.removeEventListener('chargingchange', read)
      b?.removeEventListener('levelchange', read)
    }
  }, [])
  return now
}

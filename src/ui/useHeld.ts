import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HOLD, LATE } from '@/state/noticeTime'

/**
 * Keeps a notice up until it could be read, however short the thing it tells about was. `want` is what
 * there is to say now (null: nothing) and `id` tells one notice from the next. The first thing that comes
 * back is what to show: `want` with the same id changes the words at once, anything else waits until the
 * one that is up has had its time. `over` says when that one no longer holds true, or was answered: then
 * it goes at once. The second is the notice's onSettled.
 */
export function useHeld<T>(want: T | null, id: (t: T) => string, over: (t: T) => boolean = () => false): [T | null, () => void] {
  const [up, setUp] = useState<T | null>(want)
  const [rest, setRest] = useState(0)
  const key = up === null ? null : id(up)
  const was = useRef<string | null>(null)
  const till = useRef(0)
  useLayoutEffect(() => {
    if (key !== null) till.current = performance.now() + HOLD + (was.current === null ? LATE : 0)
    was.current = key
  }, [key])
  const settled = useCallback(() => {
    till.current = performance.now() + HOLD
    setRest((n) => n + 1)
  }, [])
  const stale = up !== null && over(up)
  useEffect(() => {
    if (up === want) return
    if (up === null || stale || (want !== null && id(want) === key)) return setUp(() => want)
    const t = setTimeout(() => setUp(() => want), Math.max(0, till.current - performance.now()))
    return () => clearTimeout(t)
  }, [want, up, stale, rest]) // eslint-disable-line react-hooks/exhaustive-deps
  return [up, settled]
}

/**
 * How every notice arrives (3.12): it drops out of the top bar like a bead of water leaving the pill,
 * narrow and stretched first, then settles with a spring. It leaves through src/ui/swallow.ts. Reduced
 * motion gets a plain fade. Transform and opacity only.
 */
export function dropIn(reduced: boolean, big = false) {
  if (reduced) return { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
  return {
    initial: { opacity: 0, y: big ? -44 : -34, scaleX: 0.32, scaleY: 1.25, filter: 'blur(6px)' },
    animate: { opacity: 1, y: 0, scaleX: 1, scaleY: 1, filter: 'blur(0px)' },
    transition: { type: 'spring' as const, stiffness: big ? 300 : 380, damping: big ? 22 : 26, mass: 0.9 },
  }
}

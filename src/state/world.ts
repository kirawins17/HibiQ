import { create } from 'zustand'

/** Vespera, the valley inside the Click Wheel player (src/ui/World.tsx). `from` is the screen it opens out of. */
export interface Box { x: number; y: number; w: number; h: number }
export const useWorld = create<{ from: (() => Box | null) | null }>(() => ({ from: null }))
export const openWorld = (from: () => Box | null) => useWorld.setState({ from })
export const closeWorld = () => useWorld.setState({ from: null })

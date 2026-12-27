export interface Rect { x: number; y: number; width: number; height: number }
export type MiniSize = 'small' | 'medium' | 'large'
export const MINI_SIZES: Record<MiniSize, { width: number; height: number }>
export function areaFor(bounds: Rect, areas: Rect[]): Rect | null
export function snapToCorner(bounds: Rect, areas: Rect[], opts?: { threshold?: number; margin?: number }): Rect | null
export function resizeAnchored(bounds: Rect, size: { width: number; height: number }, areas: Rect[], threshold?: number): Rect

import { useState, createElement, lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { StyleId } from '@/state/settings'
import type { StyleProps } from './shared'
import Karaoke from './Karaoke'
import Scroll from './Scroll'

/**
 * Style contract. Every style:
 *  - reads lyric time per frame through useFrame/useActiveIndex (never React state per frame)
 *  - hands the outgoing line off while the incoming one arrives (no empty frames between lines)
 *  - declares a perf tier so low-power mode can steer away from heavy scenes
 *  - honours `reduced` (no flashes, no camera moves; crossfades only)
 */
type Family = 'phone' | 'type' | 'art' | 'scene' | 'classic'
type Tier = 'light' | 'medium' | 'heavy'

/** the menu's style families */
export type MenuGroup = 'cinematic' | 'cosy' | 'social' | 'type' | 'nature' | 'players' | 'edits'

export interface StyleDef {
  id: StyleId
  name: string
  blurb: string
  family: Family
  /** which menu family the style is listed under */
  group: MenuGroup
  tier: Tier
  /** the style shows the cover/title itself, so the corner chip hides */
  ownsMeta?: boolean
  /** mood hints for auto style: calm 0 .. energetic 1 */
  energy: number
  Component: ComponentType<StyleProps> | LazyExoticComponent<ComponentType<StyleProps>>
  preload?: () => Promise<unknown>
  /** the style's code is already in memory */
  loaded?: () => boolean
}

/**
 * Lazy style: code-split, but once preloaded the registry swaps in the real component, so picking
 * it never suspends (React holds suspense reveals for ~300 ms, which would blow the switch budget).
 */
// Each lazy style gets one stable wrapper component. At mount it uses the real module if a preload
// already fetched it (instant switch, no Suspense) or the lazy loader if not, and keeps that choice
// for its whole life, so a style is never remounted (and restarted) because its code finished loading.
const lazyStyle = (load: () => Promise<{ default: ComponentType<StyleProps> }>) => {
  const Lazy = lazy(load)
  let Impl: ComponentType<StyleProps> | null = null
  function Stable(p: StyleProps) {
    const [C] = useState<ComponentType<StyleProps>>(() => Impl ?? Lazy)
    return createElement(C, p)
  }
  return {
    Component: Stable as StyleDef['Component'],
    preload: () => load().then((m) => void (Impl = m.default)),
    loaded: () => Impl !== null,
  }
}

/** Karaoke keeps the former Scroll style as its "tilted sheet" layout. */
function KaraokeStyle(p: StyleProps) {
  return createElement(p.settings.layout === 'tilted' ? Scroll : Karaoke, p)
}

export const STYLES: StyleDef[] = [
  { id: 'reel', group: 'social', name: 'Messages', blurb: 'A text thread, typed in time', family: 'phone', tier: 'light', energy: 0.35, ...lazyStyle(() => import('./Reel')) },
  { id: 'notify', group: 'social', name: 'Notifications', blurb: 'Banners drop in with each line', family: 'phone', tier: 'light', energy: 0.4, ownsMeta: true, ...lazyStyle(() => import('./Notify')) },
  { id: 'lock', group: 'social', name: 'Lock screen', blurb: 'Big clock, the line beneath it', family: 'phone', tier: 'light', energy: 0.2, ownsMeta: true, ...lazyStyle(() => import('./Lock')) },
  { id: 'drive', group: 'cinematic', name: 'Drive & Listen', blurb: 'Ride through a real city, lyrics as subtitles', family: 'scene', tier: 'light', energy: 0.3, ...lazyStyle(() => import('./Drive')) },
  { id: 'pass', group: 'social', name: 'Boarding pass', blurb: 'The song as a travel pass', family: 'phone', tier: 'light', energy: 0.25, ownsMeta: true, ...lazyStyle(() => import('./Pass')) },
  { id: 'ladder', group: 'type', name: 'Whiplash', blurb: 'Words whip in on a lit violet screen', family: 'type', tier: 'light', energy: 0.7, ...lazyStyle(() => import('./Whiplash')) },
  { id: 'karaoke', group: 'type', name: 'Karaoke', blurb: 'Big lines, soft word fill', family: 'type', tier: 'light', energy: 0.45, Component: KaraokeStyle },
  { id: 'editorial', group: 'type', name: 'Poster', blurb: 'Each line set as a new poster', family: 'type', tier: 'light', energy: 0.3, ...lazyStyle(() => import('./Editorial')) },
  { id: 'kinetic', group: 'edits', name: 'CapCut edit', blurb: 'A streetwear poster for every line', family: 'type', tier: 'medium', energy: 0.95, ...lazyStyle(() => import('./Kinetic')) },
  { id: 'neon', group: 'cinematic', name: 'Neon', blurb: 'A neon sign and cover adrift over black water', family: 'type', tier: 'medium', energy: 0.6, ...lazyStyle(() => import('./Neon')) },
  { id: 'aurora', group: 'nature', name: 'Aurora', blurb: 'Northern lights in album colours', family: 'art', tier: 'medium', energy: 0.15, ...lazyStyle(() => import('./Aurora')) },
  { id: 'constellation', group: 'nature', name: 'Constellation', blurb: 'Every word a star, over your cover under water', family: 'art', tier: 'medium', energy: 0.25, ...lazyStyle(() => import('./Constellation')) },
  { id: 'branches', group: 'nature', name: 'Branches', blurb: 'The song grows like a tree', family: 'art', tier: 'medium', energy: 0.2, ...lazyStyle(() => import('./Branches')) },
  { id: 'typegarden', group: 'nature', name: 'Type Garden', blurb: 'Words written among growing flowers', family: 'art', tier: 'medium', energy: 0.3, ...lazyStyle(() => import('./TypeGarden')) },
  { id: 'code', group: 'cosy', name: 'Code', blurb: 'Lyrics typed into real code', family: 'art', tier: 'light', energy: 0.4, ...lazyStyle(() => import('./Code')) },
  { id: 'ascii', group: 'cosy', name: 'ASCII', blurb: 'The cover and lyrics drawn in text characters', family: 'art', tier: 'light', energy: 0.35, ...lazyStyle(() => import('./Ascii')) },
  { id: 'paint', group: 'cosy', name: 'Paint', blurb: 'Brush strokes in album colours', family: 'art', tier: 'medium', energy: 0.5, ...lazyStyle(() => import('./Paint')) },
  { id: 'particles', group: 'cinematic', name: 'Particles', blurb: 'Words form from dust and scatter', family: 'art', tier: 'medium', energy: 0.75, ...lazyStyle(() => import('./Particles')) },
  { id: 'depth', group: 'cinematic', name: 'Spiral', blurb: 'Lyrics wound on a turning 3D coil', family: 'scene', tier: 'heavy', energy: 0.55, ...lazyStyle(() => import('./Depth')) },
  { id: 'vinyl', group: 'players', name: 'Vinyl room', blurb: 'A cosy room, your record spinning', family: 'scene', tier: 'heavy', energy: 0.2, ...lazyStyle(() => import('./Vinyl')) },
  { id: 'koi', group: 'cosy', name: 'Koi pond', blurb: 'Koi drifting under the words', family: 'scene', tier: 'medium', energy: 0.15, ...lazyStyle(() => import('./Koi')) },
  { id: 'caredit', group: 'edits', name: 'Car edit', blurb: 'Creator car edits with clean titles', family: 'scene', tier: 'medium', energy: 0.8, ...lazyStyle(() => import('./CarEdit')) },
  { id: 'stretch', group: 'edits', name: 'Stretch', blurb: 'Tall words in a red frame, yellow blocks on the big ones', family: 'type', tier: 'light', energy: 0.75, ownsMeta: true, ...lazyStyle(() => import('./Stretch')) },
  { id: 'scrawl', group: 'edits', name: 'Scrawl', blurb: 'Marker words slam onto a two-colour photo', family: 'type', tier: 'light', energy: 0.85, ...lazyStyle(() => import('./Scrawl')) },
  { id: 'ipod', group: 'players', name: 'Click Wheel', blurb: 'A retro pocket player, lyrics on its screen', family: 'scene', tier: 'light', energy: 0.4, ownsMeta: true, ...lazyStyle(() => import('./Ipod')) },
  // the original web styles, kept exactly so you can compare and choose
  { id: 'classic-reel', group: 'social', name: 'Reel comments', blurb: 'Lyrics as an Instagram comment thread', family: 'classic', tier: 'light', energy: 0.35, ...lazyStyle(() => import('./ClassicReel')) },
  { id: 'classic-kinetic', group: 'type', name: 'Kinetic', blurb: 'The original word-by-word type', family: 'classic', tier: 'light', energy: 0.8, ...lazyStyle(() => import('./ClassicKinetic')) },
  { id: 'classic-depth', group: 'cinematic', name: 'Depth', blurb: 'The original 3D stack with bloom', family: 'classic', tier: 'heavy', energy: 0.5, ...lazyStyle(() => import('./ClassicDepth')) },
  { id: 'punch', group: 'edits', name: 'Punch', blurb: 'The original one huge word', family: 'classic', tier: 'light', energy: 0.85, ...lazyStyle(() => import('./Punch')) },
]

export const styleById = (id: StyleId) => STYLES.find((s) => s.id === id) ?? STYLES[0]

/** Warm a lazy style's code before the user picks it so the switch stays under 300 ms. */

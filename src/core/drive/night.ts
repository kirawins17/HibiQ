/**
 * Night mode for Drive & Listen: the cities that look best after dark, on busy neon nightlife
 * streets, in 4K. Each video was checked through YouTube oEmbed (it exists and can be embedded) and
 * is credited on screen to its own creator while it plays; it is shown muted in YouTube's player.
 * `s` skips each video's intro card.
 */
export interface NightCity { c: string; k: string; v: string[]; s: number[]; a: string[] }

export const NIGHT: NightCity[] = [
  { c: 'Tokyo', k: 'Japan', v: ['dI1Y4v6r-vo', '4OGlflgg0Lg'], s: [40, 40], a: ['Tokyo Vibes', 'Tokyo Ambience'] },
  { c: 'Seoul', k: 'South Korea', v: ['eMv6SCniTPg', 'IwI1_QNytJ8', 'R_dFRThhAd4'], s: [30, 60, 30], a: ['J Utah', 'Seoul Walker', 'Korea Drive'] },
  { c: 'Hong Kong', k: 'China', v: ['XaR6qEt-BIY', '3N9lWOMkZOY'], s: [30, 30], a: ['J Utah', 'Hong Kong Wandering TV'] },
  { c: 'New York City', k: 'USA', v: ['n1xkO0_lSU0', 'soNo7nl4Wi8', 'g-efTl64rPk'], s: [30, 20, 40], a: ['J Utah', 'PonyDrive', 'The Travel Docket'] },
  { c: 'Dubai', k: 'UAE', v: ['y6Bi15Jditk', 'e-dGK0ZEkGY', '3TBjcaMZQzU'], s: [30, 30, 20], a: ['J Utah', 'Dashcam Roadshow', 'Naqshaa'] },
  { c: 'Las Vegas', k: 'USA', v: ['vMh8-1yEwgQ', 'cXMpa2wBQW4', '5g38GNcerTw'], s: [30, 30, 30], a: ['AdventureEveryDay', 'The Traveler : Relaxing Videos', 'The Laughing Lion'] },
]

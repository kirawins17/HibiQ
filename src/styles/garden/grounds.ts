/** Type Garden's ten flat colour grounds. One colour each for the page, the words, the vines, the roses and their pen lines. */
export interface Ground { id: string; name: string; ground: string; ink: string; vine: string; rose: string; petal: string }

export const GROUNDS: Ground[] = [
  { id: 'noir', name: 'Rose noir', ground: '#050506', ink: '#fbf8f2', vine: '#3f62ff', rose: '#f3200f', petal: '#ffb9ad' },
  { id: 'paper', name: 'Paper', ground: '#f3efe4', ink: '#171512', vine: '#24369a', rose: '#f0451f', petal: '#ffe0d2' },
  { id: 'midnight', name: 'Midnight', ground: '#0c1a45', ink: '#f8f9ff', vine: '#93a8f5', rose: '#ff6650', petal: '#ffe1da' },
  { id: 'citrus', name: 'Citrus', ground: '#101b14', ink: '#fff6e6', vine: '#2f9f63', rose: '#f98f0c', petal: '#fff0d4' },
  { id: 'orchid', name: 'Orchid', ground: '#150b22', ink: '#fdf9ff', vine: '#37ab9c', rose: '#dc46ee', petal: '#fbdcff' },
  { id: 'moss', name: 'Moss', ground: '#17382b', ink: '#f7f2e6', vine: '#83cb8c', rose: '#f79fb5', petal: '#ffffff' },
  { id: 'tomato', name: 'Tomato', ground: '#f5280f', ink: '#150705', vine: '#3d0a05', rose: '#fff0dc', petal: '#e2240d' },
  { id: 'butter', name: 'Butter', ground: '#fce6a4', ink: '#1a1710', vine: '#17573a', rose: '#d80f2f', petal: '#ffd9d2' },
  { id: 'blush', name: 'Blush', ground: '#f8d3d8', ink: '#1c1517', vine: '#2c4a92', rose: '#c01634', petal: '#ffe3e6' },
  { id: 'mono', name: 'Mono', ground: '#000000', ink: '#ffffff', vine: '#7a7a7a', rose: '#f0f0f0', petal: '#141414' },
]

export const GROUND_KEY = 'hibiq.typegarden.theme'
/** what the two old themes became */
const OLD: Record<string, string> = { night: 'noir', day: 'paper' }
export function readGround(): string {
  try {
    const v = localStorage.getItem(GROUND_KEY) ?? ''
    const id = OLD[v] ?? v
    if (GROUNDS.some((g) => g.id === id)) return id
  } catch {
    /* storage blocked: the first one */
  }
  return GROUNDS[0].id
}

/** the garden this one was made after. The site's own words and link. */
export const CREDIT = { what: 'After Type Garden, ', who: 'a project by Akshat Agarwal', href: 'https://x.com/art_akshat' }

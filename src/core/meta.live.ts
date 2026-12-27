/**
 * Live cover + credit lookups on varied real tracks (iTunes Search, MusicBrainz, Cover Art Archive).
 * Run: LIVE=1 npx vitest run   -> reference/meta-tracks.json
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { enrichTrack, formatArtists } from './meta'
import type { Track } from './lyrics/types'

const T = (title: string, artist: string, album: string, durationMs: number, kind: string) => ({ kind, id: `live-${title}`, title, artist, album, durationMs }) as Track & { kind: string }
const TRACKS = [
  T('SICKO MODE', 'Travis Scott', 'ASTROWORLD', 312820, 'feature-heavy rap'),
  T('Flashing Lights', 'Kanye West', 'Graduation', 237506, 'feat. credit, player gives only the primary'),
  T('Lemon', '米津玄師', 'Lemon', 255626, 'non-English artist'),
  T('Despacito', 'Luis Fonsi, Daddy Yankee', 'VIDA', 229360, 'Spanish, two credited'),
  T('Less Than Zero', 'The Weeknd', 'Dawn FM', 211814, 'player had no cover (seen on this PC)'),
  T('Bohemian Rhapsody - Remastered 2011', 'Queen', 'A Night At The Opera', 354320, 'remaster suffix'),
  T('Someone Like You', 'Adele', '21', 285240, 'ballad'),
  T('EARFQUAKE', 'Tyler, The Creator', 'IGOR', 190066, 'comma inside the act name'),
  T('what love is - acoustic demo', 'loser_theorem', 'throwaways (acoustic demo)', 131000, 'obscure, likely no cover anywhere'),
]

describe('cover and credit enrichment (live)', () => {
  const rows: unknown[] = []
  for (const t of TRACKS) {
    it(`${t.kind}: ${t.title}`, async () => {
      const m = await enrichTrack(t)
      rows.push({ kind: t.kind, query: `${t.artist} - ${t.title}`, credits: formatArtists(m.artists), cover: m.artUrl ?? null, source: m.source })
      writeFileSync('reference/meta-tracks.json', JSON.stringify(rows, null, 2))
      expect(m.artists.length).toBeGreaterThan(0)
      if (m.artUrl) expect(m.artUrl).toMatch(/^https:\/\//)
    })
  }
})

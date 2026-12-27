import { describe, expect, it } from 'vitest'
import { parseListLink, parsePage, readList } from './ytlist'

const PL = 'PLzMiNMX5U5tZLRdlwoOFjU0BySP2McFZV'
const row = (id: string, title: string, artist: string, time: string, o: { type?: string; album?: string; off?: boolean } = {}) => ({
  musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: id },
    flexColumns: [title, artist, o.album ?? 'One'].map((t) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: t }] } } })),
    fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: time }] } } }],
    overlay: { musicVideoType: o.type ?? 'MUSIC_VIDEO_TYPE_ATV' },
    ...(o.off ? { musicItemRendererDisplayPolicy: 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT' } : {}),
  },
})
const more = (token: string) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } })
const page = (rows: unknown[]) => ({ contents: { secondaryContents: { musicPlaylistShelfRenderer: { contents: rows } } } })

describe('playlist links', () => {
  it('reads the usual shapes', () => {
    expect(parseListLink(`https://www.youtube.com/playlist?list=${PL}&si=x`)).toEqual({ browse: `VL${PL}` })
    expect(parseListLink(`music.youtube.com/playlist?list=OLAK5uy_mz6eafmqdRHSaR4IwG0ll6J6rgv0_ZpGw`)).toEqual({ browse: 'VLOLAK5uy_mz6eafmqdRHSaR4IwG0ll6J6rgv0_ZpGw' })
    expect(parseListLink(`https://www.youtube.com/watch?v=fHI8X4OXluQ&list=${PL}&index=4`)).toEqual({ browse: `VL${PL}`, from: 'fHI8X4OXluQ' })
    expect(parseListLink(`https://youtu.be/fHI8X4OXluQ?list=${PL}`)).toEqual({ browse: `VL${PL}`, from: 'fHI8X4OXluQ' })
    expect(parseListLink('https://music.youtube.com/browse/MPREb_7ltM34kr0mH')).toEqual({ browse: 'MPREb_7ltM34kr0mH' })
  })
  it('says why others cannot be opened, and leaves other text alone', () => {
    for (const l of ['https://youtu.be/fHI8X4OXluQ', 'https://www.youtube.com/playlist?list=WL', 'https://www.youtube.com/watch?v=fHI8X4OXluQ&list=RDfHI8X4OXluQ', 'https://www.youtube.com/playlist?list=PL1']) expect(parseListLink(l)).toHaveProperty('why')
    for (const l of ['blinding lights', 'https://evil.com/playlist?list=' + PL, 'https://youtube.com.evil.com/playlist?list=' + PL]) expect(parseListLink(l)).toBeNull()
  })
})

describe('a list page', () => {
  it('keeps playable songs, cleans video titles and finds the next page', () => {
    const p = parsePage(page([row('aaaaaaaaaaa', 'One More Time', 'Daft Punk', '5:21'), row('bbbbbbbbbbb', 'Gone', 'X', '1:00', { off: true }), row('ccccccccccc', 'Drake - Popstar (Official Video)', 'DrakeVEVO', '3:26', { type: 'MUSIC_VIDEO_TYPE_OMV' }), more('T1')]))
    expect(p.items.map((i) => [i.title, i.artist, i.durationMs])).toEqual([['One More Time', 'Daft Punk', 321_000], ['Popstar', 'Drake', 206_000]])
    expect(p.more).toBe('T1')
  })
  it('reads every page, names an album after itself, and explains an empty list', async () => {
    const asked: unknown[] = []
    const w = window as unknown as { hibiq?: unknown }
    w.hibiq = { ytmList: async (id: string, m?: string) => (asked.push([id, m]), m ? { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [row('ddddddddddd', 'Two', 'A', '2:00')] } }] } : page([row('aaaaaaaaaaa', 'One', 'A', '2:00'), more('T1')])) }
    const l = await readList(`https://www.youtube.com/playlist?list=${PL}`)
    expect(l.items.length).toBe(2)
    expect(l.title).toBe('One')
    expect(asked).toEqual([[`VL${PL}`, undefined], [`VL${PL}`, 'T1']])
    w.hibiq = { ytmList: async () => ({ responseContext: {} }) }
    await expect(readList(`https://www.youtube.com/playlist?list=${PL}`)).rejects.toThrow(/private, empty or gone/)
    delete w.hibiq
  })
})

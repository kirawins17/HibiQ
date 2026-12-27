import { COMPUTER } from '@/core/platform'
import { memo, useMemo, useRef, useState } from 'react'
import { LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { Check, MagnifyingGlass, Star, Trash } from '@phosphor-icons/react'
import { Segmented } from '@/components/ui/controls'
import { STYLES, type StyleDef } from '@/styles'
import { dropPack, getPack, havePack, megabytes, usePacks } from '@/state/packs'
import { seen, useAdded } from '@/state/added'
import { showToast } from '@/state/toast'
import { pressed, seenFor } from './press'
import { useSettings, type StyleId } from '@/state/settings'
import { usePlayback } from '@/state/playback'
import { analyze } from '@/core/lyrics/analysis'
import { GROUPS, groupLabel, groupOf, grouped, searchStyles, type MenuGroup } from '@/ui/menuFamilies'

/**
 * The menu's style section, laid straight on the red. Styles come from the registry and are grouped
 * by family (menuFamilies.ts), so a new style shows up with no change here. Every style has a
 * pre-rendered thumbnail (public/thumbs, made by tools/thumbs.mjs) and none runs until it is chosen.
 * Keys: arrows move between cards by where they sit on screen, Home/End jump, Enter picks, F stars,
 * typing a letter on a card continues in the search.
 */
type Filter = 'all' | 'fav' | MenuGroup
const spring = { type: 'spring', stiffness: 420, damping: 32 } as const
const thumb = (id: StyleId) => `/thumbs/${id}.webp`

/** move focus to the nearest card in the arrow's direction, by on-screen position */
function arrow(e: React.KeyboardEvent, root: HTMLElement | null) {
  const dirs: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
  const d = dirs[e.key]
  const cur = (e.target as HTMLElement).closest<HTMLElement>('[data-card]')
  if (!root || !cur) return
  const cards = [...root.querySelectorAll<HTMLElement>('[data-card]')]
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    ;(e.key === 'Home' ? cards[0] : cards[cards.length - 1])?.focus()
    return
  }
  if (!d) return
  const a = cur.getBoundingClientRect()
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2
  let best: HTMLElement | null = null, score = Infinity
  for (const c of cards) {
    if (c === cur) continue
    const b = c.getBoundingClientRect()
    const dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay
    const along = dx * d[0] + dy * d[1]
    if (along <= 4) continue
    const across = Math.abs(dx * d[1]) + Math.abs(dy * d[0])
    const s = along + across * 2.5
    if (s < score) (score = s), (best = c)
  }
  e.preventDefault()
  // up from the top row goes back to the search
  if (!best && e.key === 'ArrowUp') return root.querySelector<HTMLInputElement>('.mn-search input')?.focus()
  if (best) {
    best.focus()
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }
}

/** hover parallax: the picture leans away from the pointer (two CSS variables, no React state, once a frame) */
let leanAt: { el: HTMLElement; x: number; y: number } | null = null
const lean = (e: React.PointerEvent<HTMLElement>) => {
  if (e.pointerType === 'touch') return
  const queued = leanAt
  leanAt = { el: e.currentTarget, x: e.clientX, y: e.clientY }
  if (queued) return
  requestAnimationFrame(() => {
    const l = leanAt
    leanAt = null
    if (!l) return
    const r = l.el.getBoundingClientRect()
    l.el.style.setProperty('--px', ((l.x - r.left) / r.width - 0.5).toFixed(3))
    l.el.style.setProperty('--py', ((l.y - r.top) / r.height - 0.5).toFixed(3))
  })
}
const unlean = (e: React.PointerEvent<HTMLElement>) => {
  leanAt = null
  e.currentTarget.style.removeProperty('--px')
  e.currentTarget.style.removeProperty('--py')
}

function Card({ d, ring, top, onType }: { d: StyleDef; ring: boolean; top: boolean; onType: (k: string) => void }) {
  const st = useSettings()
  const reduce = useReducedMotion()
  const on = st.style === d.id
  const fav = st.favourites.includes(d.id)
  const pack = usePacks((s) => s.all[d.id])
  const got = usePacks((s) => s.busy[d.id])
  const away = !!pack && !pack.have
  const fresh = useAdded((s) => s.fresh.includes(d.id))
  // got from Get styles this session: it joins the picker after the restart
  const waiting = useAdded((s) => s.pending.includes(d.id))
  const n = STYLES.findIndex((x) => x.id === d.id) + 1
  const [going, setGoing] = useState(false)
  const remove = async (el: HTMLElement) => {
    pressed(el)
    setGoing(true)
    await Promise.all([Promise.resolve(dropPack(d.id)).catch(() => {}), seenFor(700)])
    setGoing(false)
    showToast(havePack(d.id) ? `${d.name} could not be removed. Try again in a moment.` : `${d.name} is off this ${COMPUTER}. Pick it again to download it.`)
  }
  if (waiting) return null
  return (
    <motion.div className={`sp-card ${on ? 'on' : ''} ${top ? 'top' : ''} ${away ? 'away' : ''} ${going ? 'going' : ''}`} whileTap={reduce ? undefined : { scale: 0.97 }} transition={spring}>
      <button
        data-card=""
        className="sp-pick"
        aria-pressed={on}
        aria-label={`${d.name}. ${d.blurb}${away ? `. Not on this ${COMPUTER} yet: picking it downloads ${megabytes(pack.left)}` : ''}`}
        onClick={(e) => { if (away) pressed(e.currentTarget.querySelector('.sp-tag') as HTMLElement); st.setStyle(d.id); seen(d.id) }}
        onPointerMove={lean}
        onPointerLeave={unlean}
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return
          if (e.key === 'f' || e.key === 'F') {
            e.preventDefault()
            e.stopPropagation()
            st.toggleFavourite(d.id)
          } else if (/^[a-z]$/i.test(e.key) && !'gprvlmab'.includes(e.key.toLowerCase())) {
            // a letter that isn't an app shortcut: carry on typing in the search
            e.preventDefault()
            e.stopPropagation()
            onType(e.key)
          }
        }}
      >
        <span className="sp-thumb">
          <span className="sp-img">
            <img src={thumb(d.id)} alt="" width={960} height={540} loading="lazy" decoding="async" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
          </span>
          {on && <motion.span layoutId={reduce || !ring ? undefined : 'sp-ring'} className="sp-ring" transition={spring} />}
          {on && <span className="sp-check" aria-hidden="true"><Check size={13} weight="bold" /></span>}
          {fresh && !away && <span className="sp-tag sp-new">Newly added</span>}
          {away && <span className="sp-tag" aria-hidden="true">{got === undefined ? `Get ${megabytes(pack.left)}` : got > 0 ? `${Math.round(got * 100)}%` : 'Starting'}</span>}
          {got !== undefined && <span className="sp-got" aria-hidden="true" style={{ scale: `${got} 1` }} />}
          {n <= 9 && <kbd className="sp-key" aria-hidden="true">{n}</kbd>}
        </span>
        <span className="sp-name">{d.name}</span>
        <span className="sp-blurb">{d.blurb}</span>
      </button>
      <button className={`sp-fav ${fav ? 'on' : ''}`} tabIndex={-1} aria-pressed={fav} aria-label={`${fav ? 'Remove' : 'Add'} ${d.name} ${fav ? 'from' : 'to'} favourites`} onClick={() => st.toggleFavourite(d.id)}>
        <Star size={14} weight={fav ? 'fill' : 'bold'} />
      </button>
      {going && <span className="sp-tag sp-going" role="status">Removing</span>}
      {(going || (pack?.have && !on)) && (
        <button className="sp-fav sp-drop" aria-label={`Remove ${d.name} from this ${COMPUTER}`} title={`Remove from this ${COMPUTER} (${megabytes(pack.size)})`} disabled={going} onClick={(e) => void remove(e.currentTarget)}>
          <Trash size={14} weight="bold" />
        </button>
      )}
    </motion.div>
  )
}

/** what the style packages take up here, and the whole set in one go */
function Downloads() {
  const all = usePacks((s) => s.all)
  const busy = usePacks((s) => Object.keys(s.busy).length > 0)
  const ids = Object.keys(all)
  if (!ids.length) return null
  // the styles only, as Get styles lists them: the valley behind the Click Wheel is a package too, but no style
  const away = STYLES.map((d) => d.id).filter((id) => all[id] && !all[id].have)
  const sum = (list: string[], k: 'size' | 'left') => list.reduce((n, id) => n + all[id][k], 0)
  const getAll = async () => {
    for (const id of away) {
      try { await getPack(id) } catch (e) { return showToast(`Download stopped: ${(e as Error).message}.`) }
    }
  }
  return (
    <section className="panel-section sp-play sp-store">
      <h3>On this {COMPUTER}</h3>
      <p className="panel-note">Styles download the first time you pick them. Yours take up {megabytes(sum(ids.filter((id) => all[id].have), 'size'))}. Take one off with the bin on its card; it can be downloaded again.</p>
      {away.length > 0 && <button className="sp-more" disabled={busy} onClick={(e) => { pressed(e.currentTarget); void getAll() }}>{busy ? 'Downloading' : `Download the other ${away.length} (up to ${megabytes(sum(away, 'left'))})`}</button>}
    </section>
  )
}

/** the style on screen now, large: a taste of the craft before the grid */
function Hero({ d }: { d?: StyleDef }) {
  if (!d) return null
  return (
    <div className="sp-hero" aria-label="Current style">
      <span className="sp-hero-img" onPointerMove={lean} onPointerLeave={unlean}>
        <span className="sp-img">
          <img key={d.id} src={thumb(d.id)} alt="" width={960} height={540} decoding="async" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
        </span>
      </span>
      <span className="sp-hero-text">
        <span className="sp-hero-k">On screen now</span>
        <span className="sp-hero-name">{d.name}</span>
        <span className="sp-hero-blurb">{d.blurb}</span>
        <span className="sp-hero-tags"><i>{groupLabel(groupOf(d))}</i><i>{d.tier[0].toUpperCase() + d.tier.slice(1)} load</i></span>
      </span>
    </div>
  )
}

/** memoised: opening and closing the menu doesn't re-render the grid */
export default memo(function StylePicker({ search, recent }: { search: React.RefObject<HTMLInputElement | null>; recent: StyleId[] }) {
  const st = useSettings()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const lyrics = usePlayback((x) => x.lyrics)
  const root = useRef<HTMLDivElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  const term = q.trim()
  const hits = useMemo(() => searchStyles(STYLES, term), [term])
  const families = useMemo(() => grouped(STYLES), [])
  const favs = STYLES.filter((d) => st.favourites.includes(d.id))
  const rec = recent.map((id) => STYLES.find((d) => d.id === id)).filter((d): d is StyleDef => !!d)
  // "Yours": starred first, then recently used, once each, one row
  const yours = [...favs, ...rec.filter((d) => !favs.includes(d))].slice(0, 6)
  // three looks that suit the song on now, by the same energy match Auto mood uses
  const forSong = useMemo(() => {
    if (lyrics.status !== 'ready') return []
    const cues = analyze(lyrics.lyrics)
    const mood = cues.length ? Math.min(1, (cues.reduce((a, c) => a + c.energy, 0) / cues.length) * 0.9) : 0.4
    return [...STYLES].filter((d) => d.id !== st.style).sort((a, b) => Math.abs(a.energy - mood) - Math.abs(b.energy - mood)).slice(0, 3)
  }, [lyrics, st.style])
  const PEEK = 3

  // what to show: search hits, one filter, or everything grouped
  type Group = { key: string; title: string; note?: string; items: StyleDef[] }
  const groups: Group[] = term
    ? [{ key: 'hits', title: hits.length ? `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}` : '', items: hits }]
    : filter === 'fav'
      ? [{ key: 'fav', title: 'Favourites', items: favs }]
      : filter !== 'all'
        ? families.filter((g) => g.id === filter).map((g) => ({ key: g.id, title: g.label, note: g.note, items: g.items }))
        : [
            ...(forSong.length ? [{ key: 'song', title: 'For this song', note: 'matched to its energy', items: forSong }] : []),
            ...(yours.length ? [{ key: 'rec', title: 'Yours', note: 'starred and recent', items: yours }] : []),
            ...families.map((g) => ({ key: g.id, title: g.label, note: g.note, items: g.items })),
          ]
  const chipList: [Filter, string, number][] = [
    ['all', 'All', STYLES.length],
    ...(favs.length ? [['fav', 'Favourites', favs.length] as [Filter, string, number]] : []),
    ...families.map((g) => [g.id, g.label, g.items.length] as [Filter, string, number]),
  ]
  // with everything on screen, each family shows its first row; a filter or "Show more" opens it
  const fold = (key: string, items: StyleDef[]) => filter === 'all' && !term && !open[key] && GROUPS.some((g) => g.id === key) && items.length > PEEK + 1
  const pickFilter = (k: Filter) => {
    setQ('')
    setFilter(k)
    root.current?.closest('.mn-card')?.scrollTo({ top: 0 })
  }
  const typeOn = (k: string) => {
    setQ((x) => x + k)
    search.current?.focus({ preventScroll: true })
  }

  return (
    <div className="sp" ref={root}>
      <div className="sp-top">
        <label className="mn-search">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <input
            ref={search}
            type="search"
            value={q}
            placeholder={`Search ${STYLES.length} styles: name, mood or family`}
            aria-label="Search styles"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits[0]) st.setStyle(hits[0].id)
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                root.current?.querySelector<HTMLElement>('.sp-body [data-card]')?.focus()
              }
              // first Esc clears the search; with nothing typed it reaches the menu, which closes
              if (e.key === 'Escape' && q) {
                e.stopPropagation()
                setQ('')
              }
            }}
          />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <div
          className="sp-chips"
          role="radiogroup"
          aria-label="Show"
          ref={chips}
          onKeyDown={(e) => {
            // arrows move along the chips and pick, like any radio group
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
            e.preventDefault()
            const i = chipList.findIndex(([k]) => k === filter)
            const n = chipList[(i + (e.key === 'ArrowRight' ? 1 : chipList.length - 1)) % chipList.length]
            pickFilter(n[0])
            chips.current?.querySelector<HTMLElement>(`[data-k="${n[0]}"]`)?.focus()
          }}
        >
          {chipList.map(([k, l, c]) => {
            const on = filter === k && !term
            return (
              <button key={k} data-k={k} role="radio" aria-checked={on} aria-label={`${l}, ${c}`} tabIndex={on || (term && k === 'all') ? 0 : -1} className={`sp-chip ${on ? 'on' : ''}`} onClick={() => pickFilter(k)}>
                {l}
              </button>
            )
          })}
        </div>
      </div>

      {!term && <Hero d={STYLES.find((d) => d.id === st.style)} />}

      <LayoutGroup>
        <div className="sp-body" onKeyDown={(e) => arrow(e, root.current)}>
          {term && !hits.length && <p className="panel-note">No style matches “{q}”. Try {GROUPS.slice(0, 4).map((g) => g.label.toLowerCase()).join(', ')}, rain or phone.</p>}
          {filter === 'fav' && !favs.length && !term && <p className="panel-note">No favourites yet. Star a style (or press F on it) to keep it here and to shuffle only those.</p>}
          {groups.map(({ key, title, note, items }) => items.length > 0 && (
            <section key={key} className="sp-group" aria-label={title || 'Matches'}>
              {title && (
                <h3>
                  <span>{title}</span>
                  {key !== 'hits' && <b>{items.length}</b>}
                  {note && <em>{note}</em>}
                </h3>
              )}
              <div className="sp-grid">
                {(fold(key, items) ? items.slice(0, PEEK) : items).map((d, i) => <Card key={`${key}-${d.id}`} d={d} ring={key !== 'fav' && key !== 'rec' && key !== 'song'} top={key === 'hits' && i === 0} onType={typeOn} />)}
              </div>
              {fold(key, items) && (
                <button className="sp-more" onClick={() => setOpen((o) => ({ ...o, [key]: true }))}>
                  Show {items.length - PEEK} more {title.toLowerCase()}
                </button>
              )}
            </section>
          ))}
        </div>
      </LayoutGroup>

      <Downloads />
      <section className="panel-section sp-play">
        <h3>Style picking</h3>
        <Segmented label="Each new song" value={st.picker} onChange={(picker) => st.setGlobal({ picker })} options={[{ value: 'manual', label: 'Keep mine' }, { value: 'shuffle', label: 'Shuffle' }, { value: 'auto', label: 'Auto mood' }]} />
        {st.picker !== 'manual' && (
          <p className="panel-note">
            {st.picker === 'shuffle' ? `A new ${st.favourites.length ? 'favourite' : 'style'} each song. Star styles to shuffle only those.` : 'Each song picks a style to match its mood: lyric energy, the beat and the cover colours.'}
          </p>
        )}
      </section>
    </div>
  )
})

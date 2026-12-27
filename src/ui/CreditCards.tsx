import { useState } from 'react'
import { STYLES } from '@/styles'
import { LiquidSeg } from './Liquid'
import { OTHER_CREDITS, STYLE_CREDITS, type Credit } from './credits'
import './credit-cards.css'

/** where each of OTHER_CREDITS stands; the test keeps every one of them on a page */
export const CREDIT_PAGES = [
  { id: 'styles', label: 'Styles', of: [] },
  { id: 'songs', label: 'Songs and art', of: ['wanna', 'dooron', 'kulosa', 'look-pictures', 'own', 'ideas'] },
  { id: 'sounds', label: 'Sounds', of: ['djmiz-sounds', 'nature', 'intro-sound', 'sound'] },
  { id: 'code', label: 'Type and code', of: ['fonts', 'interface', 'code', 'services'] },
] as const

function Card({ id, title, credit, picture }: { id: string; title: string; credit: Credit; picture?: string }) {
  return (
    <li className="cr-card" data-id={id}>
      {picture && <img className="cr-pic" src={picture} alt="" loading="lazy" decoding="async" width={960} height={540} />}
      <div className="cr-text">
        <h4>{title}</h4>
        {credit.who.length > 0 && (
          <ul className="cr-people">
            {credit.who.map((p) => <li key={p.name}>{p.href ? <a href={p.href} target="_blank" rel="noreferrer">{p.name}</a> : <span>{p.name}</span>}</li>)}
          </ul>
        )}
        <p>{credit.note}</p>
      </div>
    </li>
  )
}

/** the people HibiQ is owed to: a thank-you, then every style with its picture and everything else, on four pages */
export default function Credits() {
  const [page, setPage] = useState<(typeof CREDIT_PAGES)[number]['id']>('styles')
  const of: readonly string[] = CREDIT_PAGES.find((p) => p.id === page)!.of
  return (
    <div className="cr">
      <div className="cr-top">
        <p className="cr-thanks">Thank you to everyone here. These people are the only reason HibiQ can give it to you for free. If something made you smile, go and show them some love.</p>
        <LiquidSeg className="lq cr-pages" role="group" aria-label="Credits for">
          {CREDIT_PAGES.map((p) => <button key={p.id} type="button" aria-pressed={p.id === page} onClick={() => setPage(p.id)}>{p.label}</button>)}
        </LiquidSeg>
      </div>
      <div className="cr-scroll" key={page} tabIndex={0} role="region" aria-label={CREDIT_PAGES.find((p) => p.id === page)!.label}>
      <ul className="cr-grid" data-page={page}>
        {page === 'styles'
          ? STYLES.map((s) => <Card key={s.id} id={s.id} title={s.name} credit={STYLE_CREDITS[s.id]} picture={`${import.meta.env.BASE_URL}thumbs/${s.id}.webp`} />)
          : OTHER_CREDITS.filter((g) => of.includes(g.id)).map((g) => <Card key={g.id} id={g.id} title={g.title} credit={g.credit} />)}
      </ul>
      </div>
    </div>
  )
}

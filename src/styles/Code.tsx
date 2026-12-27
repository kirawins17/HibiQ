import { Bug, CaretDown, CheckCircle, Files, FileTs, FileTsx, GearSix, GitBranch, MagnifyingGlass, MusicNotes, PuzzlePiece, UserCircle, Warning, XCircle } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { trackCredits } from '@/core/meta'
import { analyze, type LineCue } from '@/core/lyrics/analysis'
import type { Line } from '@/core/lyrics/types'
import { clock } from '@/core/clock'
import { FONTS, useSettings } from '@/state/settings'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { quality } from '@/core/gpu'
import { lowPower } from '@/core/screen'
import { LiquidSeg } from '@/ui/Liquid'
import { Camera, cameraCss, planShots, seedOf, shotAt, type View } from './codeCamera'

// token kinds, coloured like a dark editor theme: control keywords, storage, functions, strings...
type K = 'ctl' | 'st' | 'fn' | 'str' | 'com' | 'num' | 'var' | 'ty' | 'pun' | 'b1' | 'b2' | 'b3' | 'prop'
type Tok = [K, string]
interface Row {
  toks: Tok[]
  lyric?: number // index of the lyric this row types
  added?: boolean // git gutter: new since last commit
}

const pascal = (s: string, fallback: string) =>
  (s.replace(/[^A-Za-z0-9 ]/g, ' ').split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('') || fallback).slice(0, 26)
const q = (s: string) => `'${s.replace(/'/g, '’')}'`

/** The lyric line as one statement, picked by its role in the song so the file reads like real code. */
function statement(l: Line, i: number, cue: LineCue | undefined): { pre: Tok[]; lyric: Tok; post: Tok[] } {
  const at = (l.start / 1000).toFixed(1)
  if (l.kind === 'backing') return { pre: [['com', '// ']], lyric: ['com', l.text.replace(/[()]/g, '')], post: [] }
  if (cue?.chorus) return { pre: [['var', 'chorus'], ['pun', '.'], ['fn', 'push'], ['b1', '(']], lyric: ['str', q(l.text)], post: [['b1', ')']] }
  switch (i % 5) {
    case 0:
      return { pre: [['ctl', 'await '], ['fn', 'sing'], ['b1', '(']], lyric: ['str', q(l.text)], post: [['b1', ')']] }
    case 1:
      return { pre: [['fn', 'setLine'], ['b1', '('], ['b2', '{ '], ['prop', 'text'], ['pun', ': ']], lyric: ['str', q(l.text)], post: [['pun', ', '], ['prop', 'at'], ['pun', ': '], ['num', at], ['b2', ' }'], ['b1', ')']] }
    case 2:
      return { pre: [['ctl', 'if '], ['b1', '('], ['var', 'beat'], ['pun', '.'], ['prop', 'drop'], ['b1', ') '], ['fn', 'flash'], ['b1', '(']], lyric: ['str', q(l.text)], post: [['b1', ')']] }
    case 3:
      return { pre: [['st', 'const '], ['var', 'hook'], ['pun', ' = ']], lyric: ['str', '`' + l.text + '`'], post: [] }
    default:
      return { pre: [['var', 'queue'], ['pun', '.'], ['fn', 'add'], ['b1', '(']], lyric: ['str', q(l.text)], post: [['pun', ', '], ['b2', '{ '], ['prop', 'glow'], ['pun', ': '], ['num', (0.4 + (cue?.energy ?? 0.5) * 0.6).toFixed(1)], ['b2', ' }'], ['b1', ')']] }
  }
}

function program(lines: Line[], cues: LineCue[], title: string, artist: string) {
  const comp = pascal(title, 'Song')
  const I = (n: number): Tok => ['pun', ' '.repeat(n)]
  const head: Row[] = [
    { toks: [['ctl', 'import '], ['b1', '{ '], ['var', 'useEffect'], ['pun', ', '], ['var', 'useState'], ['b1', ' }'], ['ctl', ' from '], ['str', "'react'"]] },
    { toks: [['ctl', 'import '], ['b1', '{ '], ['var', 'useBeat'], ['b1', ' }'], ['ctl', ' from '], ['str', "'@/hooks/useBeat'"]] },
    { toks: [['ctl', 'import '], ['st', 'type '], ['b1', '{ '], ['ty', 'Lyric'], ['b1', ' }'], ['ctl', ' from '], ['str', "'@/types'"]] },
    { toks: [] },
    { toks: [['com', `/** ${title} by ${artist} */`]] },
    { toks: [['ctl', 'export default '], ['st', 'function '], ['fn', comp], ['b1', '('], ['b2', '{ '], ['var', 'cue'], ['b2', ' }'], ['pun', ': '], ['b2', '{ '], ['prop', 'cue'], ['pun', ': '], ['ty', 'number'], ['b2', ' }'], ['b1', ') '], ['b1', '{']] },
    { toks: [I(2), ['st', 'const '], ['b2', '['], ['var', 'line'], ['pun', ', '], ['fn', 'setLine'], ['b2', ']'], ['pun', ' = '], ['fn', 'useState'], ['pun', '<'], ['ty', 'Lyric'], ['pun', ' | '], ['st', 'null'], ['pun', '>'], ['b2', '('], ['st', 'null'], ['b2', ')']] },
    { toks: [I(2), ['st', 'const '], ['var', 'beat'], ['pun', ' = '], ['fn', 'useBeat'], ['b2', '('], ['var', 'cue'], ['b2', ')']] },
    { toks: [I(2), ['st', 'const '], ['var', 'chorus'], ['pun', ': '], ['ty', 'string'], ['pun', '[] = '], ['b2', '[]']] },
    { toks: [] },
    { toks: [I(2), ['fn', 'useEffect'], ['b2', '('], ['b3', '() '], ['st', '=> '], ['b3', '{']] },
    { toks: [I(4), ['st', 'async '], ['st', 'function '], ['fn', 'play'], ['b1', '() '], ['b1', '{']] },
  ]
  const body: Row[] = []
  const stmts = lines.map((l, i) => statement(l, i, cues[i]))
  lines.forEach((_, i) => {
    if (i > 0 && cues[i]?.sectionStart) {
      body.push({ toks: [], lyric: i, added: true })
      body.push({ toks: [I(6), ['com', `// ${cues[i]?.chorus ? 'chorus' : 'verse'}`]], lyric: i, added: true })
    }
    const st = stmts[i]
    body.push({ toks: [I(6), ...st.pre, st.lyric, ...st.post], lyric: i, added: true })
  })
  const tail: Row[] = [
    { toks: [I(4), ['b1', '}']] },
    { toks: [I(4), ['fn', 'play'], ['b1', '()']] },
    { toks: [I(2), ['b3', '}'], ['pun', ', '], ['b3', '['], ['var', 'cue'], ['b3', ']'], ['b2', ')']] },
    { toks: [] },
    { toks: [I(2), ['ctl', 'return '], ['pun', '<'], ['ty', 'Lyrics'], ['prop', ' line'], ['pun', '='], ['b2', '{'], ['var', 'line'], ['b2', '}'], ['prop', ' beat'], ['pun', '='], ['b2', '{'], ['var', 'beat'], ['b2', '}'], ['pun', ' />']] },
    { toks: [['b1', '}']] },
  ]
  return { comp, head, body, tail, stmts }
}

/**
 * Code: the song is being written live in a dark code editor. Explorer, tabs, breadcrumbs, a
 * minimap, git gutter and status bar make it read as a real editor; each lyric becomes a real-
 * looking statement inside a component, typed character by character in time with the singing,
 * with the rest of the line waiting as grey inline-suggestion text, and the rest of the file below.
 */
export default function Code({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const zoomOn = settings.codeZoom && !reduced
  // the depth-of-field blur is a nicety: off on the low tier and on low power
  const dofOn = !lowPower() && quality.tier < 2
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const prog = useMemo(() => program(lines, cues, track.title || 'Untitled', trackCredits(track) || 'unknown'), [lines, cues, track])
  const typed = useRef<HTMLSpanElement>(null)
  const ghost = useRef<HTMLSpanElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const col = useRef<HTMLSpanElement>(null)
  const caret = useRef<HTMLSpanElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const ide = useRef<HTMLDivElement>(null)
  const dof = useRef<HTMLDivElement>(null)
  const blurNode = useRef<SVGFEGaussianBlurElement>(null)
  const scrollY = useRef(0)
  const time = useRef<HTMLSpanElement>(null)
  // the camera's shot for every line: seeded by the song, so the same song films the same way
  const plan = useMemo(() => planShots(seedOf(track.id || track.title || 'song'), lines.map((l, i) => ({
    section: !!cues[i]?.sectionStart,
    words: l.words.map((w) => w.start - l.start),
    dur: (l.words.at(-1)?.end ?? l.end) - l.start,
    span: (lines[i + 1]?.start ?? l.end + 4000) - l.start,
  }))), [track.id, track.title, lines, cues])

  // rows of the file as it stands right now: the header, every statement up to the current lyric, the tail
  const rows = useMemo(() => {
    const body = prog.body.filter((r) => (r.lyric ?? 0) <= active)
    return [...prog.head, ...body, ...prog.tail]
  }, [prog, active])
  const curRow = rows.findLastIndex((r) => r.lyric === active)

  // keep the line being typed at ~58% of the editor height. Normal scrolls smoothly; under the Zoom
  // camera the scroll is instant, because the camera's own shot change carries the move. A layout
  // effect, so the new line never paints at the old scroll for a frame.
  useLayoutEffect(() => {
    const s = scroller.current, a = area.current
    if (!s || !a) return
    s.style.transition = zoomOn ? 'none' : ''
    const fit = () => {
      const row = s.querySelector<HTMLElement>('.code-row.cur')
      const y = row ? row.offsetTop : 0
      scrollY.current = Math.min(0, a.clientHeight * 0.58 - y)
      s.style.transform = `translateY(${scrollY.current}px)`
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [curRow, rows.length, zoomOn])

  // Zoom: a camera filming the editor window (see codeCamera.ts). The whole window is the subject,
  // so the tabs and the status bar crop in and out at the screen edges like a real screen filmed
  // close. Depth of field is one masked blur layer that holds still within a shot.
  const camera = useRef<Camera | null>(null)
  const dofShot = useRef(-1)
  useEffect(() => {
    if (zoomOn) return
    camera.current = null
    dofShot.current = -1
    if (ide.current) { ide.current.style.transform = ''; ide.current.style.transformOrigin = '' }
    if (root.current) root.current.style.filter = ''
  }, [zoomOn])

  const film = (t: number) => {
    const r = root.current, box = ide.current, c = caret.current, a = area.current
    if (!zoomOn || !r || !box || !c || !a || curRow < 0) return
    // the stage the camera films, and the caret on it, in unscaled px (offsets ignore transforms)
    const cs = getComputedStyle(r)
    const fs = parseFloat(getComputedStyle(a).fontSize) || 14
    const view: View = {
      w: r.clientWidth, h: r.clientHeight,
      top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0,
      charW: fs * 0.6,
      box: { x: box.offsetLeft, y: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight },
    }
    const at = offsetIn(c, r)
    const row = c.closest<HTMLElement>('.code-row')
    // offsets ignore the row's own sideways scroll (see the typing frame), so take it off here
    const src = c.closest<HTMLElement>('.code-src')
    const pos = { x: at.x - (src?.scrollLeft ?? 0), y: at.y - c.offsetTop + (row ? row.offsetHeight / 2 : 0) + scrollY.current }
    const cam = (camera.current ??= new Camera())
    const line = plan[active] ?? plan[0]
    if (!line) return
    const f = cam.update(performance.now(), shotAt(line, t - (lines[active]?.start ?? 0)), view, pos)
    box.style.transformOrigin = '0 0'
    box.style.transform = cameraCss(f.pose, f.focus, view.box)
    // marks a whip in flight (the caret can be mid-pan); tests read it
    if (r.dataset.whip !== (f.settled ? '' : '1')) r.dataset.whip = f.settled ? '' : '1'
    // the whip's motion blur, along one axis, in screen space
    const blur = f.blur.x + f.blur.y
    if (blur > 0.3 && blurNode.current) {
      blurNode.current.setAttribute('stdDeviation', `${f.blur.x.toFixed(1)} ${f.blur.y.toFixed(1)}`)
      if (!r.style.filter) r.style.filter = 'url(#code-whip)'
    } else if (r.style.filter) r.style.filter = ''
    // depth of field: sharp round the caret's anchor, soft away from it. Set once per shot.
    const d = dof.current
    if (d && f.settled && dofShot.current !== f.shot.id) {
      dofShot.current = f.shot.id
      const road = f.shot.kind === 'road', side = f.shot.kind === 'side'
      d.style.setProperty('--fx', `${f.pose.ax.toFixed(0)}px`)
      d.style.setProperty('--fy', `${f.pose.ay.toFixed(0)}px`)
      d.style.setProperty('--rw', `${(view.w * (road ? 0.7 : side ? 0.28 : 0.42)).toFixed(0)}px`)
      d.style.setProperty('--rh', `${(fs * f.pose.z * (road ? 1.6 : 2.6)).toFixed(0)}px`)
      d.style.setProperty('--dof', `${f.shot.dof}px`)
    }
  }
  useFrame(film)
  // a new line moves the caret to another row (and the rows scroll) in React's commit, between two
  // animation frames. Film once right then, before the paint, so no frame shows the new caret through
  // the old shot's matrix (round 2 caught one such frame with the caret 1500 px off screen).
  useLayoutEffect(() => { if (zoomOn) film(clock.now()) })

  useFrame((t) => {
    const l = lines[active]
    const el = typed.current, gh = ghost.current
    if (time.current) {
      const s = Math.max(0, Math.floor(clock.now() / 1000))
      time.current.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    }
    if (!l || !el || !gh) return
    const full = prog.stmts[active].lyric[1]
    const end = l.words.at(-1)?.end ?? l.end
    const p = Math.min(1, Math.max(0, (t - l.start) / Math.max(300, end - l.start)))
    const n = Math.round(full.length * p)
    if (el.dataset.n !== String(n)) {
      el.dataset.n = String(n)
      el.textContent = full.slice(0, n)
      gh.textContent = full.slice(n) + prog.stmts[active].post.map((x) => x[1]).join('')
      if (col.current) col.current.textContent = `Ln ${curRow + 1}, Col ${7 + prog.stmts[active].pre.reduce((a, x) => a + x[1].length, 0) + n}`
      // a line longer than the editor scrolls sideways as it is typed, as a real editor does, so the
      // caret is never cut off by the edge of its own row (a narrow window, a long statement)
      const c = caret.current, src = c?.closest<HTMLElement>('.code-src')
      if (c && src) {
        const right = c.offsetLeft - src.offsetLeft + c.offsetWidth
        const room = Math.max(24, c.offsetWidth * 4)
        const want = Math.max(0, right + room - src.clientWidth)
        if (want > src.scrollLeft) src.scrollLeft = want
      }
    }
  })

  const file = `${prog.comp}.tsx`
  return (
    <>
    <div ref={root} className={`code${zoomOn ? ' zoom' : ''}`} style={{ ...baseVars(settings, palette), '--code-font': FONTS[settings.font].stack } as React.CSSProperties}>
      {zoomOn && (
        <svg className="code-fx" aria-hidden="true">
          <filter id="code-whip" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
            <feGaussianBlur ref={blurNode} stdDeviation="0 0" />
          </filter>
        </svg>
      )}
      <div className="ide" ref={ide}>
        <div className="ide-title">
          <span className="ide-dots"><i /><i /><i /></span>
          <span className="ide-name">{file} · hibiq</span>
        </div>
        <div className="ide-main">
          <nav className="ide-activity" aria-hidden="true">
            <Files size={22} weight="regular" className="on" />
            <MagnifyingGlass size={22} />
            <GitBranch size={22} />
            <Bug size={22} />
            <PuzzlePiece size={22} />
            <span className="grow" />
            <UserCircle size={22} />
            <GearSix size={22} />
          </nav>
          <aside className="ide-side" aria-hidden="true">
            <div className="ide-side-h">Explorer</div>
            <div className="ide-tree">
              <div className="dir"><CaretDown size={11} /> hibiq</div>
              <div className="dir d1"><CaretDown size={11} /> src</div>
              <div className="dir d2"><CaretDown size={11} /> components</div>
              <div className="f d3"><FileTsx size={14} className="tsx" /> Lyrics.tsx</div>
              <div className="f d3 on"><FileTsx size={14} className="tsx" /> {file}<em>U</em></div>
              <div className="dir d2"><CaretDown size={11} /> hooks</div>
              <div className="f d3"><FileTs size={14} className="ts" /> useBeat.ts</div>
              <div className="f d2"><FileTsx size={14} className="tsx" /> App.tsx</div>
              <div className="f d2"><FileTs size={14} className="ts" /> types.ts</div>
              <div className="f d1"><FileTs size={14} className="json" /> package.json</div>
            </div>
          </aside>
          <section className="ide-editor">
            <div className="ide-tabs">
              <span className="ide-tab on"><FileTsx size={14} className="tsx" /> {file} <b>●</b></span>
              <span className="ide-tab"><FileTs size={14} className="ts" /> useBeat.ts</span>
            </div>
            <div className="ide-crumbs"><span>src › components ›</span><FileTsx size={12} className="tsx" /><span>{file} ›</span><span className="c-fn">{prog.comp}</span><span>›</span><span className="c-fn ide-crumb-last">play</span></div>
            <div className="ide-code" ref={area}>
              <div className="ide-scroll" ref={scroller}>
                {rows.map((r, i) => {
                  const cur = i === curRow
                  const st = cur ? prog.stmts[active] : null
                  return (
                    <div key={i} className={`code-row ${cur ? 'cur' : ''} ${r.added ? 'added' : ''}`}>
                      <span className="code-ln">{i + 1}</span>
                      <span className="code-src">
                        {st ? (
                          <>
                            {r.toks.slice(0, r.toks.length - st.post.length - 1).map((tk, j) => <span key={j} className={`c-${tk[0]}`}>{tk[1]}</span>)}
                            <span ref={typed} className={`c-${st.lyric[0]} typed`} />
                            <span ref={caret} className="code-caret" aria-hidden="true" />
                            <span ref={ghost} className="code-ghost" />
                          </>
                        ) : (
                          r.toks.map((tk, j) => <span key={j} className={`c-${tk[0]}`}>{tk[1]}</span>)
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
              <div className="ide-minimap" aria-hidden="true">
                {rows.map((r, i) => (
                  <div key={i} className={i === curRow ? 'cur' : ''}>
                    {r.toks.map((tk, j) => <i key={j} className={`c-${tk[0]}`} style={{ width: tk[1].length * 1.6 }} />)}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
        <footer className="ide-status" aria-hidden="true">
          <span><GitBranch size={13} /> main*</span>
          <span><XCircle size={13} /> 0 <Warning size={13} /> 0</span>
          <span className="grow" />
          <span ref={col}>Ln 1, Col 1</span>
          <span>Spaces: 2</span>
          <span>UTF-8</span>
          <span>TypeScript JSX</span>
          <span><CheckCircle size={13} /> Prettier</span>
          <span><MusicNotes size={13} /> <span ref={time}>0:00</span></span>
        </footer>
      </div>
      {zoomOn && dofOn && <div ref={dof} className="code-dof" aria-hidden="true" />}
    </div>
    {!reduced && <CameraSwitch zoom={settings.codeZoom} />}
    </>
  )
}

/**
 * Regular / Zoom, on screen beside the nav: the menu's Camera control alone was missed. Both write
 * the same setting. It sits outside the filmed window, so the camera never moves, masks or blurs it.
 * With reduced motion there is only Regular, so it is not shown (the menu says why).
 */
function CameraSwitch({ zoom }: { zoom: boolean }) {
  const set = (codeZoom: boolean) => useSettings.getState().update({ codeZoom })
  return (
    <LiquidSeg className="code-cam lq" role="group" aria-label="Camera">
      <button aria-pressed={!zoom} onClick={() => set(false)} title="The whole editor">Regular</button>
      <button aria-pressed={zoom} onClick={() => set(true)} title="Filmed up close">Zoom</button>
    </LiquidSeg>
  )
}

/** an element's layout offset inside `root` (offsets ignore transforms, so this is the unfilmed position) */
function offsetIn(el: HTMLElement, root: HTMLElement) {
  let x = 0, y = 0
  let n: HTMLElement | null = el
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null }
  return { x, y }
}

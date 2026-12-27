import { useEffect, useRef, useState } from 'react'
import { Bug, Check, Copy, ImageSquare, Lightbulb, PaintBrush, SealCheck, Sparkle, X } from '@phosphor-icons/react'
import { Button, Switch } from '@/components/ui/controls'
import { APP_VERSION, EMPTY, LOG_LINES, cachedMine, cleanImage, logTail, myReports, osName, osVersion, pestOpen, readDraft, reportId, saveDraft, sendReport, type Kind, type Mine } from '@/core/pest'
import { useSettings } from '@/state/settings'
import { styleById } from '@/styles'
import './pest.css'

const KINDS: { id: Kind; name: string; hint: string; icon: typeof Bug; body: string }[] = [
  { id: 'bug', name: 'Bug', hint: 'Something breaks', icon: Bug, body: 'What happened, and what did you expect?' },
  { id: 'look', name: 'Look or feel', hint: 'Something is off', icon: Sparkle, body: 'What looks or feels off, and where?' },
  { id: 'idea', name: 'Idea', hint: 'Something to add', icon: Lightbulb, body: 'What should HibiQ do?' },
  { id: 'art', name: 'Fan art', hint: 'You made it', icon: PaintBrush, body: 'Tell us about it.' },
]
const STATUS = { received: 'Received', fixing: 'Fixing', fixed: 'Fixed' } as const

/**
 * Pest control: pick what it is about, write it down, see everything that goes with it, send. The stamp says it
 * arrived, and the list under it how far each report is.
 */
export default function PestControl({ active }: { active: boolean }) {
  const [id] = useState(reportId)
  const [copied, setCopied] = useState(false)
  const [d, setD] = useState(readDraft)
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null)
  const [facts, setFacts] = useState({ os: osName(), log: '' })
  const [state, setState] = useState<{ busy?: boolean; error?: string; sent?: { image: boolean | null } }>({})
  const [mine, setMine] = useState<Mine[]>(() => cachedMine().list)
  const style = useSettings((s) => s.style)
  const pick = useRef<HTMLInputElement>(null)
  const stamp = useRef<HTMLDivElement>(null)
  const open = pestOpen()
  const put = (o: Partial<typeof d>) => setD((was) => { const n = { ...was, ...o }; saveDraft(n); return n })

  // each time the page opens: the log as it is now, and how far the reports are (quietly the old list when offline)
  useEffect(() => {
    if (!active || !open) return
    let live = true
    void Promise.all([osVersion(), logTail()]).then(([os, log]) => live && setFacts({ os, log }))
    if (cachedMine().list.length) void myReports().then((l) => live && setMine(l), () => {})
    return () => { live = false }
  }, [active, open])
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url) }, [image])
  useEffect(() => { if (state.sent) stamp.current?.focus() }, [state.sent])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard blocked: the ID stays on screen to select */ }
  }
  const take = async (file?: File | null) => {
    if (!file) return
    try {
      const blob = await cleanImage(file)
      setImage({ blob, url: URL.createObjectURL(blob) })
      setState({})
    } catch (e) { setState({ error: (e as Error).message }) }
  }
  const send = async () => {
    if (d.title.trim().length < 3) return setState({ error: 'Give it a short title.' })
    if (!d.body.trim()) return setState({ error: 'Say a little about it.' })
    setState({ busy: true })
    try {
      const r = await sendReport(d, { app_version: APP_VERSION, os: facts.os, style: styleById(style).name, log: facts.log }, image?.blob ?? null)
      setState({ sent: { image: r.image } })
      setD({ ...EMPTY, kind: d.kind, with_log: d.kind === 'bug' })
      setImage(null)
      void myReports().then(setMine, () => {})
    } catch (e) { setState({ error: (e as Error).message }) }
  }
  const kind = KINDS.find((k) => k.id === d.kind)!

  return (
    <section className="pest">
      <p className="panel-note">Found a bug? Something off in how HibiQ looks or feels? An idea, or fan art? Tell us here. You see everything that is sent. No name, email or account needed.</p>
      {!open && <p className="pest-soon" role="status"><Bug size={16} weight="bold" aria-hidden="true" /> Pest control opens soon</p>}
      {open && !state.sent && (
        <form className="pest-form" onSubmit={(e) => { e.preventDefault(); void send() }} onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void take(f) } }}>
          <div className="pest-kinds" role="radiogroup" aria-label="What it is about">
            {KINDS.map(({ id: k, name, hint, icon: Icon }) => (
              <label key={k} className="pest-kind">
                <input type="radio" name="pest-kind" value={k} checked={d.kind === k} onChange={() => put({ kind: k, with_log: k === 'bug' })} />
                <Icon size={30} weight={d.kind === k ? 'fill' : 'bold'} aria-hidden="true" />
                <b>{name}</b><span>{hint}</span>
              </label>
            ))}
          </div>
          <label className="pest-field">Title<input value={d.title} maxLength={100} onChange={(e) => put({ title: e.target.value })} /></label>
          <label className="pest-field">{kind.body}<textarea rows={4} value={d.body} maxLength={4000} onChange={(e) => put({ body: e.target.value })} /></label>
          {d.kind === 'bug' && <label className="pest-field">Steps to make it happen again, if you know them<textarea rows={3} value={d.steps} maxLength={2000} onChange={(e) => put({ steps: e.target.value })} /></label>}
          {d.kind === 'art' && (
            <>
              <label className="pest-field">Name to credit, if you want one<input value={d.credit} maxLength={60} onChange={(e) => put({ credit: e.target.value })} /></label>
              <Switch label="HibiQ may show this" hint="Off, only the HibiQ team sees it" checked={d.may_show} onChange={(v) => put({ may_show: v })} />
            </>
          )}
          <div className="pest-image">
            <input ref={pick} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = '' }} />
            <Button variant="quiet" onClick={() => pick.current?.click()}><ImageSquare size={18} weight="bold" aria-hidden="true" /> {image ? 'Another picture' : 'Add a picture'}</Button>
            {image ? <><img src={image.url} alt="The picture that goes with your report" /><button type="button" className="pest-x" aria-label="Take the picture off" onClick={() => setImage(null)}><X size={14} weight="bold" /></button></> : <span>Up to 5 MB. Place and camera details are taken out.</span>}
          </div>
          <details className="pest-facts">
            <summary>What is sent with it</summary>
            <dl>
              <dt>Report ID</dt><dd>{id}</dd><dt>HibiQ</dt><dd>{APP_VERSION}</dd><dt>System</dt><dd>{facts.os}</dd><dt>Lyric style</dt><dd>{styleById(style).name}</dd>
            </dl>
            <Switch label={`The last ${LOG_LINES} lines of HibiQ's log`} hint="It holds no song titles and no user names" checked={d.with_log} onChange={(v) => put({ with_log: v })} />
            {d.with_log && <pre tabIndex={0} aria-label="The log lines that are sent">{facts.log || 'Nothing has been logged.'}</pre>}
          </details>
          {state.error && <p className="pest-error" role="alert">{state.error}</p>}
          <button type="submit" className="gl-btn gl-btn-solid pest-go" disabled={state.busy}><Bug size={16} weight="bold" aria-hidden="true" /> {state.busy ? 'Sending' : 'Send it'}</button>
        </form>
      )}
      {state.sent && (
        <div className="pest-sent" ref={stamp} tabIndex={-1} role="status">
          <div className="pest-stamp"><b>Caught it</b><code>{id}</code></div>
          <p>{state.sent.image === false ? 'Your words arrived, but the picture did not. ' : ''}Thank you. You can follow it below.</p>
          <Button variant="quiet" onClick={() => setState({})}>Report something else</Button>
        </div>
      )}
      {mine.length > 0 && (
        <div className="pest-mine">
          <h3>My reports</h3>
          <ul>{mine.map((r) => <li key={r.id}><span>{r.title}<small>{KINDS.find((k) => k.id === r.kind)?.name}, {new Date(r.created_at).toLocaleDateString()}</small></span><i data-s={r.status}>{r.status === 'fixed' && <Check size={13} weight="bold" aria-hidden="true" />}{STATUS[r.status]}</i></li>)}</ul>
        </div>
      )}
      {mine.some((r) => r.status === 'fixed') && (
        <div className="pest-badge">
          <SealCheck size={22} weight="fill" aria-hidden="true" />
          <span><b>Pest control</b><i>Thanks. A report of yours made a difference.</i></span>
        </div>
      )}
      <div className="pest-id">
        <span className="pest-id-l">Your report ID</span>
        <code aria-label={`Your report ID is ${id}`}>{id}</code>
        <button type="button" className="pest-copy" onClick={copy} aria-label="Copy report ID">
          {copied ? <Check size={14} weight="bold" aria-hidden="true" /> : <Copy size={14} weight="bold" aria-hidden="true" />}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </section>
  )
}

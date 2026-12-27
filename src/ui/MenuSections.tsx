import { COMPUTER, SYSTEM, TRAY } from '@/core/platform'
import CacheBar from './CacheBar'
import { useCalm } from '@/core/calm'
import { mark } from '@/state/actionFx'
import { useRef, useState } from 'react'
import { useMix } from '@/core/mixer'
import { Button, ColorInput, Segmented, Select, Slider, Switch } from '@/components/ui/controls'
import { STYLES } from '@/styles'
import RoomPanel from '@/ui/RoomPanel'
import MixPanel from '@/ui/MixPanel'
import {
  FONTS, effective, exportPreset, parsePreset, presetToUrl, useSettings, useStyleSettings,
  type BorderShape, type FontId, type ReducedMotionPref, type StyleSettings,
} from '@/state/settings'
import { usePlayback } from '@/state/playback'
import { useEnglish } from '@/state/english'
import { langName, type LyricLang } from '@/core/lyrics/english'
import { clock } from '@/core/clock'
import { cornerRadius, useScreen } from '@/core/screen'
import { cameraShape, describeHardware, useDisplay } from '@/core/hardware'
import { useSpot } from '@/ui/qPlace'
import { useReducedMotion } from '@/state/reducedMotion'
import { audioKind, startAudio, stopAudio, type AudioSourceKind } from '@/core/audio'
import { stopSession } from '@/core/session'
import { HIBIQ_LOOKS, HARMONIES, stylize, type GlowLook, type Harmony } from '@/core/palette'
import { prettyAccel, useShellPrefs, type MiniSize } from '@/core/shellPrefs'
import { LYRIC_SOURCES, moveSource, normalizeOrder } from '@/core/lyrics/order'
import { exportSettings, importSettings, saveCurrentLrc } from '@/core/fileActions'
import './menu-features.css'

/* The menu's setting sections. Menu.tsx lays them out; each block reads and writes the settings store. */

const pct = (v: number) => `${Math.round(v * 100)}%`
const ms = (v: number) => `${v > 0 ? '+' : ''}${(v / 1000).toFixed(2)} s`
type Audio = { audioEl: HTMLAudioElement | null; notify: (m: string) => void }

export function TextBlock() {
  const st = useSettings()
  const s = useStyleSettings()
  const up = (p: Partial<StyleSettings>) => st.update(p)
  const reduced = useReducedMotion()
  return (
    <>
      <Select<FontId> label="Font" value={s.font} onChange={(font) => up({ font })} options={(Object.keys(FONTS) as FontId[]).map((k) => ({ value: k, label: FONTS[k].label, style: { fontFamily: FONTS[k].stack } }))} />
      <Slider label="Size" value={s.size} min={0.5} max={2} onChange={(size) => up({ size })} format={pct} />
      <Slider label="Weight" value={s.weight} min={300} max={900} step={10} onChange={(weight) => up({ weight })} format={(v) => String(v)} />
      <Segmented label="Alignment" value={s.align} onChange={(align) => up({ align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
      <Slider label="Lines in view" value={s.lines} min={1} max={9} step={1} onChange={(lines) => up({ lines })} format={(v) => String(v)} />
      <Switch label="Text colour from album" checked={s.textColor === 'auto'} onChange={(v) => up({ textColor: v ? 'auto' : '#f7efe4' })} hint="Picked to stay readable on bright covers" />
      {s.textColor !== 'auto' && <ColorInput label="Text colour" value={s.textColor} onChange={(textColor) => up({ textColor })} />}
      <Switch label="Accent from album" checked={s.accentSource === 'album'} onChange={(v) => up({ accentSource: v ? 'album' : 'custom' })} />
      {s.accentSource === 'custom' && <ColorInput label="Accent" value={s.accent} onChange={(accent) => up({ accent })} />}
      {st.style === 'code' && (
        <Segmented
          label="Camera"
          value={s.codeZoom && !reduced ? 'zoom' : 'normal'}
          onChange={(v) => up({ codeZoom: v === 'zoom' })}
          options={[{ value: 'normal', label: 'Regular' }, { value: 'zoom', label: 'Zoom' }]}
          hint={reduced ? 'Zoom is a moving camera, so Code stays on Regular while reduced motion is on' : s.codeZoom ? 'Filmed up close in held shots. The angle only changes between shots, with a cut or a fast pan' : 'The whole editor, scrolling to the line being typed'}
        />
      )}
    </>
  )
}

/** What the song's words are shown in. Applies to every style, unlike the type settings under it. */
export function LanguageBlock() {
  const lang = useSettings((x) => x.lyricLang)
  const romanize = useSettings((x) => x.romanize)
  const setGlobal = useSettings((x) => x.setGlobal)
  return (
    <>
      <Segmented<LyricLang>
        label="Songs in another language"
        value={lang}
        onChange={(lyricLang) => setGlobal({ lyricLang })}
        options={[{ value: 'original', label: 'Original' }, { value: 'both', label: 'With English' }, { value: 'english', label: 'English only' }]}
        hint={lang === 'original' ? 'The words as they are sung' : lang === 'both' ? 'The words as they are sung, with their meaning in English underneath' : 'The meaning in English, timed line by line'}
      />
      <EnglishStatus />
      <p className="panel-note">
        A translation saved with the lyrics is used first. If there is none, HibiQ sends the lyric lines, and nothing about you, to{' '}
        <a href="https://mymemory.translated.net" target="_blank" rel="noreferrer">MyMemory</a>, a free service that may keep them. Answers are saved on this {COMPUTER}. With Original, nothing is sent.
      </p>
      <Switch label="Show pronunciation" checked={romanize} onChange={(v) => setGlobal({ romanize: v })} hint="How a line sounds, in English letters. Not what it means. For Hindi, Punjabi, Korean, Japanese kana, Russian and Greek" />
    </>
  )
}

/** where the English for this song stands, in words, with the one action that helps */
function EnglishStatus() {
  const { status, lang, have, total, via, retry } = useEnglish()
  const playing = usePlayback((x) => !!x.track && x.lyrics.status === 'ready')
  if (status === 'off' || !playing) return null
  const from = [via.includes('lyrics') && 'the lyrics file', via.includes('device') && `this ${COMPUTER}'s translator`, via.includes('mymemory') && 'MyMemory', via.includes('saved') && 'answers saved earlier'].filter(Boolean).join(' and ')
  const left = total - have
  const text = {
    none: 'This song has no lines in another script, so there is nothing to translate.',
    loading: `Translating from ${langName(lang) ?? 'the original'}: ${have} of ${total} lines.`,
    done: left === 0 ? `All ${total} lines are in English, from ${from}.` : have ? `${have} of ${total} lines are in English, from ${from}. The other ${left} could not be translated and stay as they are.` : 'No English was found for this song. Showing the original.',
    limit: `MyMemory's free daily limit is used up. ${have} of ${total} lines are in English; the rest stay as they are. Try again tomorrow.`,
    offline: `Could not reach MyMemory. ${have} of ${total} lines are in English; the rest stay as they are. Check the internet connection.`,
    failed: `MyMemory did not answer. ${have} of ${total} lines are in English; the rest stay as they are.`,
  }[status]
  const again = status === 'limit' || status === 'offline' || status === 'failed' || (status === 'done' && left > 0)
  return (
    <>
      <p className="panel-note lang-status" role="status">{text}</p>
      {again && <div className="panel-row"><Button onClick={retry}>Try again</Button></div>}
    </>
  )
}

/** Light, Text, Atmosphere and Edge belong to the style on screen: say so, with that style's reset beside it */
export function StyleScope() {
  const style = useSettings((x) => x.style)
  const changed = useSettings((x) => !!x.overrides[x.style])
  const reset = useSettings((x) => x.resetStyle)
  const name = STYLES.find((d) => d.id === style)?.name ?? style
  return (
    <div className="mn-scope">
      <p>Saved for <b>{name}</b>. Each style keeps its own.</p>
      <Button variant="quiet" disabled={!changed} onClick={() => { reset(); mark('Reset', 'reset') }}>Reset {name}</Button>
    </div>
  )
}

export function LightBlock({ audioEl, notify }: Audio) {
  const st = useSettings()
  const s = useStyleSettings()
  const up = (p: Partial<StyleSettings>) => st.update(p)
  return (
    <>
      <LookBlock />
      <Slider label="Ambient light" value={s.ambient} min={0} max={1} onChange={(ambient) => up({ ambient })} format={pct} />
      <Slider label="Light leaks" value={s.leaks} min={0} max={1} onChange={(leaks) => up({ leaks })} format={pct} />
      <Slider label="Text glow" value={s.glow} min={0} max={1} onChange={(glow) => up({ glow })} format={pct} />
      <Slider label="Depth blur" value={s.blur} min={0} max={1} onChange={(blur) => up({ blur })} format={pct} />
      <Slider label="Motion speed" value={s.motion} min={0.25} max={2} onChange={(motion) => up({ motion })} format={(v) => `${v.toFixed(2)}×`} />
      <Switch label={st.style === 'constellation' ? 'Cover under water' : 'Blurred cover behind'} checked={s.artBackdrop} onChange={(artBackdrop) => up({ artBackdrop })} />
      <AudioBlock audioEl={audioEl} notify={notify} />
    </>
  )
}

/** app-wide behaviour: which player, how it moves, how hard it works */
const WHY = { set: 'On.', battery: 'On, because the battery is low.', weak: 'On, because this computer is not fast enough for the effects.', no: 'Off. Auto turns it on when the battery falls to 25 percent.' }
export function AppBlock() {
  const lite = useCalm((c) => c.why)
  const st = useSettings()
  const moved = useSpot((s) => !!s.spot)
  return (
    <>
      <Segmented label="Player" value={st.player} onChange={(player) => st.setGlobal({ player })} options={[{ value: 'bar', label: 'Bar' }, { value: 'circle', label: 'Circle' }, { value: 'retro', label: 'Retro' }]} />
      {st.player === 'circle' && (
        <label className="gl-field">
          <span className="gl-field-head">Weather city (optional)</span>
          <input className="gl-input" defaultValue={st.weatherCity} placeholder="e.g. Toronto" aria-label="Weather city" maxLength={60}
            onBlur={(e) => st.setGlobal({ weatherCity: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        </label>
      )}
      <Switch label="Startup animation" checked={st.startupIntro} onChange={(startupIntro) => st.setGlobal({ startupIntro })} hint="Into the red Q, once when the app opens. Any key skips it" />
      <Switch label="Startup sound" checked={st.introSound} onChange={(introSound) => st.setGlobal({ introSound })} hint="Quiet, and only when nothing is playing yet" />
      {moved && (
        <div className="mn-scope">
          <p>The Q stays where you dragged it.</p>
          <Button variant="quiet" onClick={() => useSpot.getState().put(null)}>Put it back in its corner</Button>
        </div>
      )}
      <Switch label="Hide controls when idle" checked={st.autoHide} onChange={(autoHide) => st.setGlobal({ autoHide })} hint="After 3 seconds without input" />
      <Segmented<ReducedMotionPref> label="Reduced motion" value={st.reducedMotion} onChange={(reducedMotion) => st.setGlobal({ reducedMotion })} options={[{ value: 'system', label: 'System' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
      <Segmented label="Low power mode" value={st.lowPower} onChange={(lowPower) => st.setGlobal({ lowPower })} options={[{ value: 'auto', label: 'Auto' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
      <p className="panel-note">{WHY[lite ?? 'no']} Lyrics and sound stay the same: only the glass, glow, water and other moving extras go.</p>
    </>
  )
}

/** desktop only: system-wide shortcuts and the mini player (both kept by the shell, see core/shellPrefs) */
export function ShellBlock() {
  const [p, set] = useShellPrefs()
  if (!p) return null
  const taken = p.hotkeyList.filter((h) => !h.ok).length
  return (
    <>
      <section className="panel-section" aria-label="System-wide shortcuts">
        <h3>Shortcuts</h3>
        <Switch label="System-wide shortcuts" checked={p.hotkeys} onChange={(hotkeys) => set({ hotkeys })} hint={`Work while HibiQ is in the background or the ${TRAY}. Media keys stay with your player.`} />
        {p.hotkeys && (
          <ul className="fx-keys" aria-label="Shortcuts">
            {p.hotkeyList.map((h) => (
              <li key={h.id} className={h.ok ? '' : 'taken'} data-id={h.id}>
                <span className="fx-keys-label">{h.label}</span>
                {!h.ok && <span className="fx-keys-state">Unavailable</span>}
                <span className="fx-keys-combo">{prettyAccel(h.accel).split(' ').map((k, i) => <kbd key={i}>{k}</kbd>)}</span>
              </li>
            ))}
          </ul>
        )}
        {p.hotkeys && taken > 0 && <p className="panel-note" role="status">{taken === 1 ? 'One shortcut is' : `${taken} shortcuts are`} in use by another app, so HibiQ left {taken === 1 ? 'it' : 'them'} alone. Close that app, then turn this off and on again.</p>}
      </section>
      <section className="panel-section" aria-label="Mini player">
        <h3>Mini player</h3>
        <Segmented<MiniSize> label="Size" value={p.mini.size} onChange={(size) => set({ mini: { size } })} options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }]} />
        <Slider label="Background opacity" value={p.mini.opacity} min={0.3} max={1} step={0.05} onChange={(opacity) => set({ mini: { opacity } })} format={pct} />
        <Switch label="Snap to screen corners" checked={p.mini.snap} onChange={(snap) => set({ mini: { snap } })} hint="Drop it near a corner and it tucks in" />
        <Button onClick={() => window.hibiq?.toggleMini()}>Open mini player</Button>
      </section>
      {window.hibiq?.webCache && <CacheBar webCache={window.hibiq.webCache} />}
    </>
  )
}

/** what plays and the mix that picks the next song */
export function SourceMixBlock() {
  return (
    <>
      <SourceBlock />
      <MixPanel />
    </>
  )
}
export { RoomPanel }
function SourceBlock() {
  const pb = usePlayback()
  const oldMix = useMix((m) => m.on)
  return (
    <section className="panel-section" aria-label="Source">
      <h3>Source</h3>
      <p className="panel-note">
        {pb.mode === 'desktop' && `${pb.media?.appName ?? 'Whatever plays'} on this ${COMPUTER}`}
        {pb.mode === 'local' && 'Your own files'}
        {pb.mode === 'mix' && (oldMix ? 'Old Automix' : 'YouTube')}
        {pb.mode === 'none' && 'Nothing connected'}
      </p>
      <div className="panel-row">
        <Button
          onClick={() => {
            stopSession()
            localStorage.removeItem('hibiq.lastSource')
          }}
        >
          Choose another source
        </Button>
      </div>
    </section>
  )
}

function AudioBlock({ audioEl, notify }: { audioEl: HTMLAudioElement | null; notify: (m: string) => void }) {
  const [kind, setKind] = useState<AudioSourceKind>(audioKind())
  const mode = usePlayback((x) => x.mode)
  const opts: { value: AudioSourceKind; label: string }[] = [
    { value: 'off', label: 'Off' },
    { value: 'tab', label: 'Tab / system' },
    { value: 'mic', label: 'Mic' },
  ]
  if (mode === 'local' && audioEl?.src) opts.push({ value: 'local', label: 'File' })
  return (
    <section className="panel-section">
      <Segmented<AudioSourceKind>
        label="React to audio"
        value={kind}
        options={opts}
        onChange={async (k) => {
          try {
            if (k === 'off') stopAudio()
            else await startAudio(k, audioEl ?? undefined)
            setKind(k)
          } catch (e) {
            const err = e as Error
            notify(err.name === 'NotAllowedError' ? 'Audio permission was declined' : err.message)
            setKind(audioKind())
          }
        }}
      />
      <p className="panel-note">Optional. Without a source, lighting moves on its own slow clock. Tab capture: pick the Spotify tab or your screen and turn on audio sharing.</p>
    </section>
  )
}

export function EdgeBlock() {
  const st = useSettings()
  const b = effective(st.style, st.overrides).border
  const ub = st.updateBorder
  const scr = useScreen()
  const hw = useDisplay()
  const cam = cameraShape(b, hw, { w: scr.w, h: scr.h })
  return (
    <>
      <Switch label="Edge light" checked={b.enabled} onChange={(enabled) => ub({ enabled })} />
      <p className="panel-note" aria-live="polite">
        Detected {scr.w}×{scr.h} at {scr.dpr}×{scr.fullscreen ? ', fullscreen' : scr.edgeToEdge ? ', edge to edge' : ', windowed'}. Corner radius {Math.round(cornerRadius(b, scr))} px
        {scr.safe.top + scr.safe.bottom > 0 ? `, safe area ${scr.safe.top}/${scr.safe.right}/${scr.safe.bottom}/${scr.safe.left}` : ''}.
      </p>
      <Select<BorderShape>
        label="Screen shape"
        value={b.shape}
        onChange={(shape) => ub({ shape })}
        options={[
          { value: 'auto', label: 'Auto (detected)' },
          { value: 'laptop', label: 'Laptop panel' },
          { value: 'window', label: 'Desktop window' },
          { value: 'phone', label: 'Phone' },
          { value: 'square', label: 'Square (TV, monitor)' },
          { value: 'custom', label: 'Custom radius' },
        ]}
      />
      {b.shape === 'custom' && <Slider label="Corner radius" value={b.radius} min={0} max={80} step={1} onChange={(radius) => ub({ radius })} format={(v) => `${v} px`} />}
      <Segmented label="Camera glow" value={b.camera} onChange={(camera) => ub({ camera })} options={[{ value: 'auto', label: 'Auto' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
      <p className="panel-note" aria-live="polite">
        {describeHardware(hw)}. {cam.kind === 'notch' ? (cam.detected ? 'The glow wraps the notch.' : 'Drawing a notch where you put it.') : cam.kind === 'halo' ? 'A soft halo sits around the camera.' : cam.reason === 'external display' ? 'External screen: edge glow only (choose On to add a camera glow).' : cam.reason === 'off' ? 'Camera glow is off.' : 'Not detected: turn it On and place it below.'}
      </p>
      {b.camera !== 'off' && (
        <>
          <Segmented label="Camera position" value={b.camPos} onChange={(camPos) => ub({ camPos })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
          <Slider label="Nudge" value={b.camOffset} min={-300} max={300} step={2} onChange={(camOffset) => ub({ camOffset })} format={(v) => `${v > 0 ? '+' : ''}${v} px`} />
          <Slider label="Size" value={b.camSize} min={0.5} max={2} step={0.05} onChange={(camSize) => ub({ camSize })} format={(v) => `${v.toFixed(2)}×`} />
          <Slider label="Intensity" value={b.camIntensity} min={0} max={1} onChange={(camIntensity) => ub({ camIntensity })} format={pct} />
          <Switch label="Follow the beat" checked={b.camBeat} onChange={(camBeat) => ub({ camBeat })} />
          {!hw?.notch && <Switch label="Draw a notch shape" checked={b.notch} onChange={(notch) => ub({ notch })} hint="For a notched screen HibiQ can't detect" />}
        </>
      )}
      <Slider label="Thickness" value={b.thickness} min={1} max={12} step={0.5} onChange={(thickness) => ub({ thickness })} format={(v) => `${v} px`} />
      <Slider label="Opacity" value={b.opacity} min={0} max={1} onChange={(opacity) => ub({ opacity })} format={pct} />
      <Segmented label="Colour" value={b.colorSource} onChange={(colorSource) => ub({ colorSource })} options={[{ value: 'album', label: 'Album' }, { value: 'custom', label: 'Custom' }, { value: 'rainbow', label: 'Spectrum' }]} />
      {b.colorSource === 'custom' && (
        <div className="panel-row">
          <ColorInput label="From" value={b.colorA} onChange={(colorA) => ub({ colorA })} />
          <ColorInput label="To" value={b.colorB} onChange={(colorB) => ub({ colorB })} />
        </div>
      )}
      <Segmented label="Animation" value={b.animation} onChange={(animation) => ub({ animation })} options={[{ value: 'none', label: 'Still' }, { value: 'breathe', label: 'Breathe' }, { value: 'chase', label: 'Chase' }, { value: 'beat', label: 'Beat' }, { value: 'marquee', label: 'Words' }]} hint={b.animation === 'marquee' ? 'The album and artist run round the edge, stepping on the beat.' : b.animation === 'beat' ? 'Pulses on the song\'s beat. Each bar sends light up both sides to meet at the top.' : undefined} />
      <Slider label="Speed" value={b.speed} min={0.25} max={3} onChange={(speed) => ub({ speed })} format={(v) => `${v.toFixed(2)}×`} />
    </>
  )
}

export function SyncBlock({ audioEl }: { audioEl: HTMLAudioElement | null }) {
  const pb = usePlayback()
  const offsets = useSettings((x) => x.offsets)
  const setOffset = useSettings((x) => x.setOffset)
  const id = pb.track?.id
  const off = id ? (offsets[id] ?? 0) : 0
  const timing = pb.lyrics.status === 'ready' ? pb.lyrics.lyrics.timing : null
  return (
    <>
      <Slider label="Offset for this song" value={off} min={-2000} max={2000} step={10} onChange={(v) => id && setOffset(id, v)} format={ms} />
      <div className="panel-row">
        <Button onClick={() => id && setOffset(id, off - 50)} disabled={!id}>Earlier 50 ms</Button>
        <Button onClick={() => id && setOffset(id, off + 50)} disabled={!id}>Later 50 ms</Button>
        <Button onClick={() => id && setOffset(id, 0)} disabled={!id || off === 0}>Reset</Button>
      </div>
      <p className="panel-note">Lyrics early or late? Move them here. Saved for this song; <kbd>[</kbd> and <kbd>]</kbd> nudge it too.</p>
      <dl className="panel-facts">
        <dt>Lyrics</dt>
        <dd>
          {pb.lyrics.status === 'ready' ? `${pb.lyrics.lyrics.lines.length} lines from ${pb.lyrics.lyrics.source === 'lrclib' ? 'LRCLIB' : pb.lyrics.lyrics.source}` : pb.lyrics.status === 'loading' ? 'Looking' : 'None for this song'}
        </dd>
        <dt>Timing</dt>
        <dd>{timing === 'word' ? 'Word by word' : timing === 'line' ? 'Line by line' : timing === 'estimated' ? 'Estimated (the lyrics had no times)' : 'None'}</dd>
      </dl>
      <SaveLrc />
      <SourceOrder />
      <details className="mn-more">
        <summary>Sync details</summary>
        <dl className="panel-facts">
          <dt>Clock from</dt>
          <dd>{pb.mode === 'desktop' ? `${SYSTEM} media controls` : pb.mode === 'local' ? (audioEl?.src ? 'The audio file' : 'HibiQ\'s own clock') : 'HibiQ\'s own clock'}</dd>
          <dt>Last correction</dt>
          <dd>{Math.round(clock.lastDrift)} ms</dd>
        </dl>
      </details>
    </>
  )
}

/** "Save lyrics as .lrc": what is on screen, with this song's offset baked in */
function SaveLrc() {
  const track = usePlayback((x) => x.track)
  const lyrics = usePlayback((x) => x.lyrics)
  const [msg, setMsg] = useState('')
  const ready = !!track && lyrics.status === 'ready'
  return (
    <div className="fx-save">
      <Button disabled={!ready} onClick={async () => setMsg(await saveCurrentLrc())}>
        Save lyrics as .lrc
      </Button>
      <span className="fx-save-note" role="status">{msg || (ready && lyrics.lyrics.timing === 'estimated' ? 'Timing is estimated for this song' : '')}</span>
    </div>
  )
}

/** the order HibiQ tries its lyric lookups in; saved answers are kept whatever the order */
function SourceOrder() {
  const raw = useSettings((x) => x.lyricSources)
  const setOrder = useSettings((x) => x.setLyricSources)
  const order = normalizeOrder(raw)
  return (
    <section className="panel-section" aria-label="Lyric sources">
      <h3>Lyric sources</h3>
      <ol className="fx-order">
        {order.map((src, i) => (
          <li key={src} data-src={src}>
            <span className="fx-order-n">{String(i + 1).padStart(2, '0')}</span>
            <span className="fx-order-text">
              {LYRIC_SOURCES[src].label}
              <small>{LYRIC_SOURCES[src].hint}</small>
            </span>
            <span className="fx-order-btns">
              <button type="button" aria-label={`Move ${LYRIC_SOURCES[src].label} up`} disabled={i === 0} onClick={() => setOrder(moveSource(order, src, -1))}>↑</button>
              <button type="button" aria-label={`Move ${LYRIC_SOURCES[src].label} down`} disabled={i === order.length - 1} onClick={() => setOrder(moveSource(order, src, 1))}>↓</button>
            </span>
          </li>
        ))}
      </ol>
      <p className="panel-note">Tried top to bottom for each new song. Lyrics already saved on this {COMPUTER} are kept.</p>
    </section>
  )
}

export function PresetBlock({ notify }: { notify: (m: string) => void }) {
  const st = useSettings()
  const file = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  return (
    <>
      <section className="panel-section">
        <h3>Saved looks</h3>
        <form
          className="panel-row"
          onSubmit={(e) => {
            e.preventDefault()
            st.savePreset(name)
            setName('')
            mark('Saved')
          }}
        >
          <input className="gl-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this look" aria-label="Preset name" maxLength={40} />
          <Button type="submit" variant="solid">Save</Button>
        </form>
        {st.saved.length === 0 ? (
          <p className="panel-note">Nothing saved yet. Tune a style, name it, save it.</p>
        ) : (
          <ul className="preset-list">
            {st.saved.map((p) => (
              <li key={p.name}>
                <button className="preset-load" onClick={() => st.applyPreset(p.preset)}>
                  {p.name} <small>{STYLES.find((x) => x.id === p.preset.style)?.name}</small>
                </button>
                <Button onClick={() => st.deletePreset(p.name)} aria-label={`Delete preset ${p.name}`}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel-section" aria-label="Share this look">
        <h3>Share this look</h3>
        <div className="panel-row">
          <Button
            onClick={async () => {
              const url = presetToUrl()
              try {
                await navigator.clipboard.writeText(url)
                mark('Copied')
              } catch {
                prompt('Copy this link', url)
              }
            }}
          >
            Copy link
          </Button>
          <Button
            onClick={() => {
              const blob = new Blob([JSON.stringify(exportPreset(), null, 2)], { type: 'application/json' })
              const a = document.createElement('a')
              a.href = URL.createObjectURL(blob)
              a.download = `hibiq-${st.style}.json`
              a.click()
              URL.revokeObjectURL(a.href)
            }}
          >
            Export preset
          </Button>
          <Button onClick={() => file.current?.click()}>Import preset</Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                st.applyPreset(parsePreset(await f.text()))
                mark('Imported')
              } catch (err) {
                notify((err as Error).message)
              }
            }}
          />
        </div>
        <p className="panel-note">The link opens HibiQ with this style and its settings.</p>
      </section>
      <section className="panel-section" aria-label="Backup">
        <h3>Backup</h3>
        <div className="panel-row">
          <Button onClick={async () => { const m = await exportSettings(); if (m) notify(m) }}>Export settings</Button>
          <Button onClick={async () => { const m = await importSettings(); if (m) notify(m) }}>Import settings</Button>
        </div>
        <p className="panel-note">One file with every setting, saved look and lyric offset, for another {COMPUTER} or a fresh install. Keys and sign-ins are never included.</p>
      </section>
    </>
  )
}

const HARMONY_LABEL: Record<Harmony, string> = {
  source: 'As the look', tonal: 'Tonal', analogous: 'Analogous', complementary: 'Complementary', split: 'Split complementary', triadic: 'Triadic',
}

/** Glow looks: one swatch per look, previewed with the current album's palette. */
function LookBlock() {
  const s = useStyleSettings()
  const st = useSettings()
  const palette = usePlayback((x) => x.palette)
  const looks = [...(Object.keys(HIBIQ_LOOKS) as GlowLook[]), 'custom' as const]
  return (
    <section className="panel-section">
      <h3>Glow look</h3>
      <div className="look-row" role="radiogroup" aria-label="Glow look">
        {looks.map((k) => {
          const p = stylize(palette, k, s.harmony, { a: s.glowA, b: s.glowB })
          const on = s.glowLook === k
          return (
            <button key={k} role="radio" aria-checked={on} className={`look ${on ? 'on' : ''}`} onClick={() => st.update({ glowLook: k })}>
              <span className="look-swatch" style={{ background: `linear-gradient(135deg, ${p.vivid}, ${p.vivid2})` }} />
              <span>{k === 'custom' ? 'Custom' : HIBIQ_LOOKS[k as keyof typeof HIBIQ_LOOKS].label}</span>
            </button>
          )
        })}
      </div>
      {s.glowLook === 'custom' && (
        <div className="panel-row">
          <ColorInput label="Main" value={s.glowA} onChange={(glowA) => st.update({ glowA })} />
          <ColorInput label="Second" value={s.glowB} onChange={(glowB) => st.update({ glowB })} />
        </div>
      )}
      <Select<Harmony> label="Second colour" value={s.harmony} onChange={(harmony) => st.update({ harmony })} options={HARMONIES.map((h) => ({ value: h, label: HARMONY_LABEL[h] }))} />
    </section>
  )
}

export function AtmosphereBlock() {
  const s = useStyleSettings()
  const st = useSettings()
  const on = [s.rain, s.snow, s.dust].filter((x) => x > 0.01).length
  return (
    <>
      <Slider label="Rain" value={s.rain} min={0} max={1} onChange={(rain) => st.update({ rain })} format={pct} />
      <Slider label="Snow" value={s.snow} min={0} max={1} onChange={(snow) => st.update({ snow })} format={pct} />
      <Slider label="Floating dust" value={s.dust} min={0} max={1} onChange={(dust) => st.update({ dust })} format={pct} />
      <Slider label="Fisheye lens" value={s.fisheye} min={0} max={1} onChange={(fisheye) => st.update({ fisheye })} format={pct} />
      <Slider label="Film grain" value={s.grain} min={0} max={1} onChange={(grain) => st.update({ grain })} format={pct} />
      <Slider label="Vignette" value={s.vignette} min={0} max={1} onChange={(vignette) => st.update({ vignette })} format={pct} />
      <Switch label="Rain sound" hint="Generated in the app, plays only while it rains" checked={s.ambienceSound} onChange={(ambienceSound) => st.update({ ambienceSound })} />
      <p className="panel-note">{on > 1 ? 'Two weather effects together can get busy; one usually reads best.' : 'Rain bends the light behind it like a wet window and gets heavier when the music is loud.'}</p>
    </>
  )
}

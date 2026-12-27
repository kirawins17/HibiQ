import { useCalm } from '@/core/calm'
import { Popover, Slider } from 'radix-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowsInSimple, Disc, EyeSlash, Heart, ListBullets, Minus, Palette, Pause, Play, Plus, Repeat, RepeatOnce, Screencast, Shuffle, SkipBack, SkipForward, SlidersHorizontal, SpeakerHigh, SpeakerLow, SpeakerSlash, Timer, YoutubeLogo } from '@phosphor-icons/react'
import { clock } from '@/core/clock'
import { sendCommand } from '@/core/bridge'
import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { requestMenuSection, setCastOpen, setQueueOpen, setWheelOpen, useIntents } from '@/state/intents'
import { trackCredits } from '@/core/meta'
import { inRoom, canControl, useRoom } from '@/core/room'
import { useCast } from '@/core/cast'
import { coverFallback } from '@/core/palette'
import { likedKeys, primaryArtist, songKey, useTaste } from '@/core/taste'
import Bend from './Bend'
import LikeButton from './LikeButton'
import VolumePill from './VolumePill'
import Fan, { type FanItem } from './Fan'
import { fmtTime as fmt } from '@/styles/players/timing'
import Recheck, { SyncTag } from '@/ui/Recheck'
import PlayerTag from '@/ui/PlayerTag'
import type { DockProps } from '@/ui/Dock'
import { playerActions, playerVolume, trackDuration, useMedia, useNarrow } from './playerShared'
import { listOf, usePlayer } from './search/player'
import { makeRoom, toggleTucked, useTile } from './search/tile'
import { useWater } from './water'
import { flowTo, pressed } from './bead'
import { useArtCrop } from '@/core/artBox'
import './transport.css'

/** a button that stays on the bar when it cannot work, dimmed, with the reason as its tooltip */
function Tb({ label, why, on, onClick, className = 'tbtn', children, ...rest }: { label: string; 'data-queue'?: string; why?: string | false; on?: boolean; onClick?: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button
      {...rest}
      className={`${className} ${on ? 'on' : ''} ${why ? 'off' : ''}`}
      aria-label={why ? `${label}: ${why}` : label}
      aria-disabled={why ? true : undefined}
      aria-pressed={on === undefined ? undefined : on}
      title={why || label.replace(/ \(.+\)$/, '')}
      onClick={why ? undefined : onClick}
    >
      {children}
    </button>
  )
}

const SOURCE: Record<string, string> = { demo: 'Demo', mix: 'YouTube', local: 'Your file' }

/**
 * The Bar look's player: a floating, album-tinted glass bar with only what is used all the time.
 * Left: cover, song, and where the music and the lyrics come from. Centre: previous, play, next over
 * the seek line. Right: like, video, queue, volume, and the + that holds the rest (src/ui/Fan.tsx).
 * A control the current source cannot do is dimmed and says why.
 */
export default function Transport({ audioEl, onArt, albumOpen, nav, reduced = false, onHide }: { audioEl: HTMLAudioElement | null; onArt?: () => void; albumOpen?: boolean; nav?: DockProps; reduced?: boolean; onHide?: () => void }) {
  const { mode, playing, media, track, palette, lyrics } = usePlayback()
  const crop = useArtCrop(track?.artUrl)
  const [scrub, setScrub] = useState<number | null>(null)
  const posRef = useRef<HTMLSpanElement>(null)
  const remRef = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState(0)
  const compact = useNarrow()
  const tiny = useMedia('(max-width: 560px)')
  const [panel, setPanel] = useState<'timing' | 'volume' | null>(null)
  const plus = useRef<HTMLDivElement>(null)
  const [appEl, setAppEl] = useState<HTMLElement | null>(null)
  const barRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useCallback((el: HTMLDivElement | null) => {
    barRef.current = el
    setAppEl(el?.closest<HTMLElement>('.app') ?? null)
  }, [])
  // 3.9: a thin coat of the top bar's water: a press ripples it, it stirs while music plays and
  // settles (and stops drawing) when it pauses
  const waterRef = useRef<HTMLCanvasElement>(null)
  const playingRef = useRef(playing)
  playingRef.current = playing
  const lowPower = useCalm((c) => c.on)
  const wet = useWater(barRef, waterRef, lowPower, { active: undefined, radius: 28, depth: 0.45, stirring: () => playingRef.current, wake: playing, mount: mode === 'none' || !track })
  const duration = trackDuration(audioEl)
  const castTo = useCast((x) => x.device)
  useCast((x) => x.volume) // the bar's volume is the speaker's while casting
  const events = useTaste((x) => x.events)
  const queueOpen = useIntents((x) => x.queueOpen)
  const queueLen = usePlayer((x) => Math.max(0, x.queue.length - x.index - 1))
  const blend = usePlayer((x) => x.blend)
  const onYouTube = usePlayer((x) => x.active)
  const ownList = usePlayer((x) => !!listOf(x))
  usePlayer((x) => x.shuffle)
  const tucked = useTile((x) => x.tucked)
  const offset = useSettings((x) => (track ? (x.offsets[track.id] ?? 0) : 0))

  // position text and slider at 4 Hz is plenty, and keeps React out of the frame loop
  useEffect(() => {
    const iv = window.setInterval(() => {
      const p = clock.position()
      setPos(p)
      if (posRef.current) posRef.current.textContent = fmt(p)
      if (remRef.current) remRef.current.textContent = `-${fmt(duration - p)}`
    }, 250)
    return () => clearInterval(iv)
  }, [duration])

  const roomLive = useRoom(inRoom)
  useRoom((r) => r.role + String(r.open)) // re-render when rights change
  const locked = roomLive && !canControl()

  if (mode === 'none' || !track) return null

  const act = playerActions(audioEl)
  const { desktop, controls: c } = act
  const { volume, muted, setVolume, setMuted } = playerVolume(audioEl)
  const VolIcon = muted || volume === 0 ? SpeakerSlash : (volume ?? 1) < 0.5 ? SpeakerLow : SpeakerHigh
  const app = media?.appName || 'This player'

  // why a control cannot work right now (false = it can)
  const lockWhy = locked && 'In this room only admins control playback'
  const one = mode === 'demo' ? 'The demo is a single song' : mode === 'local' ? 'Only one file is open' : ''
  const nextWhy = lockWhy || (!act.canNext && (one || `${app} does not offer next`))
  const prevWhy = lockWhy || (!act.canPrev && `${app} does not offer previous`)
  const modeWhy = desktop ? '' : mode === 'mix' ? 'For songs in HibiQ, Lock queue in the Queue decides what comes next' : one
  const shuffleWhy = lockWhy || (!act.canShuffle && (desktop ? `${app} does not let HibiQ change shuffle` : one || 'Add a few songs or a playlist to the Queue first'))
  const repeatWhy = lockWhy || (desktop ? !c.repeat && `${app} does not let HibiQ change repeat` : modeWhy)
  const playWhy = lockWhy || (desktop && !(playing ? c.pause : c.play) && `${app} does not accept play and pause from HibiQ`)
  const credit = primaryArtist(trackCredits(track))
  const liked = likedKeys(events).has(songKey(track.title, credit))
  const lyricLabel =
    lyrics.status === 'ready' ? (lyrics.lyrics.timing === 'estimated' ? 'Timing estimated' : lyrics.lyrics.timing === 'word' ? 'Word synced' : 'Line synced')
      : lyrics.status === 'loading' ? 'Finding lyrics' : lyrics.status === 'instrumental' ? 'Instrumental' : 'No lyrics'
  const openLyricsSettings = () => {
    requestMenuSection('sync')
    nav?.openMenu()
  }

  const volume$ = volume !== null ? (
    <VolumePill volume={volume} muted={muted} setVolume={setVolume} setMuted={setMuted} />
  ) : (
    <Tb className="tbtn small" label="Volume" why={`${app} does not share its volume`}><SpeakerHigh size={18} weight="bold" /></Tb>
  )
  const like$ = (
    <LikeButton song={{ title: track.title, artist: credit, id: track.id }} liked={liked} />
  )
  // the YouTube mini player slides into this button and comes back out of it
  const video$ = mode === 'mix' && onYouTube && (
    <button className={`tbtn small tp-video ${tucked ? 'tucked' : 'on'}`} data-yt-home onClick={toggleTucked} aria-pressed={!tucked} aria-label={tucked ? 'Show the video' : 'Hide the video'} title={tucked ? 'Show the video' : 'Hide the video'}>
      <YoutubeLogo size={21} weight="fill" />
    </button>
  )
  const toggleQueue = () => { nav?.closeMenu(); setQueueOpen(!queueOpen) }
  const queue$ = (
    <Tb className="tbtn small" data-queue="" label="Up next" on={queueOpen} onClick={toggleQueue}>
      <ListBullets size={19} weight="bold" />
      {mode === 'mix' && queueLen > 0 && <span className="tp-badge" aria-hidden="true">{queueLen > 9 ? '9+' : queueLen}</span>}
    </Tb>
  )
  // a playlist or album of your own puts shuffle on the bar itself
  const shuffle$ = mode === 'mix' && onYouTube && ownList && (
    <Tb className="tbtn small tp-shuffle" label="Shuffle" why={shuffleWhy} on={act.shuffled} onClick={act.shuffle}><Shuffle size={19} weight="bold" /></Tb>
  )
  const nudge = (d: number | null) => useSettings.getState().setOffset(track.id, d === null ? 0 : offset + d)
  const fan: FanItem[] = [
    { id: 'shuffle', label: 'Shuffle', icon: Shuffle, on: act.shuffled, why: shuffleWhy, run: act.shuffle },
    {
      id: 'repeat', label: desktop && media?.repeat === 'track' ? 'Repeat this song' : desktop && media?.repeat === 'list' ? 'Repeat all' : 'Repeat',
      icon: desktop && media?.repeat === 'track' ? RepeatOnce : Repeat, on: desktop && !!media?.repeat && media.repeat !== 'none', why: repeatWhy,
      run: () => void sendCommand({ cmd: 'repeat', mode: media?.repeat === 'none' ? 'list' : media?.repeat === 'list' ? 'track' : 'none' }),
    },
    { id: 'cast', label: castTo ? `On ${castTo.name}` : 'Cast to a speaker', icon: Screencast, on: castTo ? true : undefined, run: () => setCastOpen(true) },
    { id: 'style', label: 'Change style', icon: Palette, run: () => { nav?.closeMenu(); setQueueOpen(false); setWheelOpen(true) } },
    { id: 'timing', label: 'Lyric timing', icon: Timer, run: () => setPanel('timing') },
    { id: 'album', label: albumOpen ? 'Back to lyrics' : 'Show the album', icon: Disc, keys: 'V', run: () => onArt?.() },
    ...(window.hibiq?.toggleMini ? [{ id: 'mini', label: 'Mini player', icon: ArrowsInSimple, run: () => window.hibiq?.toggleMini(true) }] : []),
    { id: 'hide', label: 'Hide everything', icon: EyeSlash, keys: 'H', run: () => onHide?.() },
  ]
  // a narrow bar has room for less, so those join the rest
  if (compact) fan.unshift({ id: 'volume', label: 'Volume', icon: VolIcon, why: volume === null && `${app} does not share its volume`, run: () => setPanel('volume') })
  if (tiny) fan.unshift({ id: 'queue', label: 'Up next', icon: ListBullets, run: toggleQueue }, { id: 'like', label: liked ? 'Liked' : 'Like this song', icon: Heart, on: liked, run: () => document.querySelector<HTMLElement>('.tp-fold .like')?.click() })
  const more$ = (
    <Popover.Root open={!!panel} onOpenChange={(o) => !o && setPanel(null)}>
      <Popover.Anchor asChild>
        <div ref={plus}><Fan items={fan} reduced={reduced} onOpen={makeRoom} /></div>
      </Popover.Anchor>
      <Popover.Portal container={appEl}>
        <Popover.Content
          className="tp-pop" side="top" align="end" sideOffset={14} collisionPadding={10} aria-label={panel === 'volume' ? 'Volume' : 'Lyric timing'}
          onOpenAutoFocus={() => requestAnimationFrame(() => makeRoom(document.querySelector('.tp-pop')?.getBoundingClientRect() ?? null))}
          onCloseAutoFocus={(e) => { e.preventDefault(); makeRoom(null); plus.current?.querySelector<HTMLElement>('.fan-main')?.focus({ preventScroll: true }) }}
        >
          {panel === 'volume' ? <div className="vpill-row">{volume$}</div> : (
            <>
              <div className="tp-group" role="group" aria-label="Lyric timing for this song">
                <span className="tp-label">Lyric timing</span>
                <div className="tp-row">
                  <button className="tp-chip" onClick={() => nudge(-250)} aria-label="Lyrics earlier by 250 ms" title="Earlier ( [ )"><Minus size={14} weight="bold" /> Earlier</button>
                  <button className="tp-chip ghost" onClick={() => nudge(null)} disabled={!offset} aria-label="Reset lyric timing" title="Reset">{offset ? `${offset > 0 ? '+' : ''}${(offset / 1000).toFixed(2)} s` : 'In time'}</button>
                  <button className="tp-chip" onClick={() => nudge(250)} aria-label="Lyrics later by 250 ms" title="Later ( ] )">Later <Plus size={14} weight="bold" /></button>
                </div>
              </div>
              <div className="tp-list">
                <Recheck wide className="tp-recheck" />
                <button className="tp-item" onClick={() => { setPanel(null); openLyricsSettings() }}><SlidersHorizontal size={17} weight="bold" /> Lyrics settings</button>
              </div>
            </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )

  return (
    <div ref={rootRef} className={`transport rich ${blend.phase === 'blending' ? 'blending' : ''} ${compact ? 'compact' : ''} ${locked ? 'locked' : ''}`} role="group" aria-label="Playback" style={{ '--tp-tint': palette.vivid, '--tp-tint2': palette.vivid2 } as React.CSSProperties}
      onPointerOver={(e) => e.pointerType !== 'touch' && flowTo(e.currentTarget, e.target)}
      onPointerLeave={(e) => flowTo(e.currentTarget, null)}
      onFocus={(e) => e.target.matches(':focus-visible') && flowTo(e.currentTarget, e.target)}
      onBlur={(e) => flowTo(e.currentTarget, e.relatedTarget)}
      onClick={(e) => !reduced && pressed(e.currentTarget, e.target)}
    >
      {wet && <canvas ref={waterRef} className="tp-water" aria-hidden="true" />}
      <i className="tp-bead" aria-hidden="true" />
      <Bend of=".transport" blur={30} rim={compact ? 12 : 18} pull={compact ? 16 : 24} />
      <div className="dock-now">
        <button className={`dock-art ${albumOpen ? 'on' : ''} ${playing ? 'playing' : ''}`} onClick={onArt} aria-pressed={!!albumOpen} aria-label={albumOpen ? 'Back to lyrics (V)' : 'Show the album (V)'} title={albumOpen ? 'Back to lyrics' : 'Show the album'}>
          <img src={track.artUrl ?? coverFallback(palette, track.id)} alt="" style={crop} />
        </button>
        <div className="dock-meta">
          <p className="dock-title">{track.title}</p>
          <p className="dock-artist">{trackCredits(track)}{lyrics.status === 'ready' && lyrics.lyrics.speed && <span className="chip-flag"> · ×{lyrics.lyrics.speed.toFixed(2)}</span>}</p>
          {!compact && (
            <p className="dock-source">
              {/* Lyric tag first in the DOM: the row runs right to left and wraps, so when space is short
                  the source tag is the one that drops (onto the hidden second line), then the lyric tag shortens */}
              <SyncTag label={lyricLabel} state={lyrics.status} container={appEl} onSettings={openLyricsSettings} makeRoom={makeRoom} />
              <PlayerTag label={castTo ? `On ${castTo.name}` : desktop ? app : (SOURCE[mode] ?? mode)} />
            </p>
          )}
        </div>
      </div>
      <div className="tp-center">
        <div className="transport-buttons">
          <Tb label="Previous track (Shift+Left)" why={prevWhy} onClick={act.prev}><SkipBack size={20} weight="fill" /></Tb>
          <Tb className="tbtn main" label={playing ? 'Pause (Space)' : 'Play (Space)'} why={playWhy} onClick={act.toggle}>
            {playing ? <Pause size={24} weight="fill" /> : <Play size={24} weight="fill" />}
          </Tb>
          <Tb label="Next track (Shift+Right)" why={nextWhy} onClick={act.next}><SkipForward size={20} weight="fill" /></Tb>
        </div>
        <div className="transport-seek">
          <span ref={posRef} className="tnum">{fmt(pos)}</span>
          <Slider.Root
            className="gl-slider seek"
            value={[scrub ?? Math.min(pos, duration || pos)]}
            max={Math.max(1, duration)}
            step={1000}
            disabled={!duration || locked || (desktop && !c.seek)}
            onValueChange={(v) => setScrub(v[0])}
            onValueCommit={(v) => {
              act.seekTo(v[0])
              setScrub(null)
            }}
            aria-label="Seek"
            title={locked ? 'In this room only admins control playback' : desktop && !c.seek ? `${app} does not let HibiQ seek` : undefined}
          >
            <Slider.Track className="gl-slider-track">
              <Slider.Range className="gl-slider-range" />
            </Slider.Track>
            {blend.phase === 'lined' && blend.at !== undefined && duration > 0 && (
              <span className="mix-mark" aria-hidden="true" style={{ left: `${(blend.at / duration) * 100}%`, width: `${Math.max(1.2, Math.min(100 - (blend.at / duration) * 100, ((blend.fade ?? 8000) / duration) * 100))}%` }} />
            )}
            <Slider.Thumb className="gl-slider-thumb" aria-label="Seek position" />
          </Slider.Root>
          <span ref={remRef} className="tnum">-{fmt(duration - pos)}</span>
        </div>
      </div>
      <div className="tp-right">
        <span className="tp-fold">{like$}{shuffle$}{video$}{queue$}</span>
        {!compact && volume$}
        {more$}
      </div>
    </div>
  )
}

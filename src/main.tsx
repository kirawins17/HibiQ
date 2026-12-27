import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts'
import './index.css'
import './styles/styles.css'
import './ui/mac.css'
import App from './App'
import { installCanvasFilter } from './core/canvasFilter'
import { MAC } from './core/platform'
import { clock } from './core/clock'
import { audioKind, levels } from './core/audio'
import { usePlayback } from './state/playback'
import { installGpuGuard } from './core/gpu'
import { installFrameLimiter } from './core/frames'
import ErrorBoundary from './ui/ErrorBoundary'
document.documentElement.toggleAttribute('data-mac', MAC)
installFrameLimiter()
installCanvasFilter()
installGpuGuard()

// Read-only state probe for automated tests (no setters exposed).
;(window as unknown as Record<string, unknown>).__hibiqProbe = () => {
  const s = usePlayback.getState()
  return { mode: s.mode, title: s.track?.title ?? null, playing: s.playing, lyrics: s.lyrics.status, media: s.media, position: clock.position(), audio: audioKind(), energy: levels.energy }
}

// what went wrong, for the local log the user can export (desktop app only)
addEventListener('error', (e) => window.hibiq?.log?.(`error: ${e.error?.stack ?? e.message}`))
addEventListener('unhandledrejection', (e) => window.hibiq?.log?.(`promise: ${(e.reason as Error)?.stack ?? e.reason}`))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary what="HibiQ ran into a problem" action="Reload HibiQ" onAction={() => location.reload()}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

// desktop app: the window starts hidden; say so once the first frame is drawn, so it opens then
// and not at the load event (the shell still shows it at load as a fallback)
requestAnimationFrame(() => requestAnimationFrame(() => {
  ;(window as unknown as { __TAURI__?: { core?: { invoke?: (c: string) => Promise<unknown> } } }).__TAURI__?.core?.invoke?.('window_ready')?.catch(() => {})
}))

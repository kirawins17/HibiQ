import { useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { useScreen } from '@/core/screen'
import { emWidth, tallScript } from './textWidth'

const wide = (s: string) => /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af]/.test(s)

/**
 * Punch: one word at a time, as big as the screen allows. Word length sets the width axis so long
 * words condense instead of shrinking. The full line sits small underneath for context.
 */
export default function Punch({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const [wi, setWi] = useState(-1)
  const [echo, setEcho] = useState<{ text: string; key: number } | null>(null)
  const lastWord = useRef('')
  const cur = useRef(-1)
  const big = useRef<HTMLDivElement>(null)
  const { w: W, h: H } = useScreen()

  useFrame((t) => {
    const l = lines[active]
    let i = -1
    if (l) l.words.forEach((w, j) => t >= w.start && (i = j))
    const key = active * 1000 + i
    if (key !== cur.current) {
      cur.current = key
      // the word that just left lingers behind the new one as a huge drifting outline
      if (lastWord.current) setEcho({ text: lastWord.current, key })
      lastWord.current = l && i >= 0 ? l.words[i]?.text ?? '' : ''
      setWi(i)
    }
    if (big.current && !reduced) big.current.style.scale = String(1 + levels.beat * 0.06)
  })

  const line = active >= 0 ? lines[active] : null
  const word = line && wi >= 0 ? line.words[wi]?.text ?? '' : ''
  const len = Math.max(1, word.length)
  const wdth = len > 9 ? 62 : len > 6 ? 80 : len <= 3 ? 125 : 108
  const em = 0.62 * (wdth / 100) + 0.06
  // full-width letters take a whole em each, whatever the width axis says
  const fontPx = Math.min(H * 0.46, (W * 0.9) / Math.max(len * em, wide(word) ? emWidth(word) : 0)) * Math.min(1.4, settings.size)
  // a word never grows past the room between the top bar and the small line under it
  const lh = tallScript(word) ? 1.55 : wide(word) ? 1.12 : 0.95
  const emphasis = len >= 6 || /[!?]$/.test(word)

  return (
    <div className="punch" style={baseVars(settings, palette)}>
      {echo && !reduced && (
        <div key={echo.key} className="punch-echo" aria-hidden="true" style={{ fontSize: Math.min(H * 0.7, (W * 1.3) / Math.max(1, echo.text.length * 0.6)) }}>
          {echo.text}
        </div>
      )}
      {word && !reduced && <i key={`r${active}-${wi}`} className={`punch-ring ${emphasis ? 'em' : ''}`} aria-hidden="true" />}
      <div ref={big} className="punch-word-wrap">
        {word && (
          <div
            key={`${active}-${wi}`}
            className={`punch-word ${emphasis ? 'em' : ''} ${reduced ? 'reduced' : ''}`}
            style={{ fontSize: `min(${fontPx}px, calc((100vh - var(--top-safe) - var(--bar-safe) - 40px) / ${lh}))`, lineHeight: lh > 1.2 ? lh : undefined, fontVariationSettings: `"wdth" ${wdth}` }}
          >
            {word}
          </div>
        )}
      </div>
      {line && (
        <p className="punch-line">
          {line.words.map((w, j) => (
            <span key={j} className={j === wi ? 'cur' : j < wi ? 'past' : ''}>{w.text}{w.sp === false ? '' : ' '}</span>
          ))}
        </p>
      )}
    </div>
  )
}

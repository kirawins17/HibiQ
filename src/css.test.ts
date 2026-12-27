// @ts-expect-error node types aren't part of the app's own type set
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// the build merges font-stretch: N% into a font shorthand, which makes the whole font invalid
const files = import.meta.glob('./**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
describe('css', () => {
  it('never sets a percentage font-stretch beside a font shorthand', () => {
    for (const [f, css] of Object.entries(files))
      for (const rule of css.match(/\{[^{}]*\}/g) ?? []) expect(/[{;\s]font:/.test(rule) && /font-stretch:\s*[\d.]+%/.test(rule), `${f} ${rule}`).toBe(false)
  })
  it('defines the shared top and bottom insets and uses them in the styles that need them', () => {
    const index = readFileSync('src/index.css', 'utf8')
    expect(index).toMatch(/--top-safe:\s*\d+px/)
    expect(index).toMatch(/--bar-safe:\s*\d+px/)
    expect(index).toContain('.punch-line { position: absolute; bottom: max(9vh, var(--bar-safe))')
    // Aurora's photo credit moved from under the nav to just above the bar in 3.11 (it hit the lyric)
    for (const f of ['./styles/paint.css', './styles/styles.css', './styles/comments.css', './styles/notify.css', './styles/aurora.css']) expect(readFileSync('src/' + f.slice(2), 'utf8'), f).toContain('var(--bar-safe)')
    for (const f of ['./styles/styles.css', './styles/drive.css', './styles/notify.css', './styles/caredit.css']) expect(readFileSync('src/' + f.slice(2), 'utf8'), f).toContain('var(--top-safe)')
  })
  it('keeps the round 2 style insets at every width', () => {
    const drive = readFileSync('src/styles/drive.css', 'utf8')
    expect(drive).not.toMatch(/@media \(max-width: 1000px\)[^}]*drive-credit/)
    expect(drive).toContain('.shell .drive-credit { top: calc(var(--top-safe) + 56px)')
    expect(readFileSync('src/styles/styles.css', 'utf8')).toMatch(/\.ide-crumbs \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/)
    const index = readFileSync('src/index.css', 'utf8')
    expect(index).toContain('.dropzone { position: absolute; inset: var(--top-safe)')
    expect(index).toMatch(/\.karaoke \{ overflow: hidden;[^}]*mask-image/)
    expect(readFileSync('src/styles/press.css', 'utf8')).toContain('.press-band')
  })
  it('clears the nav by the one shared inset in the styles that sat under it (3.11 round 1)', () => {
    const index = readFileSync('src/index.css', 'utf8')
    expect(index).toMatch(/--nav-bottom:\s*\d+px/)
    expect(index).toMatch(/\.album-view \{[^}]*padding: var\(--top-safe\) 0 var\(--bar-safe\)/)
    expect(index).toMatch(/\.depth\.classic \{[^}]*mask-image:[^}]*var\(--nav-bottom\)/)
    // Spiral clears it in its shaders, so its dust can fill the window
    expect(index).toMatch(/\.depth \{ scroll-margin: var\(--top-safe\) 0 var\(--bar-safe\); \}/)
    expect(readFileSync('src/styles/vinyl.css', 'utf8')).toMatch(/\.vt-stage \{[^}]*var\(--top-safe\)/)
    expect(readFileSync('src/ui/soundfx.css', 'utf8')).toContain('.shell .sfx { top: var(--top-safe); }')
    expect(readFileSync('src/styles/drive.css', 'utf8')).toMatch(/\.drive-chip \{[^}]*top: max\([^;]*var\(--top-safe\)\)/)
    expect(readFileSync('src/styles/styles.css', 'utf8')).toMatch(/\.code\.zoom \{[^}]*mask-image:[^}]*var\(--top-safe\)/)
  })
})

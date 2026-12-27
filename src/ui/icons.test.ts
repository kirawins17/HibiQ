import { expect, it } from 'vitest'
// @ts-expect-error node types aren't part of the app's own type set
import { readdirSync, readFileSync } from 'node:fs'

it('uses only the icon drawings the build keeps (usedWeights in vite.config.ts)', () => {
  const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'))
  for (const f of files) {
    const s: string = readFileSync(`src/${f}`, 'utf8')
    if (!s.includes('@phosphor-icons/react')) continue
    const said = [...s.matchAll(/weight(?:=|: )\{?([^}/>\n]*)/g)].map((m) => m[1]).join(' ')
    expect(/thin|light/.test(said), f).toBe(false)
    if (!f.endsWith('Circle.tsx')) expect(/duotone/.test(said), f).toBe(false)
  }
})

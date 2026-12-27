import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { nowPlaying } from './tools/nowplaying-plugin.ts'

/**
 * Every Phosphor icon brings six drawings of itself. The app uses bold, fill and regular, and duotone
 * only in the disc's weather (src/ui/Circle.tsx); src/ui/icons.test.ts fails if that changes.
 */
const usedWeights = (): Plugin => ({
  name: 'used-icon-weights',
  apply: 'build',
  transform: {
    filter: { id: /@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/]/ },
    handler(code, id) {
      const unused = /[\\/](Sun|Moon|Cloud\w*)\.es\.js/.test(id) ? ['thin', 'light'] : ['thin', 'light', 'duotone']
      return { code: code.replace(/\n  \[\n    "(\w+)",[\s\S]*?\n  \](,?)/g, (all, weight) => (unused.includes(weight) ? '' : all)), map: null }
    },
  },
})

/** Chillax may not be handed on in a repository (docs/fonts.md). Without the file its @font-face goes too, and the next font in each list is used. */
const optionalChillax = (): Plugin => ({
  name: 'optional-chillax',
  enforce: 'pre',
  transform: {
    filter: { id: /[\\/]src[\\/]fonts\.css/ },
    handler: (code) => (existsSync(new URL('./public/fonts/chillax/Chillax-Variable.woff2', import.meta.url)) ? null : { code: code.replace(/@font-face \{ font-family: 'Chillax'[^}]*\}/, ''), map: null }),
  },
})

// Spotify rejects `localhost` redirect URIs, so dev and preview bind to the loopback IP.
export default defineConfig({
  plugins: [optionalChillax(), usedWeights(), react(), tailwindcss(), nowPlaying()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // builds, tests and reference files are no part of the page: watching them keeps a processor core or two busy
  server: { host: '127.0.0.1', port: 5173, strictPort: true, watch: { ignored: ['**/src-tauri/**', '**/reference/**', '**/release/**', '**/dist/**', '**/tests/**'] } },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { target: 'es2022', manifest: !!process.env.HIBIQ_PACKS_URL, chunkSizeWarningLimit: 1400 },
  test: { environment: 'jsdom', include: process.env.LIVE ? ['src/**/*.live.ts'] : ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/**/*.test.ts'], testTimeout: 30_000 },
})

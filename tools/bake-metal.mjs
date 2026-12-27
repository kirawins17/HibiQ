// Renders the liquid metal of src/ui/MetalButton.tsx (shader by Paper Design, Apache 2.0) into one sheet of
// frames, public/brand/metal.webp, so the Q can wear it without a WebGL context. With no distortion the
// pattern moves by `fract(x - .3 t)`: it loops exactly every 1/.3 s, and the sheet holds one loop.
//   URL=http://127.0.0.1:5341 node tools/bake-metal.mjs
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
const N = 48, COLS = 8, PX = 96
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(process.env.URL ?? 'http://127.0.0.1:5341')
const url = await p.evaluate(async ([N, COLS, PX]) => {
  const { ShaderMount, liquidMetalFragmentShader } = await import('/node_modules/@paper-design/shaders/dist/index.js')
  const el = document.createElement('div')
  el.style.cssText = `position:fixed;left:0;top:0;width:${PX}px;height:${PX}px;z-index:99999`
  document.body.append(el)
  const m = new ShaderMount(el, liquidMetalFragmentShader, {
    u_colorBack: [0, 0, 0, 1], u_colorTint: [1, 1, 1, 1], u_image: undefined, u_isImage: false,
    u_repetition: 4, u_softness: 0.5, u_shiftRed: 0.3, u_shiftBlue: 0.3, u_distortion: 0, u_contour: 0, u_angle: 45, u_shape: 1,
    u_scale: 8, u_rotation: 0, u_offsetX: 0.1, u_offsetY: -0.1, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0, u_fit: 1,
  }, { preserveDrawingBuffer: true }, 0, 0, 2)
  await new Promise((r) => setTimeout(r, 600))
  const s = Object.assign(document.createElement('canvas'), { width: PX * COLS, height: PX * (N / COLS) }), g = s.getContext('2d')
  g.imageSmoothingQuality = 'high'
  for (let i = 0; i < N; i++) {
    m.setFrame((i / N) * (1000 / 0.3))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    g.drawImage(m.canvasElement, (i % COLS) * PX, Math.floor(i / COLS) * PX, PX, PX)
  }
  return s.toDataURL('image/webp', 0.86)
}, [N, COLS, PX])
writeFileSync('public/brand/metal.webp', Buffer.from(url.split(',')[1], 'base64'))
await b.close()

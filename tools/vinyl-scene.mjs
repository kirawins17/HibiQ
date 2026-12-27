// Renders the Vinyl room's props to still images: node tools/vinyl-scene.mjs [deck,arm,can,candle,lamp,record,crate]
// Everything is modelled here in centimetres and lit by one lamp at the top left, seen by one camera above
// the turntable, so the pictures agree with each other. Each is the average of many frames with the lamp and
// the room's light moved a little every time, which gives soft shadows and dark corners without any cost in
// the app. Offline: three.js is served from node_modules to a blank page. Needs public/scenes/vinyl/
// walnut.webp and diet-coke.webp (the can's photo, wrapped onto a modelled can).
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { chromium } from 'playwright'

const only = (process.argv[2] ?? 'deck,arm,can,candle,lamp,record,crate').split(',')
const OUT = 'public/scenes/vinyl'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage()
p.on('console', (m) => /error|warn/i.test(m.type()) && console.log(m.type(), m.text().slice(0, 300)))
p.on('pageerror', (e) => console.log('ERROR', e.message))
const types = { '.js': 'text/javascript', '.webp': 'image/webp' }
await p.route('http://bake.local/**', (r) => {
  const path = new URL(r.request().url()).pathname
  if (path === '/') return r.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>' })
  const file = path.startsWith('/three/') ? join('node_modules', path) : path === '/diet-coke.webp' ? 'tools/vinyl/diet-coke.webp' : join(OUT, path)
  r.fulfill({ contentType: types[extname(file)], body: readFileSync(resolve(file)) })
})
await p.goto('http://bake.local/')

const shots = await p.evaluate(async (only) => {
  const T = await import('three')
  const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js')
  const S = 45 // the deck's width in cm: the CSS unit --S
  const DW = S, DD = S * 0.78
  // the camera over the table, and where the things on the table stand (vinyl.css puts them in the same places)
  const CAM = [DW / 2, 66, DD / 2], CAN = [S * 1.1, S * 0.36], CANDLE = [S * 1.115, S * 0.63]
  const gl = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFShadowMap
  gl.toneMapping = T.NoToneMapping
  gl.outputColorSpace = T.LinearSRGBColorSpace
  const load = async (u) => { const t = await new T.TextureLoader().loadAsync(u); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t }
  const walnut = await load('/walnut.webp')
  walnut.wrapS = walnut.wrapT = T.RepeatWrapping

  // what polished metal and glass reflect: a dark warm room with the lamp and a window's worth of soft light
  const room = new T.Scene()
  room.background = new T.Color(0x16100c)
  const panel = (w, h, c, k, at) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }))
    m.position.set(...at)
    m.lookAt(0, 0, 0)
    room.add(m)
  }
  panel(5, 5, 0xffc27a, 16, [-7, 8, -6])
  panel(14, 1.1, 0xffb066, 5, [0, 5, -11])
  panel(5, 9, 0x8fa0b8, 1.1, [11, 6, 3])
  panel(9, 3, 0xffd9b0, 1.2, [2, 4, 12])
  panel(9, 9, 0xd8b48c, 0.62, [1, 11, 1]) // the ceiling, which every flat metal face looks straight up at
  const env = new T.PMREMGenerator(gl).fromScene(room, 0.02).texture

  const std = (color, o = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, ...o })
  const metal = (color, roughness = 0.25) => std(color, { metalness: 1, roughness })
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
  const cyl = (r0, r1, h, m, x, y, z, seg = 96) => mesh(new T.CylinderGeometry(r0, r1, h, seg), m, x, y, z) // top radius first
  const box = (w, h, d, r, m, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 6, r), m, x, y, z)
  // profiles must climb to face outwards: one drawn from the top down is turned round
  const lathe = (pts, m, x = 0, y = 0, z = 0, seg = 160) => mesh(new T.LatheGeometry((pts[0][1] > pts.at(-1)[1] ? pts.toReversed() : pts).map(([r, h]) => new T.Vector2(r, h)), seg), m, x, y, z)
  // a round bar from a to b
  const rod = (r, a, b, m) => {
    const A = new T.Vector3(...a), B = new T.Vector3(...b), o = mesh(new T.CylinderGeometry(r, r, A.distanceTo(B), 40), m)
    o.position.copy(A).lerp(B, 0.5)
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize())
    return o
  }
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 16
    return t
  }
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

  /** group -> webp. view: the table rectangle [x0, z0, x1, z1] at height 0, from a camera at [cx, H, cz]. floor: the table's height */
  async function bake(group, { view: [x0, z0, x1, z1], cam, width, floor, part = 'all', frames = 220, exposure = 1 }) {
    const w = Math.round(width), h = Math.round((width * (z1 - z0)) / (x1 - x0))
    const scene = new T.Scene()
    scene.environment = env
    scene.environmentIntensity = 0.85
    scene.add(group)
    if (part === 'shadow') group.traverse((o) => { if (o.isMesh) o.material.colorWrite = o.material.depthWrite = false })
    if (floor !== undefined && part !== 'object') {
      const f = new T.Mesh(new T.PlaneGeometry(400, 400), new T.ShadowMaterial({ opacity: 1 }))
      f.rotation.x = -Math.PI / 2
      f.position.y = floor
      f.receiveShadow = true
      scene.add(f)
    }
    const sun = new T.DirectionalLight(0xffffff, 1)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    const mid = new T.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), reach = Math.hypot(x1 - x0, z1 - z0) * 0.75
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 400 })
    sun.target.position.copy(mid)
    scene.add(sun, sun.target)
    const c = new T.PerspectiveCamera()
    const [cx, H, cz] = cam, near = 5, k = near / H
    c.position.set(cx, H, cz)
    c.up.set(0, 0, -1)
    c.lookAt(cx, 0, cz)
    c.updateMatrixWorld()
    gl.setSize(w, h, false)
    const frame = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4 })
    const sum = new T.WebGLRenderTarget(w, h, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter })
    const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quad = (frag, u, blending) => {
      const s = new T.Scene()
      s.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
        uniforms: u,
        vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float k;' + frag,
        blending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, depthTest: false, depthWrite: false, transparent: true,
      })))
      return s
    }
    const add = quad('void main(){ gl_FragColor = texture2D(t, v) * k; }', { t: { value: frame.texture }, k: { value: 1 / frames } }, T.CustomBlending)
    gl.autoClear = false
    gl.setClearColor(0x000000, 0)
    gl.setRenderTarget(sum)
    gl.clear()
    for (let i = 0; i < frames; i++) {
      // moved inside the pixel, for clean edges
      const jx = (((i * 0.7548776662) % 1) - 0.5) * ((x1 - x0) / w), jz = (((i * 0.569840291) % 1) - 0.5) * ((z1 - z0) / h)
      c.projectionMatrix.makePerspective((x0 - cx + jx) * k, (x1 - cx + jx) * k, -(z0 - cz + jz) * k, -(z1 - cz + jz) * k, near, 400)
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
      const lamp = i % 10 < 6, u = (i * 0.8191725134) % 1, q = (i * 0.6710436067) % 1
      let d
      if (lamp) d = new T.Vector3(-1 + (u - 0.5) * 0.42, 1.45, -0.95 + (q - 0.5) * 0.42)
      else {
        const a = u * Math.PI * 2, r = Math.sqrt(q) * 0.96
        d = new T.Vector3(Math.cos(a) * r, Math.sqrt(1 - r * r) + 0.05, Math.sin(a) * r)
      }
      sun.position.copy(mid).add(d.normalize().multiplyScalar(170))
      sun.color.set(lamp ? 0xffd9ae : 0xf3d8c4)
      sun.intensity = (lamp ? 3.3 : 2.0) * exposure
      gl.setRenderTarget(frame)
      gl.clear()
      gl.render(scene, c)
      gl.setRenderTarget(sum)
      gl.render(add, quadCam)
    }
    gl.setRenderTarget(null)
    gl.clear()
    // a filmic shoulder, then sRGB; the canvas holds premultiplied pixels
    gl.render(quad(`vec3 f(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
      void main(){ vec4 s = texture2D(t, v); vec3 c = s.a > 0. ? s.rgb / s.a : vec3(0.); c = pow(f(c * k), vec3(1. / 2.2)); gl_FragColor = vec4(c * s.a, s.a); }`, { t: { value: sum.texture }, k: { value: 1.5 } }, T.NoBlending), quadCam)
    const url = gl.domElement.toDataURL('image/webp', 0.9)
    frame.dispose()
    sum.dispose()
    return url
  }
  const out = {}

  // ---- the turntable: a walnut plinth on a black stand, the platter, the arm's base
  const at = (x, z) => [x * S, z * S]
  if (only.includes('deck')) {
    const g = new T.Group()
    const grain = walnut.clone()
    grain.repeat.set(1 / 34, 1 / 34)
    grain.needsUpdate = true
    const wood = std(0x7d5a41, { roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35, map: grain })
    const top = -1.6
    // the stand: a heavy black slab, wider than the deck, with a thin steel edge, and the deck's four feet on it
    g.add(box(DW + 6.4, 2.6, DD + 5.6, 0.5, std(0x0e0d0f, { roughness: 0.62, specularIntensity: 0.5 }), DW / 2, -12.4, DD / 2))
    g.add(box(DW + 6.7, 0.35, DD + 5.9, 0.15, metal(0x8d8a86, 0.35), DW / 2, -12.4, DD / 2))
    for (const [x, z] of [[4, 4], [DW - 4, 4], [4, DD - 4], [DW - 4, DD - 4]]) g.add(cyl(2.6, 2.6, 3, std(0x0c0c0e), x, -9.9, z))
    const plinth = box(DW, 7.4, DD, 0.9, wood, DW / 2, top - 3.7, DD / 2)
    {
      // mapped in centimetres, so the grain runs the same size over the top and down the edges
      const a = plinth.geometry.attributes.position, n = plinth.geometry.attributes.normal, uv = plinth.geometry.attributes.uv
      for (let i = 0; i < a.count; i++) {
        const onSide = Math.abs(n.getX(i)) > 0.7
        uv.setXY(i, a.getX(i) + (onSide ? a.getY(i) : 0), a.getZ(i) + (onSide ? 0 : a.getY(i)))
      }
    }
    g.add(plinth)
    // a dark inlay around the edge of the top
    {
      const path = (s, i, r) => { const a = i, c = DW - i, d = DD - i; s.moveTo(a + r, a); s.lineTo(c - r, a); s.quadraticCurveTo(c, a, c, a + r); s.lineTo(c, d - r); s.quadraticCurveTo(c, d, c - r, d); s.lineTo(a + r, d); s.quadraticCurveTo(a, d, a, d - r); s.lineTo(a, a + r); s.quadraticCurveTo(a, a, a + r, a); return s }
      const shape = path(new T.Shape(), 1.15, 1)
      shape.holes.push(path(new T.Path(), 1.27, 0.95))
      const o = mesh(new T.ShapeGeometry(shape, 12), std(0x2a170c, { roughness: 0.8, side: T.DoubleSide }), 0, top + 0.012, 0)
      o.rotation.x = Math.PI / 2
      g.add(o)
    }
    // the platter: sits in a dark well, its bevelled rim turned from aluminium
    const [px, pz] = at(0.41, 0.39), PR = S * 0.355
    g.add(cyl(PR + 0.55, PR + 0.55, 0.06, std(0x0b0908, { roughness: 0.9 }), px, top + 0.01, pz))
    g.add(lathe([[0, -0.1], [PR * 0.955, -0.1], [PR * 0.962, 0.12], [PR * 0.975, 0.12], [PR, -0.35], [PR, -1.2], [PR - 0.3, -1.5]], metal(0xc9c6c2, 0.28), px, 0, pz, 256))
    // felt mat, then the spindle; the record is a picture of its own on top
    const felt = canvasTex(1024, 1024, (x, w) => { x.fillStyle = '#808080'; x.fillRect(0, 0, w, w); for (let i = 0; i < 60000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.16)`; x.fillRect(rnd() * w, rnd() * w, 1 + rnd() * 4, 1) } })
    g.add(cyl(PR * 0.95, PR * 0.95, 0.3, std(0x1c1a1d, { roughness: 1, bumpMap: felt, bumpScale: 1.2 }), px, 0.02, pz, 200))
    for (const r of [0.34, 0.6, 0.86]) { const o = mesh(new T.TorusGeometry(PR * r, 0.05, 8, 200), std(0x0e0d0f, { roughness: 1 }), px, 0.17, pz); o.rotation.x = Math.PI / 2; g.add(o) }
    g.add(cyl(0.3, 0.36, 1.3, metal(0xe6e4e0, 0.12), px, 0.6, pz))
    // start / stop, and the two speeds
    const [kx, kz] = at(0.08, 0.71)
    g.add(cyl(1.75, 1.75, 0.16, std(0x0c0b0c), kx, top + 0.06, kz), lathe([[0, 0.62], [1.25, 0.62], [1.4, 0.55], [1.5, 0.4], [1.5, 0]], metal(0xbdbab6, 0.3), kx, top, kz))
    for (const [x, label] of [[0.152, '33'], [0.196, '45']]) {
      const [bx, bz] = at(x, 0.725)
      g.add(box(1.5, 0.5, 0.9, 0.14, metal(0xb5b2ae, 0.34), bx, top + 0.2, bz))
      const t = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#ead9bf'; c.font = '600 40px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, w / 2, h / 2) })
      const l = new T.Mesh(new T.PlaneGeometry(1.5, 0.75), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8 }))
      l.rotation.x = -Math.PI / 2
      l.position.set(bx, top + 0.03, bz - 0.95)
      l.receiveShadow = true
      g.add(l)
    }
    // the bezel round the running light
    { const [x, z] = at(0.235, 0.748); g.add(lathe([[0.3, 0.1], [0.36, 0.22], [0.48, 0.2], [0.52, 0]], metal(0x9a9793, 0.3), x, top, z)) }
    // pitch slider
    const [sx, sz] = at(0.945, 0.6)
    g.add(box(2.1, 0.2, 10.4, 0.1, metal(0x2a2a2d, 0.5), sx, top + 0.03, sz), box(0.36, 0.26, 8.6, 0.05, std(0x030303, { roughness: 1 }), sx, top + 0.05, sz))
    for (let i = -4; i <= 4; i++) g.add(box(i ? 0.35 : 0.6, 0.02, 0.07, 0.005, std(0xe8ddca, { roughness: 0.7 }), sx + 0.72, top + 0.14, sz + i * 1.02))
    g.add(box(1.5, 0.75, 1.15, 0.16, metal(0xc9c7c3, 0.28), sx, top + 0.5, sz), box(1.5, 0.05, 0.08, 0.01, std(0x111111), sx, top + 0.89, sz))
    // the arm's base: a wide collar, the height ring with its marks, the post
    const [ax, az] = at(0.85, 0.12)
    g.add(lathe([[0, 0.5], [2.3, 0.5], [2.5, 0.42], [2.6, 0.3], [2.62, 0]], metal(0x3a3a3e, 0.36), ax, top, az))
    g.add(lathe([[0, 1.2], [1.72, 1.2], [1.86, 1.08], [1.86, 0.4]], metal(0xc4c2be, 0.24), ax, top, az))
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, o = box(i % 5 ? 0.22 : 0.4, 0.02, 0.045, 0.004, std(0xe9e2d4, { roughness: 0.7 }), ax + Math.cos(a) * 2.16, top + 0.51, az + Math.sin(a) * 2.16)
      o.rotation.y = -a
      g.add(o)
    }
    // the rest the arm parks in: a post with an open clip
    const [rx, rz] = at(0.874, 0.44), clip = () => std(0x151517, { roughness: 0.45 })
    g.add(cyl(0.7, 0.8, 0.3, metal(0x2e2e31, 0.4), rx, top + 0.15, rz), cyl(0.28, 0.28, 2, metal(0xa9a7a3, 0.25), rx, top + 1, rz))
    g.add(box(1.3, 0.3, 0.75, 0.12, clip(), rx, top + 2, rz), box(0.26, 0.7, 0.75, 0.1, clip(), rx - 0.55, top + 2.3, rz), box(0.26, 0.7, 0.75, 0.1, clip(), rx + 0.55, top + 2.3, rz))
    // a 45 adapter in its well
    { const [x, z] = at(0.945, 0.3); g.add(cyl(1.35, 1.35, 0.05, std(0x0a0909), x, top + 0.01, z), lathe([[0.36, 0.1], [0.36, 0.5], [0.6, 0.62], [1.05, 0.4], [1.16, 0]], metal(0xcfcdc9, 0.2), x, top, z)) }
    out.deck = await bake(g, { view: [-S * 0.12, -S * 0.12, S * 1.36, S * 1.16], cam: [DW / 2, 120, DD / 2], width: 1900, floor: -14.2 })
  }

  // ---- the tonearm, pointing down the picture from its pivot at 0,0; it turns in the app
  if (only.includes('arm')) {
    const g = new T.Group(), chrome = metal(0xd9d8d5, 0.16), dark = std(0x1b1b1e, { roughness: 0.35, clearcoat: 0.5 })
    // an outer yoke and the bearing block
    const yoke = mesh(new T.TorusGeometry(1.5, 0.24, 24, 96), metal(0x9b9995, 0.25), 0, 1.5, 0)
    yoke.rotation.x = Math.PI / 2
    g.add(yoke, box(1.3, 1.1, 1.9, 0.2, metal(0x54545a, 0.35), 0, 1.6, 0), cyl(0.26, 0.26, 0.3, chrome, 0, 2.25, 0), rod(0.2, [-1.5, 1.6, 0], [1.5, 1.6, 0], chrome))
    // the tube, very slightly tapered, with its collar at the headshell
    const tube = mesh(new T.CylinderGeometry(0.3, 0.36, 19.6, 64), chrome, 0, 1.6, 10.2)
    tube.rotation.x = -Math.PI / 2
    g.add(tube, rod(0.48, [0, 1.6, 1.0], [0, 1.6, 2.2], metal(0x8f8d89, 0.3)), rod(0.5, [0, 1.5, 18.9], [0, 1.45, 20.1], metal(0x6d6c69, 0.3)), rod(0.53, [0, 1.48, 19.3], [0, 1.47, 19.6], chrome))
    // counterweight: knurled, with a black dial ring in front
    const knurl = canvasTex(512, 64, (x, w, h) => { for (let i = 0; i < 128; i++) { x.fillStyle = i % 2 ? '#fff' : '#000'; x.fillRect((i * w) / 128, 0, w / 128, h) } })
    g.add(rod(0.26, [0, 1.6, -0.9], [0, 1.6, -6.9], chrome), rod(1.42, [0, 1.6, -3.3], [0, 1.6, -6.0], std(0x8b8985, { metalness: 1, roughness: 0.34, bumpMap: knurl, bumpScale: 3 })), rod(1.34, [0, 1.6, -3.1], [0, 1.6, -6.2], metal(0x6a6966, 0.3)), rod(1.2, [0, 1.6, -2.35], [0, 1.6, -3.1], dark))
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.3, o = box(0.05, 0.02, 0.4, 0.004, std(0xeee6d6, { roughness: 0.7 }), Math.sin(a) * 1.21, 1.6 + Math.cos(a) * 1.21, -2.72)
      o.rotation.z = -a
      g.add(o)
    }
    // headshell, turned in towards the groove, with its finger lift, cartridge and stylus
    const head = new T.Group()
    head.position.set(0, 1.3, 20)
    head.rotation.y = -0.34
    const sh = new T.Shape()
    sh.moveTo(-0.55, 0); sh.lineTo(0.55, 0); sh.lineTo(0.86, 0.7); sh.lineTo(0.8, 3.1); sh.quadraticCurveTo(0.76, 3.4, 0.4, 3.4); sh.lineTo(-0.4, 3.4); sh.quadraticCurveTo(-0.76, 3.4, -0.8, 3.1); sh.lineTo(-0.86, 0.7); sh.closePath()
    for (const x of [-0.32, 0.32]) { const slot = new T.Path(); slot.absellipse(x, 1.75, 0.11, 0.5, 0, Math.PI * 2); sh.holes.push(slot) }
    const plate = mesh(new T.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 24 }), metal(0xb9b7b3, 0.26))
    plate.rotation.x = Math.PI / 2
    plate.position.y = 0.2
    head.add(plate, box(1.5, 1.1, 2.0, 0.12, std(0x8c1f1a, { roughness: 0.35, clearcoat: 0.6 }), 0, -0.6, 2.2), box(0.8, 0.5, 0.7, 0.08, std(0xe8e0d2, { roughness: 0.4 }), 0, -0.9, 3.35))
    for (const x of [-0.32, 0.32]) head.add(cyl(0.2, 0.2, 0.16, metal(0xd8c48c, 0.25), x, 0.3, 1.75, 6))
    head.add(rod(0.09, [0.8, 0.15, 2.5], [1.9, 0.35, 3.0], chrome), mesh(new T.SphereGeometry(0.11, 24, 16), chrome, 1.9, 0.35, 3.0))
    g.add(head)
    out.arm = await bake(g, { view: [-3.6, -8.1, 3.6, 25.2], cam: [0, 120, 9], width: 400 })
  }

  // ---- things standing on the table to the right, seen by the same camera as the deck: their tops lean
  // away from the middle of the picture and the side facing it shows. The shadow is its own picture, so
  // it can fall away when the thing is picked up
  const prop = async (name, make, [x, z], [l, t, r, b], o = {}) => {
    for (const part of ['object', 'shadow']) {
      const view = part === 'object' ? [x - l, z - t, x + r, z + b] : [x - 7, z - 7, x + 21, z + 21]
      const g = make()
      g.position.set(x, 0, z)
      out[part === 'object' ? name : `${name}-shadow`] = await bake(g, { view, cam: CAM, width: part === 'object' ? 520 : 260, floor: 0, part, ...o })
    }
  }
  if (only.includes('can')) {
    const photo = await load('/diet-coke.webp')
    // where the can's straight sides are in the photo
    const im = photo.image, cv = document.createElement('canvas')
    cv.width = im.width
    cv.height = im.height
    const cx = cv.getContext('2d')
    cx.drawImage(im, 0, 0)
    const row = cx.getImageData(0, Math.round(im.height * 0.5), im.width, 1).data
    let l = 0, r = im.width - 1
    while (row[l * 4 + 3] < 200) l++
    while (row[r * 4 + 3] < 200) r--
    const R = 3.3, HT = 12.2, turn = Math.atan2(CAM[0] - CAN[0], CAM[2] - CAN[1]) + 0.34
    const make = () => {
      const g = new T.Group()
      const body = lathe([[0, 0.5], [2.1, 0.35], [2.35, 0], [2.6, 0.12], [3.1, 0.9], [R, 1.5], [R, 10.1], [3.22, 10.5], [2.75, 11.5], [2.66, 11.75]], std(0xffffff, { metalness: 0.55, roughness: 0.3, map: photo }), 0, 0, 0, 220)
      // the photo was taken from the front, so lay it on from the front; past what it shows, repeat its edge
      const a = body.geometry.attributes.position, uv = body.geometry.attributes.uv
      for (let i = 0; i < a.count; i++) {
        const ang = Math.atan2(a.getX(i), a.getZ(i))
        const s = Math.sin(Math.max(-1.35, Math.min(1.35, ang))) * (Math.hypot(a.getX(i), a.getZ(i)) / R)
        uv.setXY(i, ((l + r) / 2 + (s * (r - l) * 0.985) / 2) / im.width, 0.062 + (a.getY(i) / 11.75) * 0.8)
      }
      body.rotation.y = turn
      g.add(body)
      // the lid: seam, deep countersink, panel
      const alu = metal(0xd6d7d9, 0.2)
      g.add(lathe([[2.62, 11.6], [2.74, 11.85], [2.74, 12.1], [2.66, HT], [2.52, HT], [2.44, 12.05], [2.36, 11.45], [2.28, 11.4], [2.2, 11.5], [2.16, 11.72], [0, 11.74]], alu, 0, 0, 0, 220))
      const lid = new T.Group()
      lid.position.y = 11.74
      lid.rotation.y = turn + 2.2
      // the scored mouth, the raised bead, the tab with its ring, the rivet
      const mouth = mesh(new T.TorusGeometry(0.82, 0.035, 10, 80), metal(0x8e9093, 0.35), 0, 0.02, 1.12)
      mouth.rotation.x = Math.PI / 2
      mouth.scale.set(1.12, 0.92, 1)
      const bead = mesh(new T.TorusGeometry(1.86, 0.05, 10, 120), alu)
      bead.rotation.x = Math.PI / 2
      const ts = new T.Shape(), th = new T.Path()
      ts.absellipse(0, 0, 0.66, 1.2, 0, Math.PI * 2)
      th.absellipse(0, 0.5, 0.4, 0.44, 0, Math.PI * 2)
      ts.holes.push(th)
      const tab = mesh(new T.ExtrudeGeometry(ts, { depth: 0.07, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.05, curveSegments: 40 }), metal(0xe2e3e5, 0.16), 0, 0.14, -0.42)
      tab.rotation.x = -Math.PI / 2 + 0.03
      lid.add(mouth, bead, tab, lathe([[0, 0.34], [0.16, 0.32], [0.24, 0.24], [0.26, 0.1]], alu, 0, 0, 0.1))
      g.add(lid)
      // cold: a scatter of droplets on the side
      const wet = std(0xffffff, { roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1 })
      for (let i = 0; i < 90; i++) {
        const an = turn + (rnd() - 0.5) * 2.6, d = mesh(new T.SphereGeometry(0.04 + rnd() * rnd() * 0.13, 12, 8), wet, Math.sin(an) * R, 1.6 + rnd() * 8.4, Math.cos(an) * R)
        d.castShadow = false
        g.add(d)
      }
      return g
    }
    await prop('can', make, CAN, [3.6, 4.9, 10, 4.5], { exposure: 0.9 })
  }
  if (only.includes('candle')) {
    const glow = canvasTex(512, 512, (x, w) => {
      const d = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
      for (const [k, c] of [[0, '#ffd48a'], [0.3, '#f0a04a'], [0.62, '#9a5220'], [1, '#3a1a08']]) d.addColorStop(k, c)
      x.fillStyle = d
      x.fillRect(0, 0, w, w)
    })
    glow.colorSpace = T.SRGBColorSpace
    const make = () => {
      const g = new T.Group()
      // an amber glass jar
      g.add(lathe([[0, 0], [3.5, 0], [3.75, 0.25], [3.75, 8.1], [3.68, 8.3], [3.5, 8.3], [3.43, 8.1], [3.43, 0.5]], std(0x9a6a3c, { roughness: 0.06, transparent: true, opacity: 0.36, clearcoat: 1, clearcoatRoughness: 0.04, side: T.DoubleSide }), 0, 0, 0, 200))
      const rim = mesh(new T.TorusGeometry(3.6, 0.11, 20, 200), std(0xffe0b0, { roughness: 0.04, transparent: true, opacity: 0.55, clearcoat: 1 }), 0, 8.22, 0)
      rim.rotation.x = Math.PI / 2
      g.add(rim)
      // wax lit from inside by the flame, burnt down a little, with a clear melted pool round the wick
      const wax = lathe([[0, 6.0], [1.7, 6.0], [1.95, 6.08], [2.2, 6.24], [3.2, 6.36], [3.42, 6.5], [3.42, 0.4]], std(0xf0dcb8, { roughness: 0.55, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0.6 }), 0, 0, 0, 200)
      const a = wax.geometry.attributes.position, uv = wax.geometry.attributes.uv
      for (let i = 0; i < a.count; i++) uv.setXY(i, 0.5 + a.getX(i) / 7, 0.5 + a.getZ(i) / 7)
      const pool = cyl(1.95, 1.95, 0.02, std(0xffc978, { roughness: 0.03, transparent: true, opacity: 0.35, clearcoat: 1 }), 0, 6.1, 0)
      pool.castShadow = false
      g.add(wax, pool, cyl(0.09, 0.1, 0.95, std(0x120b07, { roughness: 1 }), 0, 6.5, 0))
      return g
    }
    await prop('candle', make, CANDLE, [4.2, 4.2, 8.9, 6.3])
  }
  if (only.includes('lamp')) {
    const g = new T.Group(), brass = std(0xb98243, { metalness: 0.85, roughness: 0.4 })
    brass.side = T.DoubleSide
    // a brass shade from above: the open top shows the bulb, held by three spokes
    g.add(lathe([[1.9, 15], [2.05, 15.12], [2.2, 15], [5.6, 9.2], [5.75, 8.9], [5.6, 8.8]], brass, 0, 0, 0, 220))
    g.add(cyl(1.9, 1.9, 0.05, new T.MeshBasicMaterial({ color: new T.Color(0xffdf9c).multiplyScalar(4) }), 0, 13.4, 0))
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.4; g.add(rod(0.09, [0, 15, 0], [Math.cos(a) * 1.95, 15, Math.sin(a) * 1.95], brass)) }
    g.add(mesh(new T.SphereGeometry(0.36, 32, 20), brass, 0, 15.2, 0))
    out.lamp = await bake(g, { view: [-8, -8, 22, 22], cam: [0, 120, 0], width: 720, floor: 0 })
  }

  // ---- the record. `record` turns: groove bands, run-out, dust. `sheen` stays put: what the lamp and the
  // fairy lights do on thousands of concentric grooves, computed per pixel
  if (only.includes('record')) {
    const N = 1200
    const paint = (fn) => {
      const c = document.createElement('canvas')
      c.width = c.height = N
      const x = c.getContext('2d'), d = x.createImageData(N, N)
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const X = ((i + 0.5) / N) * 2 - 1, Y = ((j + 0.5) / N) * 2 - 1, o = (j * N + i) * 4, q = fn(X, Y, Math.hypot(X, Y), Math.atan2(Y, X))
        d.data[o] = q[0]
        d.data[o + 1] = q[1]
        d.data[o + 2] = q[2]
        d.data[o + 3] = q[3] * 255
      }
      x.putImageData(d, 0, 0)
      return [c, x]
    }
    const noise = Array.from({ length: 4096 }, rnd)
    const wave = (x) => { const i = Math.floor(x), f = x - i, a = noise[i & 4095], b = noise[(i + 1) & 4095]; return a + (b - a) * f * f * (3 - 2 * f) }
    // the quiet gaps between songs
    const gap = (r) => [0.915, 0.8, 0.715, 0.6, 0.515].reduce((m, g) => Math.max(m, 1 - Math.min(1, Math.abs(r - g) / 0.0045)), 0)
    const groove = (r) => (r > 0.975 || r < 0.425 ? 0 : 1 - gap(r)) // 1 where music is cut
    const edge = (r) => Math.max(0, Math.min(1, (1 - r) * N * 0.5))
    const loud = (r) => 0.35 + 0.65 * wave(r * 150) * (0.5 + wave(r * 31 + 9)) // louder passages look rougher
    const [rec, x] = paint((X, Y, r) => {
      let v = groove(r) ? 17 + loud(r) * 7 + (wave(r * 900 + 70) - 0.5) * 9 : 12
      if (r > 0.985) v = 26 - (r - 0.985) * 900 // the raised bead at the rim
      if (r < 0.425 && Math.abs(((r * 34) % 1) - 0.5) < 0.03) v = 16 // the run-out's wide spiral
      return [v * 1.02, v * 0.98, v * 1.03, edge(r)]
    })
    // a few hairlines and specks, so you can see it turning
    x.globalCompositeOperation = 'source-atop'
    for (let i = 0; i < 26; i++) {
      const r = ((0.45 + rnd() * 0.5) * N) / 2, a = rnd() * 6.283
      x.strokeStyle = `rgba(225,215,205,${0.05 + rnd() * 0.08})`
      x.lineWidth = 0.7
      x.beginPath()
      x.arc(N / 2 + (rnd() - 0.5) * 60, N / 2 + (rnd() - 0.5) * 60, r, a, a + 0.1 + rnd() * 0.4)
      x.stroke()
    }
    for (let i = 0; i < 70; i++) {
      const r = ((0.4 + rnd() * 0.58) * N) / 2, a = rnd() * 6.283
      x.fillStyle = `rgba(235,225,210,${0.12 + rnd() * 0.3})`
      x.beginPath()
      x.arc(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r, 0.5 + rnd() * 1.1, 0, 7)
      x.fill()
    }
    out.record = rec.toDataURL('image/webp', 0.92)
    // where the lights hang over the record (in record radii), their colour, strength and tightness
    const lights = [{ p: [-1.5, -1.5, 1.7], c: [255, 206, 150], k: 1, n: 210 }, { p: [0.5, -2.6, 1.1], c: [255, 170, 96], k: 0.34, n: 420 }, { p: [2.4, 1.9, 2.2], c: [150, 172, 205], k: 0.2, n: 120 }]
    const [she] = paint((X, Y, r, a) => {
      if (r > 0.995 || r < 0.335) return [0, 0, 0, 0]
      const g = groove(r), tx = -Y / r, ty = X / r
      let R = 0, G = 0, B = 0
      for (const L of lights) {
        let dx = L.p[0] - X, dy = L.p[1] - Y, dz = L.p[2]
        const dl = Math.hypot(dx, dy, dz)
        dx /= dl; dy /= dl; dz /= dl
        // the eye is straight above: how far the half vector leans along the groove
        const hx = dx - X * 0.12, hy = dy - Y * 0.12, along = (hx * tx + hy * ty) / Math.hypot(hx, hy, dz + 1)
        // groove walls spread the light into a fan, and each groove throws a slightly different streak
        const n = L.n * (0.55 + 0.9 * wave(r * 260)), streak = 0.55 + 0.45 * wave(a * 57 + 300) * (0.6 + 0.8 * wave(r * 700 + 40)), c = 1 - along * along
        const s = ((Math.pow(c, n) * (g ? (0.45 + 0.75 * loud(r)) * streak : 0.16) + 0.05 * Math.pow(c, n / 14) * (g ? 1 : 0.3)) * (L.k * 3.4)) / (dl * dl)
        // the groove spacing splits it faintly into colour either side of the streak
        const t = along * 26
        R += s * L.c[0] * (1 + 0.07 * Math.sin(t))
        G += s * L.c[1] * (1 + 0.03 * Math.sin(t + 2.1))
        B += s * L.c[2] * (1 + 0.12 * Math.sin(t + 4.2))
      }
      if (r > 0.982) { const q = Math.max(0, -(X + Y) / 1.414 / r) ** 3 * 150; R += q; G += q * 0.82; B += q * 0.62 }
      const m = Math.max(R, G, B, 1)
      return [(R / m) * 255, (G / m) * 255, (B / m) * 255, Math.min(1, m / 255) * edge(r)]
    })
    out.sheen = she.toDataURL('image/webp', 0.72)
  }
  // ---- the record crate: open walnut box, 34 cm wide, its front board leaning out so the name burned into it reads from above.
  // The sleeves inside are drawn by the app (vinylCrate.css puts them in the same opening)
  if (only.includes('crate')) {
    const g = new T.Group(), W = 34, D = 15.4, H = 13, B = 1.25, LEAN = 6.4, DROP = 1.9
    const grain = walnut.clone()
    grain.repeat.set(1 / 26, 1 / 26)
    grain.needsUpdate = true
    const wood = () => std(0xb08058, { roughness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.5, map: grain })
    // a board whose grain runs along its length, mapped in centimetres
    const board = (w, h, d, x, y, z) => {
      const o = box(w, h, d, 0.22, wood(), x, y, z), a = o.geometry.attributes.position, n = o.geometry.attributes.normal, uv = o.geometry.attributes.uv, long = w >= d
      const at0 = rnd() * 20
      for (let i = 0; i < a.count; i++) {
        const up = Math.abs(n.getY(i)) > 0.7
        uv.setXY(i, (long ? a.getX(i) : a.getZ(i)) + at0, (up ? (long ? a.getZ(i) : a.getX(i)) : a.getY(i)) + at0)
      }
      return o
    }
    g.add(box(W - B, 0.8, D - B, 0.1, std(0x1a0f09, { roughness: 1 }), W / 2, -H + 0.4, D / 2)) // the dark bottom
    g.add(board(W, H, B, W / 2, -H / 2, B / 2), board(B, H, D, B / 2, -H / 2, D / 2), board(B, H, D, W - B / 2, -H / 2, D / 2))
    // the name board: a ledge along the front, tipped a little towards the listener so the lamp lies on it
    g.add(board(W, H - 1, B, W / 2, -H / 2 - 0.6, D - B / 2), board(W - 1.6, H - DROP - 1.4, B, W / 2, -(H + DROP) / 2 - 0.2, D + LEAN - B - 0.9)) // the front wall, and the one under the ledge
    const slope = Math.atan2(LEAN, DROP), len = Math.hypot(LEAN, DROP) + 0.9, front = new T.Group()
    front.add(board(W, len, B, 0, 0, 0))
    // the name, burned in: brown at the edge, near black in the middle, pressed below the face
    const burnt = canvasTex(2048, 512, (c, w, h) => {
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = '700 250px Rockwell, "Rockwell Nova", Georgia, serif'
      c.letterSpacing = '34px'
      c.filter = 'blur(10px)'
      c.fillStyle = 'rgba(30,12,4,.8)'
      c.fillText('RECORDS', w / 2 + 17, h / 2)
      c.filter = 'blur(1.5px)'
      c.fillStyle = 'rgba(14,6,3,.95)'
      c.fillText('RECORDS', w / 2 + 17, h / 2)
    })
    burnt.colorSpace = T.SRGBColorSpace
    const name = new T.Mesh(new T.PlaneGeometry(25, 6.25), new T.MeshPhysicalMaterial({ map: burnt, transparent: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }))
    name.position.set(0, 0, B / 2 + 0.02)
    name.receiveShadow = true
    front.add(name)
    for (const x of [-W / 2 + 1.5, W / 2 - 1.5]) for (const y of [0]) {
      const screw = lathe([[0, 0.16], [0.34, 0.14], [0.44, 0.04], [0.46, 0]], metal(0xc99a4e, 0.3))
      screw.rotation.x = Math.PI / 2
      screw.position.set(x, y, B / 2)
      front.add(screw)
    }
    front.rotation.x = -slope
    front.position.set(W / 2, -DROP / 2 - 0.35, D + LEAN / 2 - 0.75)
    g.add(front)
    // brass corners at the back, where the boards meet
    for (const x of [0.9, W - 0.9]) g.add(box(1.5, 0.12, 1.5, 0.05, metal(0x8f6a35, 0.42), x, 0.04, 0.9), cyl(0.17, 0.17, 0.1, metal(0xb08a4c, 0.3), x, 0.12, 0.9, 24))
    out.crate = await bake(g, { view: [-3, -3, 43, 31], cam: [W / 2, 74, D / 2 + 6], width: 920, floor: -H })
  }

  return out
}, only).catch((e) => { console.log('FAILED', e.message); return {} })
for (const [k, url] of Object.entries(shots)) {
  const buf = Buffer.from(url.split(',')[1], 'base64')
  writeFileSync(`${OUT}/${k}.webp`, buf)
  console.log(k, Math.round(buf.length / 1024) + ' KB')
}
await b.close()

import { useEffect, useRef } from 'react'
import { quality } from '@/core/gpu'

export interface GlUniforms {
  [name: string]: number | number[]
}

/**
 * Minimal full-screen fragment-shader canvas shared by the shader styles (Aurora, Koi...).
 * `uniforms()` is read every frame, so values can follow the music without React renders.
 * Renders at `scale` of the screen; the GPU-friendly upscale keeps 4K cheap.
 */
export default function GlScene({ frag, uniforms, scale = 0.75, className }: { frag: string; uniforms: () => GlUniforms; scale?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const get = useRef(uniforms)
  get.current = uniforms

  useEffect(() => {
    const c = canvas.current!
    const gl = c.getContext('webgl', { antialias: false, premultipliedAlpha: false })
    if (!gl) return
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s))
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag))
    gl.bindAttribLocation(prog, 0, 'p') // fixed slot: no query that would force the compile to finish now
    gl.linkProgram(prog)
    // compile off the main thread where the driver allows it, so switching to a shader style never freezes the page
    const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
    let ready = !par
    if (ready) gl.useProgram(prog)
    c.style.opacity = ready ? '1' : '0'
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = 0
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const locs = new Map<string, WebGLUniformLocation | null>()
    const u = (n: string) => {
      if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n))
      return locs.get(n)!
    }
    const fit = () => {
      const s = Math.min(scale * [1, 0.8, 0.6][quality.tier], 1800 / innerWidth)
      c.width = Math.round(innerWidth * s)
      c.height = Math.round(innerHeight * s)
      gl.viewport(0, 0, c.width, c.height)
    }
    fit()
    addEventListener('resize', fit)
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!ready) {
        if (!gl.getProgramParameter(prog, par!.COMPLETION_STATUS_KHR)) return
        ready = true
        gl.useProgram(prog)
        c.style.opacity = '1'
      }
      gl.uniform2f(u('uRes'), c.width, c.height)
      gl.uniform1f(u('uTime'), (now - t0) / 1000)
      for (const [k, v] of Object.entries(get.current())) {
        const l = u(k)
        if (!l) continue
        if (typeof v === 'number') gl.uniform1f(l, v)
        else if (v.length === 2) gl.uniform2fv(l, v)
        else if (v.length === 3) gl.uniform3fv(l, v)
        else gl.uniform4fv(l, v)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      // free the context once the canvas has really left the page (a dev-mode remount keeps the
      // same canvas, and a lost context can't be revived)
      window.setTimeout(() => {
        if (!c.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    }
  }, [frag, scale])

  return <canvas key={`${frag.length}:${scale}`} ref={canvas} className={className} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', transition: 'opacity 600ms ease' }} aria-hidden="true" />
}

/**
 * Thousands of soft square points on one small WebGL canvas, with fading trails. Replaces 2D-canvas
 * paths, which recorded every point as a drawing command each frame (hundreds of MB).
 */
export interface PointCanvas {
  begin(fade: number): void
  /** position and size in canvas pixels */
  add(x: number, y: number, size: number, rgb: [number, number, number], alpha: number): void
  end(): void
  free(): void
}
const STRIDE = 7

export function pointCanvas(c: HTMLCanvasElement, max: number): PointCanvas | null {
  const gl = c.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  if (!gl) return null
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec3 p;attribute vec4 c;uniform vec2 r;varying vec4 v;void main(){v=c;gl_Position=vec4(p.x/r.x*2.-1.,1.-p.y/r.y*2.,0.,1.);gl_PointSize=p.z;}'))
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec4 v;void main(){gl_FragColor=vec4(v.rgb*v.a,v.a);}'))
  gl.linkProgram(prog)
  gl.useProgram(prog)
  const data = new Float32Array((max + 1) * STRIDE)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  const P = gl.getAttribLocation(prog, 'p'), C = gl.getAttribLocation(prog, 'c'), R = gl.getUniformLocation(prog, 'r')
  gl.enableVertexAttribArray(P)
  gl.enableVertexAttribArray(C)
  gl.vertexAttribPointer(P, 3, gl.FLOAT, false, STRIDE * 4, 0)
  gl.vertexAttribPointer(C, 4, gl.FLOAT, false, STRIDE * 4, 12)
  gl.enable(gl.BLEND)
  // the fade covers the canvas with one triangle
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  const tri = new Float32Array(3 * STRIDE)
  let n = 0
  let fade = 1
  return {
    begin(f) {
      n = 0
      fade = f
    },
    add(x, y, size, col, a) {
      if (n >= max) return
      const o = n++ * STRIDE
      data[o] = x
      data[o + 1] = y
      data[o + 2] = size
      data[o + 3] = col[0]
      data[o + 4] = col[1]
      data[o + 5] = col[2]
      data[o + 6] = a
    },
    end() {
      const w = c.width, h = c.height
      gl.viewport(0, 0, w, h)
      gl.uniform2f(R, w, h)
      tri.set([0, 0, 1, 0, 0, 0, fade, w * 2, 0, 1, 0, 0, 0, fade, 0, h * 2, 1, 0, 0, 0, fade])
      const draw = (b: WebGLBuffer | null, d: Float32Array, mode: number, count: number) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b)
        gl.vertexAttribPointer(P, 3, gl.FLOAT, false, STRIDE * 4, 0)
        gl.vertexAttribPointer(C, 4, gl.FLOAT, false, STRIDE * 4, 12)
        if (b === quad) gl.bufferData(gl.ARRAY_BUFFER, d, gl.STREAM_DRAW)
        else gl.bufferSubData(gl.ARRAY_BUFFER, 0, d)
        gl.drawArrays(mode, 0, count)
      }
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA)
      draw(quad, tri, gl.TRIANGLES, 3)
      gl.blendFunc(gl.ONE, gl.ONE)
      draw(buf, data.subarray(0, n * STRIDE), gl.POINTS, n)
    },
    free() {
      gl.deleteBuffer(buf)
      gl.deleteBuffer(quad)
      gl.deleteProgram(prog)
    },
  }
}

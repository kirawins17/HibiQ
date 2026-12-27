/*
 * Layer-split 3D effect, ported to a WebGL fragment shader from Sift
 * (https://github.com/constraint-systems/sift, https://sift.constraint.systems).
 *
 * Sift slices an image into N threshold layers (layer i holds a channel where its level is above i),
 * then draws the layers additively, each shifted a little further than the last. With no shift the
 * sum is the original picture; with a shift, bright areas travel furthest and the colour channels
 * part, which reads as depth and light interference. Here the per-pixel slicing is done in the
 * shader (sum over i of clamp(level - i, 0, 1) / N, sampled at an offset that grows with i), so no
 * layer canvases are built and the offset can move every frame.
 *
 * 3.14 adds real depth under it: each photo has a small depth map (tools/still-depth.py), so car, ground
 * and background move apart as the view shifts, the picture leans like a curved sheet, and soft light
 * shafts fall behind the car. The layer split now only plays while a photo arrives.
 *
 * MIT License. Copyright (c) 2020 Constraint Systems.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 * OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
interface SiftView {
  /** zoom (1 = the photo just covers the screen) */
  zoom: number
  /** where the viewer stands, -1 to 1 each way: near things move against it, far things with it */
  viewX: number
  viewY: number
  /** total layer shift, as a fraction of the photo's width and height */
  offX: number
  offY: number
  /** how much of the split shows, 0 (plain photo) to 1 */
  mix: number
  /** 0 to 1, the photo before to this one */
  fade: number
  /** seconds, for the light shafts; negative for none */
  time: number
}

const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}'
const frag = (n: number) => `precision highp float;
varying vec2 v;uniform sampler2D t,d,o;uniform vec2 res,img,view,off;uniform float zoom,mx,fade,tm;
vec2 cover(vec2 c){float sa=res.x/res.y,ia=img.x/img.y;vec2 s=sa>ia?vec2(1.,ia/sa):vec2(sa/ia,1.);return c*s/zoom+.5;}
void main(){
 vec2 c=vec2(v.x,1.-v.y)-.5;
 // the sheet: it turns towards the viewer and bows a little at the sides
 vec2 k=c/(1.+c.x*view.x*.07+c.y*view.y*.05);
 k.y*=1.+.05*c.x*c.x*view.x*view.x+.06*c.x*view.x*abs(c.x);
 vec2 uv=cover(k);
 // walk from near to far until the picture is hit, so the car covers what is behind it
 vec2 sh=view*vec2(.034,.02);
 float h=1.,hit=0.,ph=1.,pd=0.;
 for(int i=0;i<12;i++){
  float s=texture2D(d,uv+sh*(h-.45)).r;
  if(s>=h){float a=s-h,b=max(ph-pd,0.0001);h=mix(h,ph,a/(a+b));hit=1.;break;}
  ph=h;pd=s;h-=1./12.;
 }
 h=max(h,0.);
 vec2 at=uv+sh*(h-.45);
 vec3 col=texture2D(t,at).rgb;
 if(mx>.004){
  vec3 acc=vec3(0.);
  for(int i=0;i<${n};i++){float f=float(i);acc+=clamp(texture2D(t,at-off*(f/${n}.)).rgb*${n}.-f,0.,1.);}
  col=mix(col,acc/${n}.,mx);
 }
 if(tm>=0.){
  // shafts from a light above the left corner, broken by slow waves; the car stands in front of them
  vec2 q=vec2(c.x*res.x/res.y,c.y)-vec2(-.62,-.95);
  float a=atan(q.x,q.y);
  float r=.5+.5*sin(a*19.+sin(tm*.17)*1.7);
  r*=.55+.45*sin(a*43.-tm*.23+1.3);
  r*=.7+.3*sin(a*9.+tm*.11);
  r=smoothstep(.22,1.,r)*smoothstep(1.75,.5,length(q));
  col+=(1.-col)*vec3(1.,.95,.84)*r*.34*(1.-.8*smoothstep(.22,.62,h));
 }
 if(fade<1.)col=mix(texture2D(o,cover(c)).rgb,col,fade);
 gl_FragColor=vec4(col,1.);
}`

/** a photo and its depth map, decoded and ready to draw */
export interface Plate { pic: ImageBitmap | HTMLImageElement; depth: ImageBitmap | HTMLImageElement | null }

export interface Sift {
  setImage(p: Plate): void
  draw(v: SiftView): void
  resize(w: number, h: number): void
  dispose(): void
}

/** null when WebGL is unavailable */
export function createSift(canvas: HTMLCanvasElement, layers: number): Sift | null {
  const gl = (canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' }) ??
    canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })) as WebGLRenderingContext | WebGL2RenderingContext | null
  if (!gl) return null
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const prog = gl.createProgram()!
  const vs = sh(gl.VERTEX_SHADER, VERT)
  const fs = sh(gl.FRAGMENT_SHADER, frag(layers))
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const u = (n: string) => gl.getUniformLocation(prog, n)
  const U = { res: u('res'), img: u('img'), view: u('view'), off: u('off'), zoom: u('zoom'), mx: u('mx'), fade: u('fade'), tm: u('tm') }
  gl.uniform1i(u('t'), 0)
  gl.uniform1i(u('d'), 1)
  gl.uniform1i(u('o'), 2)
  const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  let tex: WebGLTexture | null = null
  let deep: WebGLTexture | null = null
  let old: WebGLTexture | null = null
  let size = [1, 1]
  const put = (unit: number, src: TexImageSource | null, mips: boolean) => {
    const x = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, x)
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([5, 5, 6, 0]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    if (mips && webgl2) {
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    return x
  }
  return {
    setImage({ pic, depth }) {
      gl.deleteTexture(old)
      gl.deleteTexture(deep)
      old = tex ?? put(2, null, false)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, old)
      tex = put(0, pic, true)
      deep = put(1, depth, false) // without a map everything is as far as everything else
      size = 'naturalWidth' in pic ? [pic.naturalWidth, pic.naturalHeight] : [pic.width, pic.height]
    },
    draw(v) {
      if (!tex) return
      gl.uniform2f(U.res, canvas.width, canvas.height)
      gl.uniform2f(U.img, size[0], size[1])
      gl.uniform2f(U.view, v.viewX, v.viewY)
      gl.uniform2f(U.off, v.offX, v.offY)
      gl.uniform1f(U.zoom, v.zoom)
      gl.uniform1f(U.mx, v.mix)
      gl.uniform1f(U.fade, v.fade)
      gl.uniform1f(U.tm, v.time)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    resize(w, h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    },
    dispose() {
      for (const x of [tex, deep, old]) gl.deleteTexture(x)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

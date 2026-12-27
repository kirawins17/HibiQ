/**
 * The Ku Lo Sa sky in one WebGL canvas: the empty sky and ground (extended past the picture's edges),
 * soft light bands drifting behind the man, the man himself with his coat, hair and pendant moving in
 * the wind, and ink specks blowing past. Everything is a function of the state handed to `draw`.
 */
const BASE = '/egg/kulosa/'
const PIC_W = 1672
const PIC_H = 941
const ATLAS_H = 1081
const PEND = [770, 104, 940, 240]

const VS = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`
const FS = `precision highp float;
uniform sampler2D uFig,uPlate,uMask;
uniform vec2 uRes,uO;uniform float uS,uT,uGust,uSway,uPend,uLight;
const vec2 PIC=vec2(${PIC_W}.,${PIC_H}.);const vec2 PIV=vec2(800.,108.);
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
vec4 fig(vec2 q){if(q.x<0.||q.y<0.||q.x>PIC.x||q.y>PIC.y)return vec4(0);return texture2D(uFig,vec2(q.x/PIC.x,q.y/${ATLAS_H}.));}
vec4 pend(vec2 q){vec2 b=q-vec2(${PEND[0]}.,${PEND[1]}.);if(b.x<0.||b.y<0.||b.x>${PEND[2] - PEND[0]}.||b.y>${PEND[3] - PEND[1]}.)return vec4(0);return texture2D(uFig,vec2(b.x/PIC.x,(b.y+PIC.y+4.)/${ATLAS_H}.));}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 p=(px-uO)/uS;
  vec3 col=texture2D(uPlate,clamp(p/PIC,vec2(.002),vec2(.998))).rgb;
  float hz=854.-2.*p.x/PIC.x;
  // long soft bands of light crossing the sky slowly, behind the man
  float sky=1.-smoothstep(hz-140.,hz-10.,p.y);
  float b=n2(vec2(p.x*.0016-uT*.018,p.y*.0075))*.65+n2(vec2(p.x*.004-uT*.04,p.y*.02+3.))*.35;
  vec4 m=texture2D(uMask,clamp(p/PIC,vec2(0),vec2(1)));
  float behind=(p.x>0.&&p.y>0.&&p.x<PIC.x&&p.y<PIC.y)?m.b:0.;
  col=mix(col,vec3(1.),smoothstep(.56,.82,b)*.32*sky*smoothstep(60.,380.,p.y)*(1.-behind));
  // the horizon, one ink line (the picture's own was taken out with the plate's)
  float lw=max(1.1,.9/uS);col=mix(col,vec3(.17,.18,.22),(1.-smoothstep(lw*.5,lw*.5+1./uS,abs(p.y-hz)))*.85);
  // he shifts his weight from the feet up
  vec2 q=p;q.x-=uSway*clamp((853.-p.y)/813.,0.,1.);
  vec4 k=texture2D(uMask,q/PIC);
  float w1=sin(q.x*.014+q.y*.009-uT*6.3),w2=sin(q.y*.021-uT*9.7+1.3);
  vec2 d=vec2(62.*uGust*(.55+.45*w1)+2.,(22.*w2-8.)*uGust)*k.r;
  d+=vec2(3.5+3.*sin(uT*8.3+q.x*.05),-2.5-2.5*sin(uT*6.1+q.x*.04))*(.3+1.2*uGust)*k.g;
  vec2 c=q-PIV;float r=length(c);float a=uPend*smoothstep(8.,80.,r);
  vec2 qp=PIV+mat2(cos(a),-sin(a),sin(a),cos(a))*c;
  vec4 pe=pend(qp);col=mix(col,pe.rgb,pe.a);
  vec4 f=fig(q-d);col=mix(col,f.rgb,f.a);
  gl_FragColor=vec4(col*uLight,1.);
}`
const SVS = `attribute vec2 a;attribute vec4 s;
uniform vec2 uRes;uniform vec4 uAvoid;uniform float uT,uTravel,uGust,uBurst;
varying vec2 v;varying float al,sz,sd;
void main(){
  float z=.35+s.z*1.3;
  float x=fract(s.x+uTravel*.035*z/(.6+s.w))*1.3-.15;
  float y=s.y+.025*sin(uT*.6+s.x*30.)-.03*uGust*z*sin(s.w*9.);
  vec2 c=vec2(x,y)-.5;y+=0.;vec2 pos=vec2(x,y)+normalize(c+.001)*uBurst*(.15+.35*z);
  float ang=uT*(.6+s.w*1.8)*(s.w>.5?1.:-1.)+s.x*20.;
  sz=(1.2+2.4*z*z)*(uRes.y/900.);
  vec2 cr=a*vec2(sz*2.3,sz*(.32+.12*s.w));cr=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*cr;
  vec2 P=pos*uRes+cr;
  gl_Position=vec4(P.x/uRes.x*2.-1.,1.-P.y/uRes.y*2.,0.,1.);
  vec2 C=pos*uRes;vec2 o=max(max(uAvoid.xy-C,C-uAvoid.zw),0.);
  v=a;sd=s.w*7.+s.x*13.;al=clamp(.35+.5*z,0.,.85)*smoothstep(0.,uRes.y*.05,length(o));
}`
// a torn fleck of ink, not a diamond: the edge bites in by an uneven amount all round
const SFS = `precision mediump float;varying vec2 v;varying float al,sz,sd;
void main(){float a=atan(v.y,v.x);float e=abs(v.x)+abs(v.y)*1.15;
float r=1.-.28*(.5+.5*sin(a*3.+sd))-.16*(.5+.5*sin(a*7.+sd*2.3))-.08*(.5+.5*sin(a*13.+sd*4.1));
float soft=clamp(1.2/sz+.08,.08,.4);float k=al*(1.-smoothstep(r-soft,r,e));
gl_FragColor=vec4(vec3(.13,.14,.17)*k,k);}`

interface SkyState { t: number; s: number; ox: number; oy: number; gust: number; sway: number; pend: number; travel: number; burst: number; light: number; avoid?: { x: number; y: number; w: number; h: number } | null }
export interface Sky { draw(st: SkyState): void; resize(w: number, h: number, dpr: number): void; dispose(): void }

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const im = new Image()
  im.decoding = 'async'
  im.onload = () => ok(im)
  im.onerror = no
  im.src = BASE + src
})

/** null without WebGL or when the pictures do not load: the caller shows the still picture */
export async function createSky(canvas: HTMLCanvasElement): Promise<Sky | null> {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' })
  if (!gl) return null
  let imgs: HTMLImageElement[]
  try {
    imgs = await Promise.all([load('figure.webp'), load('plate.png'), load('mask.png')])
  } catch {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  if (gl.isContextLost()) return null
  const prog = (vs: string, fs: string) => {
    const p = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader')
      gl.attachShader(p, sh)
    }
    gl.linkProgram(p)
    return p
  }
  const main = prog(VS, FS)
  const specks = prog(SVS, SFS)
  const tex = imgs.map((im, i) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  })
  const tri = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, tri)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  // a few specks, placed by a fixed sequence so every play looks the same
  const N = 11
  const data: number[] = []
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
  for (let i = 0; i < N; i++) {
    const r = (k: number) => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
    for (const [cx, cy] of corners) data.push(cx, cy, r(1), 0.06 + r(2) * 0.8, r(3), r(4))
  }
  const sbuf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, sbuf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
  const U = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n)
  const um = Object.fromEntries(['uFig', 'uPlate', 'uMask', 'uRes', 'uO', 'uS', 'uT', 'uGust', 'uSway', 'uPend', 'uLight'].map((n) => [n, U(main, n)]))
  const us = Object.fromEntries(['uRes', 'uAvoid', 'uT', 'uTravel', 'uGust', 'uBurst'].map((n) => [n, U(specks, n)]))
  const aMain = gl.getAttribLocation(main, 'a')
  const aS = gl.getAttribLocation(specks, 'a')
  const sS = gl.getAttribLocation(specks, 's')
  let dpr = 1

  return {
    resize(w, h, d) {
      dpr = d
      canvas.width = Math.max(1, Math.round(w * d))
      canvas.height = Math.max(1, Math.round(h * d))
    },
    draw(st) {
      if (gl.isContextLost()) return
      const W = canvas.width
      const H = canvas.height
      gl.viewport(0, 0, W, H)
      gl.disable(gl.BLEND)
      gl.useProgram(main)
      gl.uniform1i(um.uFig, 0)
      gl.uniform1i(um.uPlate, 1)
      gl.uniform1i(um.uMask, 2)
      gl.uniform2f(um.uRes, W, H)
      gl.uniform2f(um.uO, st.ox * dpr, st.oy * dpr)
      gl.uniform1f(um.uS, st.s * dpr)
      gl.uniform1f(um.uT, st.t)
      gl.uniform1f(um.uGust, st.gust)
      gl.uniform1f(um.uSway, st.sway)
      gl.uniform1f(um.uPend, st.pend)
      gl.uniform1f(um.uLight, st.light)
      gl.bindBuffer(gl.ARRAY_BUFFER, tri)
      gl.enableVertexAttribArray(aMain)
      gl.vertexAttribPointer(aMain, 2, gl.FLOAT, false, 0, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disableVertexAttribArray(aMain)
      gl.useProgram(specks)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.uniform2f(us.uRes, W, H)
      gl.uniform1f(us.uT, st.t)
      gl.uniform1f(us.uTravel, st.travel)
      gl.uniform1f(us.uGust, st.gust)
      gl.uniform1f(us.uBurst, st.burst)
      const av = st.avoid
      // the line's box in the specks' own px, padded; far off screen when there is none
      if (av) gl.uniform4f(us.uAvoid, (av.x - 12) * dpr, (av.y - 12) * dpr, (av.x + av.w + 12) * dpr, (av.y + av.h + 12) * dpr)
      else gl.uniform4f(us.uAvoid, -1e5, -1e5, -1e5 + 1, -1e5 + 1)
      gl.bindBuffer(gl.ARRAY_BUFFER, sbuf)
      gl.enableVertexAttribArray(aS)
      gl.enableVertexAttribArray(sS)
      gl.vertexAttribPointer(aS, 2, gl.FLOAT, false, 24, 0)
      gl.vertexAttribPointer(sS, 4, gl.FLOAT, false, 24, 8)
      gl.drawArrays(gl.TRIANGLES, 0, N * 6)
      gl.disableVertexAttribArray(aS)
      gl.disableVertexAttribArray(sS)
    },
    dispose() {
      tex.forEach((t) => gl.deleteTexture(t))
      gl.deleteBuffer(tri)
      gl.deleteBuffer(sbuf)
      gl.deleteProgram(main)
      gl.deleteProgram(specks)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

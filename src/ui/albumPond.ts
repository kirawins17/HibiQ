import { WATER_HEAD, WATER_SURFACE } from '@/styles/koi/water'

/**
 * The Koi pond's surface over a cover instead of a night pond: the same waves, bending and caustic net, but lit
 * in the cover's colour. No trees or moon in it, and the net is wider and calmer, since a cover is brighter than mud.
 */
export const POND = WATER_HEAD + `uniform vec3 uLight;
// soft drifting patches, 0 to 1. Sines, because the pond's noise shows faint grid seams over a flat cover
float drift(vec2 p){
  p = mat2(.79, .61, -.61, .79) * p;
  float a = sin(p.x * 2.3 + 1.7 * sin(p.y * 1.6 + uTime * .06)), b = sin(p.y * 2.9 - uTime * .05 + 1.9 * sin(p.x * 1.3 + uTime * .04));
  return .5 + .27 * a + .16 * b + .07 * sin((p.x + p.y) * 7.1 + 2.2 * a);
}
// now and then a long low wave comes across, each from its own side: a soft front, broken where the water is deeper
vec2 swell(vec2 p, vec2 mid, float every, float seed){
  float T = uTime / every + seed, n = floor(T), f = fract(T);
  float strong = smoothstep(.2, .7, hash(vec2(n, seed * 17. + 3.)));
  float a = 6.2831 * hash(vec2(n + 9., seed * 31. + 1.));
  vec2 dir = vec2(cos(a), sin(a)), q = p - mid;
  float side = dot(q, vec2(-dir.y, dir.x));
  float x = dot(q, dir) + .1 * sin(side * 3.1 + n) + .04 * sin(side * 7.3 - uTime * .2) - mix(-1.7, 1.7, f);
  return dir * strong * exp(-x * x * 9.) * cos(x * 21.) * .05 * (.6 + .4 * drift(p * 1.5 + n));
}
` + WATER_SURFACE + `
  g += swell(p, vec2(asp * .5, .5), 13., 0.) + swell(p, vec2(asp * .5, .5), 19., .5);
  float sl = length(g);
  vec3 light = mix(uLight, vec3(1.), .42);

  // the cover on the bottom, bent by the surface, split a little on steep slopes
  vec2 tuv = vec2(uv.x, 1. - uv.y);
  vec2 off = vec2(g.x / asp, -g.y) * .085;
  vec3 col = vec3(texture2D(uTex, tuv + off * 1.16).r, texture2D(uTex, tuv + off).g, texture2D(uTex, tuv + off * .84).b);

  // depth: a slow roll of darker water, deepest at the edges
  float deep = drift(p * 1.3);
  float rim = smoothstep(.35, 1.05, length((uv - .5) * vec2(1.25, 1.1)) * 1.45);
  col *= mix(1.06, .62, smoothstep(.3, .72, deep)) * mix(1., .6, rim);
  float lum = dot(col, vec3(.3, .55, .15));

  // the net of light on the bottom, in drifting patches
  vec2 cp = p * 3.3 + g * .7 + .22 * vec2(sin(p.y * 5.1 + t * .32), cos(p.x * 4.7 - t * .27));
  float C = caus(cp, t * .42) * .75 + caus(mat2(.8, .6, -.6, .8) * cp * 1.63 + 3.1, t * .55 + 4.) * .4;
  col += light * C * smoothstep(.12, .6, drift(p * 1.7 + 7.3)) * (.03 + lum * .38);

  // each wave: a lit face and a shaded one
  float lit = dot(g, normalize(vec2(-.5, .85)));
  col += light * (max(lit, 0.) * .5 + smoothstep(.1, .42, lit) * .16);
  col *= 1. - clamp(-lit * 1.5, 0., .5);

  // the sky on the surface: broad soft sheets, broken up by the waves
  float sheet = smoothstep(.45, .95, drift(p * vec2(1.1, 2.1) + g * 1.2 + 3.7));
  col += light * sheet * (.05 + sl * .3);
  col += light * smoothstep(.78, .95, vnoise(p * 210. + t * .8) + sl * .25) * smoothstep(.1, .3, lit) * .5;

  // never a white flash: the words over it have to stay readable
  col *= .62 / max(.62, max(col.r, max(col.g, col.b)));
  col += (hash(gl_FragCoord.xy + t) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

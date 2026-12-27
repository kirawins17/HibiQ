import { WATER_HEAD } from './koi/water'

/**
 * Constellation's ground: the cover filling the window under clear water. Patches of deeper water melt it into a soft
 * blur; they roll across like a swell and come and go in places of their own, and where a patch begins its lip bends the
 * picture and catches a little light. Nothing is tinted: every colour is the cover's own. uA are the words being sung:
 * each keeps a clearing in the blur round its star, and those with a ring (uB.x, its strength) drop a ripple. The texture holds the sharp cover above and the soft one below.
 */
export const STAR_WATER = WATER_HEAD + `
// sines and not noise: the pond's noise shows its grid over a flat cover
float roll(vec2 p){
  p = mat2(.79, .61, -.61, .79) * p;
  float a = sin(p.x * 2.1 + 1.8 * sin(p.y * 1.5 + uTime * .11)), b = sin(p.y * 2.7 - uTime * .09 + 1.9 * sin(p.x * 1.4 + uTime * .07));
  return .5 + .25 * a + .17 * b + .08 * sin((p.x - p.y) * 5.7 + 2.1 * a - uTime * .13);
}
// uv.y runs down the picture; each half stays inside its own edge
vec3 sharp(vec2 q){ return texture2D(uTex, vec2(q.x, clamp(q.y, .003, .997) * .5)).rgb; }
vec3 soft(vec2 q){ return texture2D(uTex, vec2(q.x, .5 + clamp(q.y, .003, .997) * .5)).rgb; }

void main(){
  float asp = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes, p = vec2(uv.x * asp, uv.y);

  // the words: a ring running out from each star, and a clearing that stays while its line is sung
  vec2 g = vec2(0.);
  float clear = 0.;
  for (int i = 0; i < 16; i++){
    vec4 a = uA[i];
    if (a.w <= 0.) continue;
    vec2 dv = p - a.xy;
    float d = length(dv), r = .24 * a.z, w = .055 * (1. + a.z * .9), x = d - r;
    clear = max(clear, a.w * exp(-d * d / .029));
    g += dv / max(d, 1e-3) * cos(x * 6.2831 / w) * exp(-x * x / (w * w)) * exp(-a.z * 1.8) * min(1., a.z * 4.) * a.w * uB[i].x;
  }

  // where the deep water is, and which way its lip runs
  vec2 q = p * 2.3 + g * .12;
  // the swell: a long front crossing the window, bent by the same slow field, and places that fill and empty in their own time
  float bend0 = roll(p * .7 + 3.1);
  float swell = sin(dot(p, vec2(1.9, 1.1)) + 3.2 * bend0 - uTime * .42);
  float breath = sin(uTime * .36 + 18. * roll(p * 1.5 + 8.7));
  float n = roll(q) + .07 * swell + .12 * breath, e = .012;
  float n0 = roll(q);
  vec2 slope = vec2(roll(q + vec2(e, 0.)) - n0, roll(q + vec2(0., e)) - n0) / e;
  float edge = .52 + .2 * clear;
  float deep = smoothstep(edge - .09, edge + .09, n);
  float lip = 4. * deep * (1. - deep);

  // the picture bends most on the lip and sways a little everywhere
  vec2 bend = slope * lip * .036 + g * .02 + .0024 * vec2(sin(p.y * 13. + uTime * .5), cos(p.x * 11. - uTime * .43));
  vec2 t = vec2(uv.x - bend.x / asp, 1. - uv.y + bend.y);
  vec3 col = mix(sharp(t), soft(t + slope * .02 * vec2(-1., 1.)), deep);

  // light on the water: the cover's own colour, brighter along the lip on the side the light comes from
  float facing = dot(normalize(slope + 1e-4), normalize(vec2(-.5, .86)));
  float vein = exp(-pow((n - edge - .055) * 46., 2.)) * smoothstep(.12, .7, roll(p * .9 + 5.3));
  float ring = max(dot(g, normalize(vec2(-.5, .86))), 0.);
  float grey = dot(col, vec3(.3, .55, .15));
  col *= 1. + lip * facing * .3;
  col += (col * .8 + grey * .25 + .02) * (vein * .75 + ring * .55);

  // quieter towards the bars, and never a white flash: the words over it stay readable
  col *= 1. - .42 * smoothstep(.3, .52, abs(uv.y - .5));
  col *= .5 / max(.5, max(col.r, max(col.g, col.b)));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

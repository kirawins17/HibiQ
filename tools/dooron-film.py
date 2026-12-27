"""Bakes the pictures of the Dooron Dooron film from the raw Pexels clips: night blue, one person made of light, the other seen only by that light.
  python tools/dooron-film.py still NAME... [@0.5]   one frame of each, to look at (all: every shot)
  python tools/dooron-film.py bake NAME...           the finished clips into public/egg/film
  python tools/dooron-film.py list                   writes src/ui/egg/dooronClips.ts from the shot list
RAW and WORK say where the raw clips are and where stills go."""
import cv2, numba as nb, numpy as np, os, subprocess, sys
RAW = os.environ.get('RAW', 'reference/film-clips/raw'); WORK = os.environ.get('WORK', 'reference/film-clips/dooron')
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); W, H, FPS = 1600, 900, 25
QW, QH = W // 4, H // 4; F = np.float32
cv2.setNumThreads(3); nb.set_num_threads(3); fast = nb.njit(parallel=True, fastmath=True, cache=False)
Y, X = np.mgrid[0:H, 0:W].astype(F); QY, QX = np.mgrid[0:QH, 0:QW].astype(F); Y1, X1 = np.mgrid[0:1080, 0:1920].astype(F)
clip01 = lambda a: np.clip(a, 0, 1)
@fast
def smooth_(x):
    o = np.empty_like(x)
    for i in nb.prange(x.shape[0]):
        for j in range(x.shape[1]): q = min(1., max(0., x[i, j])); o[i, j] = q * q * (3 - 2 * q)
    return o
def smooth(x):
    if isinstance(x, np.ndarray) and x.ndim == 2 and x.size > 1e5: return smooth_(np.ascontiguousarray(x, F))
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def lerp(a, b, k): return a + (b - a) * k
def key(track, u):
    """value at u from [(u, value...)], eased between"""
    if not isinstance(track, list): return track
    us = [p[0] for p in track]; i = max(0, min(len(us) - 2, int(np.searchsorted(us, u) - 1)))
    k = smooth((u - us[i]) / (us[i + 1] - us[i])); return tuple(lerp(np.array(track[i][1:], float), np.array(track[i + 1][1:], float), k))
def blur(a, s):
    if s < 3: return cv2.GaussianBlur(a, (0, 0), s)
    k = max(1, min(16, int(s // 3))); h, w = a.shape[:2]
    q = cv2.resize(a, (max(8, w // k), max(8, h // k)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(q, (0, 0), s / k, borderType=cv2.BORDER_REPLICATE), (w, h), interpolation=cv2.INTER_CUBIC)
small = lambda a: cv2.resize(a, (QW, QH), interpolation=cv2.INTER_AREA)
big = lambda a: cv2.resize(a, (W, H), interpolation=cv2.INTER_CUBIC)

# ---------- footage ----------
class Take:
    """some seconds of a raw clip, slowed: at(u) gives the frame at 0..1 with the movement between two frames filled in"""
    def __init__(s, id, a, b, back=False):
        cap = cv2.VideoCapture(f'{RAW}/{id}.mp4'); fps = cap.get(cv2.CAP_PROP_FPS); cap.set(cv2.CAP_PROP_POS_MSEC, a * 1000); s.f = []
        for _ in range(int(round((b - a) * fps)) + 1):
            ok, f = cap.read()
            if not ok: break
            s.f.append(f if f.shape[1] == 1920 else cv2.resize(f, (1920, int(round(f.shape[0] * 1920 / f.shape[1])))))
        s.f = [cv2.copyMakeBorder(f, 0, max(0, 1080 - f.shape[0]), 0, 0, cv2.BORDER_REPLICATE)[:1080] for f in s.f]
        if back: s.f.reverse()
        if id == '37554586': # wet glass full of sparkle: calmed over three frames, or it pulses between a real frame and a made one
            g = [cv2.GaussianBlur(f, (0, 0), 1.3).astype(F) for f in s.f]; s.f = [((g[max(i - 1, 0)] + g[i] + g[min(i + 1, len(g) - 1)]) / 3).astype(np.uint8) for i in range(len(g))]
        s.flow = {}; s.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    def pair(s, i):
        if i not in s.flow:
            if len(s.flow) > 2: s.flow.clear()
            g = [cv2.resize(cv2.cvtColor(s.f[j], cv2.COLOR_BGR2GRAY), (960, 540), interpolation=cv2.INTER_AREA) for j in (i, i + 1)]
            g = [np.clip(255 * (x / 255.) ** .5, 0, 255).astype(np.uint8) for x in g]
            up = lambda v: cv2.resize(cv2.GaussianBlur(v, (0, 0), 1.5), (1920, 1080)) * 2
            s.flow[i] = (up(s.dis.calc(g[0], g[1], None)), up(s.dis.calc(g[1], g[0], None)))
        return s.flow[i]
    def at(s, u, of=None):
        g = s.f if of is None else of; p = clip01(u) * (len(s.f) - 1); i = min(int(p), len(s.f) - 2); k = float(p - i)
        a, b = g[i], g[i + 1]
        if k < .02: return a.astype(F)
        fa, fb = s.pair(i); y, x = Y1, X1
        wa = cv2.remap(a, x - fa[..., 0] * k, y - fa[..., 1] * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(F)
        wb = cv2.remap(b, x - fb[..., 0] * (1 - k), y - fb[..., 1] * (1 - k), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(F)
        return wa * (1 - k) + wb * k
def view(a, cx, cy, z, flip=False, fill=None):
    """the camera: z times closer, the point (cx, cy) of the footage in the middle"""
    s = W * z / 1920; M = np.array([[s, 0, W / 2 - cx * 1920 * s], [0, s, H / 2 - cy * 1080 * s]], F)
    if s < .8: a = cv2.GaussianBlur(a, (0, 0), .45 / s)
    o = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR if s < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE if fill is None else cv2.BORDER_CONSTANT, borderValue=fill or 0)
    return o[:, ::-1].copy() if flip else o
def inside(cx, cy, z): m = max(.5 / z, 0); return min(max(cx, m), 1 - m), min(max(cy, m), 1 - m), z

def sky_of(frames):
    """the sky behind the people as one smooth surface for the whole clip, so the edge of a person never breathes"""
    m = np.median(np.array([cv2.resize(f, (192, 108), interpolation=cv2.INTER_AREA).max(2) for f in frames]), 0).astype(F)
    y, x = np.mgrid[0:108, 0:192].astype(F); x = x / 96 - 1; y = y / 54 - 1
    B = np.stack([x ** i * y ** j for i in range(5) for j in range(5 - i)], -1).reshape(-1, 15); v = m.ravel(); ok = v > np.percentile(v, 55) * .8
    for _ in range(6): c = np.linalg.lstsq(B[ok], v[ok], rcond=None)[0]; e = v - B @ c; ok = e > -6
    return cv2.resize((B @ c).reshape(108, 192).astype(F), (1920, 1080), interpolation=cv2.INTER_CUBIC)
def dark(f, sky, lo=.42, hi=.72):
    g = cv2.GaussianBlur(f, (0, 0), 1.3).max(2); return clip01((hi - g / np.maximum(sky, 12)) / (hi - lo))
def folds(f):
    """what little the camera still saw in the dark cloth: -1..1"""
    g = np.sqrt(cv2.GaussianBlur(f, (0, 0), 1.6).max(2)); return np.clip((g - blur(g, 26)) / 1.6, -1, 1)
def lump(m, near=None, least=2500, reach=33):
    """the one body in a mask (the largest, or the one closest to x = near), without twigs"""
    q = cv2.resize(m, (960, 540)); o = cv2.morphologyEx((q > .5).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n, lab, st, ce = cv2.connectedComponentsWithStats(o, 8); ids = [i for i in range(1, n) if st[i, 4] > least / 4]
    if not ids: return np.zeros_like(m)
    i = max(ids, key=lambda i: st[i, 4]) if near is None else max(ids, key=lambda i: st[i, 4] / (1 + ((ce[i][0] * 2 - near) / 160) ** 2)) # large and close: never a twig
    k = cv2.dilate((lab == i).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach)))
    return m * cv2.resize(cv2.GaussianBlur(k.astype(F), (0, 0), 3), (1920, 1080))

# ---------- light ----------
def cloudy(seed, n=512):
    r = np.random.default_rng(seed); a = np.zeros((n, n), F)
    for o in range(5): # wraps round at its edges
        k = 2 ** (o + 2); q = r.random((k, k)).astype(F); q = np.pad(q, 2, mode='wrap'); s = n // k
        a += cv2.resize(q, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)[2 * s:2 * s + n, 2 * s:2 * s + n] * .55 ** o
    return (a - a.min()) / (a.max() - a.min())
FOG = [cloudy(3), cloudy(8)]
def fog(t, scale=1.0, seed=0):
    """slow haze, 0..1"""
    o = 0
    for i, (vx, vy, s) in enumerate(((5.0, -1.2, 1.0), (-3.2, -2.4, 1.9))):
        mx = ((QX * s * scale + t * vx + seed * 91) % 512).astype(F); my = ((QY * s * scale * 1.5 + t * vy + seed * 37) % 512).astype(F)
        o = o + cv2.remap(FOG[i], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) * (.62, .38)[i]
    return smooth((o - .25) * 1.9)
def shafts(q, cx, cy, reach=.55, steps=5):
    """light spreading from a point through the haze; what stands in it throws a long soft shadow"""
    a = q.astype(F)
    for i in range(steps):
        s = 1 - reach / 2 ** (steps - i); M = np.array([[s, 0, cx * (1 - s)], [0, s, cy * (1 - s)]], F)
        a = (a + cv2.warpAffine(a, M, (QW, QH), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)) / 2
    return a
C = lambda r, g, b: np.array([b, g, r], F)
WHITE, PALE, SKY, BLUE, DEEP = C(1, 1, 1), C(.52, .76, 1), C(.075, .34, 1), C(.012, .105, .98), C(.004, .030, .60)
def night(t, top=.030, low=.075, haze=.10, seed=0, at=None):
    """the empty blue: darker above, haze that moves, a wide soft light at `at` (x, y, size, power)"""
    k = np.interp(QY / QH, [0, .55, 1], [top, low, low * .55]).astype(F) + haze * fog(t, .8, seed) * low * 6
    q = k[..., None] * DEEP * 1.7 + (k ** 2)[..., None] * BLUE * 3
    if at is not None:
        x, y, s, p = at; d = np.sqrt((QX / QW - x) ** 2 + ((QY / QH - y) * .5625) ** 2) / s
        g = p * np.exp(-d * 2.2) * (.55 + .7 * fog(t, 1.1, seed + 3)); q = q + g[..., None] * BLUE * .9 + (g ** 2)[..., None] * SKY * .9 + (np.clip(g, 0, 4) ** 4)[..., None] * PALE * .5
    return q
@fast
def blue_(v, gain, white, out):
    for y in nb.prange(v.shape[0]):
        for x in range(v.shape[1]):
            q = max(v[y, x] * gain, 0.0); m = q ** 1.7 * 1.5; w = q ** 4.5 * 3.2 * white
            out[y, x, 0] = q * .98 + m + w; out[y, x, 1] = q * .105 + m * .34 + w; out[y, x, 2] = q * .012 + m * .075 + w
def blue(v, gain=1.0, white=1.0):
    """footage light (0..1, linear) as night blue: dim is deep, bright is white"""
    v = v.astype(F); o = np.empty(v.shape + (3,), F); blue_(v, gain, white, o); return o
@fast
def dress(back, h, lit, r1, r2, soft, full, inn, d, mist, body, rim_k, haze):
    """him over the scene: dark cloth that turns to her light, a bright edge, a little haze before him"""
    for y in nb.prange(h.shape[0]):
        for x in range(h.shape[1]):
            k = h[y, x]
            if k < .002: continue
            i = inn[y, x]; l = min(lit[y, x], 2.2); rim = min(1.0, r1[y, x] * .8 + r2[y, x] * .9) * i; so = soft[y, x] * i; fu = full[y, x] * i
            a = (.010 + l * .035 + fu * l * .45 + so * l * .8) * (1 + .6 * d[y, x]) * body; b = min((rim * 4.2 * rim_k + so * .6) * (l + .05) * body, 1.6)
            ma = max(a, 0.) ** 1.7 * 1.5; mb = max(b, 0.) ** 1.7 * 1.5; w = max(b, 0.) ** 4.5 * 2.56
            for c, (q, sk, de) in enumerate(((.98, 1., .60), (.105, .34, .030), (.012, .075, .004))):
                back[y, x, c] = back[y, x, c] * (1 - k) + k * ((a + b) * q + (ma + mb) * sk + w + mist[y, x, c] * .10 * haze + de * .012)
@fast
def shine(back, core, form, silk, inside_, power, lens, keep):
    """her: a round body of light, not a white cut-out. White where it turns up and to him, blue where it turns away, fine silk running down it"""
    for y in nb.prange(core.shape[0]):
        for x in range(core.shape[1]):
            k = core[y, x] * keep[y, x]; e = inside_[y, x]; f = form[y, x] + (silk[y, x] - .56) * .80 * e
            f = min(1.15, max(.04, f)) + .16 * (1 - e) ** 2; q = 1 - .97 * k; l = 1 - (.52 + .30 * e) * k; p = power * .3 + .7
            back[y, x, 0] = back[y, x, 0] * q + k * p * (.62 + f * 1.5 + f ** 3 * 2.2) + lens[y, x, 0] * l
            back[y, x, 1] = back[y, x, 1] * q + k * p * (.13 + f * .55 + f ** 3 * 2.3) + lens[y, x, 1] * l
            back[y, x, 2] = back[y, x, 2] * q + k * p * (.02 + f * .16 + f ** 3 * 2.1) + lens[y, x, 2] * l
HELD = dict(t=-9., v=None, side=0)
def rounded(core, side, t):
    """the outline blown up to a round form and lit from above and from his side; silk: soft streaks that hang on her and drift slowly down. Half size"""
    h, w = H // 2, W // 2; q = cv2.resize(core, (w, h), interpolation=cv2.INTER_AREA); r = cv2.distanceTransform((q > .5).astype(np.uint8), cv2.DIST_L2, 5); m = float(r.max())
    if m < 2.5: return core * .9, NONE, NONE
    m = min(m, 80.); f = np.zeros_like(q); lx, ly = .62 * side, -.78
    for s, k in ((m * .10 + .8, .16), (m * .26 + 1, .30), (m * .60 + 1.5, .48)):
        b = cv2.GaussianBlur(q, (0, 0), s); f -= (cv2.Sobel(b, cv2.CV_32F, 1, 0, ksize=3) * lx + cv2.Sobel(b, cv2.CV_32F, 0, 1, ksize=3) * ly) * s * k * .62
    far = float(clip01((m - 5) / 14)); f = 1 + (.43 + .62 * np.tanh(f * 1.35) - 1) * far; # a small one far away is only light
    e = smooth(np.minimum(r / (m * .55), 1).astype(F)); e = cv2.GaussianBlur(e, (0, 0), max(1., m * .06))
    o = cv2.moments(q); v = np.array([m, o['m10'] / o['m00'], o['m01'] / o['m00']]); old = HELD['v'] if 0 <= NOW[0] - HELD['t'] < .3 else v
    v = old + (v - old) * np.array([.06, .4, .4]); HELD.update(t=NOW[0], v=v); m, cx, cy = v # the silk hangs on her: its size may not breathe with the outline
    y, x = np.mgrid[0:h, 0:w].astype(F); z = 80 / m; bend = 26 * np.sin((y - cy) * z / 90 + 1.2)
    n = 0
    for i, (sx, sy, v, a) in enumerate(((2.6, .16, -9, .6), (5.2, .30, -15, .4))): n = n + a * cv2.remap(FOG[i], (((x - cx) * z * sx + bend * sx * .5 + 70 * i) % 512).astype(F), (((y - cy) * z * sy + t * v * .4 + 33 * i) % 512).astype(F), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    n = .56 + (smooth(((n - .5) * 2.1 + .5).astype(F)) - .56) * far; up = lambda a: cv2.resize(a.astype(F), (W, H), interpolation=cv2.INTER_LINEAR); return up(f), up(n), up(e)
NONE = np.zeros((H, W), F)
@fast
def facing(a, b, gx, gy, k):
    o = np.empty_like(a)
    for y in nb.prange(a.shape[0]):
        for x in range(a.shape[1]): o[y, x] = min(1., max(0., -(a[y, x] * gx[y, x] + b[y, x] * gy[y, x]) * k))
    return o
def light(place, her, him=None, det=None, t=0, power=1.0, lens=1.0, air=1.0, rays=1.0, src=None, him_haze=1.0, front=False, seed=0, body=1.0, trail=None, feet=None, extra=None, rim_k=1.0, grass=None):
    """place: quarter-size light of the empty scene. her, him: masks, full size. gives a linear picture"""
    place, her = place.astype(F), her.astype(F); him = him if him is None else him.astype(F)
    core = blur(her, 3.0); all_ = core.astype(F); sm = small(core); th = np.zeros_like(sm) if trail is None else trail
    if feet is not None: fade = ((1 - smooth((Y - feet[0]) / feet[1])) ** (feet[2] if len(feet) > 2 else 1)).astype(F); core = core * fade; sm = small(core); th = th * small(fade) # she never quite touches the ground
    glowq = (sm + th * .30 * (1 - sm)) * power
    s1, s2, s3, s4, s5 = (cv2.GaussianBlur(glowq, (0, 0), s, borderType=cv2.BORDER_CONSTANT) for s in (2.2, 6, 17, 42, 95))
    tall = cv2.GaussianBlur(glowq, (0, 0), sigmaX=3.5, sigmaY=30, borderType=cv2.BORDER_CONSTANT)
    wide = cv2.GaussianBlur(glowq, (0, 0), sigmaX=60, sigmaY=16, borderType=cv2.BORDER_CONSTANT)
    hq = np.zeros_like(sm) if him is None else small(him)
    if src is not None: # light with no person in the picture: (x, y, size, power)
        d = np.sqrt((QX / QW - src[0]) ** 2 + ((QY / QH - src[1]) * .5625) ** 2) / src[2]; g = src[3] * np.exp(-(d ** 1.3) * 1.6)
        s3, s4, s5 = (s3 + g * .5).astype(F), (s4 + g * .5).astype(F), (s5 + g * .3).astype(F); lx, ly = src[0] * QW, src[1] * QH
    if sm.sum() > 8: m = cv2.moments(sm); lx, ly = m['m10'] / m['m00'], m['m01'] / m['m00'] - 6
    elif src is None: lx, ly = QW / 2, QH / 2
    haze = ((s3 * .55 + s4 * .95 + s5 * 1.6) * (.45 + .95 * fog(t, 1.25, seed + 5)) * air).astype(F)
    if rays and him is not None:
        r = shafts(haze * (1 - .92 * hq), lx, ly); haze = haze * (1 - .55 * rays) + r * (.75 * rays)
    elif rays: haze = haze * .6 + shafts(haze * (.35 + 1.3 * fog(t, 2.2, seed + 9)), lx, ly) * .55
    haze = haze.astype(F); air_c = haze[..., None] * BLUE * 1.15 + (haze ** 1.8)[..., None] * SKY * 1.5
    back = big(place + air_c)
    if extra is not None: back += extra.astype(F)
    if him is not None:
        h = clip01(blur(him, 1.1)); lit = big(s3 * .8 + s4 * 1.1 + s5 * 1.2)
        tx, ty = lx - QX, (ly - QY) * .7; n = np.sqrt(tx * tx + ty * ty) + 6; gx, gy = big((tx / n).astype(F)), big((ty / n).astype(F))
        def turn(s): # how far the body turns to the light, from soft slopes of its shape
            q = blur(h, s).astype(F); return facing(cv2.Sobel(q, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(q, cv2.CV_32F, 0, 1, ksize=3), gx, gy, s * .33)
        inn = np.minimum(np.maximum((blur(h, 2.2) - .35) * 1.6, 0), 1); mist = big(cv2.GaussianBlur((place + air_c).astype(F), (0, 0), 12))
        dress(back, h, lit.astype(F), turn(2.4), turn(5), turn(9), turn(34), inn.astype(F), (NONE if det is None else cv2.GaussianBlur(det, (0, 0), 5) * .9).astype(F), mist, float(body), float(rim_k), float(him_haze))
    if grass is not None: g = clip01(grass)[..., None] * .92; back = back * (1 - g) + (big(cv2.GaussianBlur((place + air_c).astype(F), (0, 0), 16)) * .14 + DEEP * .015) * g
    lq = (s1 * .60)[..., None] * C(.55, .78, 1) + (s2 * .55)[..., None] * C(.26, .58, 1) + (s3 * .42)[..., None] * SKY * .75 + (tall * .30)[..., None] * C(.10, .34, 1) + (wide * .35)[..., None] * C(.05, .30, 1) + (s4 * .28)[..., None] * BLUE
    keep = 1 - .97 * clip01(blur(him, 1.6)) if front and him is not None else NONE + 1
    if not 0 <= NOW[0] - HELD['t'] < .3: HELD['side'] = 0 # one side for the whole shot, or the light would flip when he leaves the frame
    if not HELD['side'] and him is not None and hq.sum() > 8: HELD['side'] = np.sign((hq * QX).sum() / hq.sum() - lx)
    side = HELD['side'] or 1; form, silk, deep = rounded(all_, float(side), t)
    shine(back, core.astype(F), form.astype(F), silk, deep, float(power), big((lq * lens).astype(F)), keep.astype(F)); return back
def bloom(lin, k=1.0, over=.8):
    """bright footage light spills over too"""
    q = np.clip(small(lin) - over, 0, 6); lin += big((cv2.GaussianBlur(q, (0, 0), 2.5) * .5 * k + cv2.GaussianBlur(q, (0, 0), 9) * .5 * k * C(.5, .75, 1) + cv2.GaussianBlur(q, (0, 0), 34) * .9 * k * C(.15, .4, 1)).astype(F)); return lin
DITHER = np.random.default_rng(5).standard_normal((H + 256, W + 256)).astype(F) * .8
@fast
def film_(lin, n, vig, expo, out):
    for y in nb.prange(lin.shape[0]):
        for x in range(lin.shape[1]):
            e = min(1., max(0., ((x / 1600. - .5) / .62) ** 2 + ((y / 900. - .5) / .66) ** 2 - .25)); v = 1 - vig * e * e * (3 - 2 * e)
            v += (1 - v) * min(1., max(0., min(lin[y, x, 0], lin[y, x, 1], lin[y, x, 2]) * .9)) # light is not dimmed by the corners
            for c in range(3):
                o = 1 - np.exp(-max(lin[y, x, c], 0.) * expo * v); o = o * 12.92 if o < .0031308 else 1.055 * o ** (1 / 2.4) - .055
                out[y, x, c] = int(min(255., max(0., o * 255 + n[y, x] + .5)))
def film(lin, t, seed=1, vig=.5, expo=1.0):
    """a lens and a film: highlights roll off to white, corners fall off, a little dither so the dark blue never bands"""
    i = int(round(t * 1000)); a, b = i * 37 % 256, i * 91 % 256; out = np.empty((H, W, 3), np.uint8); film_(lin.astype(F), DITHER[a:a + H, b:b + W], float(vig), float(expo), out); return out
NOW = [0.0]
class Trail:
    """a long exposure: where the light was a moment ago it is still a little, as one soft smear"""
    def __init__(s, keep=.93): s.a = None; s.k = keep; s.t = 0
    def __call__(s, m): s.a = m if s.a is None or NOW[0] - s.t > .3 else s.a * s.k + m * (1 - s.k); s.t = NOW[0]; return cv2.GaussianBlur(s.a, (0, 0), sigmaX=7, sigmaY=2.5)

# ---------- the shots ----------
SHOTS = {}
def shot(name, secs, raw, free):
    """raw: the seconds of footage it uses, [(clip, from, to)]; free: where words have room"""
    def add(f): SHOTS[name] = dict(make=f, secs=secs, raw=raw, free=free); return f
    return add
def whole(m, least=900):
    """without specks beside her"""
    n, lab, st, _ = cv2.connectedComponentsWithStats((m > .12).astype(np.uint8), 8); bad = [i for i in range(1, n) if st[i, 4] < least]; return m * ~np.isin(lab, bad) if bad else m
def split_at(m, x, w=16): r = smooth((X1 - x) / w + .5); return m * (1 - r), m * r
def curve(pts): """x for every height, from [(y, x)]"""; ys, xs = zip(*pts); return np.interp(Y1[:, 0], ys, xs).astype(F)[:, None]

@shot('near', 7, [('4297698', 11.4, 12.95)], 'right')
def near(): # she comes up behind him, all light; he does not know yet
    T = Take('4297698', 11.4, 12.95); sky = sky_of(T.f[::10]); tr = Trail(.93)
    def go(u, t):
        f = T.at(u); m = dark(f, sky); x = curve([(0, 560), (560, 545), (760, lerp(530, 500, u)), (1080, lerp(500, 405, u))])
        him, her = split_at(m, x); her = her * (X1 < 1500); cam = inside(*key([(0, .30, .56, 1.55), (1, .275, .50, 1.8)], u)); d = view(folds(f), *cam)
        h = view(her, *cam); return film(light(night(t, at=(.8, .3, .5, .25)), h, view(him, *cam), d, t, trail=tr(small(h))), t)
    return go
def rock(id, a, b, c0, c1, cam, left, at=None, power=1.0, only=False, edge=1500, wide=9, **kw):
    """the clips by the rock. c0, c1: the line between the two at the start and the end; left: she is on the left; only: just her"""
    T = Take(id, a, b); sky = sky_of(T.f[::10]); tr = Trail(.93)
    def go(u, t):
        f = T.at(u); m = dark(f, sky); him, her = split_at(m, lerp(curve(c0), curve(c1), smooth(u)), wide); k = inside(*key(cam, u))
        if left: him, her = her, him; her = her * (X1 > 1920 - edge); him = lump(him, 1520)
        else: her = her * (X1 < edge); him = lump(him, 390)
        her = whole(lump(her, reach=29)) if her.any() else her; h = view(her, *k); return film(light(night(t, at=at), h, None if only else view(him, *k), view(folds(f), *k), t, trail=tr(small(h)), power=power, **kw), t)
    return go
L698 = [(0, 478), (420, 475), (520, 472), (640, 476), (700, 440), (760, 412), (860, 380), (1000, 322), (1080, 255)]; L698b = [(0, 462), (450, 460), (500, 474), (580, 470), (640, 464), (700, 440), (780, 420), (880, 380), (1000, 336), (1080, 310)]
L705 = [(0, 1485), (440, 1480), (500, 1442), (600, 1436), (700, 1444), (760, 1466), (900, 1480), (1000, 1500), (1080, 1570)]; L705b = [(0, 1470), (440, 1468), (520, 1450), (600, 1450), (700, 1456), (860, 1476), (960, 1486), (1080, 1502)]; L705c = [(0, 1480), (440, 1480), (500, 1464), (680, 1470), (820, 1480), (960, 1500), (1080, 1530)]
@shot('notice', 8, [('4297698', 5.9, 8.9)], 'low')
def notice(): # will her eyes ever fall on him: her light comes in from the edge of the world
    return rock('4297698', 5.9, 8.9, [(0, 700), (1080, 700)], [(0, 700), (1080, 700)], [(0, .47, .52, 1.06), (1, .5, .5, 1.0)], False, edge=1920, src=(1.03, .45, .18, .8), feet=(500, 400, 4))
@shot('light', 8, [('4297698', 9.75, 11.3)], 'left')
def her_alone(): # she alone, and she is only light
    return rock('4297698', 9.75, 11.3, [(0, 760), (1080, 700)], [(0, 760), (1080, 560)], [(0, .56, .48, 1.9), (1, .52, .47, 1.7)], False, only=True, power=.8)
@shot('hold', 8, [('4297698', 14.6, 18.4)], 'right')
def hold(): # as he imagines it: she leans on him, and he is half light himself
    return rock('4297698', 14.6, 18.4, L698, L698b, [(0, .25, .46, 2.0), (1, .25, .42, 2.5)], False, power=.8, wide=26, rim_k=.6)
@shot('lean', 9, [('4297698', 20, 25.5)], 'right')
def lean(): # close: her face against his back
    return rock('4297698', 20, 25.5, L698b, L698b, [(0, .27, .42, 3.0), (1, .265, .40, 3.4)], False, power=.65, wide=34, rim_k=.45)
@shot('sees', 7.5, [('4297705', 7.35, 10.0)], 'top')
def sees(): # what will she think when she sees him
    return rock('4297705', 7.35, 10.0, [(0, 1200), (1080, 1200)], [(0, 1200), (1080, 1200)], [(0, .46, .56, 1.12), (1, .48, .54, 1.18)], True, edge=1920, feet=(500, 400, 4))
@shot('hair', 8, [('4297705', 10.3, 13.2)], 'right')
def hair(): # her hair and her skirt in the wind, close, all light
    return rock('4297705', 10.3, 13.2, [(0, 1300), (1080, 1300)], [(0, 1340), (1080, 1340)], [(0, .37, .43, 2.4), (1, .60, .45, 2.5)], True, only=True, power=.7, edge=1920)
@shot('heart', 8, [('4297705', 14.9, 17.6)], 'left')
def heart(): # a hand laid on his back: a heart held out for a heart
    return rock('4297705', 14.9, 17.6, [(y, x - 26) for y, x in L705], [(y, x - 6) for y, x in L705b], [(0, .745, .52, 2.0), (1, .745, .48, 2.5)], True, power=.7, wide=20, rim_k=.6)
@shot('dream', 9, [('4297705', 19, 24)], 'left')
def dream(): # the meeting, as it only happens in his head
    return rock('4297705', 19, 24, [(y, x - 8) for y, x in L705c], [(y, x - 8) for y, x in L705c], [(0, .70, .54, 1.5), (1, .71, .50, 1.75)], True, power=.9, wide=26, rim_k=.6)

def put(px, py, sx, sy, z): """the point (px, py) of the footage at (sx, sy) of the picture, z times as large"""; return px - (sx - .5) / z, py - (sy - .5) / z, z
def pair(T, xs, xm, cut, floor, cam, lo=.3, hi=.62, wide=95, hw=150, line=None, rise=10, **kw):
    """two people in the grass at dusk; she is on the left. xs, xm: where they stand, cut: the line between them, by u"""
    sky = sky_of(T.f[::8]); tr = Trail(.93)
    def go(u, t):
        f = T.at(u); m = dark(f, sky, lo, hi); a, b, c = key(xs, u)[0], key(xm, u)[0], key(cut, u)[0] if line is None else line; k = inside(*key(cam, u)); see = lambda q: view(q, *k)
        band = lambda e: smooth(e.astype(F)[None] if e.ndim == 1 else e); xs_ = X1[:1]; low_ = (Y1[:, :1] < floor + 6); left = band((c - (xs_ if line is None else X1)) / 14 + .5); top = int(floor - 170)
        her = lump(m * (band((wide + 45 - np.abs(xs_ - a)) / 40) * low_) * left, a, reach=15); her = whole(her); r_ = m * (1 - left)
        him = lump(r_ * low_ * np.maximum(band((hw + 45 - np.abs(xs_ - b)) / 40), Y1[:, :1] < floor - 120), b, reach=15) * (1 - band((Y1[:, :1] - floor + 95) / 70)); him[:top] = (r_ * band((260 - np.abs(xs_ - b)) / 30))[:top]
        rest = m * (1 - clip01(blur(him, 6) * 2.5)) * (1 - smooth(blur(her, 16) * 3.2)); h = see(her); fl = H / 2 + (floor - k[1] * 1080) * W * k[2] / 1920; z = k[2]
        g = blur(see(rest), 7 * z); g = np.maximum(g, smooth((Y - fl + rise * z) / (70 * z))) # the grass falls into soft dark
        return film(light(night(t, at=(.3, .8, .5, .15)), h, see(him) * (1 - g * smooth((Y - fl + (100 + rise) * z) / (90 * z))), see(folds(f)), t, trail=tr(small(h)), feet=(fl - (120 + rise) * z, 110 * z), grass=g, **{"rim_k": 1.2, **kw}), t)
    return go
@shot('tries', 7, [('4298597', 0, 1.95)], 'top')
def tries(): # he puts out his hand; she turns away from it
    return pair(Take('4298597', 0, 1.95), [(0, 838), (1, 600)], [(0, 1150), (1, 1010)], [(0, 1000), (.35, 890), (.6, 860), (1, 790)], 835, [(0, .52, .50, 2.35), (1, .425, .485, 2.5)])
@shot('gone', 8.5, [('4298602', 0, 3.3)], 'top')
def gone(): # she walks away, he reaches after her: far, and look
    return pair(Take('4298602', 0, 3.3), [(0, 885), (1, 470)], [(0, 1190), (1, 1010)], [(0, 1040), (.2, 900), (.5, 800), (1, 700)], 712, [(0, .53, .40, 2.1), (1, .39, .40, 1.9)], rise=40)
@shot('meet', 6, [('4298600', 0, 1.35)], 'top')
def meet(): # from both ends of the night toward each other
    return pair(Take('4298600', 0, 1.35), [(0, 420), (1, 690)], [(0, 1500), (1, 1130)], [(0, 960), (1, 900)], 805, [(0, .50, .5, 1.45), (1, .475, .47, 2.2)], rise=60)
@shot('hands', 6.5, [('4298600', 1.4, 2.42)], 'top')
def hands(): # two hands, almost
    return pair(Take('4298600', 1.4, 2.42), [(0, 710), (1, 800)], [(0, 1115), (1, 960)], [(0, 900), (.6, 880), (1, 872)], 805, [(0, .475, .48, 3.0), (1, .455, .475, 3.9)])
@shot('brow', 7.5, [('4298598', 0, 2.55)], 'top')
def brow(): # forehead to forehead, light between them
    line = curve([(400, 868), (430, 875), (446, 884), (470, 889), (520, 882), (560, 872), (600, 882), (800, 885)])
    return pair(Take('4298598', 0, 2.55), [(0, 845), (1, 848)], [(0, 925), (1, 940)], None, 800, [(0, .46, .42, 3.9), (1, .46, .415, 4.7)], lens=.7, line=line, rim_k=.35)

def stand(T, k0, k1, floor=1080, her=None, near=None, src=None, lo=.42, hi=.72, green=False, haze=1.0, soft=0, flip=False, nite={}, right=1920, bare=0, loose=False, ground=None, **kw):
    """him alone; the light stands somewhere else. her: a function (u) -> mask of her, small and far"""
    sky = sky_of([f[..., 1:2].repeat(3, 2) if green else f for f in T.f[::10]]); tr = Trail(.95)
    def go(u, t):
        f = T.at(u); f = f[..., 1:2].repeat(3, 2) if green else f; m = dark(f, sky, lo, hi) * (Y1 < floor) * (X1 < right); m = m * smooth((X1 - bare) / 70) if bare else m; m = blur(m, 2.5) if loose else lump(m, near); k = tuple(lerp(np.array(k0), np.array(k1), smooth(u) * .5 + u * .5))
        h = view(m, *k, flip=flip, fill=0); h = blur(h, soft) if soft else h; g = np.zeros((H, W), F) if her is None else her(u, t); kw['grass'] = None if ground is None else smooth((Y / H - ground) / .12)
        return film(light(night(t, **nite), g, h, view(folds(f), *k, flip=flip, fill=0), t, src=key(src, u) if src else None, trail=tr(small(g)) if her else None, him_haze=haze, **kw), t)
    return go
def far_her(id, a, b, x, cut, floor, put_at, flip=False):
    """she, very small and very bright, a world away"""
    T = Take(id, a, b); sky = sky_of(T.f[::6])
    def go(u, t):
        m = dark(T.at(u), sky, .3, .62) * smooth((cut - X1) / 14 + .5) * (np.abs(X1 - x) < 110) * (Y1 < floor); m = m * (1 - smooth((Y1 - floor + 60) / 60))
        return view(lump(m, x), *put_at, flip=flip, fill=0)
    return go
@shot('worlds', 11, [('4297706', 0, 4.4), ('4298597', 2.0, 3.04)], 'top')
def worlds(): # he stands large and dark; she is a point of light at the other end of the world
    return stand(Take('4297706', 0, 4.4), put(.20, .5, .80, .56, 1.12), put(.20, .5, .82, .58, 1.2), near=390, bare=170, # the rock beside him is cut off by the edge of the footage
                  her=far_her('4298597', 2.0, 3.04, 560, 700, 850, put(.29, .77, .22, .80, .55)), src=[(0, .22, .72, .16, .55), (1, .22, .72, .16, .55)], power=1.5)
@shot('alone', 9, [('4297706', 4.5, 8.0)], 'right')
def alone(): # where am I: only his shoulder and his head, and light that comes from somewhere behind
    return stand(Take('4297706', 4.5, 8.0), put(.20, .36, .30, .46, 2.3), put(.20, .36, .27, .46, 2.55), near=390, src=[(0, .86, .34, .20, 1.0), (1, .80, .36, .22, 1.25)])
@shot('trace', 9, [('4297706', 8.1, 11.7)], 'top')
def trace(): # she is gone; a trace of light is left on him
    return stand(Take('4297706', 8.1, 11.7), put(.20, .5, .5, .62, .82), put(.20, .5, .5, .62, .76), near=390, src=[(0, .30, .80, .22, .8), (1, .16, .84, .12, .25)])
@shot('small', 9, [('4297705', 0, 4.6)], 'top')
def lone(): # one small man in all that blue, her light only a glow behind the edge of the world
    return stand(Take('4297705', 0, 4.6), put(.80, .55, .77, .80, .52), put(.80, .55, .74, .81, .47), near=1520, right=1630, src=[(0, .02, .78, .30, 1.0), (1, -.02, .78, .28, .8)])


# the two above the city: his place, hers, and the lights below them
class City:
    HIM = [((1060, 780), (1070, 730), (1120, 690), (1140, 640), (1150, 575), (1200, 575), (1225, 640), (1240, 700), (1250, 800), (1150, 850), (1060, 860)), ((1165, 600), (1190, 590), (1180, 640)), ((1140, 680), (1220, 660), (1235, 780), (1180, 770))]
    HER = [((1340, 390), (1380, 375), (1430, 400), (1440, 520), (1410, 560), (1420, 660), (1470, 770), (1440, 800), (1400, 720), (1380, 790), (1335, 790), (1330, 560), (1345, 480)), ((1370, 400), (1410, 400), (1410, 450), (1375, 450)), ((1370, 490), (1405, 490), (1405, 520), (1365, 520)), ((1345, 560), (1390, 560), (1385, 640), (1360, 760), (1345, 760))]
    BOX = (1020, 240, 1640, 880)
    def __init__(s, a, b):
        s.T = T = Take('4596414', a, b); s.late = a > 22; x0, y0, x1, y1 = s.BOX
        cap = cv2.VideoCapture(f'{RAW}/4596414.mp4'); all_ = []
        for t in np.linspace(.2, 27.4, 23): cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); all_.append(cap.read()[1][y0:y1, x0:x1])
        s.empty = np.median(np.array(all_), 0).astype(F); s.raw = {}; s.done = {}; s.m = s
    def __getitem__(s, i): # frame i, evened out with its neighbours
        if i not in s.done:
            for d in [d for d in s.done if abs(d - i) > 3]: s.done.pop(d); s.raw.pop(d - 2, None)
            q = 0
            for j, w in ((i - 1, .25), (i, .5), (i + 1, .25)):
                j = min(len(s.T.f) - 1, max(0, j))
                if j not in s.raw: s.raw[j] = s.masks(s.T.f[j])
                q = q + s.raw[j].astype(F) * w
            s.done[i] = np.clip(q, 0, 255).astype(np.uint8)
        return s.done[i]
    def cut(s, r, polys, wide, box):
        g = np.full(r.shape[:2], cv2.GC_BGD, np.uint8); o = np.array(s.BOX[:2]); P = lambda q: ((np.array(q) - o) / 2).astype(np.int32)
        cv2.fillPoly(g, [P(polys[0])], 1); g = np.where(cv2.dilate((g == 1).astype(np.uint8), np.ones((wide, wide))) > 0, cv2.GC_PR_BGD, g).astype(np.uint8); cv2.fillPoly(g, [P(polys[0])], cv2.GC_PR_FGD)
        for q in polys[1:]: cv2.fillPoly(g, [P(q)], cv2.GC_FGD)
        a, b = np.zeros((1, 65)), np.zeros((1, 65)); cv2.grabCut(r, g, None, a, b, 3, cv2.GC_INIT_WITH_MASK); m = ((g == 1) | (g == 3)).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); n, lab, st, _ = cv2.connectedComponentsWithStats(m); return (lab == 1 + np.argmax(st[1:, 4])).astype(F) if n > 1 else m.astype(F)
    def masks(s, f):
        x0, y0, x1, y1 = s.BOX; c = f[y0:y1, x0:x1]; r = (255 * (cv2.resize(c, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA) / 255.) ** .6).astype(np.uint8)
        him, her = s.cut(r, s.HIM, 17, None), s.cut(r, s.HER, 13, None)
        d = np.abs(cv2.GaussianBlur(c.astype(F), (0, 0), 2) - cv2.GaussianBlur(s.empty, (0, 0), 2)).max(2); d = (cv2.resize(d, (310, 320), interpolation=cv2.INTER_AREA) > 15).astype(np.uint8)
        yy, xx = np.mgrid[0:320, 0:310]; xx = xx * 2 + x0; yy = yy * 2 + y0; d = cv2.morphologyEx(d, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) # arms move, the city does not
        arms = d * ((yy < 545) & (xx > 1230) & ~((xx < 1300) & (yy > 500))); reach = d * (((xx < 1160) & (yy > 600) & (yy < 760)) if s.late else ((xx > 1225) & (xx < 1300) & (yy > 535) & (yy < 690)))
        out = np.zeros((1080, 1920, 3), np.uint8)
        hot = (cv2.resize(c.min(2), (310, 320), interpolation=cv2.INTER_AREA) > 150) * arms * (yy < 470)
        for i, (b, a) in enumerate(((him * (xx < 1318) * (1 - her), reach), (her, arms))): # an arm hangs on its body: a lamp that flickers does not
            m = cv2.morphologyEx(((b > 0) | (a > 0)).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7) if i else (3, 3), np.uint8)) * (1 if i else (her < .5)); n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
            m = np.isin(lab, [j for j in range(1, n) if ((lab == j) & (b > 0)).sum() > 150]).astype(F); m = cv2.medianBlur((m * 255).astype(np.uint8), 5).astype(F) / 255; m = np.maximum(m, hot) if i else m
            out[y0:y1, x0:x1, i] = 255 * cv2.resize(cv2.GaussianBlur(m, (0, 0), 1.0), (x1 - x0, y1 - y0))
        return out
    def at(s, u): m = s.T.at(u, s.m) / 255; return s.T.at(u), m[..., 0], m[..., 1]
def lamps(f, lo=.17, k=1.25):
    """the light in a picture: black below lo"""
    v = clip01((f.max(2) / 255 - lo) / (1 - lo)) * k; return v ** 2.2
def city(a, b, cam, her=True, soft=0, gain=.42, power=.9, write=0, spark=False, **kw):
    """write: her sparklers leave lines in the air. spark: his one light is all there is"""
    c = City(a, b); tr = Trail(.93); ink = [None]; at = [None]
    def go(u, t):
        f, him, she = c.at(u); k = inside(*key(cam, u)); v = view(lamps(f, .2, 1.1), *k); v = blur(v, soft) if soft else v; src = None
        ground = smooth((view((Y1 / 1080).astype(F), *k) - .77) / .05); rock = view(smooth((Y1 - 735) / 75) * smooth((X1 - 985) / 110) * smooth((1620 - X1) / 110), *k) # no straight edge
        far = np.interp(view((Y1 / 1080).astype(F), *k), [.25, .37, .6, .8], [.35, 1.0, .7, .3]).astype(F) * .05 # haze over the city, the sky dark above it
        v = (blue(v, gain, .5) + (far * (.6 + .8 * big(fog(t, .9, 4))))[..., None] * BLUE) * ((1 - ground * .95) * (1 - .8 * rock))[..., None]
        h = view(she, *k) if her else np.zeros((H, W), F); x0, y0, x1, y1 = c.BOX
        if write or spark: # the sparklers: whiter than any lamp, and not there in the empty city
            d = np.zeros((1080, 1920), F); q = f[y0:y1, x0:x1]; d[y0:y1, x0:x1] = clip01((q.min(2) - 150) / 60) * clip01((np.abs(q - c.empty).max(2) - 40) / 30)
            if spark:
                e = d * (X1 < 1160) * (Y1 > 560) * (Y1 < 760); n = e.sum()
                if n > 12: p = np.array([(e * X1).sum() / n, (e * Y1).sum() / n]); at[0] = p if at[0] is None else at[0] * .85 + p * .15
                p = at[0] if at[0] is not None else np.array([1050., 660.]); z = k[2]; src = (.5 + (p[0] / 1920 - k[0]) * z, .5 + (p[1] / 1080 - k[1]) * z, .10, .9 + .25 * np.sin(t * 17) * np.sin(t * 7.3)); h = view(blur(e, 1.2) * 1.4, *k)
            else:
                d = view(d * (Y1 < 520), *k); ink[0] = d if ink[0] is None else np.maximum(ink[0] * .972, d); h = np.maximum(h, clip01(blur(ink[0], 2.4) * 1.7))
        return film(bloom(light(night(t), h, view(him, *k), view(folds(f), *k) * .5, t, trail=None if spark else tr(small(h)), src=src, extra=v, power=power, air=.8, **kw), .7), t)
    return go
@shot('city', 9, [('4596414', 0, 4.2)], 'left')
def city1(): # far: she stands above all the lights of the city, he sits at her feet and looks up
    return city(0, 4.2, [(0, .60, .50, 1.12), (1, .66, .50, 1.45)])
@shot('writes', 8.5, [('4596414', 4.5, 9)], 'left')
def writes(): # she draws in the air with light: everything she says is a poem
    return city(4.5, 9, [(0, .63, .40, 2.3), (1, .64, .40, 2.6)], soft=5, power=.55, write=1)
@shot('gives', 8.5, [('4596414', 9.3, 13.7)], 'left')
def gives(): # he lifts his own small light toward hers
    return city(9.3, 13.7, [(0, .62, .52, 2.5), (1, .635, .50, 2.2)], soft=4, power=.7)
@shot('angel', 8.5, [('4596414', 14, 18.6)], 'left')
def angel(): # her arms open like wings; he is earth, on his stone
    return city(14, 18.6, [(0, .665, .42, 1.75), (1, .67, .40, 1.95)], soft=3, power=.8)
@shot('wings', 7.5, [('4596414', 18.8, 22.4)], 'left')
def wings(): # from far below: her arms up, light in both hands
    return city(18.8, 22.4, [(0, .665, .40, 3.0), (1, .665, .34, 3.0)], soft=6, power=.55, feet=(520, 360, 4))
@shot('hope', 9, [('4596414', 22.6, 27.4)], 'left')
def hope(): # he holds one small spark
    return city(22.6, 27.4, [(0, .575, .62, 3.0), (1, .57, .62, 3.5)], soft=8, her=False, gain=.12, spark=True)

# pictures that are light already: windows, glass, fog. Graded to the same night
def footage(T, cam, tone, src=None, flip=False, him=None, det=False, soft=0, k=.8, expo=1.0, nite={}, after=None, white=1.0, **kw):
    """tone: frame -> 0..1 linear light. him: frame -> mask of the dark one, who then gets the same light as in every other picture"""
    def go(u, t):
        f = T.at(u); c = inside(*key(cam, u)); v = np.maximum(view(tone(f), *c, flip=flip), 0); v = blur(v, soft) if soft else v; h = None if him is None else view(him(f), *c, flip=flip)
        lin = light(night(t, **nite), np.zeros((H, W), F), h, view(blur(folds(f), 3), *c, flip=flip) * .35 if det else None, t, src=key(src, u) if src else None, extra=blue(v, 1, white), **kw)
        lin = after(lin, u, t, c) if after else lin
        return film(bloom(lin, k, .7), t, expo=expo)
    return go
def grey(lo, hi, gam=2.2, ch=None): return lambda f: clip01(((f.max(2) if ch is None else f[..., ch]) / 255 - lo) / (hi - lo)) ** gam
def room(f): g = cv2.GaussianBlur(f, (0, 0), 1.5).max(2); return clip01((34 - g) / 14)
@shot('window', 9, [('4538212', 0, 4.2)], 'left')
def window(): # he watches the city from the dark, looking for one light in it
    return footage(Take('4538212', 0, 4.2), [(0, .43, .5, 1.05), (1, .44, .47, 1.25)], lambda f: grey(.12, .95, 2.0)(f) * (1 - smooth((X1 - 1330) / 40) * smooth((Y1 - 780) / 60)), # a reflection there blinks
                   him=lambda f: smooth(blur(clip01((40 - cv2.GaussianBlur(f, (0, 0), 2.6).max(2)) / 12), 2.5) * 1.6 - .3), soft=1.5, src=[(0, .30, .42, .10, .9), (1, .27, .40, .13, 1.2)], air=.6)
@shot('palm', 9, [('4538212', 5.2, 9.6)], 'left')
def palm(): # where are you: his hand on the cold glass, close
    return footage(Take('4538212', 5.2, 9.6), [(0, .53, .43, 2.4), (1, .525, .43, 2.9)], grey(.10, .95, 2.0), him=lambda f: smooth(blur(clip01((46 - cv2.GaussianBlur(f, (0, 0), 2.6).max(2)) / 12), 2.5) * 1.6 - .3), soft=7, src=[(0, .36, .46, .15, 1.0), (1, .38, .46, .20, 1.5)], air=.8, k=1.2)
@shot('lanes', 8.5, [('4538212', 10, 15.8)], 'left')
def lanes(): # lost in the lanes: a road of lights far below, drawn out long
    T = Take('4538212', 10, 15.8); tr = [None]
    def go(u, t):
        f = T.at(u); c = inside(*key([(0, .37, .76, 2.5), (1, .36, .72, 2.1)], u)); v = np.maximum(view(lamps(f, .34, 1.1) * smooth((X1 - 470) / 60), *c), 0); q = small(v); tr[0] = q if tr[0] is None else np.maximum(tr[0] * .95, q)
        a = np.deg2rad(62); s = np.zeros((41, 41), F); cv2.line(s, (int(20 - 20 * np.cos(a)), int(20 - 20 * np.sin(a))), (int(20 + 20 * np.cos(a)), int(20 + 20 * np.sin(a))), 1, 2); s = cv2.GaussianBlur(s, (0, 0), 1); s /= s.sum()
        l = big(cv2.filter2D(tr[0].astype(F), -1, s)); h = blur(view(room(f), *c), 7); lin = light(night(t), np.zeros((H, W), F), h, None, t, src=(.30, .55, .2, .5), extra=blue(v * .25 + l * .75, 1, .6), air=.7)
        return film(bloom(lin, .7, .8), t)
    return go
@shot('house', 9, [('7292659', 0, 4.9)], 'top')
def house(): # her window, seen from the street
    return footage(Take('7292659', 0, 4.9), [(0, .42, .50, 1.5), (1, .40, .505, 2.1)], grey(.125, .42, 1.4), src=[(0, .52, .5, .3, .25), (1, .52, .5, .3, .4)], k=1.6)
@shot('empty', 9, [('7292659', 5.0, 9.7)], 'left')
def empty(): # where are you: she steps out of the lit window
    return footage(Take('7292659', 5.0, 9.7), [(0, .27, .50, 2.6), (1, .235, .52, 3.0)], grey(.125, .44, 1.4), src=[(0, .5, .4, .4, .4), (1, .5, .4, .4, .2)], k=1.6, soft=2)
@shot('reach', 9, [('37554586', .8, 5.0)], 'left')
def reach(): # one hand against the light he cannot get through to
    return footage(Take('37554586', .8, 5.0), [(0, .42, .44, 1.85), (1, .43, .42, 2.15)], grey(.05, .92, 1.7), src=[(0, .5, .24, .13, 1.0), (1, .5, .28, .16, 1.3)], k=1.2, air=.8)
@shot('slip', 8.5, [('37554586', 5.1, 9.2)], 'top')
def slip(): # the hands slide down the glass and are gone; the light stays
    return footage(Take('37554586', 5.1, 9.2), [(0, .50, .54, 1.75), (1, .50, .50, 1.6)], grey(.03, .80, 1.35), src=[(0, .5, .16, .13, .9), (1, .5, .16, .16, 1.1)], k=1.2, air=.8)
GREEN = lambda lo, hi, gam=1.0: grey(lo, hi, gam, 1)
@shot('glass', 8.5, [('10507433', 49.9, 51.45)], 'left')
def glass(): # the poison everyone has seen: a dark drink, light sinking in it
    return footage(Take('10507433', 49.9, 51.45), [(0, .27, .27, 3.1), (.5, .275, .37, 3.3), (1, .355, .43, 3.5)], grey(.30, .97, 2.7, 2), src=[(0, .60, .30, .3, .15), (1, .62, .30, .3, .3)], soft=2, white=.15, k=1.0, air=.7)
@shot('price', 7.5, [('10507433', 62.6, 64.8)], 'left')
def price(): # greed: a hand that takes, and the glass under it
    return footage(Take('10507433', 62.6, 64.8), [(0, .43, .68, 2.3), (1, .42, .66, 2.6)], GREEN(.03, .80, 2.6), src=[(0, .30, .4, .2, .6), (1, .30, .4, .2, .9)], k=1.0, air=.7)

def coat(a, b, k0, k1, src, **kw): return stand(Take('8680224', a, b), k0, k1, lo=.74, hi=.93, green=True, near=1390, src=src, **kw)
@shot('worthy', 9, [('8680224', 8.8, 12.8)], 'left')
def worthy(): # could he ever deserve her: a hand on his mouth, her light on his face
    return coat(8.8, 12.8, put(.665, .33, .70, .47, 2.3), put(.665, .32, .72, .47, 2.7), [(0, .20, .40, .20, 1.1), (1, .17, .40, .22, 1.4)])
@shot('rehearse', 9, [('8680224', 14.6, 19.0)], 'left')
def rehearse(): # he tries out his words on nobody
    return coat(14.6, 19.0, put(.70, .45, .74, .53, 1.35), put(.70, .42, .74, .52, 1.6), [(0, .12, .60, .15, .9), (1, .12, .58, .20, 1.2)])
@shot('waits', 8.5, [('8680224', 21.5, 26.0)], 'left')
def waits(): # wide: a man, a floor, a light he does not walk to
    return coat(21.5, 26.0, put(.70, .55, .80, .62, .85), put(.70, .55, .81, .62, .92), [(0, .10, .72, .22, 1.1), (1, .08, .74, .20, .9)], ground=.84)
def mist(id, a, b, k0, k1, src, lo, hi, **kw): return stand(Take(id, a, b), k0, k1, lo=lo, hi=hi, green=True, src=src, loose=True, **kw)
@shot('sky', 11, [('8679951', 0, 5.6)], 'top')
def sky(): # the moon behind clouds, only its light
    T = Take('8679951', 0, 5.6)
    def go(u, t):
        g = cv2.GaussianBlur(T.at(u)[..., 1], (0, 0), 12); g = view((g - blur(g, 160)) / 14, .5, .5, 1.3); x, y = lerp(.60, .55, u), lerp(.40, .36, u)
        c = clip01(.55 + .3 * g + 1.1 * (big(fog(t * 1.6, 1.6, 2)) - .5)); d = np.sqrt((X / W - x) ** 2 + ((Y / H - y) * .5625) ** 2)
        m = smooth((.047 - d) / .006) * (.35 + .65 * c); hz = np.exp(-d / .11) * 1.5 * (.25 + c) + np.exp(-d / .3) * .35 * c
        return film(bloom(light(night(t, haze=.16), np.zeros((H, W), F), None, None, t, src=(x, y, .16, .55), extra=blue(hz, .8, .5) + (m * 1.5)[..., None] * C(.75, .88, 1.1)), 1.2, .7), t)
    return go
@shot('back', 8, [('8679951', 9.8, 14.4)], 'left')
def back(): # his back fills the picture, her light on the other side of him
    return mist('8679951', 9.8, 14.4, put(.45, .5, .70, .56, 1.25), put(.42, .45, .72, .52, 1.2), [(0, .34, .36, .2, 1.0), (1, .30, .36, .24, 1.4)], .42, .90)
@shot('leaves', 9.5, [('8679951', 24.0, 31.9)], 'left')
def leaves(): # he walks off into the fog until he is only a mark in it
    return mist('8679951', 24.0, 31.9, put(.50, .55, .66, .56, 1.35), put(.52, .55, .64, .54, 1.0), [(0, .52, .40, .16, .9), (1, .55, .46, .24, 1.5)], .50, .96)
@shot('comes', 9, [('8679945', 3.4, 10.0)], 'right')
def comes(): # where am I: someone takes shape in the haze and stops
    return mist('8679945', 3.4, 10.0, put(.40, .52, .32, .54, 1.28), put(.40, .50, .34, .52, 1.48), [(0, .74, .34, .22, 1.2), (1, .70, .34, .22, 1.0)], .50, .94)
@shot('fades', 10.5, [('8679949', 0, 7.0)], 'left')
def fades(): # the last of him, going out in the haze
    return mist('8679949', 0, 7.0, put(.80, .5, .70, .55, 1.6), put(.79, .5, .70, .55, 1.72), [(0, .30, .40, .16, 1.0), (1, .34, .42, .2, .6)], .74, .97)
@shot('speaks', 9, [('35897922', .2, 4.4)], 'left')
def speaks(): # his lips close to saying it, a moon of light in front of him
    T = Take('35897922', .2, 4.4)
    return footage(T, [(0, .47, .5, 1.02), (1, .45, .52, 1.2)], lambda f: clip01((f[..., 2] / 255 - .12) / .88) ** 3.2 * .62 * (.35 + .65 * np.exp(-((X1 - 560) ** 2 + (Y1 - 560) ** 2) / 480 ** 2)), him=lambda f: clip01((60 - cv2.GaussianBlur(f[..., 2], (0, 0), 1.5)) / 40) * smooth((X1 - 860) / 40) * smooth((1760 - X1) / 60), src=[(0, .33, .5, .16, 1.1), (1, .30, .5, .2, 1.4)], air=.7, body=.55, white=.25)

# more of the man alone, each from another side
@shot('dusk', 8.5, [('4297698', .2, 5.2)], 'left')
def dusk(): # close, from behind his shoulder: he looks away from where the light is
    return stand(Take('4297698', .2, 5.2), put(.20, .42, .74, .50, 1.75), put(.20, .42, .76, .50, 1.95), near=390, src=[(0, .98, .30, .22, 1.2), (1, 1.0, .34, .26, 1.6)])
@shot('turns', 8.5, [('8679951', 14.8, 19.0)], 'right')
def turns(): # where am I: his back in the haze, his head turning
    return mist('8679951', 14.8, 19.0, put(.45, .40, .30, .50, 1.3), put(.46, .36, .32, .50, 1.55), [(0, .62, .30, .2, .9), (1, .66, .30, .24, 1.3)], .45, .93)
@shot('looks', 8.5, [('8679951', 19.2, 23.6)], 'left')
def looks(): # he looks the other way: where are you
    return mist('8679951', 19.2, 23.6, put(.50, .34, .70, .46, 1.9), put(.52, .32, .72, .46, 2.2), [(0, .30, .55, .16, .8), (1, .22, .50, .2, 1.2)], .45, .93)
@shot('behind', 8.5, [('8680224', .2, 4.4)], 'left')
def behind(): # from the back, his whole height, and a wall of light he will not touch
    return coat(.2, 4.4, put(.68, .5, .5, .60, 1.0), put(.68, .5, .5, .60, 1.12), [(0, .5, .42, .30, 1.1), (1, .5, .42, .34, 1.5)], ground=.80)
@shot('rain', 8, [('37554586', 9.6, 11.7)], 'low')
def rain(): # only her light, behind wet glass
    return footage(Take('37554586', 9.6, 11.7), [(0, .50, .42, 2.4), (1, .50, .42, 2.8)], grey(.10, 1.05, 2.6), soft=4, white=.6, src=[(0, .5, .30, .12, .6), (1, .5, .30, .16, 1.0)], k=1.3, air=.8)

@shot('held', 8.5, [('4297705', 24.0, 29.2)], 'left')
def held(): # held, close: only the two heads and the light between them
    return rock('4297705', 24.0, 29.2, [(y, x - 8) for y, x in L705c], [(y, x - 8) for y, x in L705c], [(0, .735, .44, 2.5), (1, .74, .42, 2.8)], True, power=.85, wide=26, rim_k=.6)
@shot('still', 8, [('4297705', 4.7, 7.1)], 'left')
def still_(): # he waits and looks to the right, where she is not yet
    return stand(Take('4297705', 4.7, 7.1), put(.79, .40, .40, .42, 1.7), put(.79, .40, .38, .42, 1.95), near=1520, right=1630, src=[(0, .98, .40, .20, 1.0), (1, .94, .40, .24, 1.6)])
@shot('nears', 9, [('8679949', 7.2, 11.6)], 'left')
def nears(): # a man takes shape out of the haze
    return mist('8679949', 7.2, 11.6, put(.62, .45, .70, .50, 1.2), put(.62, .42, .70, .50, 1.35), [(0, .24, .40, .18, 1.0), (1, .26, .40, .2, 1.4)], .80, .985)
@shot('stands', 8.5, [('8679945', 10.1, 13.5)], 'right')
def stands(): # he has come, and stands there
    return mist('8679945', 10.1, 13.5, put(.42, .40, .32, .48, 1.5), put(.52, .40, .32, .48, 1.7), [(0, .80, .30, .2, .9), (1, .76, .30, .24, 1.4)], .50, .94)
@shot('doubts', 8.5, [('8680224', 4.5, 8.7)], 'right')
def doubts(): # is he worth it: a hand at his mouth, his whole small height
    return coat(4.5, 8.7, put(.65, .5, .26, .58, 1.1), put(.65, .5, .27, .56, 1.3), [(0, .80, .40, .24, 1.0), (1, .78, .40, .28, 1.5)], ground=.86)
@shot('asks', 8, [('8680224', 19.1, 21.4)], 'left')
def asks(): # he lifts his face to a light far above him
    return coat(19.1, 21.4, put(.69, .30, .72, .62, 2.1), put(.69, .28, .72, .60, 2.4), [(0, .40, .02, .20, 1.2), (1, .42, .04, .24, 1.7)])
@shot('says', 8, [('35897922', 4.5, 6.7)], 'left')
def says(): # only his mouth, and a word that does not come
    T = Take('35897922', 4.5, 6.7)
    return footage(T, [(0, .44, .60, 2.3), (1, .43, .60, 2.6)], lambda f: clip01((f[..., 2] / 255 - .12) / .88) ** 3.2 * .62 * (.35 + .65 * np.exp(-((X1 - 700) ** 2 + (Y1 - 600) ** 2) / 380 ** 2)), him=lambda f: clip01((60 - cv2.GaussianBlur(f[..., 2], (0, 0), 1.5)) / 40) * smooth((X1 - 860) / 40) * smooth((1760 - X1) / 60), src=[(0, .30, .45, .10, .9), (1, .28, .45, .14, 1.3)], soft=2, white=.12)
@shot('offer', 8.5, [('10507433', 11.0, 12.6)], 'left')
def offer(): # the dark drink, held out on an open hand
    return footage(Take('10507433', 11.0, 12.6), [(0, .70, .60, 2.0), (1, .72, .60, 2.4)], grey(.30, .95, 1.8, 2), src=[(0, .34, .34, .16, .5), (1, .34, .34, .2, .9)], soft=2, white=.5, k=1.0, air=.7)
@shot('weighs', 8.5, [('10507433', 56.6, 60.4)], 'left')
def weighs(): # someone looks into the glass, and does not drink
    return footage(Take('10507433', 56.6, 60.4), [(0, .48, .50, 1.2), (1, .50, .47, 1.4)], GREEN(.03, .66, 2.3), src=[(0, .30, .35, .2, .4), (1, .30, .35, .24, .7)], soft=2, k=1.0, air=.7)

AT = dict(near=.5, tries=.45, gone=.45, meet=.4, hands=.5, brow=.52, worlds=.5, alone=.3, trace=.5, small=.7, city=.58, writes=.66, gives=.62, angel=.52, wings=.62, hope=.6, window=.68, palm=.5, lanes=.62, house=.45, empty=.55, reach=.5,
          slip=.5, glass=.68, price=.55, worthy=.7, rehearse=.72, waits=.78, sky=.58, back=.72, leaves=.62, comes=.36, fades=.6, speaks=.6, notice=.55, light=.56, hold=.45, lean=.4, sees=.4, hair=.4, heart=.45, dream=.6, dusk=.74, turns=.32, looks=.7, behind=.5, held=.6, still=.4, nears=.7, stands=.32, doubts=.26, asks=.72, says=.6, offer=.6, weighs=.6, rain=.5)
HARD = dict(reach=47, slip=47, rain=44) # fine sparkle: costs much, hides much
def squeeze(n):
    """the small clip the app plays. The grain is described, not stored: it hides steps in the dark blue for almost no bytes"""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{WORK}/master/{n}.mp4', '-c:v', 'libsvtav1', '-preset', '4', '-crf', str(HARD.get(n) or os.environ.get('CRF', 34)), '-g', '50', '-pix_fmt', 'yuv420p', '-svtav1-params', 'film-grain=7:film-grain-denoise=0:tune=0:lp=3', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', f'{HERE}/public/egg/film/dd-{n}.mp4'], check=True, stderr=subprocess.DEVNULL)

if __name__ == '__main__' and len(sys.argv) > 1:
    cmd, names = sys.argv[1], [a for a in sys.argv[2:] if a[0] != '@']; at = [float(a[1:]) for a in sys.argv[2:] if a[0] == '@'] or [.5]
    if names in (['all'], []): names = list(SHOTS)
    if cmd == 'still':
        for n in names:
            s = SHOTS[n]; go = s['make']()
            for u in at: cv2.imwrite(f'{WORK}/still/{n}{"" if len(at) == 1 else f"-{u}"}.png', go(u, NOW.__setitem__(0, u * s['secs']) or u * s['secs'])); print(n, u, flush=True)
    if cmd == 'bake':
        for n in names:
            s = SHOTS[n]; go = s['make'](); N = int(s['secs'] * FPS); out = f'{HERE}/public/egg/film/dd-{n}.mp4'; master = f'{WORK}/master/{n}.mp4'
            p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', master], stdin=subprocess.PIPE)
            for i in range(N): NOW[0] = i / FPS; p.stdin.write(go(i / (N - 1), i / FPS).tobytes())
            p.stdin.close(); p.wait(); squeeze(n); print(n, N, os.path.getsize(out) // 1024, 'KB', flush=True)
    if cmd == 'list':
        with open(f'{HERE}/src/ui/egg/dooronClips.ts', 'w', newline='\n') as o:
            o.write('// Written by tools/dooron-film.py list. secs: how long the clip is; raw: which seconds of which Pexels clip are in it; free: where words have room; at: where the people are, across\n')
            o.write("export type Spot = 'left' | 'right' | 'top' | 'low'\nexport interface Clip { secs: number; raw: [string, number, number][]; free: Spot; at: number }\nexport const CLIPS = {\n")
            for n, s in SHOTS.items(): o.write(f"  {n}: {{ secs: {s['secs']}, raw: [{', '.join(f"['{a}', {b}, {c}]" for a, b, c in s['raw'])}], free: '{s['free']}', at: {AT.get(n, .5)} }},\n")
            o.write('} satisfies Record<string, Clip>\n')
    if cmd == 'squeeze':
        for n in names: squeeze(n); print(n, os.path.getsize(f'{HERE}/public/egg/film/dd-{n}.mp4') // 1024, 'KB', flush=True)

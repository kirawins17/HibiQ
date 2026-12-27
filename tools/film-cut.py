"""Cut the two people out of a clip against the sky. Each output frame is two pictures stacked:
top = what is dark (white paper, black people: drawn with "multiply"), bottom = what is light (black: drawn with "screen").
usage: cut.py <id> <start> <end> <slow> <who is light: right|left|none|both> [frame.png only at t]"""
import cv2, numpy as np, subprocess, sys, os
ID, A, B, SLOW, WHO = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
TRY = [float(x) for x in sys.argv[6].split(',')] if len(sys.argv) > 6 else None
W, H = 1280, 720
os.chdir(os.path.dirname(os.path.abspath(__file__)))
cap = cv2.VideoCapture(f'raw/{ID}.mp4'); fps = cap.get(5)
cap.set(cv2.CAP_PROP_POS_MSEC, A * 1000)
frames = []
while True:
    ok, f = cap.read()
    if not ok or cap.get(cv2.CAP_PROP_POS_MSEC) / 1000 > B + 1e-3: break
    frames.append(cv2.resize(f, (W, H), interpolation=cv2.INTER_AREA))
print(len(frames), 'frames')
def matte(f):
    g = f.astype(np.float32).max(axis=2)
    # the sky is smooth: judge every pixel against the sky at its own height
    small = cv2.resize(cv2.GaussianBlur(g, (0, 0), 3), (W // 8, H // 8), interpolation=cv2.INTER_AREA)
    sky = cv2.GaussianBlur(cv2.dilate(small, np.ones((25, 25))), (0, 0), 9)
    r = g / np.maximum(cv2.resize(sky, (W, H)), 24)
    m = np.clip((0.66 - r) / 0.26, 0, 1)
    return cv2.GaussianBlur(m, (0, 0), 0.8)
mats = [matte(f) for f in frames]
ground = H
prof = np.mean([m.mean(axis=1) for m in mats[::max(1, len(mats)//12)]], axis=0)
full = np.where(prof > 0.93)[0]
if len(full): ground = int(full[0])
print('ground at', ground)
def people(m):
    """the two bodies as [x centre, mask], from what stands above the grass"""
    top = (m > 0.5).astype(np.uint8); top[min(ground, H) - 70 if ground < H else H - 1:] = 0
    n, lab, st, ce = cv2.connectedComponentsWithStats(top, 8)
    big = sorted([i for i in range(1, n) if st[i, 3] > 150 and st[i, 4] > 4000 and 40 < ce[i][0] < W - 20], key=lambda i: -st[i, 4])[:2]
    return sorted([(ce[i][0], st[i], i) for i in big], key=lambda x: x[0]), lab
def split_x():
    """where the line between them runs in every frame (None: they are one shape)"""
    out = []
    for m in mats:
        p, _ = people(m)
        out.append((p[0][1][0] + p[0][1][2] + p[1][1][0]) / 2 if len(p) == 2 else None)
    return out
xs = split_x()
known = [i for i, x in enumerate(xs) if x is not None]
print('apart in', len(known), 'of', len(xs))
still = None
if WHO in ('right', 'left') and ID.startswith('42977') or ID == '4297698':
    solo = [m for m, x in zip(mats, xs) if x is not None][:40] or mats[:20]
    # he stands still: what is dark in nearly all early frames, on his side
    still = np.median(solo, axis=0)
rng = np.random.default_rng(4)
NOISE = sum(cv2.resize(rng.random((H // (n * 3), W // n)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) * w for n, w in ((26, .6), (11, .4)))
X = np.arange(W)[None, :].astype(np.float32)
def halves(i):
    m = mats[i]
    x = xs[i]
    if x is None:
        if known:
            j = min(known, key=lambda k: abs(k - i)); x = xs[j]
        else: x = W / 2
    a = np.clip((x - X) / 6 + 0.5, 0, 1); left, right = m * a, m * (1 - a)
    if xs[i] is None and still is not None:
        s = np.clip(cv2.GaussianBlur(cv2.dilate(still, np.ones((13, 13))), (0, 0), 3) * 1.1, 0, 1)
        # what he covers stays his; the rest is hers
        if WHO == 'right': left, right = m * s, m * (1 - s)
        else: left, right = m * (1 - s), m * s
    return left, right
blur = lambda a, s: cv2.resize(cv2.GaussianBlur(cv2.resize(a, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), s / 4), (W, H), interpolation=cv2.INTER_LINEAR)
Y = np.arange(H)[:, None].astype(np.float32)
def make(i):
    m = mats[i]; l, r = halves(i)
    zero = np.zeros_like(m)
    her, him = {'right': (r, l), 'left': (l, r), 'both': (m, zero), 'none': (zero, m)}[WHO]
    if ID == '4297698': # the plant in the corner is not her
        corner = np.clip((X - 1130) / 8, 0, 1) * np.clip((Y - 590) / 8, 0, 1); near_it = (xs[i] or 0) > 640
        her = her * (1 - corner * (0 if near_it and people(m)[0][-1][1][0] > 900 else 1))
    if ground < H: # only her body, not the grass on her side
        p, _ = people(m)
        if WHO in ('left', 'right') and p:
            b = p[0 if WHO == 'left' or len(p) < 2 else 1][1]
            her = her * np.clip((X - b[0] + 14) / 10, 0, 1) * np.clip((b[0] + b[2] + 14 - X) / 10, 0, 1)
    if ground < H: # the grass belongs to nobody
        k = np.clip((ground - 6 - Y) / 60, 0, 1); her = her * k
    dark = np.clip(m - her, 0, 1)
    g = frames[i].astype(np.float32).max(axis=2)
    fold = np.clip((g - cv2.GaussianBlur(g, (0, 0), 6)) / 14, -1, 1) # what little cloth and hair the camera still saw
    # brightest at the edge, clearer inside, with slow folds: light, not a hole in the picture
    deep = np.clip(cv2.distanceTransform((her > 0.5).astype(np.uint8), cv2.DIST_L2, 3) / 34, 0, 1)
    deep = cv2.GaussianBlur(deep, (0, 0), 5)
    core = her * np.clip(1 - 0.34 * deep * (0.75 + 0.5 * NOISE) + 0.16 * fold, 0, 1)
    near, mid, far = blur(her, 9), blur(her, 34), blur(her, 110)
    light = np.zeros((H, W, 3), np.float32) # BGR
    for c, (a, b, d, e) in enumerate([(1.0, .95, .62, .42), (.965, .62, .30, .17), (.93, .36, .13, .06)]):
        light[:, :, c] = core ** (1 + .9 * c) * a + near * b * .75 + mid * d + far * e
    # her light on him and on the grass: strongest on the edge that faces her
    edge = np.clip(dark - cv2.GaussianBlur(dark, (0, 0), 3.2), 0, 1) * 2.6
    lit = np.clip(edge, 0, 1) * np.clip(blur(her, 70) * 5 + (0 if WHO != 'none' else 0), 0, 1)
    pale = np.clip(edge, 0, 1) * 0.20 # the sky's own light around him
    for c, k in enumerate((1.0, .82, .62)): light[:, :, c] += (lit * .9 + pale) * k
    paper = 1 - dark * 0.985
    return np.vstack([np.repeat(paper[:, :, None], 3, 2), 1 - np.exp(-1.35 * light) if WHO != 'none' else np.clip(light, 0, 1)]).clip(0, 1)
if TRY is not None:
    for t in TRY:
        i = min(len(frames) - 1, int((t - A) * fps)); f = make(i); p, s = f[:H], f[H:]
        bg = np.zeros((H, W, 3), np.float32); bg[:] = (0.42, .17, .06); bg += (Y / H * .35)[:, :, None] * np.array([1, .6, .35], np.float32)
        out = 1 - (1 - bg * p) * (1 - s)
        cv2.imwrite(f'work/{ID}-{t}.jpg', (out.clip(0, 1) * 255).astype(np.uint8))
    sys.exit()
out = f'work/{ID}-{WHO}.mp4'
vf = f'setpts={SLOW}*PTS' + (f',minterpolate=fps=25:mi_mode=mci:mc_mode=aobmc:vsbmc=1' if SLOW > 1.3 else '')
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H*2}', '-r', str(fps), '-i', '-', '-vf', vf, '-r', '25', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-g', '25', '-movflags', '+faststart', '-an', out], stdin=subprocess.PIPE)
for i in range(len(frames)): p.stdin.write((make(i) * 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait(); print(out, os.path.getsize(out) // 1024, 'KB')

"""Builds public/egg/kulosa/ from the owner's files in reference/kulosa/ (not shipped).

  python -I tools/kulosa-media.py [temp folder] [folder with the sources]

man.png becomes: figure.webp (the man cut from the sky, ink specks removed, the pendant and chain moved
to a sprite under him), plate.webp (the empty sky and ground, small), mask.png (coat and hair motion
weights), still.webp (the picture as it is, for the still fallback). v1 gives the stills, v2 the clip.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'reference' / 'kulosa'
OUT = ROOT / 'public' / 'egg' / 'kulosa'
TMP = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'node_modules' / '.cache' / 'kulosa'
OUT.mkdir(parents=True, exist_ok=True)
TMP.mkdir(parents=True, exist_ok=True)

W, H = 1672, 941
HORIZON = 853
PIVOT = (800, 108)  # where the chain leaves the hand

# ---------- twice the size: the sources are 720 px wide and fill whole windows ----------
import cv2
UP = 2
def up(rgb, alpha=False):
    """Drawn pictures at double size: the codec's blocks and ringing taken off, the lines pulled thin (a warp towards
    the middle of each line, so no bright halo beside it), then the fine detail brought up."""
    h, w = rgb.shape[:2]
    a = cv2.bilateralFilter(rgb, 5, 14, 2.2)
    a = cv2.addWeighted(a, 0.75, rgb, 0.25, 0)
    a = cv2.resize(a, (w * UP, h * UP), interpolation=cv2.INTER_LANCZOS4)
    g = cv2.GaussianBlur(cv2.cvtColor(a, cv2.COLOR_RGB2GRAY).astype(np.float32), (0, 0), 1.0)
    e = np.minimum(cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)), 220)
    e = cv2.GaussianBlur(e, (0, 0), 2.0)
    dx, dy = cv2.Sobel(e, cv2.CV_32F, 1, 0) * -0.022, cv2.Sobel(e, cv2.CV_32F, 0, 1) * -0.022
    yy_, xx_ = np.mgrid[0:h * UP, 0:w * UP].astype(np.float32)
    a = cv2.remap(a, xx_ + np.clip(dx, -1.6, 1.6), yy_ + np.clip(dy, -1.6, 1.6), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    f = a.astype(np.float32)
    f += np.clip((f - cv2.GaussianBlur(f, (0, 0), 1.5)) * 0.55, -16, 16) + np.clip((f - cv2.GaussianBlur(f, (0, 0), 9)) * 0.1, -10, 10)
    return f.clip(0, 255).astype(np.uint8)

man = np.asarray(Image.open(SRC / 'man.png').convert('RGB')).astype(np.float32)

# ---------- the empty background: one sky colour per row, the ground per row with its slight slope ----------
sky_rows = np.median(man[:, 1200:1660], axis=1)
plate = np.repeat(sky_rows[:, None, :], W, axis=1)
gl = np.median(man[858:, 40:200], axis=1)
gr = np.median(man[858:, 1450:1660], axis=1)
xs = np.linspace(0, 1, W)[None, :, None]
plate[858:] = gl[:, None, :] * (1 - xs) + gr[:, None, :] * xs
# no line in the plate: the shader draws the one horizon, so it stays one line past the picture's edges
plate[HORIZON - 4:HORIZON] = plate[HORIZON - 5]
plate[HORIZON:858] = plate[858]

# ---------- the figure: whatever differs from the background ----------
diff = np.abs(man - plate).max(axis=2)
alpha = np.clip((diff - 4) / 26, 0, 1)
# the horizon line itself belongs to the plate, except where the figure stands on it
band = np.zeros((H, W), bool)
band[HORIZON - 4:HORIZON + 4] = True
alpha[band & ((xx_ := np.arange(W)[None, :].repeat(H, 0)) < 300)] = 0
alpha[band & (xx_ > 530)] = 0

# separate pieces: the man (largest), the pendant and chain (painted region), and the loose specks (dropped)
lab_src = alpha > 0.15
pend_poly = [(776, 112), (792, 113), (806, 116), (826, 114), (846, 124), (872, 160), (905, 176), (932, 198), (922, 234), (866, 234), (850, 194), (800, 150), (774, 128)]
pm = Image.new('L', (W, H), 0)
ImageDraw.Draw(pm).polygon(pend_poly, fill=255)
pend_mask = np.asarray(pm) > 0


def components(mask):
    """4-connected labels without scipy"""
    lab = np.zeros(mask.shape, np.int32)
    n = 0
    sizes = [0]
    ys, xs_ = np.nonzero(mask)
    for y0, x0 in zip(ys, xs_):
        if lab[y0, x0]:
            continue
        n += 1
        stack = [(y0, x0)]
        lab[y0, x0] = n
        c = 0
        while stack:
            y, x = stack.pop()
            c += 1
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n
                    stack.append((yy, xx))
        sizes.append(c)
    return lab, sizes


lab, sizes = components(lab_src & ~pend_mask)
keep = np.zeros(len(sizes), bool)
for i, s in enumerate(sizes):
    keep[i] = s > 4000
keep[0] = False
body = keep[lab]
# grow the kept pieces a little so their soft halo comes along
body_soft = np.asarray(Image.fromarray((body * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(3))) / 255
# the white shirt and hair highlights match the sky: inside the outline it is solid, except holes of plain sky
outline = Image.fromarray(np.where(body, 255, 0).astype(np.uint8))
ImageDraw.floodfill(outline, (0, 0), 128)
holes = np.asarray(outline) == 0
hlab, hsizes = components(holes)
sky_hole = np.zeros(len(hsizes), bool)
for i in range(1, len(hsizes)):
    sky_hole[i] = hsizes[i] > 3000 and np.median(diff[hlab == i]) < 6
# the core of the outline is solid; its outer ring (the white halo) keeps its soft edge
core = Image.fromarray(np.where(body | (holes & ~sky_hole[hlab]), 255, 0).astype(np.uint8)).filter(ImageFilter.MinFilter(13)).filter(ImageFilter.GaussianBlur(2))
solid = np.asarray(core) / 255
alpha = np.maximum(alpha, solid)
fig_a = alpha * np.clip(body_soft * 1.6, 0, 1) * (~pend_mask)
pend_a = alpha * pend_mask
# no halo of the glow under the pendant region is lost: the sprite carries it

# straight (not premultiplied) colour: where alpha is small, the colour is the picture's own
fig_rgba = np.dstack([man, fig_a * 255]).clip(0, 255).astype(np.uint8)
pend_box = (770, 104, 940, 240)  # x0, y0, x1, y1 in the picture
pend_rgba = np.dstack([man, pend_a * 255]).clip(0, 255).astype(np.uint8)[pend_box[1]:pend_box[3], pend_box[0]:pend_box[2]]

atlas = np.zeros((H + 4 + (pend_box[3] - pend_box[1]), W, 4), np.uint8)
atlas[:H] = fig_rgba
atlas[H + 4:, :pend_box[2] - pend_box[0]] = pend_rgba
Image.fromarray(atlas, 'RGBA').save(OUT / 'figure.webp', quality=90, alpha_quality=100, method=6, exact=True)

Image.fromarray(plate.clip(0, 255).astype(np.uint8)).resize((W // 4, H // 4), Image.BILINEAR).save(OUT / 'plate.png', optimize=True)
Image.fromarray(man.astype(np.uint8)).save(OUT / 'still.webp', quality=86, method=6)

# ---------- motion weights at half size: R coat flap and hem, G hair tips ----------
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# the open flap hangs from the body along x ~470 and is free at its right and lower edges
flap_region = Image.new('L', (W, H), 0)
ImageDraw.Draw(flap_region).polygon([(470, 238), (545, 214), (600, 280), (668, 352), (700, 410), (690, 440), (620, 440), (500, 432), (468, 420)], fill=255)
flap_region = np.asarray(flap_region.filter(ImageFilter.GaussianBlur(14))) / 255
flap = flap_region * smooth(478, 650, xx) ** 1.2 * smooth(236, 330, yy)
# keep the arm and the trousers still
stiff = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(stiff)
d.polygon([(520, 170), (780, 70), (800, 130), (560, 236)], fill=255)  # sleeve and hand
d.polygon([(330, 400), (490, 400), (500, 941), (320, 941)], fill=255)  # trousers and shoes
d.polygon([(300, 190), (380, 190), (380, 430), (300, 430)], fill=255)  # left lapel, hand in pocket
stiff = np.asarray(stiff.filter(ImageFilter.GaussianBlur(8))) / 255
flap *= 1 - stiff

hair_region = Image.new('L', (W, H), 0)
ImageDraw.Draw(hair_region).polygon([(296, 70), (330, 42), (400, 38), (450, 52), (452, 84), (410, 84), (370, 104), (350, 150), (318, 160), (296, 120)], fill=255)
hair_region = np.asarray(hair_region.filter(ImageFilter.GaussianBlur(6))) / 255
face_d = np.hypot(xx - 394, yy - 138)
hair = hair_region * smooth(48, 80, face_d) * (1 - smooth(132, 156, yy))

# B: the man as a solid shape, for what passes behind him
behind = np.asarray(Image.fromarray((np.clip(fig_a * 2, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(4))) / 255
mask = np.dstack([flap, hair, behind]) * 255
Image.fromarray(mask.clip(0, 255).astype(np.uint8)).resize((W // 2, H // 2), Image.BILINEAR).save(OUT / 'mask.png', optimize=True)

# ---------- stills from v1 (720x1280, picture rows 189..1089) ----------
STILLS = [  # name, v1 second, crop x0, y0, x1, y1
    ('bow', 12.000, 0, 189, 720, 1089),
    ('sky', 12.767, 0, 189, 560, 1089),
    ('glance', 13.300, 0, 189, 450, 1089),
    ('pinch', 17.500, 0, 189, 560, 1089),
    ('night', 19.733, 0, 189, 720, 1089),
]
def frame(name, t):
    png = TMP / f'{name}.png'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', str(SRC / 'v1.mp4'), '-frames:v', '1', str(png)], check=True)
    return Image.open(png).convert('RGB')
for name, t, x0, y0, x1, y1 in STILLS:
    im = Image.fromarray(up(np.asarray(frame(name, t).crop((x0, y0, x1, y1)))))
    im.save(OUT / f'{name}.webp', quality=82, method=6)

# ---------- the man cut out of four stills, so he can break over the panels ----------
def fill_holes(a):
    """whatever the outside cannot reach is him (lenses, a dark tie)"""
    h, w = a.shape
    ff, pad = a.copy(), np.zeros((h + 2, w + 2), np.uint8)
    for x in range(w):
        for y in (0, h - 1):
            if ff[y, x] == 0: cv2.floodFill(ff, pad, (x, y), 128)
    for y in range(h):
        for x in (0, w - 1):
            if ff[y, x] == 0: cv2.floodFill(ff, pad, (x, y), 128)
    return np.where(ff == 128, 0, 255).astype(np.uint8)
def largest(a):
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    return np.where(lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])), 255, 0).astype(np.uint8)
def grab(im, sure_bg=None):
    h, w = im.shape[:2]
    m = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    m[:6] = cv2.GC_BGD; m[:, :6] = cv2.GC_BGD; m[:, -6:] = cv2.GC_BGD
    bg, fg = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(im, m, None, bg, fg, 8, cv2.GC_INIT_WITH_MASK)
    return np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
def key(im):
    """a pale figure on a pale sky: anything that differs from its row's sky colour"""
    f = im.astype(np.float32)
    d = np.abs(f - np.median(f[:, :24], axis=1, keepdims=True)).max(axis=2)
    return cv2.morphologyEx(((d > 22) * 255).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
# the last number pulls the edge in by that many px: the colour key takes a pale fringe of sky with it
CUTS = [('reach', 11.100, key, 3), ('suit', 14.467, grab, 1), ('night', 19.733, grab, 1), ('stripes', 13.833, grab, 1)]
cut_sizes = {}
for name, t, how, shrink in CUTS:
    rgb = np.asarray(frame(name, t))[189:1089]
    a = fill_holes(largest(how(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))))
    a = cv2.erode(cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * shrink + 1, 2 * shrink + 1)))
    a = cv2.GaussianBlur(a, (5, 5), 0)
    ys, xs = np.nonzero(a > 8)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    big = cv2.resize(a[y0:y1, x0:x1], None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
    big = np.clip((big.astype(np.float32) - 128) * 1.7 + 128, 0, 255).astype(np.uint8)  # the edge stays as thin as it was
    Image.fromarray(np.dstack([up(rgb)[y0 * UP:y1 * UP, x0 * UP:x1 * UP], big])).save(OUT / f'{name}-cut.webp', quality=82, method=6)
    cut_sizes[name] = (int(x1 - x0), int(y1 - y0))
print('cut-outs', cut_sizes)

# ---------- the night edit: v2 from 0.5 s to 15.4 s, no sound, its late black bars cropped away ----------
CLIP_FROM, CLIP_TO, FPS = 0.5, 15.4, 30
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(CLIP_FROM), '-t', f'{CLIP_TO - CLIP_FROM:.3f}', '-i', str(SRC / 'v2.mp4'), '-an', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
VW, VH = 720, 900
frames = np.frombuffer(raw, np.uint8).reshape(-1, VH, VW, 3)
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{VW * UP}x{VH * UP}', '-r', str(FPS), '-i', '-',
                        '-c:v', 'libsvtav1', '-preset', '3', '-crf', '34', '-svtav1-params', 'tune=0', '-g', '30', '-pix_fmt', 'yuv420p',
                        '-movflags', '+faststart', '-an', str(OUT / 'night.mp4')], stdin=subprocess.PIPE)
for i, f in enumerate(frames):
    t = CLIP_FROM + i / FPS
    bar = max(0.0, 54 * (t - 12.9)) + (3 if t > 12.9 else 0)
    if bar > 0:
        s = (VH / 2) / (VH / 2 - bar)
        im = Image.fromarray(f)
        cw, ch = VW / s, VH / s
        im = im.crop(((VW - cw) / 2, (VH - ch) / 2, (VW + cw) / 2, (VH + ch) / 2)).resize((VW, VH), Image.BICUBIC)
        f = np.asarray(im)
    enc.stdin.write(up(f).tobytes())
enc.stdin.close()
enc.wait()

sizes = {p.name: p.stat().st_size for p in sorted(OUT.iterdir())}
print(json.dumps(sizes, indent=1), sum(sizes.values()))

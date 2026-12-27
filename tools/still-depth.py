"""Depth maps for Car edit's photos (src/styles/caredit/stills.ts), made on this computer with OpenCV.

Each photo is cut into car, ground and what stands behind: GrabCut finds the car inside a hand-set box,
and the ground rises from a hand-set line to the bottom edge. White is near. Small grey pictures, since
the shader only needs soft depth.   python tools/still-depth.py [sheet.png]
"""
import sys, cv2, numpy as np
# id: (box x0, y0, x1, y1, line where the ground starts), all on a 480 x 270 picture
CARS = {
  'gtr35': (0, 0, 430, 270, 5), 'lb-r35-red': (36, 0, 474, 260, 55), 'lw-458-red': (22, 34, 450, 244, 50),
  'lw-458-white': (32, 80, 442, 246, 180), 'lw-aventador-grey': (94, 126, 394, 256, 160), 'lw-aventador-square': (98, 130, 396, 254, 182),
  'lw-aventador-sv': (6, 6, 472, 266, 15), 'lw-r8': (88, 106, 454, 242, 185), 'r34': (42, 60, 328, 234, 118),
  'rb-gt86-blue': (106, 100, 418, 242, 165), 'rb-gt86-dust': (82, 140, 304, 222, 175), 'rb-gt86-red': (86, 52, 442, 252, 40),
  'rb-s14-bn': (32, 12, 436, 216, 105), 'ruf': (28, 28, 444, 252, 40), 'rx7-front': (16, 12, 464, 248, 125),
  'rx7-orange': (36, 48, 420, 240, 120), 'rx7-rear': (4, 52, 468, 236, 155), 'rx7-show': (6, 10, 452, 234, 60), 's2000': (8, 52, 478, 210, 160),
}
# things beside a car that GrabCut takes for part of it
NOT = {'rb-s14-bn': (130, 0, 182, 46), 'rx7-front': (345, 0, 480, 52), 'lw-aventador-sv': (80, 0, 168, 14)}
W, H = 960, 540
rows = []
for name, (x0, y0, x1, y1, line) in CARS.items():
    img = cv2.resize(cv2.imread(f'public/stills/{name}.webp'), (W, H), interpolation=cv2.INTER_AREA)
    k = W / 480
    m = np.full((H, W), cv2.GC_BGD, np.uint8)
    a, b, c, d = [int(v * k) for v in (x0, y0, x1, y1)]
    m[b:d, a:c] = cv2.GC_PR_BGD
    # the middle of the box is car; its corners are up to GrabCut
    cx, cy, rx, ry = (a + c) // 2, (b + d) // 2, (c - a) // 2, (d - b) // 2
    cv2.ellipse(m, (cx, cy), (int(rx * .96), int(ry * .9)), 0, 0, 360, cv2.GC_PR_FGD, -1)
    cv2.ellipse(m, (cx, cy + int(ry * .08)), (int(rx * .74), int(ry * .56)), 0, 0, 360, cv2.GC_FGD, -1)
    if name in NOT:
        p, q, r, s = [int(v * k) for v in NOT[name]]
        m[q:s, p:r] = cv2.GC_BGD
    cv2.grabCut(img, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    car = ((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8)
    car = cv2.morphologyEx(car, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(car)
    car = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    car = cv2.morphologyEx(car, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (45, 45)))
    # windows and wheels are car too
    cv2.drawContours(car, cv2.findContours(car, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], -1, 1, -1)
    car = cv2.dilate(car, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) # the stretch at its edge falls on the background
    ys = np.arange(H) / H
    y = line / 270
    ground = np.where(ys < y, .12 * ys / max(y, .01) * .5, .06 + .84 * (np.clip((ys - y) / (1 - y), 0, 1) ** .9))
    depth = np.repeat(ground[:, None], W, 1)
    # the car stands where its wheels are: the depth of the ground under it, column by column
    cols = np.where(car.any(0))[0]
    foot = np.array([np.max(np.where(car[:, i])[0]) for i in cols])
    near = np.interp(np.arange(W), cols, ground[np.clip(foot, 0, H - 1)])
    near = cv2.GaussianBlur(near.astype(np.float32)[None], (0, 0), 70)[0]
    soft = cv2.GaussianBlur(car.astype(np.float32), (0, 0), 3)
    body = np.clip(near[None, :] + .1, 0, 1) * np.ones((H, 1)) - .16 * np.clip((foot.max() / H - ys) * 1.2, 0, 1)[:, None] # its roof is a little further than its nose
    depth = depth * (1 - soft) + np.maximum(body, depth) * soft
    out = cv2.resize((np.clip(depth, 0, 1) * 255).astype(np.uint8), (384, 216), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'public/stills/depth/{name}.webp', out, [cv2.IMWRITE_WEBP_QUALITY, 82])
    rows.append(np.hstack([cv2.resize(np.where(car[..., None] > 0, img, img // 5), (320, 180)), cv2.cvtColor(cv2.resize(out, (320, 180)), cv2.COLOR_GRAY2BGR)]))
if len(sys.argv) > 1:
    while len(rows) % 3: rows.append(np.zeros_like(rows[0]))
    cv2.imwrite(sys.argv[1], np.vstack([np.hstack(rows[i:i + 3]) for i in range(0, len(rows), 3)]))

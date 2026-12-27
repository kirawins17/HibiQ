"""The installer's own pictures (src-tauri/nsis-hooks.nsh shows them): HibiQ's wordmark whose Q lights up now and
then, as silent clips Windows can play by itself (RLE, 8 bit), and the picture beside "Finished".
    python tools/installer-art.py       (Pillow, numpy and ffmpeg)"""
import subprocess, tempfile, pathlib
import numpy as np
from PIL import Image, ImageFilter
root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'build' / 'installer'
BG = np.array([11, 7, 8], float)  # the same dark as in nsis-hooks.nsh (BANNER)
FPS, N = 20, 72  # 3.6 s: the Q swells and fades in the first half, then rests
logo = Image.open(root / 'public/brand/hibiq-logo-640.webp').convert('RGBA')

def clip(scale, name):
    w, h = round(340 * scale) // 4 * 4, round(120 * scale) // 4 * 4
    lw = round(290 * scale); lh = round(lw * logo.height / logo.width)
    pic = Image.new('RGBA', (w, h)); pic.alpha_composite(logo.resize((lw, lh), Image.LANCZOS), ((w - lw) // 2, (h - lh) // 2))
    a = np.asarray(pic, float); alpha = a[..., 3:] / 255
    base = BG * (1 - alpha) + a[..., :3] * alpha
    red = np.clip((a[..., 0] - np.maximum(a[..., 1], a[..., 2])) / 160, 0, 1) * alpha[..., 0]
    red[:, : round((w - lw) / 2 + lw * .60)] = 0  # the Q only, not the red dashes on the left
    red[round(h * .72):, :round((w - lw) / 2 + lw * .70)] = 0
    m = Image.fromarray((red * 255).astype('uint8'))
    halo = sum(np.asarray(m.filter(ImageFilter.GaussianBlur(r * scale)), float) / 255 * k for r, k in ((3, .9), (9, 1.3), (20, 1.6)))
    edge = np.minimum.reduce([np.minimum(np.arange(w), np.arange(w)[::-1])[None, :].repeat(h, 0), np.minimum(np.arange(h), np.arange(h)[::-1])[:, None].repeat(w, 1)]) / (12 * scale)
    halo *= np.clip(edge, 0, 1)  # it has gone out before the edge of the clip
    with tempfile.TemporaryDirectory() as t:
        for i in range(N):
            x = i / N * 2
            g = np.sin(np.pi * x) ** 2 if x < 1 else 0
            f = base + halo[..., None] * np.array([255, 34, 40]) * g + red[..., None] * np.array([40, 70, 66]) * g
            Image.fromarray(np.clip(f, 0, 255).astype('uint8')).save(f'{t}/{i:03}.png')
        subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-framerate', str(FPS), '-i', f'{t}/%03d.png', '-filter_complex', 'split[a][b];[a]palettegen=max_colors=255:reserve_transparent=0[p];[b][p]paletteuse=dither=none', '-c:v', 'msrle', '-pix_fmt', 'pal8', '-g', '12', '-an', str(out / name)], check=True)
clip(1, 'q-100.avi'); clip(1.5, 'q-150.avi')

# beside "Finished": height lines in the dark, like the start page
W, H = 328, 628
y, x = np.mgrid[0:H, 0:W].astype(float)
z = 1.5 * np.exp(-(((x - 235) / 120) ** 2 + ((y - 300) / 150) ** 2)) + np.exp(-(((x - 30) / 110) ** 2 + ((y - 520) / 160) ** 2)) + .25 * np.sin(x / 70 + y / 130)
v = z * 7; d = np.abs(v - np.round(v)) / (np.hypot(*np.gradient(v)) + 1e-6)
line = np.clip(1.6 - d, 0, 1)[..., None]
heat = np.clip(1 - np.hypot((x - W) / 260, (y - H) / 420), 0, 1)[..., None] ** 1.6
img = BG + heat * np.array([150, 16, 24]) + line * np.array([92, 40, 40])
Image.fromarray(np.clip(img, 0, 255).astype('uint8')).resize((164, 314), Image.LANCZOS).save(out / 'side.bmp')

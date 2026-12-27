# python tests/sheet.py out.png cols in1.png in2.png ...   a contact sheet
import sys
from PIL import Image
out, n, fs = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
ims = [Image.open(f).convert('RGB') for f in fs]; w = max(i.size[0] for i in ims); h = max(i.size[1] for i in ims)
s = Image.new('RGB', (w * n, h * -(-len(ims) // n)))
for k, i in enumerate(ims): s.paste(i, (k % n * w, k // n * h))
s.thumbnail((1700, 1700)); s.save(out)

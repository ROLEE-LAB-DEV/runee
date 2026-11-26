# 머리·어깨 확대(분홍 바탕): python art/전신/도구/kit_crop.py <kit> <출력 jpg> <id ...>
import sys
from PIL import Image
import numpy as np
kit, out = sys.argv[1], sys.argv[2]
import os; sys.path.insert(0, os.path.dirname(__file__)); import kits; DD = kits.cfg(kit)['dir']
tiles = []
for i in sys.argv[3:]:
    im = Image.open(f'{DD}앱용/{i}-{kit}.webp').convert('RGBA'); a = np.asarray(im)[..., 3] > 127; ys, xs = np.nonzero(a); top = ys.min(); cx = int(np.median(xs[ys < top + 300]))
    bg = Image.new('RGBA', (300, 400), (255, 0, 255, 255)); bg.alpha_composite(im.crop((cx - 150, top - 5, cx + 150, top + 395))); tiles.append(bg.convert('RGB'))
c = Image.new('RGB', (300 * len(tiles), 400))
for k, t in enumerate(tiles): c.paste(t, (300 * k, 0))
c.save(out, quality=88)

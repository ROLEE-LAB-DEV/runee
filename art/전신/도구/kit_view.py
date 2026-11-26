# -*- coding: utf-8 -*-
# 한 벌 점검 그림: python art/전신/도구/kit_view.py <race|halfzip> <출력 png> <id ...>  (각 id: 그림 | 옷 지도(상의 빨강·하의 초록·신발 파랑) | 머리·피부 지도(머리 빨강·피부 초록))
import sys
import numpy as np
from PIL import Image
kit = sys.argv[1]; sf = kit; import os; sys.path.insert(0, os.path.dirname(__file__)); import kits; A = kits.cfg(kit)['dir'] + '앱용/'
out = sys.argv[2]; rows = []
for i in sys.argv[3:]:
    base = Image.open(f'{A}{i}-{sf}.webp').convert('RGBA')
    cl = np.asarray(Image.open(f'{A}{i}-{sf}-cloth.webp').convert('RGB')).astype(float) / 255
    mk = np.asarray(Image.open(f'{A}{i}-{sf}-mask.webp').convert('RGB')).astype(float) / 255
    b = np.asarray(base)[..., :3].astype(float)
    v1 = b * 0.4 + np.stack([cl[..., 0] * 220, cl[..., 1] * 220, cl[..., 2] * 220], -1) * 0.7
    v2 = b * 0.3 + np.stack([mk[..., 0] * 255, mk[..., 1] * 255, mk[..., 1] * 0], -1) * 0.8
    row = []
    for im in (base, Image.fromarray(np.clip(v1, 0, 255).astype(np.uint8)).convert('RGBA'), Image.fromarray(np.clip(v2, 0, 255).astype(np.uint8)).convert('RGBA')):
        bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im); row.append(bg.convert('RGB'))
    rows.append(row)
W = max(sum(t.width for t in r) for r in rows); c = Image.new('RGB', (W, sum(r[0].height for r in rows)), (255, 255, 255)); y = 0
for r in rows:
    x = 0
    for t in r: c.paste(t, (x, y)); x += t.width
    y += r[0].height
c.save(out); print(c.size)

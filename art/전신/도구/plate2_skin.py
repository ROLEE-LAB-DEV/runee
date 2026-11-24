# -*- coding: utf-8 -*-
# 합성 그림에 피부 3색 칠하기 → 머리·목 확대 모음: python art/전신/도구/plate2_skin.py
import sys, os
sys.path.insert(0, 'art/전신/도구')
import numpy as np
from PIL import Image
import recolor as R
B = 'art/전신/몸판시범2/'; G = (0, 177, 64)
os.makedirs(B + '점검', exist_ok=True)
tiles = []
for pk, box in (('1-stand', (250, 0, 750, 560)), ('5-run', (300, 0, 800, 560))):
    for p in ('long-straight', 'ponytail', 'short-curly'):
        im = np.asarray(Image.open(f'{B}합성/{p}-{pk}.png').convert('RGBA'))
        hm, sk, lab = R.masks(im)
        row = []
        for s in ('s1', 's2', 's3'):
            out = R.paint(im, hm, sk, lab, 'black', s, 's1')
            out = Image.fromarray(out) if isinstance(out, np.ndarray) else out
            bg = Image.new('RGBA', out.size, G + (255,)); bg.alpha_composite(out.convert('RGBA'))
            row.append(bg.convert('RGB').crop(box).resize((300, 336)))
        tiles.append(row)
W = Image.new('RGB', (900, 336 * 6))
for i, row in enumerate(tiles):
    for j, t in enumerate(row): W.paste(t, (j * 300, i * 336))
W.save(B + '점검/피부3색.png')

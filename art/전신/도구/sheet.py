# -*- coding: utf-8 -*-
# 모음표: python art/전신/도구/sheet.py <출력.png> <높이> <그림>...
import sys
from PIL import Image
out, h = sys.argv[1], int(sys.argv[2])
ims = []
for p in sys.argv[3:]:
    im = Image.open(p).convert('RGBA')
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    ims.append(im)
W = sum(i.width for i in ims) + 8 * (len(ims) + 1)
s = Image.new('RGBA', (W, h + 16), (235, 235, 235, 255))
x = 8
for im in ims:
    s.alpha_composite(im, (x, 8)); x += im.width + 8
s.convert('RGB').save(out)

# -*- coding: utf-8 -*-
"""빠른 눈 검사: 참고(지금) | 새 그림 쌍을 한 장에. python 도구/pair.py 출력.jpg 새id=참고id ..."""
import sys
from PIL import Image
out, pairs = sys.argv[1], sys.argv[2:]
cells = []
for p in pairs:
    n, r = p.split('=')
    a = Image.open(f'참고/{r}.jpg').convert('RGB').resize((341, 512))
    b = Image.open(f'원본/{n}-1-stand.png').convert('RGB').resize((341, 512))
    cells += [a, b]
t = Image.new('RGB', (341 * len(cells), 512), 'white')
for i, c in enumerate(cells): t.paste(c, (341 * i, 0))
t.save(out, quality=85)

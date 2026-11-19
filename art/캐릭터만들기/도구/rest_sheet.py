# -*- coding: utf-8 -*-
"""쉬는 자세 원본 20장 한눈에 (조립시험/쉬는자세-원본.png)"""
from pathlib import Path
from PIL import Image
B = Path('art/캐릭터만들기/몸')
c = Image.new('RGB', (10 * 140, 2 * 210), 'white')
i = 0
for b in ('', 'f-'):
    for t in ('round', 'slim'):
        for s in range(1, 6):
            p = B / f'{b}{t}-{s}-rest.png'
            if p.exists():
                im = Image.open(p).convert('RGB'); im.thumbnail((140, 210)); c.paste(im, ((i % 10) * 140, (i // 10) * 210))
            i += 1
c.save('art/캐릭터만들기/조립시험/쉬는자세-원본.png')

# -*- coding: utf-8 -*-
"""얼굴 변형 한눈에: 헤어마다 기본·f2·f3"""
from pathlib import Path
from PIL import Image
H = Path('art/캐릭터만들기/머리')
hs = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
c = Image.new('RGB', (3 * 180, len(hs) * 220), 'white')
for j, h in enumerate(hs):
    for i, f in enumerate([H / f'{h}.png', H / '얼굴' / f'{h}-f2.png', H / '얼굴' / f'{h}-f3.png']):
        if f.exists():
            im = Image.open(f).convert('RGB'); im.thumbnail((180, 220)); c.paste(im, (i * 180, j * 220))
c.save(Path('art/캐릭터만들기/조립시험/얼굴-원본.png'))

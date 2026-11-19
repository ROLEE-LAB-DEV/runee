# -*- coding: utf-8 -*-
"""몸/이전2/ 와 몸/ 의 같은 이름 그림을 위(이전)·아래(지금)로 나란히"""
from pathlib import Path
from PIL import Image
B = Path('art/캐릭터만들기/몸')
fs = sorted(p.name for p in (B / '이전2').glob('*.png'))
c = Image.new('RGB', (len(fs) * 130, 2 * 200), 'white')
for i, f in enumerate(fs):
    for j, p in enumerate([B / '이전2' / f, B / f]):
        im = Image.open(p).convert('RGB'); im.thumbnail((130, 200)); c.paste(im, (i * 130, j * 200))
c.save('art/캐릭터만들기/조립시험/다시그림-전후.png')
print(fs)

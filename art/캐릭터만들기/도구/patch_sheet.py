# -*- coding: utf-8 -*-
"""머리 + 얼굴 변형 + 덧그림 조합 한눈에 (조립시험/머리-얼굴-덧그림.png)"""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[3]
A = ROOT / 'app' / 'assets' / 'character' / 'head'
P = json.loads((ROOT / 'app' / 'character' / 'parts.json').read_text(encoding='utf-8'))
F = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 15)


def head(h, face='f1', patches=()):
    im = Image.open(A / (f'{h}.png' if face == 'f1' else f'{h}--{face}.png')).convert('RGBA')
    for k in patches:
        if (A / f'{h}.{k}.png').exists():
            im.alpha_composite(Image.open(A / f'{h}.{k}.png').convert('RGBA'))
    return im


cols = [('f1', ()), ('f2', ()), ('f3', ()), ('f2', ('glasses',)), ('f3', ('stubble',)), ('f2', ('stubble', 'glasses')),
        ('f1', ('cap',)), ('f2', ('headband',)), ('f3', ('sunglasses',))]
hs = sorted(P['heads'])
cw, ch = 170, 200
sh = Image.new('RGB', (cw * len(cols), (ch + 20) * len(hs) + 24), (60, 110, 80))
d = ImageDraw.Draw(sh)
for i, (f, ps) in enumerate(cols):
    d.text((i * cw + 4, 2), f + ('+' + '+'.join(ps) if ps else ''), fill='white', font=F)
for j, h in enumerate(hs):
    for i, (f, ps) in enumerate(cols):
        if ps and not all(p in P['heads'][h]['patches'] for p in ps):
            continue
        im = head(h, f, ps); im.thumbnail((cw - 6, ch - 6))
        sh.paste(im, (i * cw + 3, 24 + j * (ch + 20)), im)
    d.text((4, 24 + j * (ch + 20) + ch), h, fill='white', font=F)
sh.save(ROOT / 'art' / '캐릭터만들기' / '조립시험' / '머리-얼굴-덧그림.png')

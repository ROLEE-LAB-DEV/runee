# -*- coding: utf-8 -*-
"""톤샘플 한눈에 그림. python art/톤샘플/sheets.py [기준|체형|T0..T8|전부]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
D = Path(__file__).parent
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 26)
NAMES = {'T0': '지금 그대로', 'T1': '부드러운 무광', 'T2': '동화책 붓칠 3D', 'T3': '선명한 그래픽 3D', 'T4': '말랑한 비율',
         'T5': '우리 동네 러너', 'T6': '에너지 스포츠', 'T7': '노을 파스텔', 'T8': '극장 한 장면'}
KINDS = ['기준', '살찐쪽', '마른쪽', '달리기']


def tile(p, w, h):
    im = Image.open(p).convert('RGB'); im.thumbnail((w, h), Image.LANCZOS)
    c = Image.new('RGB', (w, h), (245, 240, 232)); c.paste(im, ((w - im.width) // 2, (h - im.height) // 2)); return c


def grid(cells, cols, w, h, out):
    rows = (len(cells) + cols - 1) // cols
    sh = Image.new('RGB', (cols * (w + 8) + 8, rows * (h + 44) + 8), 'white'); d = ImageDraw.Draw(sh)
    for i, (label, p) in enumerate(cells):
        x, y = 8 + (i % cols) * (w + 8), 8 + (i // cols) * (h + 44)
        d.text((x + 4, y), label, fill=(40, 30, 20), font=F)
        if p and p.exists(): sh.paste(tile(p, w, h), (x, y + 38))
        elif p: d.text((x + 10, y + 60), '(아직 없음)', fill=(150, 150, 150), font=F)
    sh.save(D / out)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else '기준'
    if what in ('기준', '전부'):
        grid([(f'{t} {NAMES[t]}', D / f'{t}-기준.png') for t in NAMES], 3, 600, 400, '한눈에-기준.png')
    if what in ('체형', '전부'):
        cells = []
        for t in NAMES:
            cells += [(f'{t} {NAMES[t]} · 살찐쪽', D / f'{t}-살찐쪽.png'), (f'{t} · 마른쪽', D / f'{t}-마른쪽.png')]
        grid(cells, 4, 480, 320, '한눈에-체형.png')
    for t in NAMES:
        if what in (t, '전부'):
            grid([(f'{t} {NAMES[t]} · {k}', D / f'{t}-{k}.png') for k in KINDS], 4, 480, 320, f'한눈에-{t}.png')

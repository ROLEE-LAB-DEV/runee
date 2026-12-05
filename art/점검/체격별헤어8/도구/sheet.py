# -*- coding: utf-8 -*-
"""검사 모음판: 인물마다 한 줄(서기 1~5, 달리기 1~5). python 도구/sheet.py [원본|앱용] → 로그/_모음-남성형.jpg, _모음-여성형.jpg"""
import sys, os
sys.path.insert(0, '도구'); from night import SLOT
from PIL import Image, ImageDraw, ImageFont
src = sys.argv[1] if len(sys.argv) > 1 else '원본'
F = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 16)
CW, CH = 120, 180
for title, pre in (('남성형', False), ('여성형', True)):
    ppl = [n for n in SLOT if n.startswith('f-') == pre]
    t = Image.new('RGB', (150 + CW * 10, CH * len(ppl)), (235, 235, 235)); d = ImageDraw.Draw(t)
    for r, n in enumerate(ppl):
        d.text((4, r * CH + 80), n, font=F, fill=(0, 0, 0))
        for c, (p, s) in enumerate([(p, s) for p in ('stand', 'run') for s in range(1, 6)]):
            f = f'{src}/{n}-{s}-{p}.' + ('png' if src == '원본' else 'webp')
            if not os.path.exists(f): continue
            im = Image.open(f).convert('RGBA'); bg = Image.new('RGBA', im.size, (235, 235, 235, 255)); bg.alpha_composite(im)
            im = bg.convert('RGB'); im.thumbnail((CW, CH)); t.paste(im, (150 + c * CW, r * CH))
    t.save(f'로그/_모음-{title}.jpg', quality=85)

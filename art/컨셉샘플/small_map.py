# -*- coding: utf-8 -*-
"""달리기 그림 12장을 배경 지우고 높이 96픽셀로 줄여 지도 그림 위에 얹는다 → 작게-지도위.png, 한눈에-달리기.png"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'art' / '캐릭터만들기' / '도구'))
from bg import remove_bg_body
D = Path(__file__).parent
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 18)
mapimg = sys.argv[1]
IDS = sys.argv[2:] or [f'S{i + 1}' for i in range(12)]
TAG = '-상위8' if sys.argv[2:] else ''
base = Image.open(mapimg).convert('RGB'); base = base.crop((0, int(base.height * .25), base.width, int(base.height * .55)))  # 지도 부분
W = len(IDS) * 120 + 20
bg = base.resize((W, round(base.height * W / base.width)))
if bg.height < 260:
    bg = base.resize((round(base.width * 260 / base.height), 260)).crop((0, 0, W, 260))
bg = bg.crop((0, 0, W, 260))
d = ImageDraw.Draw(bg)
run_cells = []
for i, s in enumerate(IDS):
    im = remove_bg_body(D / f'{s}-달리기.png')
    run_cells.append(im)
    t = im.resize((max(1, round(im.width * 96 / im.height)), 96), Image.LANCZOS)
    x = 10 + i * 120 + (120 - t.width) // 2
    bg.paste(t, (x, 120), t)
    d.rectangle((10 + i * 120 + 30, 228, 10 + i * 120 + 90, 252), fill=(255, 255, 255))
    d.text((10 + i * 120 + 40, 228), s, fill=(30, 30, 30), font=F)
bg.save(D / f'작게-지도위{TAG}.png')
sh = Image.new('RGB', (6 * 260, ((len(IDS) + 5) // 6) * 300), 'white')
for i, im in enumerate(run_cells):
    t = im.copy(); t.thumbnail((250, 280))
    sh.paste(t, ((i % 6) * 260 + (260 - t.width) // 2, (i // 6) * 300 + 10), t)
    ImageDraw.Draw(sh).text(((i % 6) * 260 + 6, (i // 6) * 300 + 270), IDS[i], fill='black', font=F)
sh.save(D / f'한눈에-달리기{TAG}.png')

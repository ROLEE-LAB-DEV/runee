# -*- coding: utf-8 -*-
"""달리기 컷 견줌판: 줄마다 <인물>-<단계>의 첫 컷(앱 -run) · 가운데(run-mid) · 둘째(run2) · 가운데 · (4박 순서).
python -I art/점검/체격별헤어8/도구/cut_sheet.py <출력.jpg> <인물-단계> [<인물-단계> ...]   예: round-side-part-1"""
import sys, os
from PIL import Image, ImageDraw
APP = 'app/assets/character/whole/'; O = os.environ.get('CUT_OUT', 'art/전신/달리기2컷/앱용-전체/')
out, keys = sys.argv[1], sys.argv[2:]
H = 300; rows = []
for k in keys:
    ims = [Image.open(f'{APP}{k}-run.webp').convert('RGBA')] + [Image.open(f'{O}{k}-{c}.webp').convert('RGBA') if os.path.exists(f'{O}{k}-{c}.webp') else Image.new('RGBA', (10, 10)) for c in ('run-mid', 'run2')]
    tiles = []
    for im in ims:
        bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im)
        w = round(im.width * H / im.height); t = bg.convert('RGB').resize((w, H), Image.LANCZOS)
        ImageDraw.Draw(t).line([(0, H - 6), (w, H - 6)], fill=(200, 60, 60))      # 첫 컷 발바닥 높이 비교용 줄
        tiles.append(t)
    rows.append(tiles)
W = max(sum(t.width for t in r) for r in rows)
sh = Image.new('RGB', (W, H * len(rows)), 'white')
for n, r in enumerate(rows):
    x = 0
    for t in r: sh.paste(t, (x, n * H)); x += t.width
sh.save(out, quality=84); print(out, sh.size)

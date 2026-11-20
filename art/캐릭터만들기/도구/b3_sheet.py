# -*- coding: utf-8 -*-
"""B3 1차 그림 모음 → art/캐릭터만들기/B3-1차-한눈에.png (앱에 넣은 WebP를 그대로 모은다)"""
from pathlib import Path
from PIL import Image, ImageDraw
ROOT = Path(__file__).resolve().parents[3]
PET = ROOT / 'app/assets/character/pet'
BAD = ROOT / 'app/assets/badges'
BG = (214, 232, 222, 255)
rows = []
for st in ('baby', 'young', 'adult'):
    for w in ('', '-bandana-red', '-bandana-yellow'):
        names = [f'pet-dog-{st}{w}-run-{i}' for i in range(1, 9)] + [f'pet-dog-{st}{w}-stand']
        rows.append([Image.open(PET / f'{n}.webp').convert('RGBA') for n in names])
H = 130
W = 9 * 170 + 20
ids_b = ['badge-steady-1', 'badge-steady-2', 'badge-steady-3', 'badge-volume-1', 'badge-volume-2', 'badge-volume-3',
         'badge-week-4', 'badge-km-50', 'hidden-seven-days', 'hidden-first-goal', 'hidden-locked']
ids_m = ['medal-first-podium', 'medal-first-win', 'medal-course-river-5k', 'medal-course-hill-5k', 'medal-course-final-hill-10k']
total_h = len(rows) * (H + 10) + 260 + 2 * 120 + 40
c = Image.new('RGBA', (W, total_h), BG)
y = 10
# 모습별 크기 차이를 보이게: 아기 0.72, 어린 0.86, 다 큰 1 (앱 권장 배율)
scale = {'baby': 0.72, 'young': 0.86, 'adult': 1.0}
for k, row in enumerate(rows):
    st = ('baby', 'young', 'adult')[k // 3]
    h = round(H * scale[st])
    x = 10
    for im in row:
        g = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
        c.alpha_composite(g, (x, y + H - h)); x += 170
    y += H + 10
nap = Image.open(PET / 'pet-dog-nap.webp').convert('RGBA')
g = nap.resize((round(nap.width * 240 / nap.height), 240), Image.LANCZOS)
c.alpha_composite(g, (10, y)); y += 260
for ids in (ids_b, ids_m):
    x = 10
    for i in ids:
        b = Image.open(BAD / f'{i}-s.webp').convert('RGBA')
        c.alpha_composite(b, (x, y)); x += 120
    y += 120
c.convert('RGB').save(ROOT / 'art/캐릭터만들기/B3-1차-한눈에.png', optimize=True)
print(c.size)

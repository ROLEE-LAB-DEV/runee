# -*- coding: utf-8 -*-
"""B3 2차 모음 → art/캐릭터만들기/B3-2차-한눈에.png + 펫별 달리기 GIF (앱 WebP를 그대로 모은다). 또 모든 경로가 있는지 확인"""
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parents[3]
PET = ROOT / 'app/assets/character/pet'; BAD = ROOT / 'app/assets/badges'; ITM = ROOT / 'app/assets/items'; UI = ROOT / 'app/assets/ui'
BG = (214, 232, 222, 255)
ST = ('baby', 'young', 'adult'); SC = {'baby': 0.72, 'young': 0.86, 'adult': 1.0}
WEARS = ['', '-bandana-red', '-bandana-yellow', '-bandana-buddy', '-vest']
RUN = [f'run-{i}' for i in range(1, 9)] + ['stand']; CAT = ['stand', 'sit', 'greet-1', 'greet-2']
missing = []
def load(n):
    p = PET / f'{n}.webp'
    if not p.exists(): missing.append(n); return Image.new('RGBA', (10, 10))
    return Image.open(p).convert('RGBA')
H = 120
rows = []
for kind in ('corgi', 'cat', 'dog'):
    for st in ST:
        for w in WEARS:
            if kind == 'dog' and w in ('', '-bandana-red', '-bandana-yellow'): continue   # 1차에 있음
            rows.append((st, [load(f'pet-{kind}-{st}{w}-{p}') for p in (CAT if kind == 'cat' else RUN)]))
ids_b = ['badge-week-12', 'badge-week-26', 'badge-km-200', 'badge-km-500', 'hidden-back-again', 'hidden-morning', 'hidden-pet-30', 'hidden-share-10', 'hidden-all-courses', 'hidden-new-year']
ids_i = ['acc-dawn-cap', 'acc-seven-band', 'acc-newyear-band']
for i in ids_b:
    if not (BAD / f'{i}.webp').exists(): missing.append(i)
W = 9 * 160 + 20
frame = Image.open(UI / 'frame-dawn.webp').convert('RGBA')
total = len(rows) * (H + 8) + 250 + 120 * 2 + 20 + 420
c = Image.new('RGBA', (W, total), BG); y = 8
for st, row in rows:
    h = round(H * SC[st]); x = 10
    for im in row:
        g = im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS); c.alpha_composite(g, (x, y + H - h)); x += 160
    y += H + 8
x = 10
for n in ('pet-corgi-nap', 'pet-cat-nap'):
    im = load(n); g = im.resize((round(im.width * 230 / im.height), 230), Image.LANCZOS); c.alpha_composite(g, (x, y)); x += g.width + 20
y += 250
x = 10
for i in ids_b:
    c.alpha_composite(Image.open(BAD / f'{i}-s.webp').convert('RGBA'), (x, y)); x += 120
y += 120; x = 10
for i in ids_i:
    c.alpha_composite(Image.open(ITM / f'{i}-s.webp').convert('RGBA'), (x, y)); x += 120
fr = frame.resize((round(frame.width * 400 / frame.height), 400), Image.LANCZOS)
c.alpha_composite(fr, (x + 40, y - 120)) if False else None
y += 130
c.alpha_composite(fr, (10, y))
c.convert('RGB').save(ROOT / 'art/캐릭터만들기/B3-2차-한눈에.png', optimize=True)
print(c.size, '없는 파일', missing)
# 달리기 GIF (펫마다, 높이 130, 컷 사이 흔들림 확인)
for kind in ('corgi', 'dog'):
    fs = [Image.open(PET / f'pet-{kind}-adult{"-vest" if kind=="dog" else ""}-run-{i}.webp').convert('RGBA') for i in range(1, 9)]
    hh = 130; fs = [f.resize((round(f.width * hh / f.height), hh), Image.LANCZOS) for f in fs]
    w = max(f.width for f in fs)
    out = []
    for f in fs:
        b = Image.new('RGBA', (w + 20, hh + 10), BG); b.alpha_composite(f, (10, 5)); out.append(b.convert('P', palette=Image.ADAPTIVE))
    out[0].save(ROOT / f'art/캐릭터만들기/B3-2차/달리기-{kind}.gif', save_all=True, append_images=out[1:], duration=90, loop=0)
# 고양이: 앉아 기다리기 → 마중 두 컷 (달리지 않는다)
seq = ['sit', 'greet-1', 'greet-2', 'greet-1']
fs = [Image.open(PET / f'pet-cat-adult-{p}.webp').convert('RGBA') for p in seq]
fs = [f.resize((round(f.width * 130 / f.height), 130), Image.LANCZOS) for f in fs]
w = max(f.width for f in fs)
out = []
for f in fs:
    b = Image.new('RGBA', (w + 20, 140), BG); b.alpha_composite(f, (10 + (w - f.width) // 2, 5)); out.append(b.convert('P', palette=Image.ADAPTIVE))
out[0].save(ROOT / 'art/캐릭터만들기/B3-2차/마중-cat.gif', save_all=True, append_images=out[1:], duration=400, loop=0)

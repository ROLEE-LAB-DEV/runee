# -*- coding: utf-8 -*-
"""A7 새 품종 모음 → art/캐릭터만들기/품종-한눈에.png (앱 WebP를 그대로 모은다. 품종마다 한 줄: 달리기 8 + 서 있기 + 낮잠, 고양이는 네 자세 + 낮잠).
위쪽 절반은 밝은 배경, 아래 줄은 어두운 배경에 서 있기·낮잠만(흰 털 가장자리 확인). 모든 파일이 열리는지도 센다."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[3]
PET = ROOT / 'app/assets/character/pet'
font = ImageFont.truetype('malgun.ttf', 16)
DOGS = ['maltese', 'shiba', 'jindo', 'labrador', 'poodle', 'collie', 'greyhound', 'samoyed']
CATS = ['russian-blue', 'cat-cheese', 'cat']
H = 120
rows = []
for b in DOGS: rows.append((b, [f'pet-{b}-adult-run-{i}' for i in range(1, 9)] + [f'pet-{b}-adult-stand', f'pet-{b}-nap']))
for b in CATS: rows.append((b, [f'pet-{b}-adult-{p}' for p in ('stand', 'sit', 'greet-1', 'greet-2')] + [f'pet-{b}-nap']))
missing = []
def load(n):
    p = PET / f'{n}.webp'
    try: im = Image.open(p).convert('RGBA'); im.load(); return im
    except Exception: missing.append(n); return None
W = 140 + 9 * 175 + 300
sheet = Image.new('RGB', (W, (H + 14) * len(rows) * 2 + 20), (230, 240, 232)); dr = ImageDraw.Draw(sheet)
for half, bg in ((0, (230, 240, 232)), (1, (52, 62, 74))):
    y0 = half * (H + 14) * len(rows)
    dr.rectangle((0, y0, W, y0 + (H + 14) * len(rows)), fill=bg)
    for r, (b, names) in enumerate(rows):
        y = y0 + r * (H + 14) + 7
        dr.text((8, y + H // 2 - 8), b, fill=(40, 40, 40) if half == 0 else (230, 230, 230), font=font)
        x = 140
        for n in names:
            im = load(n)
            if im is None: x += 175; continue
            im = im.resize((max(1, round(im.width * H / im.height)), H), Image.LANCZOS)
            sheet.paste(im, (x, y), im); x += im.width + 8
out = ROOT / 'art/캐릭터만들기/품종-한눈에.png'
sheet.save(out)
print(out.name, sheet.size, '열리지 않거나 없는 파일', sorted(set(missing)))

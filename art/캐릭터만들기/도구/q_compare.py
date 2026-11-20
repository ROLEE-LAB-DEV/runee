# 품질 올리기 비교 그림 (2026-11-20). 프로젝트 맨 위에서: python art/캐릭터만들기/도구/q_compare.py
#  1) 견본 배경 지우기 → 품질올리기/견본/*-투명.png
#  2) 목-비교.png : 지금(v1) / 코드로 고침(v2) / 한 장 완성(나) — 크게(목 확대) · 작게(260·120·56)
#  3) 펫-톤-비교.png : 사람 옆의 지금 믹스견 ↔ T5 결 믹스견 — 크게 · 홈 크기 · 작게
import os, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(__file__))
from bg import remove_bg_body, remove_bg_gc
Q = 'art/캐릭터만들기/품질올리기'; S = f'{Q}/견본'; C = f'{Q}/캡처'
font = ImageFont.truetype('malgun.ttf', 20); small = ImageFont.truetype('malgun.ttf', 15)
BG = (255, 236, 220, 255)

def cut(name, fn):
    out = f'{S}/{name}-투명.png'
    if not os.path.exists(out): fn(f'{S}/{name}.png').save(out)
    return Image.open(out).convert('RGBA')
A = cut('A-한장-short-up-round-2', remove_bg_body)
B = cut('B-한장-ponytail-f-slim-1', remove_bg_body)
DOG = cut('C-믹스견-T5결', remove_bg_gc)

def flat(im, bg=BG):
    b = Image.new('RGBA', im.size, bg); b.alpha_composite(im); return b
def fit_h(im, h): return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
def pad_to_frame(fig):
    # 앱 조립 그림과 같은 틀(위 20%·옆 16% 여백)로
    h = round(fig.height / 0.98); W = round(fig.width * 1.25)
    o = Image.new('RGBA', (W, round(fig.height * 1.2)), (0, 0, 0, 0)); o.alpha_composite(fig, ((W - fig.width) // 2, o.height - fig.height)); return o
def neck_crop(im, top=0.10, h=0.30):
    # 그림(틀 포함) 안에서 얼굴·목·가슴 부분
    bb = im.getbbox(); x0, y0, x1, y1 = bb; H = y1 - y0
    cy0 = y0 + int(H * top); side = int(H * h); cx = (x0 + x1) // 2
    return im.crop((cx - side // 2, cy0, cx + side // 2, cy0 + side))

# ---- 2) 목 비교
rows = [('짧은 올림머리 · 살찐 쪽 2단계', 'short-up_round-2-stand', A), ('높은 포니테일 · 마른 쪽 1단계(몸 모양 2)', 'ponytail_f-slim-1-stand', B)]
cols = ['지금(조립 v1)', '코드로 고침(조립 v2)', '한 장 완성(나)']
CW = 330; SM = [260, 120, 56]
rowH = CW + 360
sheet = Image.new('RGB', (40 + CW * 3 + 60, 60 + rowH * len(rows)), (246, 240, 232)); dr = ImageDraw.Draw(sheet)
dr.text((20, 14), '목 이음새 — 크게(목 확대)와 작게(높이 260·120·56, 폰 화면 3배 픽셀로 그린 뒤 줄임)', fill=(50, 40, 30), font=font)
for r, (label, key, one) in enumerate(rows):
    y = 60 + r * rowH
    dr.text((20, y), label, fill=(50, 40, 30), font=font)
    figs = [Image.open(f'{C}/v1-전체-{key}.png').convert('RGBA'), Image.open(f'{C}/v2-전체-{key}.png').convert('RGBA'), pad_to_frame(one)]
    for c, fig in enumerate(figs):
        x = 20 + c * (CW + 20)
        dr.text((x, y + 30), cols[c], fill=(90, 70, 60), font=small)
        nc = neck_crop(fig).resize((CW, CW), Image.LANCZOS)
        sheet.paste(flat(nc).convert('RGB'), (x, y + 52))
        sx = x
        for hh in SM:
            im = fit_h(fit_h(fig, hh * 3), hh)          # 3배로 그린 것을 화면 크기로 줄여 보이는 모습(대략)
            im = fit_h(fig, hh)
            sheet.paste(flat(im).convert('RGB'), (sx, y + 60 + CW)); sx += im.width + 8
sheet.save(f'{Q}/목-비교.png'); print('목-비교.png', sheet.size)

# ---- 3) 펫 톤 비교: 사람(조립 v2 short-up) + 펫
human = Image.open(f'{C}/v2-전체-short-up_round-2-stand.png').convert('RGBA')
old = Image.open('app/assets/character/pet/pet-dog-adult-stand.webp').convert('RGBA')
hb = human.crop(human.getbbox()); ob = old.crop(old.getbbox()); nb = DOG.crop(DOG.getbbox())
def pair(dog, H):
    h = fit_h(hb, H); d = fit_h(dog, round(H * 0.36))
    o = Image.new('RGBA', (h.width + d.width + 10, H), (0, 0, 0, 0)); o.alpha_composite(h, (0, 0)); o.alpha_composite(d, (h.width + 10, H - d.height)); return o
big = 620; homes = [260, 120]
cw = max(pair(ob, big).width, pair(nb, big).width) + 30
sheet = Image.new('RGB', (40 + cw * 2, 120 + big + 300), (246, 240, 232)); dr = ImageDraw.Draw(sheet)
dr.text((20, 14), '사람 옆 믹스견 — 왼쪽 지금(B3 그림), 오른쪽 사람과 같은 결로 다시 그린 견본', fill=(50, 40, 30), font=font)
for c, (name, dog) in enumerate([('지금', ob), ('T5 결 견본', nb)]):
    x = 20 + c * cw
    dr.text((x, 50), name, fill=(90, 70, 60), font=font)
    sheet.paste(flat(pair(dog, big)).convert('RGB'), (x, 84))
    sx = x
    for H in homes:
        p = pair(dog, H); sheet.paste(flat(p).convert('RGB'), (sx, 104 + big)); sx += p.width + 16
sheet.save(f'{Q}/펫-톤-비교.png'); print('펫-톤-비교.png', sheet.size)

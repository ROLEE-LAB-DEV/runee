# -*- coding: utf-8 -*-
# 시안판 만들기 (2026-11-24 기획 방): python art/아이템기획/도구/board.py
#   같은 인물(f-round-bob, 3단계, 서기)로 모양 다른 옷 13벌을 한 판에. 있는 옷은 앱 그림, 새 옷은 Codex 시안(초록 배경을 지움).
#   → art/아이템기획/시안판.png (+ 카드 크기 줄 art/아이템기획/시안판-작게.png: 대결·인증 카드 크기 100px에서 구별되는지)
from PIL import Image, ImageDraw, ImageFont
import numpy as np
P = 'f-round-bob-3-stand'
W = 'app/assets/character/whole/'
ROWS = [
 ('있는 옷 · 출시 판', [
   ('basic', '기본 반팔', W + P + '.webp', '시작 옷'),
   ('jacket', '높은 깃 재킷', W + P + '-jacket.webp', '처음 설정 선물'),
   ('race', '레이스 킷', W + P + '-race.webp', '4단계 첫 달성'),
   ('halfzip', '넥워머 하프집', W + P + '-halfzip.webp', '첫 주간 목표'),
   ('wind', '봄 바람막이', 'art/전신/바람막이/앱용/' + P + '-wind.webp', '땀 600 / 9,900원'),
   ('vest', '러닝 베스트', 'art/전신/베스트/앱용/' + P + '-vest.webp', '주간 목표 4번'),
   ('hoodie', '러닝 후디*', 'art/전신/후디/앱용/round-bob-3-stand-hoodie.webp', '땀 600 / 9,900원'),
 ]),
 ('새 시안 · 출시 뒤 3개월 (고르기)', [
   ('layer', '① 겨울 레이어드', 'art/아이템기획/시안/layer.png', '2월 · 겨울 행사'),
   ('night', '② 야간 반사', 'art/아이템기획/시안/night.png', '3월 · 땀 600 / 9,900원'),
   ('crew', '③ 오버핏 크루 티', 'art/아이템기획/시안/crew.png', '4월 · 땀 600 / 9,900원'),
   ('trail', '④ 트레일 물병 조끼', 'art/아이템기획/시안/trail.png', '4월 말 · 15km 첫 달성'),
   ('rain', '⑤ 레인 셸', 'art/아이템기획/시안/rain.png', '5월 말 · 땀 600 / 9,900원'),
   ('summer', '⑥ 여름 쿨 팔토시', 'art/아이템기획/시안/summer.png', '6월 초 · 땀 600 / 9,900원'),
   ('wind2', '바람막이 다르게(안)', 'art/아이템기획/시안/wind2.png', '결정: 위 바람막이 대신?'),
 ]),
]

def load(path):
    im = Image.open(path).convert('RGBA')
    a = np.array(im).astype(np.int16)
    if path.endswith('.png'):  # 초록 배경 지우기(가장자리 부드럽게)
        r, g, b = a[..., 0], a[..., 1], a[..., 2]
        green = (g - np.maximum(r, b))
        alpha = np.clip(255 - (green - 40) * 4, 0, 255)
        a[..., 3] = np.minimum(a[..., 3], alpha)
        spill = (green > 0) & (alpha > 0)
        a[..., 1] = np.where(spill, np.maximum(r, b) + np.minimum(green, 10), a[..., 1])
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    return im.crop(im.getbbox())

F = 'C:/Windows/Fonts/malgunbd.ttf'; F2 = 'C:/Windows/Fonts/malgun.ttf'
ft, fn, fs, fh = ImageFont.truetype(F, 40), ImageFont.truetype(F, 26), ImageFont.truetype(F2, 21), ImageFont.truetype(F, 30)
CW, CH, IH = 300, 600, 470
cols = max(len(r[1]) for r in ROWS)
WID = 40 + cols * CW
HEI = 110 + len(ROWS) * (CH + 60) + 20
board = Image.new('RGB', (WID, HEI), '#f5f3ee'); d = ImageDraw.Draw(board)
d.text((40, 30), 'runee 모양 다른 옷 시안판 (11-24) · 같은 사람 · 3단계 · 서기   * 후디는 재작업 중 파일', font=ft, fill='#222')
small = Image.new('RGB', (40 + 14 * 110, 190), '#f5f3ee'); sd = ImageDraw.Draw(small)
sd.text((20, 8), '카드 크기(높이 100px)에서 구별되는가', font=fs, fill='#222'); sx = 20
y = 110
for title, items in ROWS:
    d.text((40, y), title, font=fh, fill='#2a55c4' if '새' in title else '#555'); y += 50
    for i, (k, name, path, how) in enumerate(items):
        x = 40 + i * CW
        d.rounded_rectangle((x, y, x + CW - 20, y + CH - 10), 18, fill='#ffffff', outline='#ddd' if '새' not in title else '#9db0e8', width=2)
        im = load(path); s = IH / im.height; im = im.resize((int(im.width * s), IH), Image.LANCZOS)
        board.paste(im, (x + (CW - 20 - im.width) // 2, y + 12), im)
        d.text((x + 14, y + IH + 22), name, font=fn, fill='#222')
        d.text((x + 14, y + IH + 60), how, font=fs, fill='#666')
        t = im.resize((int(im.width * 100 / im.height), 100), Image.LANCZOS)
        small.paste(t, (sx + (100 - t.width) // 2, 45), t)
        sd.text((sx + 4, 150), k, font=ImageFont.truetype(F2, 15), fill='#444'); sx += 110
    y += CH + 10
board.save('art/아이템기획/시안판.png', optimize=True)
small.save('art/아이템기획/시안판-작게.png', optimize=True)
print(board.size, small.size)

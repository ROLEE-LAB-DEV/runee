# 캡처를 한 장에 모은다: design/ui/시안/한눈에.png, 비교-시제품.png
# 실행: python design/ui/_tools/contact.py
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
CAP = os.path.join(ROOT, 'design', 'ui', '시안', '캡처')
OUTDIR = os.path.join(ROOT, 'design', 'ui', '시안')
FONT = r'C:\Windows\Fonts\malgunbd.ttf'
BG = (236, 228, 220)
INK = (27, 29, 46)


def font(size):
    return ImageFont.truetype(FONT, size)


def phone(path, w=390):
    im = Image.open(path).convert('RGB')
    h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=36, fill=255)
    out = Image.new('RGBA', im.size)
    out.paste(im, (0, 0), mask)
    return out


def shadowed(canvas, img, x, y):
    sh = Image.new('RGBA', (img.width + 40, img.height + 40), (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    d.rounded_rectangle((20, 26, img.width + 20, img.height + 20), radius=36, fill=(80, 45, 20, 40))
    from PIL import ImageFilter
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    canvas.alpha_composite(sh, (x - 20, y - 20))
    canvas.alpha_composite(img, (x, y))


ITEMS = [
    ('1a 캐릭터 만들기 · 외관', '01a-캐릭터만들기-외관'), ('1b 캐릭터 만들기 · 체형', '01b-캐릭터만들기-체형'),
    ('2 홈', '02-홈'), ('3 오늘의 훈련', '03-오늘의훈련'), ('4 성장 순간', '04-성장순간'),
    ('5 미니맵 인증', '05-미니맵인증'), ('6a 대결 · 출전과 작전', '06a-대결-출전'), ('6b 대결 · 관전', '06b-대결-관전'),
    ('6c 대결 · 결과', '06c-대결-결과'), ('7a 꾸미기', '07a-꾸미기'), ('7b 아이템 상세', '07b-아이템상세'),
    ('8a 대회 목록', '08a-대회'), ('8b 기록 대회 상세', '08b-기록대회'),
]


def overview():
    cols, pw, ph, gx, gy, top = 5, 390, 844, 44, 92, 150
    rows = (len(ITEMS) + 3 + cols - 1) // cols
    W = cols * pw + (cols + 1) * gx
    H = top + rows * (ph + gy) + 20
    c = Image.new('RGBA', (W, H), BG + (255,))
    d = ImageDraw.Draw(c)
    d.text((gx, 46), 'runee 화면 시안 — 한눈에', font=font(46), fill=INK)
    d.text((gx + 640, 64), '디자인 방 · 2026-11-18 · 기준 폰 안드로이드 · 390×844 · 그림·글자는 견본', font=font(24), fill=(110, 100, 95))
    for i, (label, name) in enumerate(ITEMS + [('공유 · 스토리 9:16', '공유그림-9x16'), ('공유 · 피드 4:5', '공유그림-4x5'), ('공유 · 카톡 1:1', '공유그림-1x1')]):
        x = gx + (i % cols) * (pw + gx)
        y = top + (i // cols) * (ph + gy)
        d.text((x + 4, y - 4), label, font=font(26), fill=INK)
        p = os.path.join(CAP, name + '.png')
        if name.startswith('공유'):
            im = phone(p, 330)
            shadowed(c, im, x + 30, y + 40)
        else:
            shadowed(c, phone(p), x, y + 40)
    c.convert('RGB').save(os.path.join(OUTDIR, '한눈에.png'), optimize=True)
    small = c.convert('RGB')
    small.thumbnail((1600, 1600))
    small.save(os.path.join(OUTDIR, '한눈에-작게.jpg'), quality=85)


def compare():
    # 왼쪽: 지금의 시제품(prototype/app/화면-한눈에.png 에서 잘라 냄), 오른쪽: 새 시안
    proto = Image.open(os.path.join(ROOT, 'prototype', 'app', '화면-한눈에.png')).convert('RGB')
    # 시제품 한눈에 (1288x2188) 안의 화면 위치: 1 홈, 3 성장 보고, 4 미니맵, 7 장비
    sx = proto.width / 1177
    boxes = {'홈': (22, 115, 289, 692), '성장': (599, 115, 866, 692), '미니맵 인증': (888, 115, 1155, 692), '꾸미기·장비': (599, 750, 866, 1328)}
    pairs = [('홈', '02-홈'), ('성장', '04-성장순간'), ('미니맵 인증', '05-미니맵인증'), ('꾸미기·장비', '07a-꾸미기')]
    pw, ph, gx = 300, 649, 30
    W = len(pairs) * (pw * 2 + gx) + (len(pairs) + 1) * 50
    H = 160 + ph + 90
    c = Image.new('RGBA', (W, H), BG + (255,))
    d = ImageDraw.Draw(c)
    d.text((50, 40), 'runee 지금의 시제품 → 새 시안', font=font(44), fill=INK)
    x = 50
    for key, name in pairs:
        b = boxes[key]
        crop = proto.crop(tuple(round(v * sx) for v in b)).resize((pw, ph), Image.LANCZOS)
        old = Image.new('RGBA', crop.size); m = Image.new('L', crop.size, 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=28, fill=255); old.paste(crop, (0, 0), m)
        new = phone(os.path.join(CAP, name + '.png'), pw)
        d.text((x, 118), f'{key}  ·  전', font=font(24), fill=(120, 110, 100))
        d.text((x + pw + gx, 118), '후', font=font(24), fill=(230, 90, 50))
        shadowed(c, old, x, 160)
        shadowed(c, new, x + pw + gx, 160)
        x += pw * 2 + gx + 50
    c.convert('RGB').save(os.path.join(OUTDIR, '비교-시제품.png'), optimize=True)


if __name__ == '__main__':
    overview()
    compare()
    print('ok')

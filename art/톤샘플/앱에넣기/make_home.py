# -*- coding: utf-8 -*-
"""톤샘플 9갈래를 앱 홈 화면에 넣어 본 모습(파이썬 합성. 앱 코드·앱 그림은 건드리지 않는다).

디자인 방의 홈 캡처(design/ui/시안/캡처/02-홈.png, 390x844를 2배로 찍은 것)에서
히어로 카드의 캐릭터 자리를 같은 배경 그림(app/assets/ui/bg-home-dawn.jpg, CSS와 같은 cover·center 62%)으로 다시 칠하고,
그 자리에 갈래별 기준 그림의 여성 인물(B)을 오려 CSS와 같은 위치·높이(262px → 524)로 얹는다.
쓰는 법: 프로젝트 맨 위에서  python art/톤샘플/앱에넣기/make_home.py
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).parent
TS = ROOT / 'art' / '톤샘플'
CUT = HERE / '조각'
sys.path.insert(0, str(ROOT / 'art' / '캐릭터만들기' / '도구'))
sys.path.insert(0, str(TS))
from bg import remove_bg_body  # noqa: E402
from sheets import NAMES  # noqa: E402

FB = 'C:/Windows/Fonts/malgunbd.ttf'
HERO = (40, 224, 740, 1084)          # 히어로 카드(2배 좌표)
CX, FEET, H = 320, 860, 524          # left 40%, bottom 112px, height 262px
PATCHES = [(128, 306, 410, 872), (400, 590, 512, 872)]  # 원래 캐릭터를 덮을 곳(말풍선·글자는 피함)


def hero_bg():
    """CSS: background: url(bg-home-dawn.jpg) center 62% / cover + ::before 아래쪽 어둡게."""
    x0, y0, x1, y1 = HERO
    w, h = x1 - x0, y1 - y0
    im = Image.open(ROOT / 'app' / 'assets' / 'ui' / 'bg-home-dawn.jpg').convert('RGB')
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    ox, oy = (im.width - w) * 0.5, (im.height - h) * 0.62
    im = im.crop((round(ox), round(oy), round(ox) + w, round(oy) + h)).convert('RGBA')
    ov = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for y in range(h):
        t = y / h
        if t > 0.62:
            d.line([(0, y), (w, y)], fill=(27, 29, 46, round(255 * 0.62 * (t - 0.62) / 0.38)))
    return Image.alpha_composite(im, ov)


def cut_b(t):
    out = CUT / f'{t}-stand.png'
    if not out.exists():
        im = Image.open(TS / f'{t}-기준.png').convert('RGB')
        tmp = CUT / f'_tmp_{t}.png'
        im.crop((im.width // 2, 0, im.width, im.height)).save(tmp)
        c = remove_bg_body(tmp); tmp.unlink()
        c.crop(c.getbbox()).save(out)
    return Image.open(out).convert('RGBA')


def home(t, base, bg):
    im = base.copy().convert('RGBA')
    # 덮을 곳의 가장자리를 12px 부드럽게 섞어 사각형 경계가 보이지 않게 한다
    pm = Image.new('L', im.size, 0); pd = ImageDraw.Draw(pm)
    for (a, b, c, d) in PATCHES:
        pd.rectangle((a + 10, b + 10, c - 10, d - 10), fill=255)
    pm = pm.filter(ImageFilter.GaussianBlur(6))
    full = im.copy(); full.paste(bg, HERO[:2])
    im = Image.composite(full, im, pm)
    ch = cut_b(t)
    ch = ch.resize((round(ch.width * H / ch.height), H), Image.LANCZOS)
    x, y = round(CX - ch.width / 2), FEET - H
    # drop-shadow(0 14px 14px rgba(90,40,20,.25)) 비슷하게
    P = 48  # 흐림이 사각형으로 잘리지 않게 여백을 둔다
    a = Image.new('L', (ch.width + 2 * P, ch.height + 2 * P), 0); a.paste(ch.getchannel('A').point(lambda v: int(v * .25)), (P, P))
    sh = Image.new('RGBA', a.size, (90, 40, 20, 0)); sh.putalpha(a.filter(ImageFilter.GaussianBlur(14)))
    im.alpha_composite(sh, (x - P, y + 28 - P))
    im.alpha_composite(ch, (x, y))
    # 카드 밖으로 나간 부분은 원래 화면으로 되돌린다(둥근 모서리 유지)
    mask = Image.new('L', im.size, 0); ImageDraw.Draw(mask).rounded_rectangle(HERO, 64, fill=255)
    out = Image.composite(im, base.convert('RGBA'), mask).convert('RGB')
    out.save(HERE / f'{t}-홈.png')


if __name__ == '__main__':
    CUT.mkdir(exist_ok=True)
    base = Image.open(ROOT / 'design' / 'ui' / '시안' / '캡처' / '02-홈.png').convert('RGB')
    bg = hero_bg()
    for t in NAMES:
        home(t, base, bg); print('홈', t)
    cw, chh = 300, 650
    s2 = Image.new('RGB', (len(NAMES) * (cw + 10) + 10, chh + 60), 'white'); d = ImageDraw.Draw(s2)
    for i, t in enumerate(NAMES):
        d.text((10 + i * (cw + 10), 10), f'{t} {NAMES[t]}', fill='black', font=ImageFont.truetype(FB, 22))
        im = Image.open(HERE / f'{t}-홈.png'); im.thumbnail((cw, chh), Image.LANCZOS)
        s2.paste(im, (10 + i * (cw + 10), 50))
    s2.save(TS / '앱에넣기-홈.png'); print('끝')

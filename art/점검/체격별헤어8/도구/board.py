# -*- coding: utf-8 -*-
"""견줌판: 체격별 8명(지금 남기는 4 + 새 4) × 체형 2(둥근·마른). 큰 줄 + 실제 크기(140px) 줄.
python 도구/board.py  → 견줌판-남성형.png, 견줌판-여성형.png, 견줌판-작은크기-둘다.png"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, '../../전신/도구'); import key as K
APP = '../../../app/assets/character/whole/'
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 22); FS = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 18)
NAME = {'short-up': '짧은 올림머리', 'side-part': '단정한 가르마', 'short-curly': '짧은 곱슬', 'buzz': '아주 짧은 머리',
        'ponytail': '높은 포니테일', 'bob': '단발', 'long-straight': '긴 생머리', 'wavy-short': '짧은 웨이브',
        'dandy': '내린 머리', 'two-block': '투블럭 쉼표머리', 'as-perm': '가르마펌', 'half-bun': '반묶음 장발',
        'pixie': '숏컷', 'hippie-perm': '히피펌', 'top-bun': '똥머리', 'braid': '한 갈래 땋은 머리'}
BUILD = {'a': (['short-up', 'side-part', 'short-curly', 'buzz'], ['dandy', 'two-block', 'as-perm', 'half-bun'], '', '남성형'),
         'b': (['ponytail', 'bob', 'long-straight', 'wavy-short'], ['pixie', 'hippie-perm', 'top-bun', 'braid'], 'f-', '여성형')}

def crop(im):  # 투명 그림을 몸에 맞춰 자름
    a = np.asarray(im)[..., 3]; ys, xs = np.where(a > 20)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

def person(pre, t, h, new):
    pid = {'round-short-up': 'm', 'f-slim-ponytail': 'w'}.get(f'{pre}{t}-{h}', f'{pre}{t}-{h}')
    if new:
        im = Image.open(f'원본/{pre}{t}-{h}-1-stand.png').convert('RGB')
        rgba = K.key(im) if hasattr(K, 'key') else im
        if isinstance(rgba, tuple): rgba = rgba[0]
        if not isinstance(rgba, Image.Image): rgba = Image.fromarray(rgba)
        return crop(rgba.convert('RGBA'))
    return crop(Image.open(f'{APP}{pid}-1-stand.webp').convert('RGBA'))

def board(b, H=420, CW=250):
    keep, new, pre, title = BUILD[b]
    hairs = [(h, os.path.exists(f'원본/{pre}round-{h}-1-stand.png')) for h in keep] + [(h, True) for h in new]
    W = CW * 8; img = Image.new('RGB', (W, 70 + 2 * (H + 70)), (236, 238, 241)); d = ImageDraw.Draw(img)
    d.text((16, 12), f'{title} 머리 8 — 왼쪽 4: 지금 그대로 둠 / 노란 바탕: 새 시안·다시 그린 시안. 1단계 서기', font=F, fill=(20, 20, 20))
    smalls = []
    for r, t in enumerate(['round', 'slim']):
        y0 = 70 + r * (H + 70)
        for c, (h, isnew) in enumerate(hairs):
            x0 = c * CW
            if isnew: d.rectangle((x0, y0, x0 + CW - 1, y0 + H + 60), fill=(255, 244, 205))
            im = person(pre, t, h, isnew); s = (H - 20) / im.height
            im = im.resize((max(1, round(im.width * s)), H - 20), Image.LANCZOS)
            img.paste(im, (x0 + (CW - im.width) // 2, y0 + 10), im)
            d.text((x0 + 10, y0 + H + 8), f'{("다시 " if h in keep else "새 ") if isnew else ""}{NAME[h]}', font=F, fill=(20, 20, 20))
            d.text((x0 + 10, y0 + H + 36), f'{"둥근" if t == "round" else "마른"} · {pre}{t}-{h}', font=FS, fill=(90, 90, 90))
            sm = person(pre, t, h, isnew); s = 140 / sm.height
            smalls.append((sm.resize((max(1, round(sm.width * s)), 140), Image.LANCZOS), isnew))
    img.save(f'견줌판-{title}.png', optimize=True)
    return title, smalls

rows = [board('a'), board('b')]
S = Image.new('RGB', (16 * 80 + 120, 2 * 170 + 50), 'white'); d = ImageDraw.Draw(S)
d.text((10, 8), '실제 크기(140px) — 고르는 칸에서 서로 갈리는지. 노란 바탕 = 새 머리', font=F, fill=(20, 20, 20))
for r, (title, sm) in enumerate(rows):
    y = 50 + r * 170; d.text((10, y + 60), title, font=F, fill=(20, 20, 20))
    for i, (im, isnew) in enumerate(sm):
        x = 110 + i * 80 + (i // 8) * 10
        if isnew: d.rectangle((x, y, x + 78, y + 150), fill=(255, 244, 205))
        S.paste(im, (x + (78 - im.width) // 2, y + 5), im)
S.save('견줌판-작은크기-둘다.png', optimize=True)
print('ok')

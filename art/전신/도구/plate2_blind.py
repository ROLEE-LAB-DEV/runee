# -*- coding: utf-8 -*-
# 섞은 비교판: python art/전신/도구/plate2_blind.py → 몸판시범2/비교판/비교판-꾸미기.png(높이 768=폰 배율3 꾸미기 크기), 비교판-카드.png(높이 360), 정답표.txt
import sys, os, random
sys.path.insert(0, 'art/전신/도구')
from PIL import Image, ImageDraw
from key import key
B = 'art/전신/몸판시범2/'; os.makedirs(B + '비교판', exist_ok=True)
random.seed(1123)
items = [(p, pk) for pk in ('1-stand', '5-run') for p in ('long-straight', 'ponytail', 'short-curly')]
BG = (236, 238, 242)
def load(kind, p, pk):
    if kind == '붙임': im = Image.open(f'{B}합성/{p}-{pk}.png').convert('RGBA')
    else: im = key(Image.open(f'{B}대조/{p}-{pk}.png'))
    bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox(); return im.crop(bb)
rows = []; ans = []
for p, pk in items:
    sw = random.random() < 0.5
    pair = ('대조', '붙임') if sw else ('붙임', '대조')
    rows.append((p, pk, pair)); ans.append(f'{p}-{pk}: 왼쪽={pair[0]} 오른쪽={pair[1]}')
for name, H in (('꾸미기', 768), ('카드', 360)):
    cw = int(H * 0.9) if name == '꾸미기' else int(H * 0.9)
    # 두 자세를 각각 한 장에(서기 3행: 3명), 열 = 왼|오른쪽
    for pose in ('1-stand', '5-run'):
        rr = [r for r in rows if r[1] == pose]
        W = Image.new('RGB', (cw * 2 * len(rr) + 20 * (len(rr) - 1), H + 40), BG)
        for i, (p, pk, pair) in enumerate(rr):
            for j, kind in enumerate(pair):
                im = load(kind, p, pk); sc = (H - 20) / im.height; im = im.resize((max(1, int(im.width * sc)), H - 20), Image.LANCZOS)
                x = i * (cw * 2 + 20) + j * cw + (cw - im.width) // 2
                W.paste(im, (x, 20), im)
            ImageDraw.Draw(W).text((i * (cw * 2 + 20) + 4, 4), f'{i + 1}', fill=(60, 60, 60))
        W.save(f'{B}비교판/비교판-{name}-{"서기" if pose.endswith("stand") else "달리기"}.png')
open(B + '비교판/정답표.txt', 'w', encoding='utf-8').write('\n'.join(ans) + '\n')
print('\n'.join(ans))

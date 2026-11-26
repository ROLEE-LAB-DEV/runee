# 일곱 벌 윤곽 비교(앱 크기): python art/전신/도구/kit_strip.py <출력 jpg> <높이px> <id ...>   행 = id, 열 = 기본·재킷·레이스·하프집·바람막이·조끼·후디
import sys, os
from PIL import Image
out, H = sys.argv[1], int(sys.argv[2]); ids = sys.argv[3:]
W = 'app/assets/character/whole/'
def src(i, k):
    m = {'': f'{W}{i}.webp', 'jacket': f'{W}{i}-jacket.webp', 'race': f'art/전신/레이스/앱용/{i}-race.webp', 'halfzip': f'art/전신/하프집/앱용/{i}-halfzip.webp',
         'wind': f'art/전신/바람막이/앱용/{i}-wind.webp', 'vest': f'art/전신/베스트/앱용/{i}-vest.webp', 'hoodie': f'art/전신/후디/앱용/{i}-hoodie.webp'}
    return m[k]
K = ['', 'jacket', 'race', 'halfzip', 'wind', 'vest', 'hoodie']
cw = int(H * 0.75)
c = Image.new('RGB', (cw * len(K), H * len(ids)), (214, 218, 224))
for r, i in enumerate(ids):
    for k, kk in enumerate(K):
        p = src(i, kk)
        if not os.path.exists(p): continue
        im = Image.open(p).convert('RGBA'); bb = im.getbbox(); im = im.crop(bb); s = H * 0.94 / im.height
        im = im.resize((max(1, round(im.width * s)), round(im.height * s)), Image.LANCZOS)
        t = Image.new('RGBA', (cw, H), (214, 218, 224, 255)); t.alpha_composite(im, ((cw - im.width) // 2, H - im.height - 2)); c.paste(t.convert('RGB'), (k * cw, r * H))
c.save(out, quality=90); print(c.size)

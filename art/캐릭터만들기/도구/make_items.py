# -*- coding: utf-8 -*-
"""art/캐릭터만들기/아이템/(T5 결, 2026-11-19. 옛 E결 원본은 art/아이템/) 그림을 배경 지운 아이콘(256px, 작은 것 96px)으로 바꿔 app/assets/items/에 둔다."""
import sys, json
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
from bg import remove_bg_edge, remove_bg_gc, ink_alpha
ROOT = Path(__file__).resolve().parents[3]
SRC, DST = ROOT / 'art' / '캐릭터만들기' / '아이템', ROOT / 'app' / 'assets' / 'items'
MAP = {
 '신발-1':'shoes-1','신발-2':'shoes-2','신발-3':'shoes-3','신발-4':'shoes-4','신발-5':'shoes-5',
 '상의-1':'top-1','상의-2':'top-2','상의-3':'top-3','상의-4':'top-4','상의-5':'top-5',
 '액세서리-러닝벨트':'acc-belt','액세서리-모자':'acc-cap','액세서리-선글라스':'acc-sunglasses','액세서리-시계':'acc-watch','액세서리-헤어밴드':'acc-headband',
 '훈장-5km':'medal-5k','훈장-10km':'medal-10k','훈장-하프':'medal-half','훈장-풀':'medal-full','훈장-100일':'medal-100days','훈장-우승':'medal-win',
 '문신-날개':'tattoo-wing','문신-물결':'tattoo-wave','문신-번개':'tattoo-bolt','문신-산':'tattoo-mountain',
 '펫-강아지':'pet-dog','펫-고양이':'pet-cat','펫-토끼':'pet-rabbit','펫-작은새':'pet-bird','펫-거북이':'pet-turtle','펫-상상속생물':'pet-creature',
}
EDGE_ONLY = {'acc-cap'}   # 흰 바이저는 그랩컷이 챙을 배경으로 잘라 옛 방식(가장자리 배경 지우기)을 쓴다
DST.mkdir(parents=True, exist_ok=True)
out = {}
for ko, en in MAP.items():
    im = ink_alpha(SRC / f'{ko}.png') if en.startswith('tattoo') else remove_bg_edge(SRC / f'{ko}.png') if en in EDGE_ONLY else remove_bg_gc(SRC / f'{ko}.png')   # T5: 그랩컷(흰·크림색 부분에 구멍이 나지 않게)
    for size, suf in ((256, ''), (96, '-s')):
        c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        t = im.copy(); t.thumbnail((int(size * .92), int(size * .92)), Image.LANCZOS)
        c.paste(t, ((size - t.width) // 2, (size - t.height) // 2), t)
        c.save(DST / f'{en}{suf}.png', optimize=True)
    out[en] = f'{en}.png'
print(json.dumps(out, ensure_ascii=False))

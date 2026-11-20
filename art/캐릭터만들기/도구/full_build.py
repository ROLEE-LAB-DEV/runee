# -*- coding: utf-8 -*-
"""큰 화면용 한 장 완성 그림(나) → 앱 재료 (캐릭터 방, 2026-11-20 밤).

python art/캐릭터만들기/도구/full_build.py [id ...]
  art/캐릭터만들기/품질올리기/완성2/원본/<id>.png
    → app/assets/character/full/<id>.webp        조립 그림과 같은 틀(몸 그림 좌표 + 위 20%·옆 16% 여백)에 맞춘 그림
      app/assets/character/full/<id>-mask.webp   R 상의, G 피부, B 신발 (몸 마스크와 같은 뜻, 무손실)
      app/assets/character/full/<id>-hair.webp   R 머리카락 (머리색 바꾸기, 무손실)
    → app/character/full.js  { <id>: { body, w, h, ox, oy } }  (ox·oy = 틀 안에서 몸 그림 원점의 위치)
맞추는 법: 같은 체형·단계 서 있기 몸 그림(앱 body/<몸id>.webp)과 상의 위 끝~발바닥 길이가 같게 줄이고,
발바닥 높이와 상의 가운데를 맞춘다. 그래서 조립 그림과 바꿔 끼워도 크기·자리가 거의 같다.
"""
import json, sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
from bg import remove_bg_body
from build import arr, skin_mask, largest, soft, save_mask, _save
import full_jobs as F

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art/캐릭터만들기/품질올리기/완성2/원본'
OUT = ROOT / 'app/assets/character/full'
PARTS = ROOT / 'app/character/parts.js'
PAD_TOP, PAD_SIDE = 0.2, 0.16


def measure(a):
    """상의 위 끝(y), 상의 가운데(x), 발바닥(y)."""
    h, w = a.shape[:2]
    al = a[..., 3] > 128
    mx, mn = a[..., :3].max(2), a[..., :3].min(2)
    white = al & (mn > 175) & (mx - mn < 40)
    top = np.zeros_like(white); top[: int(h * .62)] = True
    shirt = largest(white & top)
    ys, xs = np.where(shirt)
    feet = int(np.where(al.any(1))[0].max())
    return int(ys.min()), float(np.median(xs)), feet, shirt


def build(i, bodies):
    pre, t, st, hair = F.split(i)
    bid = f'{pre}{t}-{st}-stand'
    B = bodies[bid]
    W, Hh = B['w'], B['h']
    bimg = arr(Image.open(ROOT / f'app/assets/character/body/{bid}.{B.get("ext", "webp")}').convert('RGBA'))
    b_top, b_cx, b_feet, _ = measure(bimg)
    im = remove_bg_body(SRC / f"{i}.png", tol=9)   # 흰 상의 어깨가 배경과 가까워 tol을 낮춤
    a0 = arr(im)
    f_top, f_cx, f_feet, _ = measure(a0)
    s = (b_feet - b_top) / (f_feet - f_top)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    padT, padS = round(Hh * PAD_TOP), round(W * PAD_SIDE)
    CW, CH = W + padS * 2, Hh + padT
    canvas = Image.new('RGBA', (CW, CH))
    x = round(padS + b_cx - f_cx * s); y = round(padT + b_feet - f_feet * s)
    canvas.alpha_composite(im, (max(0, x), max(0, y)), (max(0, -x), max(0, -y)))
    a = arr(canvas)
    h, w = a.shape[:2]
    al = a[..., 3] > 128
    lum = a[..., :3].mean(2)
    mx, mn = a[..., :3].max(2), a[..., :3].min(2)
    sat = mx - mn
    s_top, _, feet, shirt = measure(a)
    # 상의 그늘까지
    grayish = al & (sat < 34) & (lum > 95) & ~skin_mask(a)
    grayish[int(h * .75):] = False
    for _ in range(25):
        grown = (cv2.dilate(shirt.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & grayish
        if (grown & ~shirt).sum() == 0: break
        shirt = shirt | grown
    skin = skin_mask(a)
    low = np.zeros_like(al); low[int(h * .8):] = True
    white = al & (mn > 175) & (sat < 40)
    shoes = largest(low & al & (sat < 28) & (lum > 95) & (lum < 235) & ~white, 0.2)
    # 머리카락: 피부·남색 반바지가 아닌 어두운 큰 덩어리(위쪽에서 시작) + 근처의 밝은 결
    navy = al & (a[..., 2] > a[..., 0] + 15)
    dark = al & ~skin & ~navy & (lum < 120)
    dark[int(s_top + (feet - s_top) * .45):] = False          # 손목시계·반바지 아래는 빼고
    k = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    core = largest(k, 0.12) & dark
    near = cv2.dilate(core.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    hairm = core | (near & al & ~skin & ~navy & (lum < 175) & (sat < 110))
    hairm[int(s_top + (feet - s_top) * .45):] = False
    # 머리에서 이어진 덩어리만(손목시계 같은 떨어진 어두운 것은 빼고): 위 끝이 상의 위 끝보다 위에서 시작하는 것
    n_, lab_, st_, _ = cv2.connectedComponentsWithStats(cv2.dilate(hairm.astype(np.uint8), np.ones((5, 5), np.uint8)), connectivity=8)
    hairm &= np.isin(lab_, [j for j in range(1, n_) if st_[j, cv2.CC_STAT_TOP] < s_top])
    OUT.mkdir(parents=True, exist_ok=True)
    _save(canvas, OUT / f'{i}.webp')
    save_mask(OUT / f'{i}-mask.webp', r=soft(shirt & ~hairm), g=soft(skin & ~shirt & ~shoes), b=soft(shoes), shape=(h, w))
    save_mask(OUT / f'{i}-hair.webp', r=soft(hairm, 0.8), shape=(h, w))
    return dict(body=bid, w=w, h=h, ox=padS, oy=padT)


def main():
    t = PARTS.read_text(encoding='utf-8')
    bodies = json.loads(t[t.index('{'): t.rindex('}') + 1])['bodies']
    ids = sys.argv[1:] or F.IDS
    js = ROOT / 'app/character/full.js'
    cur = {}
    if js.exists():
        s = js.read_text(encoding='utf-8'); cur = json.loads(s[s.index('{'): s.rindex('}') + 1])
    for i in ids:
        if not (SRC / f'{i}.png').exists(): print('없음', i); continue
        cur[i] = build(i, bodies); print('완성', i, cur[i]['w'], cur[i]['h'])
    js.write_text('// 큰 화면용 한 장 완성 그림 목록 (art/캐릭터만들기/도구/full_build.py가 만든다. 손으로 고치지 않는다)\n'
                  'export const full = ' + json.dumps(dict(sorted(cur.items())), ensure_ascii=False) + ';\n', encoding='utf-8')


if __name__ == '__main__':
    main()

# -*- coding: utf-8 -*-
"""미리보기 그림 묶음 만들기 (선 그림 2D용). 쓰는 법: 프로젝트 맨 위에서  python art/컨셉샘플/미리보기판/build_pack.py s4

원본(art/컨셉샘플/미리보기판/<묶음>/원본/):
  <a|b>-<round|slim>-stand.png         한 줄에 단계 1~5
  <a|b>-<round|slim>-run-123.png, -45   한 줄에 단계 1~3, 4~5
  heads-a.png, heads-a-stubble.png, heads-a-glasses.png(안경+수염), heads-b.png, heads-b-glasses.png   한 줄에 헤어 4
결과: app/assets/character/<묶음>/body|head/*.png (+ -mask.png, 몸은 -collar.png), app/character/packs/<묶음>.js
마스크: R 머리카락·상의, G 피부, B 신발 (기본 묶음과 같은 약속)
"""
import json
import shutil
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'art' / '캐릭터만들기' / '도구'))
from bg import remove_bg_edge  # noqa: E402

PACK = sys.argv[1] if len(sys.argv) > 1 else 's4'
SRC = Path(__file__).parent / PACK / '원본'
OUT = ROOT / 'app' / 'assets' / 'character' / PACK
BODY_H, HEAD_H = 900, 560
HAIRS = {'a': ['short-up', 'side-part', 'short-curly', 'buzz'], 'b': ['ponytail', 'bob', 'long-straight', 'wavy-short']}


def figures(path, n):
    """배경을 지우고 한 줄의 인물 n명을 왼쪽부터 잘라 돌려준다"""
    im = remove_bg_edge(path, crop=False)
    a = np.asarray(im.getchannel('A')) > 40
    cols = a.sum(0) > 2
    segs, x = [], 0
    while x < len(cols):
        if cols[x]:
            s = x
            while x < len(cols) and cols[x]: x += 1
            segs.append([s, x])
        else:
            x += 1
    segs = [s for s in segs if s[1] - s[0] > 20]
    while len(segs) > n:   # 가장 가까운 두 조각을 합친다
        gaps = [segs[i + 1][0] - segs[i][1] for i in range(len(segs) - 1)]
        i = int(np.argmin(gaps)); segs[i] = [segs[i][0], segs[i + 1][1]]; del segs[i + 1]
    if len(segs) != n:
        w = im.width // n; segs = [[i * w, (i + 1) * w] for i in range(n)]
    out = []
    for s0, s1 in segs:
        c = im.crop((max(0, s0 - 4), 0, min(im.width, s1 + 4), im.height))
        bb = c.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
        out.append(c.crop(bb))
    return out


def masks(a):
    rgb = a[..., :3].astype(int); al = a[..., 3] > 100
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(2), rgb.min(2); lum = rgb.mean(2)
    skin = al & (r > 190) & (r - b > 28) & (r - b < 140) & (g > 140) & (r - g < 90)
    white = al & (mn > 225) & (mx - mn < 30)
    dark = al & (lum < 125) & ~skin
    hair = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)) > 0
    return skin, white, hair, lum, mx, mn


def largest(m, min_ratio=0.0):
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if n <= 1: return np.zeros_like(m)
    ar = st[1:, cv2.CC_STAT_AREA]; big = ar.max()
    keep = [i + 1 for i, v in enumerate(ar) if v >= big * min_ratio] if min_ratio else [int(np.argmax(ar)) + 1]
    return np.isin(lab, keep)


def soft(m, r=0.8):
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))) / 255.0


def save_mask(path, r=None, g=None, b=None, shape=None):
    z = np.zeros(shape, np.float32)
    m = np.dstack([(x if x is not None else z) for x in (r, g, b)])
    Image.fromarray((m * 255).astype(np.uint8), 'RGB').save(path, optimize=True)


def body(im, bid):
    r = BODY_H / im.height
    im = im.resize((round(im.width * r), BODY_H), Image.LANCZOS)
    a = np.asarray(im).astype(np.int32); h, w = a.shape[:2]
    skin, white, hair, lum, mx, mn = masks(a)
    up = np.zeros_like(white); up[: int(h * .7)] = True
    shirt = largest(white & up)
    # 얼굴: 위쪽 큰 피부 덩어리 가운데 가장 위
    n, lab, st, _ = cv2.connectedComponentsWithStats((skin & (np.arange(h)[:, None] < h * .5)).astype(np.uint8), 8)
    big = st[1:, cv2.CC_STAT_AREA].max()
    face = lab == min([i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * .25], key=lambda i: st[i, cv2.CC_STAT_TOP])
    fy, fx = np.where(face)
    cx0 = int(np.median(fx))
    # 각 열의 상의 맨 위
    topS = np.full(w, -1)
    for x in range(w):
        ys = np.where(shirt[:, x])[0]
        if len(ys): topS[x] = ys[0]
    near = [x for x in range(max(0, cx0 - w // 6), min(w, cx0 + w // 6)) if topS[x] >= 0]
    collar_y = int(np.max([topS[x] for x in near])) if near else int(fy.max())
    # 목 너비: 옷깃 바로 위의 피부
    row = np.where(skin[max(0, collar_y - 6)])[0]
    row = row[np.abs(row - cx0) < w * .2]
    collar_x = float((row.min() + row.max()) / 2) if len(row) > 3 else float(cx0)
    neck_w = float(row.max() - row.min()) if len(row) > 3 else w * .15
    face_w = int(np.percentile(face.sum(1)[face.sum(1) > 0], 90))
    # 원래 머리 지우기: 각 열에서 상의 맨 위보다 위, 상의가 없는 열은 옷깃보다 위
    out = a.copy()
    OL = max(6, int(h * .011))          # 굵은 선 두께: 상의 위쪽의 테두리 선은 남긴다
    for x in range(w):
        lim = (topS[x] - OL) if topS[x] >= 0 else collar_y - OL
        if abs(x - collar_x) < neck_w * .9:      # 목 자리: 앞 목선까지 지운다(뒤쪽 옷깃이 턱 밑에 흰 띠로 보이지 않게)
            lim = max(lim, collar_y - OL)
        out[:max(0, lim), x, 3] = 0
    # 어깨로 내려온 원래 머리카락(짙은 회갈색, 남색 반바지는 제외) 지우기
    bluish = (a[..., 2] - a[..., 0]) > 12
    navy0 = (a[..., 2] > a[..., 0] + 15) & (lum < 120)
    wy0 = np.where(largest(navy0).any(1))[0]
    waist0 = int(wy0.min()) if len(wy0) else int(h * .5)
    darkf = (lum < 125) & ~skin & ~bluish & (a[..., 3] > 100)
    core = cv2.morphologyEx(darkf.astype(np.uint8), cv2.MORPH_OPEN, np.ones((15, 15), np.uint8)) > 0   # 굵은 머리카락 덩어리만(선은 가늘어 빠진다)
    hair_left = (cv2.dilate(core.astype(np.uint8), np.ones((11, 11), np.uint8)) > 0) & darkf
    hair_left &= (np.arange(h)[:, None] < waist0)
    out[hair_left, 3] = 0
    # 몸통에서 떨어진 작은 조각 지우기
    am = (out[..., 3] > 40).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(am, 8)
    if n2 > 1:
        bigA = st2[1:, cv2.CC_STAT_AREA].max()
        drop = np.isin(lab2, [i for i in range(1, n2) if st2[i, cv2.CC_STAT_AREA] < bigA * .04])
        out[drop, 3] = 0
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(OUT / 'body' / f'{bid}.png', optimize=True)
    # 옷깃 덮개: 옷깃 근처의 원래 그림(선 포함)
    cw = int(face_w * .9); x0, x1 = int(collar_x - cw / 2), int(collar_x + cw / 2)
    y0, y1 = collar_y - 7, collar_y + int(h * .035)
    cm = np.zeros((h, w), bool); cm[y0:y1, max(0, x0):x1] = True
    y0 = collar_y - OL - 2
    cm = np.zeros((h, w), bool)
    nx0, nx1 = int(collar_x - neck_w * .8), int(collar_x + neck_w * .8)   # 목 너비 안에서만 (어깨 선이 턱을 덮지 않게)
    for x in range(max(0, x0, nx0), min(x1, nx1)):      # 상의 위쪽 테두리를 따라 얇은 띠만
        if topS[x] >= 0:
            cm[max(y0, topS[x] - OL - 2): min(y1, topS[x] + int(h * .016)), x] = True
    cm &= (out[..., 3] > 100) & ~skin            # 머리를 지운 뒤의 몸에서 (원래 얼굴·이가 섞이지 않게)
    col = out.copy(); col[..., 3] = (soft(cm, .6) * out[..., 3]).astype(np.int32)
    Image.fromarray(col.astype(np.uint8), 'RGBA').crop((max(0, x0), y0, x1, y1)).save(OUT / 'body' / f'{bid}-collar.png', optimize=True)
    low = np.zeros_like(white); low[int(h * .78):] = True
    shoes = low & (a[..., 3] > 100) & (mx - mn < 25) & (lum > 110) & (lum < 215)
    keep = np.arange(h)[:, None] >= collar_y
    save_mask(OUT / 'body' / f'{bid}-mask.png', r=soft(shirt & keep), g=soft(skin & keep & ~face), b=soft(shoes), shape=(h, w))
    ny = np.where(shirt.any(1))[0]
    navy = (a[..., 2] > a[..., 0] + 15) & (lum < 120) & (a[..., 3] > 100)
    wy = np.where(largest(navy).any(1))[0]
    return dict(w=w, h=h, collar=[round(collar_x, 1), collar_y], faceW=face_w, cut=collar_y,
                waist=int(wy.min()) if len(wy) else int(h * .5), collarPart=dict(x=max(0, x0), y=y0))


def head(im, name):
    r = HEAD_H / im.height
    im = im.resize((round(im.width * r), HEAD_H), Image.LANCZOS)
    # 위·옆 여백
    pad = int(HEAD_H * .06)
    c = Image.new('RGBA', (im.width + pad * 2, HEAD_H + pad), (0, 0, 0, 0)); c.paste(im, (pad, pad), im)
    a = np.asarray(c).astype(np.int32); h, w = a.shape[:2]
    skin, white, hair, *_ = masks(a)
    face = largest(skin)
    al = a[..., 3] > 100
    sy, sx = np.where(face)
    fcx = float(np.median(sx))
    # 목 = 얼굴 가운데 열 근처에서 머리카락이 아닌 그림의 맨 아래 (턱선 아래 목까지. 포니테일 끝이 아니라)
    band = np.zeros_like(al); band[:, max(0, int(fcx - w * .08)): int(fcx + w * .08)] = True
    rows = np.where((al & ~hair & band).sum(1) > 3)[0]
    neck_y = int(rows.max()) if len(rows) else int(sy.max())
    row = np.where(al[neck_y - 6] & ~hair[neck_y - 6] & (np.abs(np.arange(w) - fcx) < w * .2))[0]
    neck_x = float((row.min() + row.max()) / 2) if len(row) else fcx
    fw = face.sum(1); face_w = int(np.percentile(fw[fw > 0], 90))
    hairm = hair & ~face
    Image.fromarray(a.astype(np.uint8), 'RGBA').save(OUT / 'head' / f'{name}.png', optimize=True)
    save_mask(OUT / 'head' / f'{name}-mask.png', r=soft(hairm), g=soft(skin), shape=(h, w))
    return dict(w=w, h=h, neck=[round(neck_x, 1), neck_y], faceW=face_w)


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    (OUT / 'body').mkdir(parents=True); (OUT / 'head').mkdir(parents=True)
    bodies, heads = {}, {}
    for who in 'ab':
        pre = '' if who == 'a' else 'f-'
        for t in ('round', 'slim'):
            for s, im in enumerate(figures(SRC / f'{who}-{t}-stand.png', 5), 1):
                bodies[f'{pre}{t}-{s}-stand'] = body(im, f'{pre}{t}-{s}-stand')
            run = figures(SRC / f'{who}-{t}-run-123.png', 3) + figures(SRC / f'{who}-{t}-run-45.png', 2)
            for s, im in enumerate(run, 1):
                bodies[f'{pre}{t}-{s}-run'] = body(im, f'{pre}{t}-{s}-run')
            print('몸', who, t)
    variants = {'a': [('heads-a', ''), ('heads-a-stubble', 'stubble'), ('heads-a-glasses', 'glasses-stubble' if PACK == 's4' else 'glasses')],
                'b': [('heads-b', ''), ('heads-b-glasses', 'glasses')]}
    for who, vs in variants.items():
        for f, tag in vs:
            got = []
            for hair, im in zip(HAIRS[who], figures(SRC / f'{f}.png', 4)):
                name = hair + (f'-{tag}' if tag else '')
                heads[name] = head(im, name); got.append(name)
            # 한 장에 같이 그린 네 머리는 같은 축척이다: 크기 기준은 그 장의 얼굴 너비 가운데값
            med = float(np.median([heads[g]['faceW'] for g in got]))
            for g in got: heads[g]['faceW'] = med
        print('머리', who)
    data = {'bodies': bodies, 'heads': heads}
    pk = ROOT / 'app' / 'character' / 'packs'; pk.mkdir(exist_ok=True)
    (pk / f'{PACK}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    (pk / f'{PACK}.js').write_text(f"// art/컨셉샘플/미리보기판/build_pack.py가 만든 파일. 손으로 고치지 않는다.\nexport const parts = {json.dumps(data, ensure_ascii=False)};\n", encoding='utf-8')
    print(len(bodies), len(heads))


if __name__ == '__main__':
    main()

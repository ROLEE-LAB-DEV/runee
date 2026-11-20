# -*- coding: utf-8 -*-
"""B3 2차 그림 다듬기 (캐릭터 방, 2026-11-19 밤).  python art/캐릭터만들기/도구/b3_2_build.py [corgi cat mixvest naps badges limited frame]

원본 art/캐릭터만들기/B3-2차/원본/ → 앱 app/assets/
  웰시코기 corgi-<모습>-<plain|bandana|vest>.png (3×3: 1~8 달리기, 9 서 있기)
      → pet/pet-corgi-<모습>[-<꾸미기>]-run-1..8 | -stand (.webp, 높이 240 / -s 96)
        꾸미기: (없음=하네스만) bandana-red, bandana-yellow, bandana-buddy(단짝 반다나, 빨강을 코드로 바꿈), vest(러닝 조끼)
  고양이 cat-<모습>-<plain|bandana|vest>.png (2×2: 서 있기, 앉아 기다리기, 마중1, 마중2)
      → pet/pet-cat-<모습>[-<꾸미기>]-stand | -sit | -greet-1 | -greet-2
  믹스견 러닝 조끼 mixvest-<모습>.png → pet-dog-<모습>-vest-*, 단짝 반다나 pet-dog-<모습>-bandana-buddy-* (코드)
  낮잠 corgi-nap, cat-nap → pet-corgi-nap, pet-cat-nap
  badges2(4×3)+newyear → badges/<id>, 한정 아이콘 limited(2×2) → items/<id>, 머리 덧그림(새벽빛 캡·새해 머리띠), 틀 frame → ui/frame-dawn.webp
"""
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import run_cycle as rc
import b3_build as b1

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art' / '캐릭터만들기' / 'B3-2차' / '원본'
APP = ROOT / 'app' / 'assets'
PET = APP / 'character' / 'pet'
BUDDY = (142, 107, 216)          # 단짝 반다나: 연보라
STAGES = ('baby', 'young', 'adult')
GEAR_WEAR = {'plain': [''], 'bandana': ['-bandana-red', '-bandana-yellow', '-bandana-buddy'], 'vest': ['-vest']}


def recolor(im, target):
    """b3_build.recolor_bandana와 같은 판정으로 반다나(가장 큰 빨강 덩어리)만 target 색으로."""
    b1.YELLOW = target
    return b1.recolor_bandana(im)


def grid_pet(prefix, src_name, cols, rows, band, names, wear_list):
    rc.COLS, rc.ROWS, rc.PET_BAND = cols, rows, band
    fs, _ = rc.frames(SRC / f'{src_name}.png', 'pet')
    for w in wear_list:
        for i, f in enumerate(fs):
            g = f
            if w == '-bandana-yellow': g = recolor(f, b1.YELLOW if False else (242, 181, 58))
            elif w == '-bandana-buddy': g = recolor(f, BUDDY)
            b1.sizes(g, PET / f'{prefix}{w}-{names[i]}')
    return fs[0].size


def run_names():
    return [f'run-{i}' for i in range(1, 9)] + ['stand']


CAT_NAMES = ['stand', 'sit', 'greet-1', 'greet-2']


def corgi():
    for st in STAGES:
        for gear, wears in GEAR_WEAR.items():
            if gear == 'bandana':
                for w in wears:
                    grid_pet(f'pet-corgi-{st}', f'corgi-{st}-bandana', 3, 3, 0.75, run_names(), [w])
            else:
                grid_pet(f'pet-corgi-{st}', f'corgi-{st}-{gear}', 3, 3, 0.75, run_names(), wears)
        print('웰시코기', st)


def cat():
    for st in STAGES:
        for gear, wears in GEAR_WEAR.items():
            for w in wears:
                grid_pet(f'pet-cat-{st}', f'cat-{st}-{gear}', 2, 2, 0.6, CAT_NAMES, [w])
        print('고양이', st)


def mixvest():
    """믹스견: 러닝 조끼(그림) + 단짝 반다나(1차 빨강 반다나를 보라로)."""
    for st in STAGES:
        grid_pet(f'pet-dog-{st}', f'mixvest-{st}', 3, 3, 0.75, run_names(), ['-vest'])
        b1.rc.COLS, b1.rc.ROWS, b1.rc.PET_BAND = 3, 3, 0.75
        fs, _ = rc.frames(b1.SRC / f'dog-{st}-bandana.png', 'pet')
        for i, f in enumerate(fs):
            b1.sizes(recolor(f, BUDDY), PET / f'pet-dog-{st}-bandana-buddy-{run_names()[i]}')
        print('믹스견 조끼·단짝', st)


def naps():
    for k in ('corgi', 'cat'):
        a = np.asarray(Image.open(SRC / f'{k}-nap.png').convert('RGB')).astype(np.float32)
        al = b1.flat_alpha(a, tol=8)
        im = Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')
        im = im.crop(im.getbbox())
        b1.sizes(im, PET / f'pet-{k}-nap', 240, 96)
        print('낮잠', k, im.size)


def icon_sheet(sheet, cols, rows, ids, outdir, scale_ref=None):
    outdir.mkdir(parents=True, exist_ok=True)
    a = np.asarray(Image.open(sheet).convert('RGB')).astype(np.float32)
    H, W = a.shape[:2]
    out = []
    for k, id_ in enumerate(ids):
        if id_ is None: continue
        r, c = divmod(k, cols)
        cell = a[int(r * H / rows):int((r + 1) * H / rows), int(c * W / cols):int((c + 1) * W / cols)]
        al = b1.flat_alpha(cell)
        n, lab, st, _ = cv2.connectedComponentsWithStats((al > 40).astype(np.uint8), connectivity=8)
        big = st[1:, cv2.CC_STAT_AREA].max()
        keep = np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * 0.004])
        im = Image.fromarray(np.dstack([cell, al * keep]).astype(np.uint8), 'RGBA')
        out.append((id_, im.crop(im.getbbox())))
    return out


def put(items, outdir, s):
    for id_, im in items:
        if s is None: s1 = 212 / max(im.size)   # 둥근 핀: 각자 지름 212로 (1차 배지 지름 206~216과 같게)
        else: s1 = s
        im = im.resize((round(im.width * s1), round(im.height * s1)), Image.LANCZOS)
        box = Image.new('RGBA', (256, 256))
        box.alpha_composite(im, ((256 - im.width) // 2, (256 - im.height) // 2))
        b1.save_webp(box, outdir / f'{id_}.webp', 90)
        b1.save_webp(box.resize((96, 96), Image.LANCZOS), outdir / f'{id_}-s.webp', 90)


def badges():
    ids = ['badge-week-12', 'badge-week-26', None, 'badge-km-200', 'badge-km-500',
           'hidden-back-again', 'hidden-morning', 'hidden-pet-30', 'hidden-share-10', 'hidden-all-courses']
    items = icon_sheet(SRC / 'badges2.png', 4, 3, ids, APP / 'badges')
    items += icon_sheet(SRC / 'newyear.png', 1, 1, ['hidden-new-year'], APP / 'badges')
    # 1차 배지와 같은 배율: 1차에서 가장 큰 아이콘이 256 칸의 88%였다. 지름이 비슷한 핀이라 새 묶음도 가장 큰 것을 88%에
    put(items, APP / 'badges', None)
    print('배지', len(items))


def limited():
    items = icon_sheet(SRC / 'limited.png', 2, 2, ['acc-dawn-cap', 'acc-seven-band', 'acc-newyear-band', None], APP / 'items')
    s = 256 * 0.86 / max(max(im.size) for _, im in items)
    put(items, APP / 'items', s)
    # 머리 덧그림: 흰 기본 캡 → 새벽빛 / 머리띠 → 새해 빨강 (기본 덧그림에서 색만 바꿈. 마스크는 그대로 복사)
    H = APP / 'character' / 'head'
    for f in sorted(H.glob('*.cap.webp')):
        im = Image.open(f).convert('RGBA'); a = np.asarray(im).astype(np.float32)
        rgb = a[..., :3] / 255; mx, mn = rgb.max(2), rgb.min(2); lum = rgb.mean(2)
        cap = (a[..., 3] > 20) & (lum > 0.5) & ((mx - mn) < 0.2)
        yy = np.linspace(0, 1, a.shape[0])[:, None]
        top, low = np.array([255, 140, 125], np.float32), np.array([255, 205, 120], np.float32)
        t = np.clip((yy - 0.1) / 0.25, 0, 1)[..., None]
        tint = top * (1 - t) + low * t
        k = np.clip(lum / 0.9, 0.5, 1.05)[..., None]
        a[..., :3] = np.where(cap[..., None], np.clip(tint * k, 0, 255), a[..., :3])
        b1.save_webp(Image.fromarray(a.astype(np.uint8), 'RGBA'), H / f.name.replace('.cap.', '.cap-dawn.'), 86)
        m = f.with_name(f.name.replace('.cap.webp', '.cap-mask.webp'))
        if m.exists(): b1.save_webp(Image.open(m), H / m.name.replace('.cap-mask', '.cap-dawn-mask'), 86)
    for f in sorted(H.glob('*.headband.webp')):
        im = Image.open(f).convert('RGBA'); a = np.asarray(im).astype(np.float32)
        rgb = a[..., :3] / 255; mx, mn = rgb.max(2), rgb.min(2); lum = rgb.mean(2)
        sat = (mx - mn) / np.maximum(mx, 1e-6)
        band = (a[..., 3] > 20) & (sat > 0.35) & (mx > 0.35)
        tgt = np.array([196, 38, 52], np.float32)[None, None, :] * np.clip(lum / 0.45, 0.45, 1.3)[..., None]
        a[..., :3] = np.where(band[..., None], np.clip(tgt, 0, 255), a[..., :3])
        b1.save_webp(Image.fromarray(a.astype(np.uint8), 'RGBA'), H / f.name.replace('.headband.', '.headband-newyear.'), 86)
        m = f.with_name(f.name.replace('.headband.webp', '.headband-mask.webp'))
        if m.exists(): b1.save_webp(Image.open(m), H / m.name.replace('.headband-mask', '.headband-newyear-mask'), 86)
    print('한정 아이콘', len(items), '머리 덧그림 완료')


def frame():
    im = Image.open(SRC / 'frame.png').convert('RGB')
    W0, H0 = im.size
    W, Ht = 1080, 1920
    k = W / W0
    band = 330
    top, bot, mid = im.crop((0, 0, W0, band)), im.crop((0, H0 - band, W0, H0)), im.crop((0, band, W0, H0 - band))
    th = round(band * k)
    sc = lambda x, h: x.resize((W, h), Image.LANCZOS)
    mid = sc(mid, Ht - 2 * th)
    out = Image.new('RGB', (W, Ht)); out.paste(sc(top, th), (0, 0)); out.paste(mid, (0, th)); out.paste(sc(bot, th), (0, Ht - th))
    a = np.asarray(out).astype(np.float32)
    # 자홍(가운데)을 지운다: 자홍에 가까울수록 투명, 가장자리는 번진 자홍을 줄인다
    mag = np.array([255, 0, 255], np.float32)
    d = np.linalg.norm(a - mag, axis=2)
    al = np.clip((d - 70) / 60, 0, 1)
    al = np.asarray(Image.fromarray((al * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))) / 255.0
    spill = np.clip((a[..., 0] + a[..., 2]) / 2 - a[..., 1] - 60, 0, None) * (al < 0.999)
    a[..., 0] -= spill * 0.6; a[..., 2] -= spill * 0.6
    res = Image.fromarray(np.dstack([np.clip(a, 0, 255), al * 255]).astype(np.uint8), 'RGBA')
    (APP / 'ui').mkdir(exist_ok=True)
    res.save(APP / 'ui' / 'frame-dawn.webp', 'WEBP', quality=88, method=4)
    print('틀', res.size, '가운데 투명 비율', round(float((al < 0.02).mean()), 3))


if __name__ == '__main__':
    jobs = sys.argv[1:] or ['corgi', 'cat', 'mixvest', 'naps', 'badges', 'limited', 'frame']
    for j in jobs:
        globals()[j]()

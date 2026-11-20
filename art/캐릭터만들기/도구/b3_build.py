# -*- coding: utf-8 -*-
"""B3 1차 그림 다듬기 (게임·캐릭터 방, 2026-11-19).

python art/캐릭터만들기/도구/b3_build.py
  art/캐릭터만들기/B3/원본/dog-<모습>-<plain|bandana>.png (3×3 칸: 1~8 달리기, 9 서 있기)
      → app/assets/character/pet/pet-dog-<모습>[-<꾸미기>]-run-1..8.webp, -stand.webp (높이 240, 작은 것 -s 높이 96)
        꾸미기: 없음(하네스만), bandana-red, bandana-yellow(빨강을 코드로 바꾼 것)
  art/캐릭터만들기/B3/원본/dog-nap.png → pet-dog-nap.webp (+ -s)
  art/캐릭터만들기/B3/원본/badges.png(4×3), medals.png(3×2) → app/assets/badges/<id>.webp (256×256, 작은 것 -s 96×96)
"""
import sys, colorsys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import run_cycle as rc
from bg import bg_estimate

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art' / '캐릭터만들기' / 'B3' / '원본'
PET = ROOT / 'app' / 'assets' / 'character' / 'pet'
BADGE = ROOT / 'app' / 'assets' / 'badges'

BADGE_IDS = ['badge-steady-1', 'badge-steady-2', 'badge-steady-3', 'badge-volume-1', 'badge-volume-2', 'badge-volume-3',
             'badge-week-4', 'badge-km-50', 'hidden-seven-days', 'hidden-first-goal', 'hidden-locked']
MEDAL_IDS = ['medal-first-podium', 'medal-first-win', 'medal-course-river-5k', 'medal-course-hill-5k', 'medal-course-final-hill-10k']
YELLOW = (242, 181, 58)


def save_webp(im, path, q=86):
    im.save(path, 'WEBP', quality=q, method=4)


def sizes(im, path_base, h=240, hs=96):
    for hh, suf in ((h, ''), (hs, '-s')):
        g = im.resize((max(1, round(im.width * hh / im.height)), hh), Image.LANCZOS)
        save_webp(g, Path(str(path_base) + suf + '.webp'))


def recolor_bandana(im):
    """빨간 반다나(가장 큰 빨간 덩어리)만 노랑으로. 혀(작은 분홍 덩어리)는 그대로."""
    a = np.asarray(im).astype(np.float32)
    rgb = a[..., :3] / 255
    mx, mn = rgb.max(2), rgb.min(2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    red = (a[..., 3] > 60) & (r == mx) & (sat > 0.45) & (mx > 0.35) & (g < r * 0.42) & (b < r * 0.42)
    n, lab, st, _ = cv2.connectedComponentsWithStats(red.astype(np.uint8), connectivity=8)
    if n <= 1:
        return im
    big = st[1:, cv2.CC_STAT_AREA].max()
    keep = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * 0.35]
    m = np.isin(lab, keep).astype(np.uint8)
    m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m = np.asarray(Image.fromarray(m * 255).filter(ImageFilter.GaussianBlur(0.8))) / 255.0
    lum = (0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2]) / 255
    k = np.clip(lum / 0.42, 0.35, 1.35)[..., None]           # 그늘·빛은 그대로 두고 색만 바꾼다
    tgt = np.array(YELLOW, np.float32)[None, None, :] * k
    out = a.copy()
    out[..., :3] = a[..., :3] * (1 - m[..., None]) + np.clip(tgt, 0, 255) * m[..., None]
    return Image.fromarray(out.astype(np.uint8), 'RGBA')


def dogs():
    PET.mkdir(parents=True, exist_ok=True)
    rc.COLS, rc.ROWS, rc.PET_BAND = 3, 3, 0.75
    for stage in ('baby', 'young', 'adult'):
        for gear in ('plain', 'bandana'):
            fs, _ = rc.frames(SRC / f'dog-{stage}-{gear}.png', 'pet')
            wears = [''] if gear == 'plain' else ['-bandana-red', '-bandana-yellow']
            for w in wears:
                for i, f in enumerate(fs):
                    if w == '-bandana-yellow':
                        f = recolor_bandana(f)
                    name = f'pet-dog-{stage}{w}-' + (f'run-{i + 1}' if i < 8 else 'stand')
                    sizes(f, PET / name)
            print('강아지', stage, gear, fs[0].size)
    rc.COLS, rc.ROWS, rc.PET_BAND = 4, 2, 0.6


def flat_alpha(a, tol=10):
    """가장자리에서 이어진 배경만 지운다(아이콘·낮잠용)."""
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    cand = (diff <= tol).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgm = np.isin(lab, list(border)) & (cand > 0)
    al = Image.fromarray(((~bgm) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(al)


def icons(sheet, cols, rows, ids):
    BADGE.mkdir(parents=True, exist_ok=True)
    a = np.asarray(Image.open(sheet).convert('RGB')).astype(np.float32)
    H, W = a.shape[:2]
    out = []
    for k, id_ in enumerate(ids):
        r, c = divmod(k, cols)
        x0, x1, y0, y1 = int(c * W / cols), int((c + 1) * W / cols), int(r * H / rows), int((r + 1) * H / rows)
        cell = a[y0:y1, x0:x1]
        al = flat_alpha(cell)
        # 가장 큰 덩어리(+ 붙은 작은 별 등)만
        n, lab, st, _ = cv2.connectedComponentsWithStats((al > 40).astype(np.uint8), connectivity=8)
        big = st[1:, cv2.CC_STAT_AREA].max()
        keep = np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * 0.004])
        im = Image.fromarray(np.dstack([cell, al * keep]).astype(np.uint8), 'RGBA')
        im = im.crop(im.getbbox())
        out.append((id_, im))
    # 같은 틀: 가장 큰 아이콘이 256 칸의 88%에 들어가는 한 배율로 모두 맞춘다(크기 차이가 그림 차이로 남게)
    s = 256 * 0.88 / max(max(im.size) for _, im in out)
    for id_, im in out:
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        box = Image.new('RGBA', (256, 256))
        box.alpha_composite(im, ((256 - im.width) // 2, (256 - im.height) // 2))
        save_webp(box, BADGE / f'{id_}.webp', 90)
        save_webp(box.resize((96, 96), Image.LANCZOS), BADGE / f'{id_}-s.webp', 90)
    print('아이콘', sheet.name, len(out))


def nap():
    a = np.asarray(Image.open(SRC / 'dog-nap.png').convert('RGB')).astype(np.float32)
    al = flat_alpha(a, tol=8)
    im = Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')
    im = im.crop(im.getbbox())
    sizes(im, PET / 'pet-dog-nap', 240, 96)
    print('낮잠', im.size)


if __name__ == '__main__':
    dogs()
    nap()
    icons(SRC / 'badges.png', 4, 3, BADGE_IDS)
    icons(SRC / 'medals.png', 3, 2, MEDAL_IDS)

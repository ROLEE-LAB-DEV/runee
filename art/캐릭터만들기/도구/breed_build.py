# -*- coding: utf-8 -*-
"""A7 새 품종 그림 다듬기 (캐릭터 방, 2026-11-20 밤).  python art/캐릭터만들기/도구/breed_build.py [품종 ...]

원본 art/캐릭터만들기/품종/원본/<품종>-sheet.png, <품종>-nap.png → app/assets/character/pet/
  강아지: pet-<품종>-adult-run-1..8 | -stand  (3×3 칸)          하네스만(꾸미기 없음), 다 큰 모습 한 벌
  고양이: pet-<품종>-adult-stand | -sit | -greet-1 | -greet-2 (2×2 칸)
  낮잠:   pet-<품종>-nap
  치즈 고양이(pet-cat-cheese): 고등어 고양이(B3-2차/원본/cat-adult-plain.png, cat-nap.png)의 털색을 코드로 바꾼다
  아이템 아이콘: app/assets/items/<id>.webp, <id>-s.webp (256 / 96, 서 있기 그림)
"""
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import run_cycle as rc
import b3_build as b1

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art/캐릭터만들기/품종/원본'
PET = ROOT / 'app/assets/character/pet'
ITEMS = ROOT / 'app/assets/items'
DOGS = ['maltese', 'shiba', 'jindo', 'labrador', 'poodle', 'collie', 'greyhound', 'samoyed']
CATS = ['russian-blue']
CAT_NAMES = ['stand', 'sit', 'greet-1', 'greet-2']
RUN_NAMES = [f'run-{i}' for i in range(1, 9)] + ['stand']


def icon(im, id_):
    im = im.crop(im.getbbox())
    for S, suf in ((256, ''), (96, '-s')):
        s = S * 0.92 / max(im.size)
        g = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        box = Image.new('RGBA', (S, S)); box.alpha_composite(g, ((S - g.width) // 2, S - g.height - round(S * 0.03)))
        box.save(ITEMS / f'{id_}{suf}.webp', 'WEBP', quality=88, method=4)


def nap(path, id_):
    """낮잠: 그랩컷(흰 개도 크림 배경과 가르게)으로 배경을 지운다."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    al = rc.alpha_gc(a)
    n, lab, st, _ = cv2.connectedComponentsWithStats((al > 40).astype(np.uint8), connectivity=8)
    if n > 1:
        big = st[1:, cv2.CC_STAT_AREA].max()
        al = al * np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * 0.03])
    im = Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')
    im = im.crop(im.getbbox())
    b1.sizes(im, PET / f'pet-{id_}-nap', 240, 96)


def cheese(im):
    """고등어(회갈색 줄무늬) → 치즈(주황 줄무늬). 털(채도 낮은 곳)만 밝기에 따라 주황 사다리로, 눈·초록 목줄·흰 가슴은 그대로."""
    a = np.asarray(im).astype(np.float32)
    rgb = a[..., :3] / 255
    mx, mn = rgb.max(2), rgb.min(2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    lum = 0.3 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2]
    teal = (rgb[..., 1] > rgb[..., 0] + 0.08) & (rgb[..., 2] > rgb[..., 0] + 0.05)
    green_eye = (rgb[..., 1] > rgb[..., 2] + 0.08) & (sat > 0.35)
    fur = (sat < 0.6) & ~teal & ~green_eye & (a[..., 3] > 0)
    w = np.clip((0.86 - lum) / 0.2, 0, 1) * fur              # 아주 밝은 흰 털(가슴·턱)은 덜 바꾼다
    dark, light = np.array([150, 66, 18], np.float32), np.array([255, 196, 128], np.float32)
    t = np.clip((lum - 0.12) / 0.62, 0, 1)[..., None]
    tgt = dark + (light - dark) * t
    out = a.copy()
    out[..., :3] = a[..., :3] * (1 - w[..., None]) + tgt * w[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def dogs(names):
    for b in names:
        rc.COLS, rc.ROWS, rc.PET_BAND = 3, 3, 0.75
        fs, _ = rc.frames(SRC / f'{b}-sheet.png', 'pet')
        for i, f in enumerate(fs): b1.sizes(f, PET / f'pet-{b}-adult-{RUN_NAMES[i]}')
        nap(SRC / f'{b}-nap.png', b)
        icon(fs[8], f'pet-{b}')
        print('강아지', b, fs[0].size)


def cats(names):
    for b in names:
        rc.COLS, rc.ROWS, rc.PET_BAND = 2, 2, 0.6
        fs, _ = rc.frames(SRC / f'{b}-sheet.png', 'pet')
        for i, f in enumerate(fs): b1.sizes(f, PET / f'pet-{b}-adult-{CAT_NAMES[i]}')
        nap(SRC / f'{b}-nap.png', b)
        icon(fs[1], f'pet-{b}')
        print('고양이', b, fs[0].size)


def cat_cheese():
    rc.COLS, rc.ROWS, rc.PET_BAND = 2, 2, 0.6
    fs, _ = rc.frames(ROOT / 'art/캐릭터만들기/B3-2차/원본/cat-adult-plain.png', 'pet')
    for i, f in enumerate(fs): b1.sizes(cheese(f), PET / f'pet-cat-cheese-adult-{CAT_NAMES[i]}')
    icon(cheese(fs[1]), 'pet-cat-cheese')
    n = Image.open(PET / 'pet-cat-nap.webp').convert('RGBA')        # 낮잠은 앱 그림(240)을 바꿔 쓴다: 원본에서 다시 지우면 결과가 달라질 수 있어
    src = Image.open(ROOT / 'art/캐릭터만들기/B3-2차/원본/cat-nap.png').convert('RGB')
    a = np.asarray(src).astype(np.float32); al = rc.alpha_gc(a)
    im = Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA'); im = im.crop(im.getbbox())
    b1.sizes(cheese(im), PET / 'pet-cat-cheese-nap', 240, 96)
    print('치즈 고양이', fs[0].size, n.size)


if __name__ == '__main__':
    args = sys.argv[1:]
    dogs([b for b in DOGS if not args or b in args])
    cats([b for b in CATS if not args or b in args])
    if not args or 'cheese' in args: cat_cheese()

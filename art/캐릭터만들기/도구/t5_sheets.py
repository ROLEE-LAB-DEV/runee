# -*- coding: utf-8 -*-
"""T5 결 모음 그림 (2026-11-19 캐릭터 방). 프로젝트 맨 위에서: python art/캐릭터만들기/도구/t5_sheets.py [body|head|item|small|preset]...
→ art/캐릭터만들기/T5-한눈에.png, T5-머리-한눈에.png, T5-아이템-한눈에.png, T5-작게-한눈에.png, T5-완성-한눈에.png"""
import sys, json
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, str(Path(__file__).parent))
from overview import character, label_grid, presets, FONT, SMALLF
from sheet import P, ROOT
OUT = ROOT / 'art' / '캐릭터만들기'
BOLD = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 18)
HAIRS = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
BASE = dict(face='f1', hairColor='black', skin='s2', eyewear=False, beard=False)


def body_sheet():
    rows = []
    for build, hair in (('a', 'short-up'), ('b', 'ponytail')):
        for t in ('round', 'slim'):
            for pose in ('stand', 'run', 'rest'):
                lk = dict(BASE, hair=hair, build=build)
                rows.append((f'몸 모양 {"1" if build == "a" else "2"}\n{"살찐 쪽" if t == "round" else "마른 쪽"} · {dict(stand="서기", run="달리기", rest="쉬기")[pose]}',
                             [(f'{s}단계', character(lk, t, s, pose)) for s in range(1, 6)]))
    label_grid(rows, cell=(190, 300), title_w=200).save(OUT / 'T5-한눈에.png')


def head_sheet():
    rows = []
    for hair in HAIRS:
        H = P['heads'][hair]
        lk = dict(BASE, hair=hair, build='a' if hair in ('short-up', 'side-part', 'short-curly', 'buzz') else 'b')
        items = [('기본', character(lk, 'round', 3, 'portrait'))]
        for f in ('f2', 'f3'):
            if f in H['faces']: items.append((f'얼굴 {f}', character(dict(lk, face=f), 'round', 3, 'portrait')))
        if 'glasses' in H['patches']: items.append(('안경', character(dict(lk, eyewear=True), 'round', 3, 'portrait')))
        if 'stubble' in H['patches']: items.append(('수염', character(dict(lk, beard=True), 'round', 3, 'portrait')))
        for a, n in (('cap', '모자'), ('headband', '헤어밴드'), ('sunglasses', '선글라스')):
            if a in H['patches']: items.append((n, character(lk, 'round', 3, 'portrait', acc=a)))
        items.append(('갈색·밝은 피부', character(dict(lk, hairColor='brown', skin='s1'), 'round', 3, 'portrait')))
        items.append(('희끗·구릿빛', character(dict(lk, hairColor='gray', skin='s3'), 'round', 3, 'portrait')))
        rows.append((hair, items))
    label_grid(rows, cell=(170, 200), title_w=150).save(OUT / 'T5-머리-한눈에.png')


def item_sheet():
    names = list(json.loads((Path(__file__).parent / 'items.json').read_text(encoding='utf-8')))
    D = ROOT / 'app' / 'assets' / 'items'
    cols, cw, chh = 8, 170, 200
    sh = Image.new('RGB', (cols * cw, ((len(names) + cols - 1) // cols) * chh), (250, 240, 228))
    d = ImageDraw.Draw(sh)
    for i, n in enumerate(names):
        im = Image.open(D / f'{n}.png').convert('RGBA'); im.thumbnail((150, 150))
        x, y = (i % cols) * cw, (i // cols) * chh
        sh.paste(im, (x + (cw - im.width) // 2, y + 8), im)
        s = Image.open(D / f'{n}-s.png').convert('RGBA'); s.thumbnail((40, 40))
        sh.paste(s, (x + cw - 46, y + 120), s)
        d.text((x + 6, y + 170), n, fill=(70, 60, 50), font=SMALLF)
    sh.save(OUT / 'T5-아이템-한눈에.png')


def edge(im, r, color=(255, 255, 255)):
    """assemble/index.js whiteEdge와 같은 일: 그림 둘레에 밝은 테두리"""
    a = np.asarray(im.getchannel('A'))
    p = int(np.ceil(r)) + 1
    a2 = np.pad(a, p)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(np.ceil(r)) + 1,) * 2)
    d = cv2.dilate(a2, k)
    base = Image.new('RGBA', (a2.shape[1], a2.shape[0]), color + (0,))
    base.putalpha(Image.fromarray(d))
    base.alpha_composite(im, (p, p))
    return base


def small_sheet():
    mp = Image.open(ROOT / 'design' / 'ui' / '시안' / '캡처' / '03-오늘의훈련.png').convert('RGB')
    mp = mp.crop((0, int(mp.height * .25), mp.width, int(mp.height * .55)))
    ps = presets()
    chars = [(n, lk, bt) for n, lk, bt in ps][:6]
    W = 40 + len(chars) * 2 * 110
    H = 2 * 175 + 40
    bg = mp.resize((W, round(mp.height * W / mp.width)))
    if bg.height < H: bg = mp.resize((round(mp.width * H / mp.height), H))
    bg = bg.crop((0, 0, W, H))
    d = ImageDraw.Draw(bg)
    for r, size in enumerate((96, 120)):
        y0 = 20 + r * 175
        for i, (n, lk, bt) in enumerate(chars):
            st = 1 + (i * 2) % 5
            im = character(lk, bt, st, 'run')
            im = im.crop(im.getchannel('A').getbbox())
            im = im.resize((max(1, round(im.width * size / im.height)), size), Image.LANCZOS)
            for k, on in enumerate((False, True)):
                t = edge(im, max(1.5, size / 60)) if on else im
                x = 20 + (i * 2 + k) * 110 + (110 - t.width) // 2
                bg.paste(t, (x, y0 + 150 - t.height), t)
        d.rectangle((6, y0 - 4, 260, y0 + 20), fill=(255, 255, 255))
        d.text((10, y0 - 4), f'높이 {size}px · 칸마다 왼쪽 끔 / 오른쪽 켬', fill=(30, 30, 30), font=BOLD)
    bg.save(OUT / 'T5-작게-한눈에.png')


def preset_sheet():
    D = ROOT / 'app' / 'assets' / 'character' / 'preset'
    rows = []
    for p in sorted(x.name for x in D.iterdir() if x.is_dir()):
        rows.append((p, [(pose, Image.open(D / p / f'{pose}.png').convert('RGBA')) for pose in ('stand', 'run', 'portrait')]))
    label_grid(rows, cell=(260, 380), title_w=80).save(OUT / 'T5-완성-한눈에.png')


if __name__ == '__main__':
    todo = sys.argv[1:] or ['body', 'head', 'item', 'small', 'preset']
    for t in todo:
        globals()[f'{t}_sheet'](); print(t)

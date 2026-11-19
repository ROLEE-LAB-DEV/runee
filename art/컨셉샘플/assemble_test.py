# -*- coding: utf-8 -*-
"""짧은 조립 시험: 헤어 그림(가로 4칸)의 1·2번 머리 × 체형 그림(살찐쪽 1단계, 마른쪽 1단계) → 조립시험-S?.png
흰 티셔츠의 맨 위(옷깃)를 기준선으로 머리를 떼어 붙인다."""
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'art' / '캐릭터만들기' / '도구'))
from bg import remove_bg_edge
D = Path(__file__).parent
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 22)


def cells(path, n):
    im = Image.open(path).convert('RGB'); w = im.width // n
    out = []
    for i in range(n):
        tmp = D / '로그' / f'_cell{i}.png'
        im.crop((i * w, 0, (i + 1) * w, im.height)).save(tmp)
        c = remove_bg_edge(tmp); tmp.unlink(); out.append(c)
    return out


def shirt_top(im, lo=0.15, hi=0.75):
    a = np.asarray(im).astype(int); h = a.shape[0]
    white = (a[..., 3] > 128) & (a[..., :3].min(2) > 200) & (a[..., :3].max(2) - a[..., :3].min(2) < 35)
    rows = np.where(white.sum(1) > a.shape[1] * 0.08)[0]
    rows = rows[(rows > h * lo) & (rows < h * hi)]
    return int(rows.min()) if len(rows) else int(h * .35)


def head_part(im):
    y = shirt_top(im, 0.3, 0.95)
    a = np.asarray(im).copy(); a[y + 4:, :, 3] = 0
    h = Image.fromarray(a); bb = h.getchannel('A').getbbox(); return h.crop(bb)


def body_part(im):
    y = shirt_top(im)
    a = np.asarray(im).copy()
    top = a[:y, :, 3] > 128
    xs = np.where(top.any(0))[0]
    hw = xs.max() - xs.min() if len(xs) else im.width * .5
    cx = (xs.max() + xs.min()) / 2 if len(xs) else im.width / 2
    a[:y - 2, :, 3] = 0
    return Image.fromarray(a), y, hw, cx


def run(s):
    heads = [head_part(c) for c in cells(D / f'{s}-헤어.png', 4)[:2]]
    slim = D / f'{s}-마른쪽.png'
    if not slim.exists(): slim = D / f'{s}-마른쪽-신호.png'
    bodies = [cells(D / f'{s}-살찐쪽.png', 3)[0], cells(slim, 3)[0]]
    out = []
    for b in bodies:
        body, y, hw, cx = body_part(b)
        for h in heads:
            s_ = hw * 1.05 / h.width
            hh = h.resize((max(1, round(h.width * s_)), max(1, round(h.height * s_))), Image.LANCZOS)
            pad = hh.height
            c = Image.new('RGBA', (body.width, body.height + pad), (0, 0, 0, 0))
            c.alpha_composite(body, (0, pad))
            c.alpha_composite(hh, (int(cx - hh.width / 2), pad + y + 6 - hh.height))
            out.append(c.crop(c.getchannel('A').getbbox()))
    sh = Image.new('RGB', (4 * 300, 440), (245, 240, 232)); d = ImageDraw.Draw(sh)
    for i, c in enumerate(out):
        t = c.copy(); t.thumbnail((290, 400)); sh.paste(t, (i * 300 + (300 - t.width) // 2, 430 - t.height), t)
    d.text((8, 4), f'{s} 조립 시험: 머리 2 × 몸 2 (헤어 그림의 머리를 체형 그림의 몸에)', fill='black', font=F)
    sh.save(D / f'조립시험-{s}.png')


for s in sys.argv[1:]:
    run(s)

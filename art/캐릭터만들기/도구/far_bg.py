# -*- coding: utf-8 -*-
"""경주 먼 배경: Codex 원본(동작시험/배경/far-<kind>.png)의 아래 풀밭을 잘라 내고, 양 끝을 섞어 이음매 없이 만든 뒤 app/assets/game/far-<kind>.jpg로 저장."""
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art/캐릭터만들기/동작시험/배경'
OUT = ROOT / 'app/assets/game'
KEEP = {'flat': 0.97, 'hill': 0.76, 'finalHill': 0.82}   # 위에서부터 남길 비율(지평선 아래 조금까지)
for k, keep in KEEP.items():
    im = Image.open(SRC / f'far-{k}.png').convert('RGB')
    im = im.crop((0, 0, im.width, int(im.height * keep)))
    a = np.asarray(im).astype(np.float32)
    w = a.shape[1]; o = int(w * 0.14)
    t = np.linspace(0, 1, o)[None, :, None]
    out = a[:, : w - o].copy()
    out[:, :o] = a[:, w - o:] * (1 - t) + a[:, :o] * t      # 오른쪽 끝 → 왼쪽 처음으로 이어지게
    im2 = Image.fromarray(out.clip(0, 255).astype(np.uint8))
    im2 = im2.resize((round(im2.width * 360 / im2.height), 360), Image.LANCZOS)
    im2.save(OUT / f'far-{k}.jpg', quality=84, optimize=True, progressive=True)
    print(k, im2.size, (OUT / f'far-{k}.jpg').stat().st_size)

# -*- coding: utf-8 -*-
"""실험: 머리(B)를 몸(A) 위에 붙여 본다. 몸의 원래 머리는 목 위에서 지우고 큰 머리로 덮는다."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
from bg import remove_bg, remove_bg_edge
E = Path('art/캐릭터만들기/실험')
OUT = Path('art/캐릭터만들기/조립시험'); OUT.mkdir(exist_ok=True)

def neck_bottom(head):
    """머리 그림에서 목 잘린 면(가장 아래 불투명 줄)의 가운데와 너비"""
    rgb = np.asarray(head.convert('RGB')).astype(int)
    skinish = (rgb[..., 0] > 150) & (rgb[..., 0] > rgb[..., 2] + 25) & (rgb.sum(2) > 330)
    a = (np.asarray(head.getchannel('A')) > 128) & skinish
    # 목: 아래쪽 피부 덩어리. 가운데 열 근처에서 가장 아래 피부 줄
    ys = np.where(a.any(1))[0]; yb = ys[-1]
    # 아래에서 3% 위 줄의 불투명 구간 = 목
    y = int(yb - head.height * 0.03)
    xs = np.where(a[y])[0]
    return (xs[0] + xs[-1]) / 2, yb, xs[-1] - xs[0]

def body_neck(body):
    """몸 그림에서 목: 머리 아래 가장 좁은 줄(위 40% 안)"""
    a = np.asarray(body.getchannel('A')) > 128
    h = a.shape[0]
    best = None
    for y in range(int(h * .08), int(h * .35)):
        xs = np.where(a[y])[0]
        if len(xs) < 5: continue
        w = xs[-1] - xs[0]
        if best is None or w < best[2]: best = ((xs[0] + xs[-1]) / 2, y, w)
    return best

bodies = {k: remove_bg(E / f'{k}.png') for k in ['A1-몸-둥근-1', 'A2-몸-가는-1', 'A3-몸-둥근-5']}
heads = {k: remove_bg_edge(E / f'{k}.png') for k in ['B1-머리-포니테일', 'B2-머리-올림머리', 'B3-머리-단발']}
sheet = Image.new('RGB', (6 * 300, 3 * 470), (248, 228, 210))
for j, (bk, b) in enumerate(bodies.items()):
  for HS in (1.0, 1.4):
      cx, ny, nw = body_neck(b)
      for i, (hk, hd) in enumerate(heads.items()):
          hx, hy, hw = neck_bottom(hd)
          # 목 너비를 몸의 목보다 조금 넓게 맞춤 -> 머리 크기가 정해짐
          s = (nw * 1.25) / hw * HS
          hd2 = hd.resize((round(hd.width * s), round(hd.height * s)), Image.LANCZOS)
          # 몸의 원래 머리 지우기: 목 줄보다 위는 투명 (팔이 그 위로 안 올라간다고 가정)
          bb = b.copy(); ar = np.asarray(bb).copy(); ar[:int(ny + 2), :, 3] = 0; bb = Image.fromarray(ar)
          top = int(ny + nw * 0.35 - hy * s)   # 머리 목이 몸 목 안으로 조금 들어가게
          W = max(bb.width, hd2.width); pad = max(0, -top)
          canvas = Image.new('RGBA', (W + 200, bb.height + pad), (0, 0, 0, 0))
          ox = (canvas.width - bb.width) // 2
          canvas.alpha_composite(bb, (ox, pad))
          canvas.alpha_composite(hd2, (int(ox + cx - hx * s), top + pad))
          canvas = canvas.crop(canvas.getchannel('A').getbbox())
          canvas.save(OUT / f'{bk[:2]}x{hk[:2]}-{HS}.png')
          t = canvas.copy(); t.thumbnail((290, 460)); col = i * 2 + (HS > 1)
          sheet.paste(t, (col * 300 + (300 - t.width) // 2, j * 470 + (470 - t.height)), t)
sheet.save(OUT / '한눈에-2차.png')

# -*- coding: utf-8 -*-
"""겨울 아이보리 조끼 색 맞추기 (2026-11-26 그림 방): 몸마다 조끼가 탄색/크림으로 다른 것을, 조끼(밝은 상의) 픽셀만 Lab 가운데 값을 320장 공통 목표로 옮긴다. 피부·남색 소매·하의는 안 건드림.
  python art/전신/도구/release3_vest.py <폴더>   (겨울아이보리/<폴더> 그림을 제자리에서 고침. 지도는 앱용 것)"""
import sys, os, re, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release3 as R
kit = 'winter-ivory'; B = 'art/전신/겨울아이보리/'; fo = sys.argv[1]
def lab(x): return cv2.cvtColor(x[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
info = {}
for p in R.people(kit):
    for s in range(1, 6):
        for q in ('stand', 'run'):
            i = f'{p}-{s}-{q}'
            im = np.asarray(Image.open(f'{B}{fo}/{i}-{kit}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{B}앱용/{i}-{kit}-cloth.webp').convert('RGB'))
            mk = np.asarray(Image.open(f'{B}앱용/{i}-{kit}-mask.webp').convert('RGB'))
            L = lab(im)
            m = (cl[..., 0] > 200) & (mk[..., 1] < 60) & (mk[..., 0] < 60) & (im[..., 3] > 240) & (L[..., 0] > 70)
            m = cv2.erode(m.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            info[i] = (m, L)
meds = {i: np.median(L[m], 0) for i, (m, L) in info.items() if m.sum() > 400}
tgt = np.median(np.array(list(meds.values())), 0)
dev = sorted(((float(np.linalg.norm(v - tgt)), i) for i, v in meds.items()), reverse=True)
print('목표 Lab', tgt.round(1), '편차 상위', [(round(a, 1), b) for a, b in dev[:6]], '평균', round(float(np.mean([a for a, _ in dev])), 2))
n = 0
for i, v in meds.items():
    if np.linalg.norm(v - tgt) < 3: continue
    m, L = info[i]; d = (tgt - v)
    mf = cv2.GaussianBlur(m.astype(np.float32), (5, 5), 0)[..., None]
    L2 = L + d * mf
    rgb = (np.clip(cv2.cvtColor(L2.astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
    f = f'{B}{fo}/{i}-{kit}.webp'; a = np.asarray(Image.open(f).convert('RGBA'))
    Image.fromarray(np.dstack([rgb, a[..., 3]]), 'RGBA').save(f, quality=85, method=4); n += 1
print('고친 그림', n)

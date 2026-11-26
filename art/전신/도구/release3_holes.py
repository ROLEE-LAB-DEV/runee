# -*- coding: utf-8 -*-
"""320장 숫자 탐지 (2026-11-26 그림 방): 옷·피부 지도는 있는데 그림이 투명한 곳, 갇힌 작은 투명 구멍, 반투명 얼룩.
  python art/전신/도구/release3_holes.py <옷키> <폴더>   -> art/전신/출시3벌점검/<옷키>/숫자-<폴더>.json + 의심 순위"""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release3 as R
kit, folder = sys.argv[1], sys.argv[2]
B = f'art/전신/{R.CFG[kit]["dir"]}/'
res = {}
for p in R.people(kit):
    for s in range(1, 6):
        for q in ('stand', 'run'):
            i = f'{p}-{s}-{q}'
            a = np.asarray(Image.open(f'{B}{folder}/{i}-{kit}.webp').convert('RGBA'))[..., 3]
            cl = np.asarray(Image.open(f'{B}앱용/{i}-{kit}-cloth.webp').convert('RGB'))
            mk = np.asarray(Image.open(f'{B}앱용/{i}-{kit}-mask.webp').convert('RGB'))
            solid = (a > 128).astype(np.uint8)
            n, lab, st, cen = cv2.connectedComponentsWithStats(1 - solid, connectivity=4)
            H, W = a.shape
            small = 0; pos = []
            for k in range(1, n):
                x, y, w, h, ar = st[k]
                if x == 0 or y == 0 or x + w == W or y + h == H: continue
                if 3 <= ar <= 900 and y + h < 800: small += int(ar); pos.append((int(cen[k][0]), int(cen[k][1]), int(ar)))
            clo = int(((cl[..., :2].max(2) > 128) & (a < 200)).sum())
            skn = int(((mk[..., 1] > 128) & (a < 200)).sum())
            fill = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
            inter = cv2.erode(fill, np.ones((9, 9), np.uint8)) > 0
            tr = int((inter & (a < 200) & (a >= 20)).sum())
            res[i] = dict(small=small, pos=pos[:5], cloth_no_alpha=clo, skin_no_alpha=skn, translucent=tr)
json.dump(res, open(f'art/전신/출시3벌점검/{kit}/숫자-{folder}.json', 'w'), ensure_ascii=False)
for key in ('small', 'cloth_no_alpha', 'skin_no_alpha', 'translucent'):
    v = sorted(((r[key], i) for i, r in res.items()), reverse=True)
    print(kit, key, 'median', int(np.median([x[0] for x in v])), '상위', v[:8])

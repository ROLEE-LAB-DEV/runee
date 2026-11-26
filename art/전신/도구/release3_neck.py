# -*- coding: utf-8 -*-
"""목 틈 탐지 (2026-11-26 그림 방): 맨몸 그림(app/assets/character/whole)에서 턱 아래 피부인데 합성본이 비어 있는 점 수.
  python art/전신/도구/release3_neck.py <옷키> <폴더> [임계=30]  -> 출시3벌점검/<옷키>/목틈-<폴더>.json"""
import sys, os, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release3 as R, acc
kit, folder = sys.argv[1], sys.argv[2]; TH = int(sys.argv[3]) if len(sys.argv) > 3 else 30
B = f'art/전신/{R.CFG[kit]["dir"]}/'
C = json.load(open(acc.F + '머리좌표.json')); W = 'app/assets/character/whole/'
res = {}
for p in R.people(kit):
    for s in range(1, 6):
        for q in ('stand', 'run'):
            i = f'{p}-{s}-{q}'; t = C[i]
            comp = np.asarray(Image.open(f'{B}{folder}/{i}-{kit}.webp').convert('RGBA'))
            base = np.asarray(Image.open(f'{W}{i}.webp').convert('RGBA')); bm = np.asarray(Image.open(f'{W}{i}-mask.webp').convert('RGB'))
            y0 = int(t['cy']) + 30; y1 = int(t['cy']) + 120; x0 = int(t['fl']) + 10; x1 = int(t['fr']) - 10
            sk = (bm[..., 1] > 128) & (base[..., 3] > 200) & ~(bm[..., 0] > 128)
            res[i] = int((sk[y0:y1, x0:x1] & (comp[y0:y1, x0:x1, 3] < 128)).sum())
json.dump(res, open(f'art/전신/출시3벌점검/{kit}/목틈-{folder}.json', 'w'), ensure_ascii=False)
bad = sorted(((v, i) for i, v in res.items() if v >= TH), reverse=True)
print(kit, folder, '목틈 >=', TH, ':', len(bad), '/', len(res)); print(bad[:60])

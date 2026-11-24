# -*- coding: utf-8 -*-
# 지도 비트 수 줄이기 추가 시험: python art/전신/도구/size_test2.py → art/전신/재킷/용량시험2.json
import sys, os, io, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import recolor as R
import cloth as CL
APP = 'app/assets/character/whole/'
IDS = ['slim-long-straight-3-stand', 'f-round-ponytail-2-run', 'round-wavy-short-5-stand', 'f-slim-bob-4-run', 'm-1-run', 'w-5-stand']
res = {}


def tint(rgba, lab, mk, cl, zn):
    o = R.paint(rgba, mk[..., 0], mk[..., 1], lab, 'ash', 's3', 's2')
    return CL.paint(o, cl, zn, '노을')


for bits in (8, 7, 6, 5, 4):
    sz = {'mask': [], 'cloth': [], 'zone': []}; dm, dp, dx = [], [], []
    for i in IDS:
        rgba = np.asarray(Image.open(f'{APP}{i}-jacket.webp').convert('RGBA'))
        lab = cv2.cvtColor(rgba[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
        ref = {}; new = {}
        for part in ('mask', 'cloth', 'zone'):
            arr = np.asarray(Image.open(f'{APP}{i}-jacket-{part}.webp').convert('RGB'))
            sh = 8 - bits
            q = (((arr.astype(int) >> sh) << sh) + ((1 << sh) // 2 if sh else 0)).clip(0, 255)
            q = np.where(arr == 0, 0, np.where(arr == 255, 255, q)).astype(np.uint8)      # 0과 255(완전히 아님/맞음)는 그대로 둔다
            b = io.BytesIO(); Image.fromarray(q, 'RGB').save(b, 'WEBP', lossless=True, method=6); sz[part].append(len(b.getvalue()))
            ref[part] = arr; new[part] = q
        a = tint(rgba, lab, ref['mask'].astype(np.float32) / 255, ref['cloth'].astype(np.float32), ref['zone'].astype(np.float32))
        b_ = tint(rgba, lab, new['mask'].astype(np.float32) / 255, new['cloth'].astype(np.float32), new['zone'].astype(np.float32))
        m = rgba[..., 3] > 128
        d = np.abs(a[..., :3].astype(int) - b_[..., :3].astype(int)).max(-1)[m]
        dm.append(d.mean()); dp.append((d > 6).mean() * 100); dx.append(d.max())
    res[f'{bits}비트'] = dict(mask바이트=int(np.mean(sz['mask'])), cloth바이트=int(np.mean(sz['cloth'])), zone바이트=int(np.mean(sz['zone'])), 칠한결과_평균차이=round(float(np.mean(dm)), 3), 차이6초과_픽셀퍼센트=round(float(np.mean(dp)), 3), 최대차이=int(max(dx)))
    print(bits, res[f'{bits}비트'], flush=True)
json.dump(res, open('art/전신/재킷/용량시험2.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

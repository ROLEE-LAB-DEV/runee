# -*- coding: utf-8 -*-
# 시범 2 합성: ②(긴 머리)의 머리카락을 ①(재킷 판) 위에 얹는다 → ③(한 번에 그림)과 견준다
import sys, os
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key
from recolor import masks
B = 'art/전신/몸판시범/'
os.makedirs(B + '합성', exist_ok=True)
for st in (1, 5):
    for q in ('stand', 'run'):
        j = np.asarray(key(Image.open(f'{B}원본/jacket-{st}-{q}.png')))
        hr = key(Image.open(f'{B}원본/hair-{st}-{q}.png')).resize((j.shape[1], j.shape[0]))
        h = np.asarray(hr)
        hm, sk, lab = masks(h)
        # 머리카락만: 머리 지도 중 어두운 것(옷·피부 제외), 가장자리 부드럽게
        L = lab[..., 0]
        m = ((hm > 0.5) & (L < 55)).astype(np.float32)
        m = cv2.GaussianBlur(m, (5, 5), 1.2)[..., None]
        out = j.astype(np.float32).copy()
        out[..., :3] = out[..., :3] * (1 - m) + h[..., :3].astype(np.float32) * m
        out[..., 3] = np.maximum(out[..., 3], h[..., 3] * m[..., 0])
        Image.fromarray(out.clip(0, 255).astype(np.uint8), 'RGBA').save(f'{B}합성/{st}-{q}.png')
        print('합성', st, q)

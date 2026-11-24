# -*- coding: utf-8 -*-
# 팔 결(근육 윤곽) 점검: python art/전신/도구/arm_texture.py <판폴더> → 판마다 맨 팔 피부의 명암 굴곡(고주파 에너지)을 판 바탕 원본(기본 티셔츠 그림)과 견준 비
import sys, os, json
sys.path.insert(0, 'art/전신/도구')
import numpy as np, cv2
from PIL import Image
from key import key
D = sys.argv[1]
def arm_energy(rgba):
    a = rgba[..., 3] > 200
    rgb = rgba[..., :3].astype(np.float32)
    skin = a & (rgb[..., 0] > rgb[..., 2] + 25) & (rgb[..., 0] > 150)
    ys = np.nonzero(a.any(1))[0]; top, bot = ys.min(), ys.max(); H = bot - top
    yy = np.arange(a.shape[0])[:, None]
    reg = skin & (yy > top + H * 0.26) & (yy < top + H * 0.58)       # 어깨~팔꿈치·손 높이의 맨살(얼굴·다리 제외)
    reg = cv2.erode(reg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    L = cv2.cvtColor(rgba[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)[..., 0]
    hp = cv2.GaussianBlur(L, (0, 0), 2) - cv2.GaussianBlur(L, (0, 0), 9)
    return float(np.abs(hp[reg]).mean()) if reg.sum() > 400 else None, int(reg.sum())
out = {}
for b in ['slim', 'round', 'f-slim', 'f-round']:
    for st in range(1, 6):
        for q in ('stand', 'run'):
            p = f'{D}판원본/{b}-{st}-{q}.png'
            if not os.path.exists(p): continue
            e1, n1 = arm_energy(np.asarray(key(Image.open(p)))); e0, n0 = arm_energy(np.asarray(key(Image.open(f'art/전신/원본-32/{b}-buzz-{st}-{q}.png'))))
            out[f'{b}-{st}-{q}'] = dict(판=round(e1, 3) if e1 else None, 원본=round(e0, 3) if e0 else None, 비=round(e1 / e0, 2) if e1 and e0 else None)
json.dump(out, open(D + '점검/팔결-판비.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
rs = [v['비'] for v in out.values() if v['비']]
print('평균', round(float(np.mean(rs)), 2), '최대', max(rs))
print('1~2단계 평균', round(float(np.mean([v['비'] for k, v in out.items() if k.split('-')[-2] in '12' and v['비']])), 2), '3단계', round(float(np.mean([v['비'] for k, v in out.items() if k.split('-')[-2] == '3' and v['비']])), 2), '4~5단계', round(float(np.mean([v['비'] for k, v in out.items() if k.split('-')[-2] in '45' and v['비']])), 2))
print(sorted([(v['비'], k) for k, v in out.items() if v['비']], reverse=True)[:12])

# -*- coding: utf-8 -*-
"""섞임 자동 점검 (아트 디렉터 방, 2026-11-23). 같은 인물의 단계 사이에서 머리 모양이 다른 장을 찾는다.
python art/전신/도구/check_mix.py <원본 폴더> [인물 id ...]  → 의심 목록 출력 + <원본 폴더>/섞임점검.json
- 그림마다: 초록 배경을 지우고(key.py), 머리 칠할 자리(recolor.masks)를 머리 범위(몸 높이 위 32%)에서 24×24로 줄인 모양 + 머리의 세로 길이(긴 머리)
- 같은 인물·같은 자세(서기끼리, 달리기끼리) 5장의 가운데 모양과 겹침(IoU)이 낮거나, 머리 길이가 크게 다르면 의심
"""
import sys, os, json
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key
from recolor import masks


def feat(path):
    im = key(Image.open(path))
    small = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    rgba = np.asarray(small)
    hair, skin, _ = masks(rgba)
    a = rgba[..., 3] > 128
    ys, xs = np.nonzero(a); top, H = ys.min(), ys.max() - ys.min()
    hy, hx = np.nonzero(hair > 0.5)
    if len(hy) < 50: return None
    length = (hy.max() - top) / H                     # 머리카락이 내려오는 깊이(긴 머리일수록 큼)
    y0, y1 = top, top + int(H * 0.32)
    region = (hair[y0:y1] > 0.5).astype(np.uint8)
    cols = np.nonzero(region.any(0))[0]
    if len(cols) == 0: return None
    region = region[:, cols.min():cols.max() + 1]
    shape = cv2.resize(region * 255, (24, 24), interpolation=cv2.INTER_AREA) > 96
    return shape, float(length), float(region.mean())


def main():
    src = sys.argv[1]
    files = sorted(f[:-4] for f in os.listdir(src) if f.endswith('.png'))
    people = sys.argv[2:] or sorted({f.rsplit('-', 2)[0] for f in files})
    out, sus = {}, []
    for p in people:
        for pose in ('stand', 'run'):
            ids = [f'{p}-{s}-{pose}' for s in range(1, 6) if f'{p}-{s}-{pose}' in files]
            fs = {i: feat(f'{src}/{i}.png') for i in ids}
            fs = {k: v for k, v in fs.items() if v is not None}
            if len(fs) < 3: continue
            med = np.median(np.stack([v[0] for v in fs.values()]).astype(float), axis=0) > 0.5
            lm = float(np.median([v[1] for v in fs.values()]))
            for i, (sh, ln, fill) in fs.items():
                iou = (sh & med).sum() / max(1, (sh | med).sum())
                out[i] = dict(iou=round(float(iou), 3), length=round(ln, 3), length_median=round(lm, 3))
                if iou < 0.55 or abs(ln - lm) > 0.12:
                    sus.append(i); out[i]['의심'] = True
                    print('의심', i, 'IoU', round(float(iou), 2), '머리 길이', round(ln, 2), '/ 가운데', round(lm, 2))
    json.dump(out, open(f'{src}/섞임점검.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('점검', len(out), '의심', len(sus))


if __name__ == '__main__':
    main()

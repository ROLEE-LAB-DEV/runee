# -*- coding: utf-8 -*-
"""안경 렌즈·테 칠할 자리 지도 시험 (2026-11-23, 새 그림 0장). 앱은 안 고친다.
python art/전신/도구/lens.py [id ...]  → art/전신/몸판시범2/안경색/지도/<id>-lens.png (R=테, G=렌즈 안쪽, 안경 덧그림과 같은 크기), 칠한 표본 모음
지도 만드는 법(자동): 덧그림과 같은 자리의 원래 그림을 견줘 '어두워진 가는 선'을 테로, 테가 닫아 둘러싼 안쪽 구멍을 렌즈로 본다."""
import sys, os, re, json
import numpy as np, cv2
from PIL import Image
A = 'app/assets/character/whole/'
OUT = 'art/전신/몸판시범2/안경색/'
os.makedirs(OUT + '지도', exist_ok=True)
GL = json.loads(open('app/character/whole-data.js', encoding='utf-8').read().split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])

def make_map(i):
    ov = np.asarray(Image.open(f'{A}{i}-glasses.webp').convert('RGBA')).astype(np.float32)
    x, y, w, h = GL[i]; base = Image.open(f'{A}{i}.webp').convert('RGBA')
    # 덧그림과 같은 크기로 원래 그림 조각을 오려 견준다 (덧그림은 box를 round해서 저장되므로 같은 비율로 되돌림)
    b = np.asarray(base.crop((round(x), round(y), round(x + w), round(y + h))).resize((ov.shape[1], ov.shape[0]), Image.LANCZOS)).astype(np.float32)
    Lo = cv2.cvtColor(ov[..., :3] / 255, cv2.COLOR_RGB2Lab)[..., 0]; Lb = cv2.cvtColor(b[..., :3] / 255, cv2.COLOR_RGB2Lab)[..., 0]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    bh = cv2.morphologyEx(Lo.astype(np.float32), cv2.MORPH_BLACKHAT, k)       # 주변보다 어두운 가는 선(덧그림만 봄)
    thick = cv2.morphologyEx((Lo < 48).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))   # 눈동자·눈썹·머리 같은 굵은 어두운 덩어리
    thick = cv2.dilate(thick, np.ones((5, 5), np.uint8)) > 0
    bb = cv2.cvtColor(np.clip(ov[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    fr = ((bh > 9) & ~thick & (ov[..., 3] > 200)).astype(np.uint8)
    fr = cv2.morphologyEx(fr, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(fr, 8)
    keep = np.zeros_like(fr)
    for kk in range(1, n):
        if st[kk, cv2.CC_STAT_AREA] >= 20: keep[lab == kk] = 1
    fr = keep
    # 렌즈: 테를 닫은 뒤 채워지는 구멍 (구멍 = 바깥 배경에서 이어지지 않는 곳)
    cl = cv2.morphologyEx(fr, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    ff = cl.copy(); mk = np.zeros((cl.shape[0] + 2, cl.shape[1] + 2), np.uint8)
    pad = cv2.copyMakeBorder(cl, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0).copy()
    cv2.floodFill(pad, np.zeros((pad.shape[0] + 2, pad.shape[1] + 2), np.uint8), (0, 0), 2)
    holes = (pad[1:-1, 1:-1] == 0).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(holes, 4)
    lens = np.zeros_like(holes)
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] >= 60: lens[lab == k] = 1
    return fr, lens, ov, b

def paint(ov, fr, lens, lens_rgb=None, lens_a=0.0, frame_rgb=None, lens_dark=None):
    out = ov[..., :3].copy()
    sm = lambda m: cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0.7)[..., None]
    if lens_rgb is not None:
        m = sm(lens) * lens_a
        out = out * (1 - m) + np.array(lens_rgb, np.float32) * m
        if lens_dark: out = out * (1 - sm(lens) * 0)  # (자리 유지)
    if frame_rgb is not None:
        m = sm(fr)
        L = cv2.cvtColor(ov[..., :3] / 255, cv2.COLOR_RGB2Lab)[..., 0:1]
        tgt = np.array(frame_rgb, np.float32) * (0.75 + 0.25 * np.clip(L / 50, 0, 1.4))   # 원래 테의 밝기 결을 조금 남김
        out = out * (1 - m) + tgt * m
    return np.dstack([np.clip(out, 0, 255), ov[..., 3]]).astype(np.uint8)

if __name__ == '__main__':
    ids = sys.argv[1:] or ['m-1-stand', 'm-5-stand', 'm-5-run', 'w-1-stand', 'w-1-run', 'w-5-stand']
    for i in ids:
        fr, lens, ov, b = make_map(i)
        mp = np.dstack([fr * 255, lens * 255, np.zeros_like(fr)]).astype(np.uint8)
        Image.fromarray(mp).save(f'{OUT}지도/{i}-lens.png')
        print(i, ov.shape[1], ov.shape[0], '테', int(fr.sum()), '렌즈', int(lens.sum()))

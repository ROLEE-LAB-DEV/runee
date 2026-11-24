# -*- coding: utf-8 -*-
"""얼굴 안쪽만 바꿔 끼우기 시험 (아트 디렉터 방, 2026-11-23).
python art/전신/도구/faceswap.py <원천 얼굴 png> <대상 앱 그림 폴더> <출력 폴더> id...
- 얼굴 기준점(두 눈 가운데, 입 가운데)을 그림마다 자동으로 찾는다(피부 덩어리 안의 눈: 흰자 옆 어두운 덩어리, 입: 붉은 입술).
- 원천 얼굴의 눈썹~입 둘레(타원)를 세 점 어파인 변환으로 대상 각도에 맞춰 비틀고, 피부색을 대상 피부에 맞춘 뒤(Lab 평균), 경계를 넓게 흐려 섞는다.
  폰에서도 할 수 있는 셈(어파인 그리기 + 흐린 마스크 + 색 옮기기)만 쓴다. 기준점은 <출력>/기준점.json
"""
import sys, os, json
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key  # 초록 배경 지우기


def lab_of(rgb):
    return cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def landmarks(rgba):
    a = rgba[..., 3] / 255.0
    lab = lab_of(rgba[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B); hue = np.degrees(np.arctan2(B, A))
    ys, xs = np.nonzero(a > 0.5); top, H = ys.min(), ys.max() - ys.min()
    skin = ((hue > 15) & (hue < 85) & (C > 12) & (L > 50) & (a > 0.9)).astype(np.uint8)
    n, lab_, st, cen = cv2.connectedComponentsWithStats(skin, 8)
    face = max((i for i in range(1, n) if cen[i][1] < top + H * 0.4), key=lambda i: st[i, cv2.CC_STAT_AREA])
    hull = np.zeros_like(skin)
    cv2.fillConvexPoly(hull, cv2.convexHull(cv2.findNonZero((lab_ == face).astype(np.uint8))), 1)
    fx, fy, fw, fh = st[face, :4]
    # 눈: 얼굴 범위 안의 어두운 덩어리(L<40) 가운데 얼굴 테두리(머리카락)에 닿지 않는 것을 위에서부터 짝지어,
    #     첫 짝은 눈썹, 둘째 짝은 눈(웃는 눈은 흰자가 거의 안 보여 흰자로 찾지 않는다)
    dark = ((L < 40) & (hull > 0) & (lab_ != face)).astype(np.uint8)
    edge = cv2.dilate((hull == 0).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    n2, l2, s2, c2 = cv2.connectedComponentsWithStats(dark, 8)
    cand = []
    for i in range(1, n2):
        if s2[i, cv2.CC_STAT_AREA] < fw * fh * 0.001: continue
        if not (fy + fh * 0.12 < c2[i][1] < fy + fh * 0.62): continue
        if edge[l2 == i].any(): continue
        cand.append((c2[i][1], c2[i][0], s2[i, cv2.CC_STAT_AREA]))
    cand.sort()
    pairs, used = [], set()
    for k, (y, x, ar) in enumerate(cand):
        if k in used: continue
        for j in range(k + 1, len(cand)):
            if j in used: continue
            y2, x2, _ = cand[j]
            if abs(y2 - y) < fh * 0.09 and abs(x2 - x) > fw * 0.18:
                pairs.append(sorted([(x, y), (x2, y2)])); used |= {k, j}; break
    eyes = (pairs[1] if len(pairs) > 1 else pairs[0]) if pairs else [(fx + fw * 0.35, fy + fh * 0.45), (fx + fw * 0.65, fy + fh * 0.45)]
    ey = (eyes[0][1] + eyes[1][1]) / 2
    # 입: 눈 아래, 얼굴 범위 안의 붉은 곳(입술)
    lips = (hull > 0) & (A > np.median(A[lab_ == face]) + 10) & (np.arange(L.shape[0])[:, None] > ey + fh * 0.12)
    my, mx = np.nonzero(lips)
    mouth = (float(np.median(mx)), float(np.median(my))) if len(mx) >= 20 else (fx + fw * 0.5, fy + fh * 0.7)
    return {'eyeL': [float(eyes[0][0]), float(eyes[0][1])], 'eyeR': [float(eyes[1][0]), float(eyes[1][1])], 'mouth': list(mouth),
            'face': [int(fx), int(fy), int(fw), int(fh)]}, (lab_ == face)


def inner_mask(shape, lm):
    # 눈썹 위 ~ 입 아래를 덮는 타원(얼굴 안쪽). 눈 사이 거리 d를 기준으로 크기를 잡는다
    el, er, m = np.array(lm['eyeL']), np.array(lm['eyeR']), np.array(lm['mouth'])
    d = np.linalg.norm(er - el)
    c = (el + er) / 2 * 0.55 + m * 0.45
    ang = np.degrees(np.arctan2(er[1] - el[1], er[0] - el[0]))
    mk = np.zeros(shape, np.float32)
    cv2.ellipse(mk, (int(c[0]), int(c[1] - d * 0.08)), (int(d * 0.95), int(d * 1.05)), ang, 0, 360, 1, -1)
    k = int(d * 0.35) | 1
    return cv2.GaussianBlur(mk, (k, k), d * 0.12)


def main():
    src_path, tdir, out = sys.argv[1], sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    src = np.asarray(key(Image.open(src_path)))
    # 기준점: <출력>/../기준점-손.json이 있으면 그것(그림마다 미리 잡아 둔 값), 없으면 자동으로 찾는다
    hand_p = os.path.join(os.path.dirname(out.rstrip('/')), '기준점-손.json')
    hand = json.load(open(hand_p, encoding='utf-8')) if os.path.exists(hand_p) else {}
    def lmk(name, img):
        auto, fmask = landmarks(img)
        if name in hand: auto.update(hand[name])
        return auto, fmask
    slm, sface = lmk('source', src)
    pts = {'source': slm}
    sp = np.float32([slm['eyeL'], slm['eyeR'], slm['mouth']])
    for i in sys.argv[4:]:
        tgt = np.asarray(Image.open(f'{tdir}/{i}.webp').convert('RGBA'))
        tlm, tface = lmk(i, tgt)
        pts[i] = tlm
        M = cv2.getAffineTransform(sp, np.float32([tlm['eyeL'], tlm['eyeR'], tlm['mouth']]))
        h, w = tgt.shape[:2]
        warped = cv2.warpAffine(src[..., :3], M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        smask = inner_mask(src.shape[:2], slm)
        wmask = cv2.warpAffine(smask, M, (w, h), flags=cv2.INTER_LINEAR)
        wmask *= cv2.GaussianBlur(tface.astype(np.float32), (9, 9), 3)   # 대상 얼굴 피부 밖(머리카락·배경)으로는 넘지 않는다
        # 피부색 맞추기: 섞는 자리 안에서 원천·대상의 피부 평균 Lab 차이를 원천에 더한다
        wl, tl = lab_of(warped), lab_of(tgt[..., :3])
        sel = (wmask > 0.3) & tface
        ws = np.median(wl[sel], axis=0); ts = np.median(tl[sel], axis=0)
        wl = wl + (ts - ws)
        res = tl * (1 - wmask[..., None]) + wl * wmask[..., None]
        rgb = cv2.cvtColor(res.astype(np.float32), cv2.COLOR_Lab2RGB)
        o = tgt.copy(); o[..., :3] = np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8)
        Image.fromarray(o, 'RGBA').save(f'{out}/{i}.webp', 'WEBP', quality=92)
        print('만듦', i)
    json.dump(pts, open(f'{out}/기준점.json', 'w'), indent=1)


if __name__ == '__main__':
    main()

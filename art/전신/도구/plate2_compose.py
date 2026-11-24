# -*- coding: utf-8 -*-
"""몸 판 시범 2차 합성 (2026-11-23): 머리 없는 재킷 판 + 다른 인물의 머리(기존 전신 그림에서 오림). 머리를 새로 그리지 않는다.
python art/전신/도구/plate2_compose.py   → art/전신/몸판시범2/{판,합성}/ 와 점검 그림
층(아래→위): ① 머리 뒤판(오린 얼굴 피부·머리카락 전체, 재킷 깃 뒤에 들어감) ② 머리 없는 재킷 판 ③ 머리카락 앞판(어깨 위로 떨어진 머리)
 판 머리 지우기: 재킷색(남색·주황 지퍼)이 아닌 전경 덩어리 중 맨 위에 닿은 것 = 머리 → 알파 0
 맞추기: 얼굴 피부 덩어리의 폭(귀~귀 가장 넓은 줄)과 그 줄의 높이를 두 그림에서 재서 비율·이동을 정한다."""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key
from recolor import masks
B = 'art/전신/몸판시범2/'
for d in ('판', '합성', '점검'): os.makedirs(B + d, exist_ok=True)
PLATE = {'1-stand': ('slim-buzz-1-stand', 'art/전신/몸판시범/원본/jacket-1-stand.png'),
         '5-run': ('slim-buzz-5-run', 'art/전신/몸판시범/원본/jacket-5-run.png')}
PEOPLE = ['long-straight', 'ponytail', 'short-curly']
BODY = 'slim'       # 몸 모양: slim(마른, 1차) | round(둥근, 남성형 한 쌍 확장 시험: python plate2_compose.py round)
if len(sys.argv) > 1 and sys.argv[1] == 'round':
    BODY = 'round'; PLATE = {'1-stand': ('round-buzz-1-stand', B + '둥근/원본/판-재킷.png')}; PEOPLE = ['long-straight']
    B2 = B + '둥근/'
else:
    B2 = B

def comps(m):
    n, lab, st, cen = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    return n, lab, st

def headless(path):
    im = key(Image.open(path)); a = np.asarray(im).astype(np.float32)
    al = a[..., 3] / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    jac = ((b > r + 12) & (b > g * 0.9) & (al > 0.5))
    orange = (r > 190) & (g > 80) & (g < 180) & (b < 90) & (al > 0.5)   # 지퍼 (피부 그늘과 색이 비슷해 머리 위치를 안 뒤에 따로 다룬다)
    jac = cv2.morphologyEx(jac.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    non = (al > 0.5) & ~jac
    n, lab, st = comps(non)
    ys = np.nonzero(al > 0.5)[0]; top = ys.min()
    ids = [i for i in range(1, n) if st[i, cv2.CC_STAT_TOP] <= top + 3 and st[i, cv2.CC_STAT_AREA] > 500]
    head = np.isin(lab, ids)
    head = cv2.morphologyEx(head.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0   # 어깨 가장자리의 가는 번짐 선은 머리가 아니다
    yy, xx = np.nonzero(head)
    zip_ok = orange & (np.arange(al.shape[0])[:, None] > yy.max() - 12)
    non = non & ~zip_ok
    box = np.zeros_like(head); box[:yy.max() + 4, max(0, xx.min() - 20):xx.max() + 20] = True
    head = (cv2.dilate(head.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | (box & non)   # 머리 둘레에 떨어진 수염 점·입선 조각까지 지움
    head &= ~(zip_ok | jac & cv2.erode(jac.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool))  # 재킷 안쪽 픽셀은 지키기
    out = a.copy(); out[..., 3] = np.where(head, 0, a[..., 3])
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), 'RGBA'), head

def face_geom(rgba):
    """얼굴 피부 덩어리: 폭 가장 넓은 줄의 (중심 x, y, 폭), 덩어리 맨 위 y"""
    hm, sk, lab = masks(rgba)
    m = sk > 0.5
    n, lab_, st = comps(m)
    ys = np.nonzero(rgba[..., 3] > 128)[0]; top, bot = ys.min(), ys.max(); H = bot - top
    best, bi = 0, None
    for i in range(1, n):
        if st[i, cv2.CC_STAT_TOP] < top + H * 0.35 and st[i, cv2.CC_STAT_AREA] > best: best, bi = st[i, cv2.CC_STAT_AREA], i
    f = lab_ == bi
    y0 = st[bi, cv2.CC_STAT_TOP]; ylim = y0 + int(min(st[bi, cv2.CC_STAT_HEIGHT], H * 0.14))   # 얼굴 위쪽 구간만(목 아래로 넓어지는 것 제외)
    best_w, by, bx = 0, 0, 0
    for y in range(y0, ylim):
        xs = np.nonzero(f[y])[0]
        if len(xs) and xs.max() - xs.min() > best_w: best_w, by, bx = xs.max() - xs.min(), y, (xs.max() + xs.min()) / 2
    return dict(cx=float(bx), y=float(by), w=float(best_w), top=float(y0)), hm, sk, f

def main():
    geo = {}
    for pk, (src, jp) in PLATE.items():
        hl, head = headless(jp); hl.save(f'{B2}판-{pk}.png' if BODY == 'round' else f'{B}판/{pk}.png')
        orig = key(Image.open(f'art/전신/원본-32/{src}.png'))
        g0, *_ = face_geom(np.asarray(orig))
        geo[pk] = {'판': g0}
        W, H = hl.size
        for p in PEOPLE:
            dn = key(Image.open(f'art/전신/원본-32/{BODY}-{p}-{pk}.png')); da = np.asarray(dn)
            g1, hm, sk, face = face_geom(da)
            s = g0['w'] / g1['w']
            M = np.float32([[s, 0, g0['cx'] - s * g1['cx']], [0, s, g0['y'] - s * g1['y']]])
            geo[pk][p] = dict(g1, scale=float(s))
            # ① 뒤판: 얼굴 피부(목은 얼굴 아래 80px까지) + 머리카락 전체 + 머리 둘레 (원본 알파 중 머리 위쪽만)
            yc = int(g1['y'] + 0.19 * np.ptp((da[..., 3] > 128).nonzero()[0]))  # 턱 아래 조금까지 (깃 뒤에 들어감)
            rows = np.arange(da.shape[0])[:, None] <= yc
            hreg = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
            reg = ((cv2.dilate(face.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | hreg) & rows
            reg = cv2.morphologyEx(reg.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
            ff = reg.copy(); mk = np.zeros((reg.shape[0] + 2, reg.shape[1] + 2), np.uint8); cv2.floodFill(ff, mk, (0, 0), 2)
            xs_ = np.nonzero((reg > 0).any(0))[0]
            keepb = (da[..., 3] > 20) & (((reg > 0) | (ff == 0)) | (hreg & ~rows))   # 얼굴·머리 덩어리(눈·눈썹 구멍은 메움) + 턱 아래로 떨어진 머리카락
            tee = (np.abs(da[..., 0].astype(int) - da[..., 1]) < 22) & (np.abs(da[..., 1].astype(int) - da[..., 2]) < 22) & (da[..., 0] > 85)   # 원래 회색 티 조각은 머리가 아니다
            nt, lt, stt, _ = cv2.connectedComponentsWithStats(tee.astype(np.uint8), 8)
            tee = np.isin(lt, [i for i in range(1, nt) if stt[i, cv2.CC_STAT_AREA] > 2500])   # 큰 덩어리만(눈 흰자 같은 작은 것은 얼굴)
            keepb &= (rows | hreg) & ~((cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (hm < 0.5))
            h2 = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) > 0
            gap = h2 & ~keepb & ~rows & ((cv2.dilate(face.astype(np.uint8), np.ones((15, 15), np.uint8)) == 0))   # 머리카락 사이에 비는 곳(원래 티가 있던 자리)을 머리색으로 메움
            fill = cv2.inpaint(np.ascontiguousarray(da[..., :3]), (gap).astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA)
            da = da.copy(); da[gap, :3] = fill[gap]; da[gap, 3] = 255; keepb = keepb | gap
            back = da.copy(); back[..., 3] = (da[..., 3] * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)
            hairf = da.copy(); hairf[..., 3] = (da[..., 3] * np.clip(np.maximum(hm * 1.4, hreg * (sk < 0.3)), 0, 1)).clip(0, 255).astype(np.uint8)
            hairf[..., 3] = np.where(cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0, 0, hairf[..., 3])
            warp = lambda x: cv2.warpAffine(x, M, (W, H), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
            bk, hf = warp(back).astype(np.float32), warp(hairf).astype(np.float32)
            def over(base, top):
                ta = top[..., 3:4] / 255; ba = base[..., 3:4] / 255
                oa = ta + ba * (1 - ta)
                oc = (top[..., :3] * ta + base[..., :3] * ba * (1 - ta)) / np.maximum(oa, 1e-6)
                return np.concatenate([oc, oa * 255], -1)
            comp = over(bk, np.asarray(hl).astype(np.float32))
            pa = cv2.dilate((np.asarray(hl)[..., 3] > 76).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
            hf[..., 3] *= pa      # 앞판 머리카락은 재킷 위에서만(그 밖은 뒤판이 이미 그림)
            comp = over(comp, hf)
            Image.fromarray(comp.clip(0, 255).astype(np.uint8), 'RGBA').save(f'{B2}합성-{p}-{pk}.png' if BODY == 'round' else f'{B}합성/{p}-{pk}.png')
    json.dump(geo, open(B2 + ('geom.json' if BODY == 'round' else '점검/geom.json'), 'w'), indent=1)
    print(json.dumps(geo, indent=1)[:1500])
main()

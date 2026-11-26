# -*- coding: utf-8 -*-
"""맨목 합성 (2026-11-24): 목·어깨가 드러나는 옷(싱글렛, 넥워머 하프집)용 몸 판 + 머리 오려 얹기.
재킷(jacket_compose.py)은 깃이 목을 덮어 머리 둘레를 색으로 지웠지만, 여기서는 목 피부가 보이므로 '턱 아래 이음선'으로 가른다.
 - 이음선 y_cut = max(판 인물의 턱, 얹을 인물의 턱) + δ·얼굴폭  (δ: 싱글렛 0.10, 넥워머 0.0)
 - 위: 인물 본인의 얼굴·머리·목(기존 전신 그림에서 오림, 새로 그리지 않음), 아래: 판의 몸. 이음선 둘레 ±8px는 판이 서서히 위로 덮는다(구멍 없음).
 - 판 피부색을 이음선 둘레(위=인물 목, 아래=판 목)의 Lab 가운데 값 차이만큼 맞춘다(색 끊김 막기).
python 쪽에서: import kit_compose as K; K.compose(pid, st, pose, plate_png, delta) → (합성 RGBA, 판 알파, 정보, 인물 키잉)"""
import sys, os
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key
from recolor import masks
import cloth as CL

ROOT = 'art/전신/'


def comps(m):
    n, lab, st, cen = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    return n, lab, st


def open_src(p):
    """원본-32 그림 열기. 투명 RGBA 하나(f-slim-buzz-3-run)는 초록 바탕에 얹어 같은 방식으로 지운다(2026-11-25)"""
    im = Image.open(p)
    if im.mode == 'RGBA':
        g = Image.new('RGBA', im.size, (0, 177, 64, 255)); g.alpha_composite(im); im = g.convert('RGB')
    return im


def donor_path(pid, st, pose):
    if pid in ('m', 'w'): return f'{ROOT}시범-2026-11-22/원본-B/{pid}-{st}-{pose}.png'
    return f'{ROOT}원본-32/{pid}-{st}-{pose}.png'


def body_of(pid):
    if pid == 'm': return 'round'
    if pid == 'w': return 'f-slim'
    for b in ('f-round', 'f-slim', 'round', 'slim'):
        if pid.startswith(b + '-'): return b


def face_geom(rgba):
    hm, sk, lab = masks(rgba)
    m = sk > 0.5
    n, lab_, st = comps(m)
    ys = np.nonzero(rgba[..., 3] > 128)[0]; top, bot = ys.min(), ys.max(); H = bot - top
    best, bi = 0, None
    for lim in (0.22, 0.35):
        for i in range(1, n):
            if st[i, cv2.CC_STAT_TOP] < top + H * lim and st[i, cv2.CC_STAT_AREA] > max(best, H * H * 0.005): best, bi = st[i, cv2.CC_STAT_AREA], i
        if bi is not None: break
    f = lab_ == bi
    y0 = st[bi, cv2.CC_STAT_TOP]; ylim = y0 + int(min(st[bi, cv2.CC_STAT_HEIGHT], H * 0.14))
    best_w, by, bx = 0, 0, 0
    for y in range(y0, ylim):
        xs = np.nonzero(f[y])[0]
        if len(xs) and xs.max() - xs.min() > best_w: best_w, by, bx = xs.max() - xs.min(), y, (xs.max() + xs.min()) / 2
    return dict(cx=float(bx), y=float(by), w=float(best_w), top=float(y0), H=float(H), bot=float(bot)), hm, sk, f


def chin_y(f, g):
    """얼굴 피부 덩어리의 폭이 얼굴 폭의 52% 아래로 좁아지는 첫 줄 = 턱 끝(그 아래는 목)"""
    y0 = int(g['y']); w = g['w']
    for y in range(int(y0 + 0.25 * w), min(f.shape[0], int(y0 + 1.5 * w))):
        wd = (np.ptp(np.nonzero(f[y])[0]) if f[y].any() else 0)
        if wd <= 0.52 * w: return float(y)
    return float(y0 + 0.62 * w)


def over(base, top):
    ta = top[..., 3:4] / 255; ba = base[..., 3:4] / 255
    oa = ta + ba * (1 - ta)
    oc = (top[..., :3] * ta + base[..., :3] * ba * (1 - ta)) / np.maximum(oa, 1e-6)
    return np.concatenate([oc, oa * 255], -1)


def lab_med(rgb, m):
    lab = cv2.cvtColor(rgb[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    return np.array([np.median(lab[..., c][m]) for c in range(3)]) if m.sum() > 20 else None


def color_ambiguous(colors):
    """옷색이 머리카락(어두운 무채색)이나 피부색과 같아 색으로 머리를 못 가르는 옷인가(2026-11-25 올블랙·샌드 아노락)"""
    for c in colors or []:
        if c[0] < 28 and np.hypot(c[1], c[2]) < 20: return True        # 어두운 무채색·어두운 갈색(머리카락과 같은 색)
        if 50 < c[0] < 85 and 8 < c[1] < 30 and 12 < c[2] < 45: return True        # 살구·베이지·모래 계열(피부 Lab 가까이)
    return False


def headless_collar(pa, colors=None):
    """넥워머·깃이 목을 덮는 옷: 옷색(진한 붉은색·남색)이 아닌 전경 덩어리 중 맨 위에 닿은 것 = 머리 → 지움(재킷과 같은 방식)"""
    a = pa.astype(np.float32); al = a[..., 3] / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    jac = (((r > b + 15) & (g < r * 0.55) & (b < r * 0.82) & (r > 60)) | ((b > r + 12) & (b > g * 0.9)) | ((r > g + 12) & (b > g + 12) & (r < 200))) & (al > 0.5)      # 붉은색(밝은 주름 포함, 머리카락 갈색·피부는 제외)·남색
    if colors:      # 명세 기준색 가까운 픽셀도 옷(아이보리·올리브처럼 위 규칙에 안 걸리는 색, 2026-11-25 공장). 머리카락(어둡고 갈색)·피부는 기준색과 멀다
        lab = cv2.cvtColor(np.clip(a[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
        L_, A_, B_ = lab[..., 0] * 100 / 255, lab[..., 1] - 128, lab[..., 2] - 128
        for (cl, ca, cb) in colors:
            jac |= (np.hypot(A_ - ca, B_ - cb) < 12) & (np.abs(L_ - cl) < 25) & (al > 0.5)
    jac = cv2.morphologyEx(jac.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8)) > 0
    jac = CL.fill_holes(jac) & (al > 0.2)
    non = (al > 0.5) & ~jac
    n, lab, st = comps(non)
    ys = np.nonzero(al > 0.5)[0]; top = ys.min()
    ids = [i for i in range(1, n) if st[i, cv2.CC_STAT_TOP] <= top + 3 and st[i, cv2.CC_STAT_AREA] > 500]
    head = np.isin(lab, ids)
    head = cv2.morphologyEx(head.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0
    yy, xx = np.nonzero(head)
    box = np.zeros_like(head); box[:yy.max() + 4, max(0, xx.min() - 20):xx.max() + 20] = True
    head = (cv2.dilate(head.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | (box & non)
    head &= ~(jac & cv2.erode(jac.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool))
    out = pa.copy(); out[..., 3] = np.where(head, 0, pa[..., 3])
    nA, lA, sA, _ = cv2.connectedComponentsWithStats((out[..., 3] > 40).astype(np.uint8), 8)       # 몸과 이어지지 않은 점·조각은 버린다
    if nA > 1:
        big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA]))
        keepc = cv2.dilate((lA == big).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        out[..., 3] = np.where(keepc, out[..., 3], 0)
    return out


def compose(pid, st, pose, plate_png, plate_src_png, delta, band=8, mode='bare', colors=None):
    pa = np.asarray(key(Image.open(plate_png))).copy()
    orig = np.asarray(key(open_src(plate_src_png)))
    if pa.shape[:2] != orig.shape[:2]:      # 판이 원본과 다른 픽셀 크기로 나온 경우(비율은 같음, 2026-11-25) 원본 틀로 맞춘다
        pa = cv2.resize(pa, (orig.shape[1], orig.shape[0]), interpolation=cv2.INTER_AREA)
    g0, _, _, f0 = face_geom(orig)
    cp = chin_y(f0, g0)
    dk = key(open_src(donor_path(pid, st, pose)))
    da = np.asarray(dk).copy()
    H_, W_ = da.shape[:2]
    g1, hm, sk, face = face_geom(da)
    tee_top = CL.cloth_masks(da)[0] > 0.12          # 인물 본인의 옛 티셔츠(회색 상의) 지도. 머리 지도가 머리 둘레의 밝은 옛 옷을 머리로 잡으므로 빼 준다
    cd = chin_y(face, g1)
    tee_top &= np.broadcast_to(np.arange(H_)[:, None] > cd - 5, tee_top.shape)     # 옛 티는 턱 아래에만 있다(얼굴 하이라이트를 티로 잘못 잡지 않게)
    tee_dil = cv2.dilate(tee_top.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    hm = hm * (~tee_dil)
    s = (g1['bot'] - g1['y']) / (g0['bot'] - g0['y'])
    s_face = g1['w'] / g0['w']
    M = np.float32([[s, 0, g1['cx'] - s * g0['cx']], [0, s, g1['y'] - s * g0['y']]])
    cp_d = s * cp + M[1, 2]
    y_cut = max(cp_d, cd) + delta * g1['w']
    rows_f = np.arange(H_, dtype=np.float32)[:, None]
    shift = None
    if mode == 'collar':
        dark = color_ambiguous(colors)
        if dark:      # 검정 재킷(2026-11-25 올블랙): 옷색이 검은 머리카락과 같아 색으로 머리를 못 가른다 → 판의 원래 인물(머리가 안 바뀜)의 머리·얼굴 자리로 지운다(맨목 방식과 같은 길). 어두운 무채색 옷에만
            hm0, _, _ = masks(orig)
            rr0 = np.arange(orig.shape[0])[:, None]
            dk0 = cv2.cvtColor(orig[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)[..., 0] < 42       # 머리카락은 어둡다(회색 티 그늘은 제외)
            headp = ((f0 & (rr0 < int(cp) + 2)) | ((hm0 > 0.25) & dk0 & (rr0 < int(cp) + 2)))
            headp = cv2.dilate(headp.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            pa[..., 3] = np.where(headp, 0, pa[..., 3])
            nA, lA, sA, _ = cv2.connectedComponentsWithStats((pa[..., 3] > 40).astype(np.uint8), 8)
            if nA > 1:
                big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA])); keepc = cv2.dilate((lA == big).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
                pa[..., 3] = np.where(keepc, pa[..., 3], 0)
        else:
            pa = headless_collar(pa, colors)
    else:
        # 판: 머리(턱 위)를 지운다 — 어깨는 턱 아래에 있으므로 턱 줄 위의 판 픽셀은 모두 머리다
        _, psk, _ = masks(pa)
        psk_keep = psk.astype(np.float32).copy()       # 'open'(열린 깃): 판의 옷(깃·티)과 피부를 가르는 데 쓴다
        zp = np.zeros(pa.shape[:2], bool); zp[int(cp + 4):int(cp + 34), int(g0['cx'] - 0.45 * g0['w']):int(g0['cx'] + 0.45 * g0['w'])] = True
        zd = np.zeros((H_, W_), bool); zd[int(cd - 34):int(cd - 4), int(g1['cx'] - 0.45 * g1['w']):int(g1['cx'] + 0.45 * g1['w'])] = True
        lb, la = lab_med(pa[..., :3], zp & (psk > 0.5)), lab_med(da[..., :3], zd & (sk > 0.5))
        shift = None
        if mode == 'open' and lb is None:      # 판의 목 자리에 피부가 없다 = 판이 원본 틀과 어긋남(원본-32 f-slim-buzz-3-run만 615x1080 투명 그림). 열린 깃 갈래는 깃을 얼굴 위에 남기므로 예전 깃 갈래로 합성한다
            return compose(pid, st, pose, plate_png, plate_src_png, delta, band, 'collar', colors)
        if lb is not None and la is not None:
            shift = np.clip(la - lb, [-10, -6, -6], [10, 6, 6])
            lab = cv2.cvtColor(pa[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            lab = lab + shift[None, None, :] * np.clip(psk, 0, 1)[..., None]
            pa[..., :3] = np.clip(cv2.cvtColor(np.dstack([np.clip(lab[..., 0], 0, 100), lab[..., 1], lab[..., 2]]).astype(np.float32), cv2.COLOR_Lab2RGB) * 255, 0, 255).astype(np.uint8)
        # 판 머리 지우기: 원래 인물(티셔츠 판)의 얼굴 피부·머리카락 자리(턱 줄 아래 8px까지)를 지우고, 몸과 이어지지 않은 조각은 버린다(어깨는 턱 위까지 올라와 있으므로 가로줄로 자르지 않는다)
        hm0, _, _ = masks(orig)
        rr0 = np.arange(orig.shape[0])[:, None]
        headp = (f0 & (rr0 < int(cp) + 3)) | ((hm0 > 0.25) & (rr0 < int(cp + 0.9 * g0['w'])))   # 뒤통수 아래(목덜미) 판 머리카락은 턱 줄보다 낮게 내려온다(2026-11-24 조끼)
        if mode == 'open':      # 열린 깃(2026-11-26 올블랙): 판의 목·깃 뒤쪽은 남긴다(목덜미까지 지우면 턱과 판 목 사이가 비어 바탕이 보였다)
            headp = (f0 | (hm0 > 0.25)) & (rr0 < int(cp) + 3)
        headp = cv2.morphologyEx(headp.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        headp = cv2.dilate(headp, np.ones((7, 7), np.uint8)) > 0
        if mode == 'open':      # 턱에 붙은 깃 윗부분(검정 옷)은 지우지 않는다: 지우면 깃 위가 평평하게 잘리고 턱 옆이 빈다(2026-11-26 둥근 몸 남성)
            labp_ = cv2.cvtColor(pa[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab); Lp = labp_[..., 0]; Cp = np.hypot(labp_[..., 1], labp_[..., 2])
            garp = (Lp < 28) & (pa[..., 3] > 127) & (rr0 > cp - 0.25 * g0['w'])
            garp = (cv2.morphologyEx(garp.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0) & (Lp < 60) & (Cp < 12) & (pa[..., 3] > 60) & (rr0 > cp - 0.25 * g0['w'])      # 깃 위 밝은 결(회색 반사)도 깃이다(빼면 흰 점으로 뚫림)
            headp &= ~garp
        pa[..., 3] = np.where(headp, 0, pa[..., 3])
        nA, lA, sA, _ = cv2.connectedComponentsWithStats((pa[..., 3] > 40).astype(np.uint8), 8)
        if nA > 1:
            big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA]))
            keepc = cv2.dilate((lA == big).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            pa[..., 3] = np.where(keepc, pa[..., 3], 0)
    pf = pa.astype(np.float32); pf[..., :3] *= pf[..., 3:4] / 255
    pw = cv2.warpAffine(pf, M, (W_, H_), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
    pw[..., :3] = pw[..., :3] / np.maximum(pw[..., 3:4] / 255, 1e-6); pw[..., 3] = pw[..., 3].clip(0, 255)
    lift = 0.0
    if mode == 'open':      # 열린 깃 옷(2026-11-26 올블랙): 판 안의 옷(깃·안쪽 티) 자리. 인물 목은 이 앞에 오지 않는다
        psk_w = cv2.warpAffine(psk_keep, M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
        # 판 목 끌어올리기: 머리를 맞춘 뒤 판 인물의 턱이 얹는 인물의 턱보다 낮으면(둥근 2단계 달리기에서 30~42px) 그만큼 목이 비어
        # 쐐기·네모·가로 이음선이 생겼다. 머리 자리는 그대로 두고, 판의 목·깃만 그 차이만큼 위로 올린다(가슴 아래로 갈수록 0, 몸·팔·다리는 그대로)
        lift = float(cp_d - cd)
        if lift > 2 and not os.environ.get('OPEN_NOLIFT'):
            y_s, y_e = cd - 0.3 * g1['w'], cp_d + 1.1 * g1['w']
            yy = np.arange(H_, dtype=np.float32)
            dmap = lift * np.clip((y_e - yy) / (y_e - y_s), 0, 1)
            my = np.broadcast_to((yy + dmap)[:, None], (H_, W_)).astype(np.float32); mx = np.broadcast_to(np.arange(W_, dtype=np.float32)[None, :], (H_, W_)).astype(np.float32)
            pm_ = pw.copy(); pm_[..., :3] *= pm_[..., 3:4] / 255
            pm_ = cv2.remap(pm_, mx, my, cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
            pm_[..., :3] = pm_[..., :3] / np.maximum(pm_[..., 3:4] / 255, 1e-6); pw = pm_
            psk_w = cv2.remap(psk_w, mx, my, cv2.INTER_LINEAR, borderValue=0)
            y_cut = cd + delta * g1['w']
        else:
            lift = 0.0
        # 판 목의 윗모서리 다듬기: 판 목(가로로 자른 윗변)이 인물 목보다 넓으면 그 모서리가 네모 턱으로 튀어나온다 → 윗변에서 0.12 얼굴폭 아래까지
        # 인물 목 폭에서 판 목 폭으로 비스듬히 넓어지게 판 목 피부만 깎는다(깃·티는 그대로)
        wq = g1['w']
        zn_ = np.zeros((H_, W_), bool); zn_[max(0, int(cd - 0.2 * wq)):int(cd + 0.8 * wq), max(0, int(g1['cx'] - 0.6 * wq)):int(g1['cx'] + 0.8 * wq)] = True
        pskn = (psk_w > 0.5) & (pw[..., 3] > 127) & zn_
        dn = (sk > 0.5) & (da[..., 3] > 200) & zn_
        if os.environ.get('OPEN_TRIM') and pskn.any() and dn.any():
            yt = int(y_cut); T_ = max(4, int(0.15 * wq)); bnd_ = max(8, int(0.1 * wq))      # 인물 목이 판 목으로 넘어가는 줄(이음선) 기준
            rws = [y for y in range(max(0, yt - bnd_), yt) if dn[y].any()]
            if rws:
                xl_d = float(np.median([np.nonzero(dn[y])[0].min() for y in rws])); xr_d = float(np.median([np.nonzero(dn[y])[0].max() for y in rws]))
                xs_ = np.arange(W_, dtype=np.float32)[None, :]; t_ = np.clip((rows_f - yt) / T_, 0, 1)
                grow = t_ * 0.6 * wq
                keep_r = np.clip((xr_d + grow) - xs_ + 0.5, 0, 1); keep_l = np.clip(xs_ - (xl_d - grow) + 0.5, 0, 1)
                kk = np.where(pskn & np.broadcast_to(rows_f < yt + T_, (H_, W_)), keep_r * keep_l, 1.0)
                pw[..., 3] = pw[..., 3] * kk
        garm = (pw[..., 3] / 255) * np.clip(1 - psk_w * 1.6, 0, 1)
    if mode == 'collar':
        # 깃 윗면에 남은 판의 목 그늘(갈색 가는 선) 지우기(2026-11-24 패딩 조끼): 턱 둘레에서 판의 피부·갈색 계열 픽셀은 판에서 뺀다(옷색은 파랑·보라·청록이라 남는다)
        labp = cv2.cvtColor(np.clip(pw[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
        La, Aa, Ba = labp[..., 0] * 100 / 255, labp[..., 1] - 128, labp[..., 2] - 128
        hue_ = np.degrees(np.arctan2(Ba, Aa)); C_ = np.hypot(Aa, Ba)
        brown = ((hue_ > 5) & (hue_ < 110) & (C_ > 6)) | ((La < 22) & (C_ < 8))
        if color_ambiguous(colors): brown[:] = False      # 옷색이 갈색·검정이면 이 상자가 옷을 지운다(2026-11-25)
        zz = np.zeros((H_, W_), bool); zz[int(cd - 0.2 * g1['w']):int(cd + 0.6 * g1['w']), max(0, int(g1['cx'] - 0.5 * g1['w'])):int(g1['cx'] + 0.5 * g1['w'])] = True     # 달리기 앞주먹(가슴 높이)은 이 상자 밖
        pw[..., 3] = np.where(brown & zz, 0, pw[..., 3])
    # 인물 층: 얼굴·머리·목(이음선까지, 판 위에 얹음) / 어깨 뒤로 늘어진 머리카락(판 뒤)
    if mode == 'collar': y_cut = g1['y'] + 0.19 * g1['H']; band = 0
    if mode == 'open': band = max(band, int(0.1 * g1['w']))      # 열린 깃: 인물 목 → 판 목으로 넘어가는 띠를 넓혀 가로 이음선이 안 보이게
    rows = np.broadcast_to(rows_f <= (y_cut + band), (H_, W_))
    hreg = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    reg = ((cv2.dilate(face.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | hreg) & rows
    reg = cv2.morphologyEx(reg.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    ff = reg.copy(); mk = np.zeros((reg.shape[0] + 2, reg.shape[1] + 2), np.uint8); cv2.floodFill(ff, mk, (0, 0), 2)
    keepb = (da[..., 3] > 20) & (((reg > 0) | (ff == 0)) | (hreg & ~rows))
    tee = (np.abs(da[..., 0].astype(int) - da[..., 1]) < 22) & (np.abs(da[..., 1].astype(int) - da[..., 2]) < 22) & (da[..., 0] > 85)
    nt, lt, stt, _ = cv2.connectedComponentsWithStats(tee.astype(np.uint8), 8)
    tee = np.isin(lt, [i for i in range(1, nt) if stt[i, cv2.CC_STAT_AREA] > 2500])
    tee = tee | tee_dil
    labd = cv2.cvtColor(da[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    lav = (labd[..., 0] > 38) & (labd[..., 2] < -1.5) & (labd[..., 1] < 9) & np.broadcast_to(rows_f > cd, (H_, W_))   # 머리 지도에 섞인 옛 티의 보랏빛 회색 그늘(머리카락은 갈색 기운이라 b가 0 이상)
    lav = cv2.dilate(lav.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    teez = ((cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (hm < 0.6)) | lav
    keepb &= (rows | hreg) & ~teez
    if mode == 'open':      # 열린 깃: 인물 목 피부를 이음선 아래로 조금 더 둔다. 판이 빈 곳(판 인물의 넓은 턱을 지운 자리)을 인물 목이 채운다(2026-11-26)
        neck_ext = np.broadcast_to(rows_f <= y_cut + 0.6 * g1['w'], (H_, W_)) & (sk > 0.5) & ~teez & (da[..., 3] > 20)
        neck_ext &= ~(cv2.dilate(tee.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0)
        xs_n = np.arange(W_)[None, :]; neck_ext &= np.broadcast_to((xs_n > g1['cx'] - 0.5 * g1['w']) & (xs_n < g1['cx'] + 0.6 * g1['w']), (H_, W_))      # 목 둘레만(인물 원본의 맨팔 피부가 어깨 뒤에 조각으로 남던 것)
        keepb = keepb | neck_ext; rows = rows | neck_ext
    h2 = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) > 0
    gap = h2 & ~keepb & ~rows & ((cv2.dilate(face.astype(np.uint8), np.ones((15, 15), np.uint8)) == 0)) & (pw[..., 3] < 60) & ~(cv2.dilate(tee.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0)   # 판이 이미 있는 곳·옛 티 둘레는 메우지 않는다(옛 회색이 번진다)
    gap &= da[..., 3] > 20          # 인물 본래 그림에서도 바탕이던 곳(머리 끝 아래 빈 곳)은 메우지 않는다(2026-11-24 조끼: 목 뒤 검은 사각)
    fill = cv2.inpaint(np.ascontiguousarray(da[..., :3]), gap.astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA)
    da = da.copy(); da[gap, :3] = fill[gap]; da[gap, 3] = 255; keepb = keepb | gap
    fade = np.clip(((y_cut + band) - rows_f) / (2 * band), 0, 1)               # 이음선 아래로 목 피부가 서서히 사라지고 판의 목이 보인다
    skinw = np.clip(sk * 1.5, 0, 1)
    top_a = da[..., 3].astype(np.float32) * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)
    if mode == 'open':      # 판이 없는 곳은 인물 목이 사라지지 않게
        pe = cv2.GaussianBlur((cv2.erode((pw[..., 3] > 127).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0).astype(np.float32), (7, 7), 2)      # 판 목 가장자리(윤곽선)는 인물 목이 덮는다
        fade = np.maximum(fade, 1 - pe)
    top_a = top_a * ((1 - skinw) + skinw * fade)
    if mode == 'open':      # 깃·티가 인물 목 앞에 온다(머리카락은 깃 앞에 그대로)
        hairw = np.clip(hm * 2.5, 0, 1) * (1 - skinw)
        top_a = top_a * (1 - garm * (1 - hairw) * np.clip((rows_f - (cd - 0.1 * g1['w'])) / 6, 0, 1))
        # 판 목 피부 위에 놓인 인물 목의 가장자리(초록 바탕을 지운 윤곽선)는 판 피부 속으로 부드럽게 사라지게(목 옆 세로 줄, 2026-11-26)
        soft_e = cv2.GaussianBlur((cv2.erode((da[..., 3] > 250).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0).astype(np.float32), (7, 7), 2)
        ovs = (psk_w > 0.5) & (pw[..., 3] > 200) & np.broadcast_to(rows_f > cd, (H_, W_)) & (hm < 0.3)
        top_a = np.where(ovs, top_a * soft_e, top_a)
        if os.environ.get('KDBG'): np.savez_compressed(os.environ['KDBG'], garm=garm, pwa=pw[..., 3], top_a=top_a, skinw=skinw, fade=fade, keepb=keepb, psk_w=psk_w)
    back_low = da.copy(); back_low[..., 3] = (da[..., 3] * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)   # 머리 전체(판 뒤): 머리카락이 이음선에서 끊겨 보이지 않게
    back_top = da.copy(); back_top[..., 3] = (top_a * cv2.GaussianBlur(rows.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)
    hairf = da.copy(); hairf[..., 3] = (da[..., 3] * np.clip(np.maximum(hm * 1.4, hreg * (sk < 0.3)), 0, 1)).clip(0, 255).astype(np.uint8)
    hairf[..., 3] = np.where((cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) | lav, 0, hairf[..., 3])
    hf = hairf.astype(np.float32)
    pm = cv2.dilate((pw[..., 3] > 76).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
    hf[..., 3] *= pm * (rows_f > y_cut - band).astype(np.float32)                 # 어깨 위로 떨어진 머리카락(이음선 아래)만 앞에
    if mode == 'collar':
        hf[..., 3] = hairf[..., 3].astype(np.float32) * pm
        # 본래 그림에서 몸 바깥(바탕) 쪽에 늘어져 있던 머리끝은 옷 뒤로 보낸다(2026-11-24 후디: 넉넉한 소매 위에 머리끝이 네모로 얹히던 것). 턱 위는 그대로
        # 몸 바깥 = 같은 줄에서 본래 몸(머리카락 아닌 부분)의 왼쪽 끝보다 왼쪽, 오른쪽 끝보다 오른쪽. 어깨 위로 늘어진 머리는 몸 폭 안이라 앞에 남는다
        bm = (da[..., 3] > 127) & (hm < 0.3)
        bodyd = np.zeros((H_, W_), np.float32); xs_ = np.arange(W_)
        for yv in range(H_):
            nz = np.flatnonzero(bm[yv])
            if len(nz): bodyd[yv] = ((xs_ >= nz[0] + 3) & (xs_ <= nz[-1] - 3))
        bodyd = cv2.GaussianBlur(bodyd, (3, 3), 0.8)
        hf[..., 3] *= np.where(rows_f < cd + 0.3 * g1['w'], 1.0, bodyd)
        comp = over(back_low.astype(np.float32), pw)       # 머리·목 전체가 옷 뒤에 깔리고 넥워머가 목을 덮는다
        comp = over(comp, hf)
    else:
        comp = over(back_low.astype(np.float32), pw)
        comp = over(comp, back_top.astype(np.float32))
        comp = over(comp, hf)
    comp = comp.clip(0, 255).astype(np.uint8)
    if mode == 'open':
        # 턱과 깃 뒤 사이에 갇힌 바탕(판 인물의 넓은 턱을 지운 자리, 인물 목이 닿지 않음)을 목 그늘 피부색으로 메운다(2026-11-26 올블랙)
        wq = g1['w']; solid = (comp[..., 3] > 127).astype(np.uint8)
        rr = np.zeros((H_, W_), bool); rr[int(cd - 0.15 * wq):int(cd + 0.3 * wq), max(0, int(g1['cx'] - 0.5 * wq)):int(g1['cx'] + 0.6 * wq)] = True      # 턱 높이, 목 뒤쪽(인물은 오른쪽을 봄)만. 어깨·깃 바깥 오목한 곳은 바탕이 맞다
        ks = int(0.36 * wq) | 1
        closed = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
        ff3 = solid.copy(); mk3 = np.zeros((H_ + 2, W_ + 2), np.uint8); cv2.floodFill(ff3, mk3, (0, 0), 2)
        fillm = (((closed > 0) & (solid == 0)) | (ff3 == 0)) & rr
        fillm &= ~(cv2.dilate((hm > 0.4).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        kd = max(3, int(0.4 * wq))
        under = cv2.dilate(face.astype(np.uint8), np.ones((kd, 1), np.uint8), anchor=(0, kd - 1)) > 0      # 바로 위(0.25 얼굴폭 안)가 얼굴인 곳 = 턱 밑
        fillm &= under
        kh = max(3, int(0.4 * wq)); gm8 = (garm > 0.5).astype(np.uint8)
        labc0 = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
        skv = ((labc0[..., 0] > 40) & (labc0[..., 1] > 6) & (labc0[..., 2] > 8) & (comp[..., 3] > 200)).astype(np.uint8)
        g_left = cv2.dilate(gm8, np.ones((1, kh), np.uint8), anchor=(kh - 1, 0)) > 0      # 같은 줄 왼쪽에 깃
        s_right = cv2.dilate(skv, np.ones((1, kh), np.uint8), anchor=(0, 0)) > 0          # 같은 줄 오른쪽에 피부(목)
        g_right = cv2.dilate(gm8, np.ones((1, kh), np.uint8), anchor=(0, 0)) > 0
        s_left = cv2.dilate(skv, np.ones((1, kh), np.uint8), anchor=(kh - 1, 0)) > 0
        back_side = np.zeros((H_, W_), bool); back_side[:, :max(0, int(g1['cx'] + 0.1 * wq))] = True
        fl = fillm & g_left & s_right & back_side      # 목 뒤쪽: 깃(왼쪽)과 목(오른쪽) 사이
        ks2 = int(0.14 * wq) | 1
        closed2 = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks2, ks2)))
        fr = (closed2 > 0) & (solid == 0) & rr & g_right & s_left & ~fl             # 목 앞쪽: 목(왼쪽)과 오른쪽 깃 사이의 작은 홈만, 작은 둥근 메움(네모가 되지 않게). 목 앞 바탕은 그대로
        nr, lr_, sr_, _ = cv2.connectedComponentsWithStats(fr.astype(np.uint8), 8)
        fr = np.isin(lr_, [k for k in range(1, nr) if sr_[k, cv2.CC_STAT_AREA] < (0.13 * wq) ** 2 and max(sr_[k, cv2.CC_STAT_WIDTH], sr_[k, cv2.CC_STAT_HEIGHT]) < 0.2 * wq])
        fillm = fl | (fr if os.environ.get('OPEN_FR', '1') == '1' else np.zeros_like(fr))
        nf, lf, _, _ = cv2.connectedComponentsWithStats(fillm.astype(np.uint8), 8)
        gdl = cv2.dilate((garm > 0.5).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        fillm = np.isin(lf, [k for k in range(1, nf) if (gdl & (lf == k)).any()])      # 턱 밑과 깃 사이에 낀 틈만
        if fillm.sum() > 20:
            labc = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            skinc = (labc[..., 0] > 40) & (labc[..., 1] > 6) & (labc[..., 2] > 8) & (comp[..., 3] > 200)
            bandm = np.zeros((H_, W_), bool); bandm[int(cd - 0.05 * wq):int(cd + 0.3 * wq), max(0, int(g1['cx'] - 0.4 * wq)):int(g1['cx'] + 0.3 * wq)] = True
            base = np.median(comp[..., :3][skinc & bandm], 0) if (skinc & bandm).sum() > 30 else np.median(da[..., :3][face], 0)
            # 가장 가까운 보이는 피부 색을 끌어오고(평평한 한 색 네모가 되지 않게), 목 뒤쪽은 그늘로 조금 어둡게
            src0 = (skinc & ~fillm).astype(np.uint8)
            if src0.sum() > 30:
                _, lbl = cv2.distanceTransformWithLabels(1 - src0, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
                sy, sx = np.nonzero(src0)
                lut = np.zeros((lbl.max() + 1, 3), np.float32); lut[lbl[sy, sx]] = comp[sy, sx, :3]
                near = lut[lbl]
            else:
                near = np.broadcast_to(base[None, None, :], (H_, W_, 3)).astype(np.float32)
            near = cv2.GaussianBlur(near, (0, 0), 0.06 * wq)
            fillc = np.clip(near * np.where(fl, 0.95, 1.0)[..., None], 0, 255)
            fm = (cv2.dilate(fillm.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~((comp[..., 3] > 200) & ~skinc)      # 깃(불투명 옷)은 건드리지 않는다
            soft = cv2.GaussianBlur(fillm.astype(np.float32), (5, 5), 1.2)[..., None]
            comp[..., :3] = np.where(fm[..., None], fillc * soft + comp[..., :3] * (1 - soft), comp[..., :3]).astype(np.uint8)
            comp[..., 3] = np.where(fillm, 255, comp[..., 3]).astype(np.uint8)
        # 남은 갇힌 구멍(인물 목 밑과 판 목 위 사이의 가는 틈 등): 목 둘레에서 바깥과 이어지지 않은 투명 구멍은 가까운 피부색으로. 둘레가 대부분 머리카락이면 머리 사이 구멍이라 둔다
        solid = (comp[..., 3] > 127).astype(np.uint8)
        ff4 = solid.copy(); mk4 = np.zeros((H_ + 2, W_ + 2), np.uint8); cv2.floodFill(ff4, mk4, (0, 0), 2)
        zn = np.zeros((H_, W_), bool); zn[int(cd - 0.2 * wq):int(cd + 0.9 * wq), max(0, int(g1['cx'] - 0.8 * wq)):int(g1['cx'] + 0.8 * wq)] = True
        hole = (ff4 == 0) & zn
        nh, lh, _, _ = cv2.connectedComponentsWithStats(hole.astype(np.uint8), 8)
        keep_ = []
        for k in range(1, nh):
            ck = lh == k; ring = (cv2.dilate(ck.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~ck
            lr0 = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)[ring]
            skr = ((lr0[:, 0] > 40) & (lr0[:, 1] > 6) & (lr0[:, 2] > 8)).mean()
            if (hm[ring] > 0.4).mean() < 0.3 and skr > 0.25: keep_.append(k)
        hole = np.isin(lh, keep_)
        if hole.sum() > 0:
            labc = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            src0 = ((labc[..., 0] > 40) & (labc[..., 1] > 6) & (labc[..., 2] > 8) & (comp[..., 3] > 200)).astype(np.uint8)
            if src0.sum() > 30:
                _, lbl = cv2.distanceTransformWithLabels(1 - src0, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
                sy, sx = np.nonzero(src0); lut = np.zeros((lbl.max() + 1, 3), np.float32); lut[lbl[sy, sx]] = comp[sy, sx, :3]
                near = cv2.GaussianBlur(lut[lbl], (0, 0), 0.04 * wq)
                hd_ = cv2.dilate(hole.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
                comp[..., :3] = np.where(hole[..., None], near, comp[..., :3]).astype(np.uint8)
                comp[..., 3] = np.where(hole, 255, comp[..., 3]).astype(np.uint8)
        # 목 앞선(오른쪽) 곧게: 이음선 위(인물 목) 오른쪽 끝에서 이음선 아래(판 목) 오른쪽 끝까지 비스듬한 한 줄로 잇는다. 그 안은 피부로 채우고 밖(깃 앞까지)은 바탕으로
        # (인물 목과 판 목의 폭 차이로 생기던 작은 네모 턱·반투명 조각, 2026-11-26)
        labn = cv2.cvtColor(comp[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
        skn = (labn[..., 0] > 40) & (labn[..., 1] > 6) & (labn[..., 2] > 8) & (comp[..., 3] > 200)
        gmn = garm > 0.5; hrn = hm > 0.3
        x0n, x1n = max(0, int(g1['cx'] - 0.2 * wq)), min(W_, int(g1['cx'] + 0.8 * wq))
        bnd_ = max(8, int(0.1 * wq)); ya, yb = int(y_cut - bnd_), int(y_cut + 0.18 * wq)
        def right_edge(y):
            r = skn[y, x0n:x1n]; g_ = gmn[y, x0n:x1n]
            xs = np.nonzero(r)[0]
            if not len(xs): return None
            xr = xs.max()
            gx = np.nonzero(g_)[0]; gx = gx[gx > np.median(xs)]
            if len(gx): xr = min(xr, gx.min() - 1)
            return x0n + xr
        ea, eb = right_edge(ya), right_edge(yb)
        if os.environ.get('OPEN_EDGE') and ea is not None and eb is not None and 0 <= ya < yb < H_:
            near_n = None
            for y in range(ya, yb + 1):
                xe = ea + (eb - ea) * (y - ya) / (yb - ya)
                row_s = np.nonzero(skn[y, x0n:x1n])[0]
                xl_ = x0n + (row_s.min() if len(row_s) else int(xe) - 1)
                g_ = np.nonzero(gmn[y, int(xe) + 1:x1n])[0]
                xg = int(xe) + 1 + (g_.min() if len(g_) else (x1n - int(xe) - 1))
                for x in range(int(np.median(row_s)) + x0n if len(row_s) else xl_, xg):
                    if gmn[y, x] or (hrn[y, x] and labn[y, x, 0] < 40): continue
                    if x <= xe:
                        if not skn[y, x]:
                            if near_n is None:
                                src1 = skn.astype(np.uint8)
                                _, lbn = cv2.distanceTransformWithLabels(1 - src1, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
                                sy1, sx1 = np.nonzero(src1); lut1 = np.zeros((lbn.max() + 1, 3), np.float32); lut1[lbn[sy1, sx1]] = comp[sy1, sx1, :3]
                                near_n = lut1[lbn]
                            comp[y, x, :3] = near_n[y, x]; comp[y, x, 3] = 255
                    else:
                        comp[y, x, 3] = int(comp[y, x, 3] * np.clip(1 - (x - xe), 0, 1))
    if mode == 'bare':
        # 목 옆 틈 메우기: 얼굴 턱선과 판의 어깨선 사이에 생기는 뾰족한 투명 틈(둥근 체형·고개 기울임)을 둘러싼 피부색으로 메운다
        wq = g1['w']; solid = (comp[..., 3] > 127).astype(np.uint8)
        rr = np.zeros((H_, W_), bool); rr[int(cd - 0.05 * wq):int(cd + 0.75 * wq), max(0, int(g1['cx'] - 0.62 * wq)):int(g1['cx'] + 0.62 * wq)] = True
        ks = int(0.32 * wq) | 1
        closed = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
        fillm = (closed > 0) & (solid == 0) & rr
        # 머리카락(뒤판)으로 가려지는 곳은 건드리지 않는다: 머리 지도가 짙은 곳 근처는 제외
        fillm &= ~(cv2.dilate((hm > 0.4).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        fillm &= np.asarray(dk)[..., 3] > 20      # 인물 본래 그림에서 바탕이던 곳은 메우지 않는다(2026-11-24 조끼: 목 뒤 검은 띠)
        if fillm.sum() > 30:
            fm = cv2.dilate(fillm.astype(np.uint8), np.ones((3, 3), np.uint8))
            rgbf = cv2.inpaint(np.ascontiguousarray(comp[..., :3]), fm * 255, 7, cv2.INPAINT_TELEA)
            soft = cv2.GaussianBlur(fillm.astype(np.float32), (5, 5), 1.2)[..., None]
            comp[..., :3] = np.where(fillm[..., None], rgbf, comp[..., :3])
            comp[..., 3] = np.where(fm > 0, 255, comp[..., 3]).astype(np.uint8)      # 메운 곳은 완전 불투명(가장자리 반투명이 가는 선으로 보이지 않게)
    if mode == 'collar':
        # 목 구멍 메우기(2026-11-24 바람막이): 지퍼를 연 V 목선에서 턱과 안쪽 티 사이가 투명하게 뚫린다(깃이 목을 다 덮는 재킷·하프집에는 없던 일).
        # 사람 윤곽 안에 갇힌 투명 구멍 중 얼굴 피부에 닿은 것만, 인물 본인의 목 피부(없으면 목 그늘색)로 메운다. 머리카락 사이 고리 구멍은 얼굴에 닿지 않아 그대로 둔다.
        wq = g1['w']; solid = (comp[..., 3] > 127).astype(np.uint8)
        ff2 = solid.copy(); mk2 = np.zeros((H_ + 2, W_ + 2), np.uint8); cv2.floodFill(ff2, mk2, (0, 0), 2)
        rr = np.zeros((H_, W_), bool); rr[int(cd - 0.15 * wq):int(cd + 1.2 * wq), max(0, int(g1['cx'] - 0.8 * wq)):int(g1['cx'] + 0.8 * wq)] = True
        holes = (ff2 == 0) & rr
        nh, lh, sh_, _ = cv2.connectedComponentsWithStats(holes.astype(np.uint8), 8)
        fd = cv2.dilate(face.astype(np.uint8), np.ones((31, 31), np.uint8)) > 0
        keep_ = []
        for k in range(1, nh):
            ck = lh == k
            if not (fd & ck).any(): continue
            ring = (cv2.dilate(ck.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~ck
            if (hm[ring] > 0.4).mean() < 0.5: keep_.append(k)          # 둘레가 대부분 머리카락이면 머리 사이 구멍이라 둔다
        holes = np.isin(lh, keep_)
        # 갇히지 않고 옆으로 트인 목 틈(턱과 깃 사이): 윤곽 닫기로 메운다(맨목 합성의 목 옆 틈 메우기와 같은 방식). 턱 아래·머리카락 둘레 밖만
        ks = int(0.32 * wq) | 1
        closed = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
        rr2 = np.zeros((H_, W_), bool); rr2[int(cd - 0.05 * wq):int(cd + 0.9 * wq), max(0, int(g1['cx'] - 0.3 * wq)):int(g1['cx'] + 0.62 * wq)] = True     # 몸이 오른쪽을 보므로 목 앞쪽만(뒤통수 아래 오목한 곳은 바탕이 맞다)
        notch = (closed > 0) & (solid == 0) & rr2 & ~(cv2.dilate((hm > 0.4).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        ps_ = pw[..., 3] > 127; inside = np.zeros((H_, W_), bool); span = int(0.6 * wq)
        for yv in np.nonzero(notch.any(1))[0]:          # 트인 틈은 같은 줄 양옆(0.6 얼굴폭 안)에 판의 옷이 있는 곳만 = V 목선 안쪽. 깃 바깥의 바탕은 그대로
            row = ps_[yv]; cs = np.concatenate([[0], np.cumsum(row)])
            for xv in np.nonzero(notch[yv])[0]:
                if cs[xv] - cs[max(0, xv - span)] > 0 and cs[min(W_, xv + span)] - cs[xv + 1] > 0: inside[yv, xv] = True
        holes |= notch & inside
        front = np.zeros((H_, W_), bool); front[:, max(0, int(g1['cx'] - 0.42 * wq)):int(g1['cx'] + 0.45 * wq)] = True
        holes &= front              # 뒤통수 아래(목덜미 뒤) 갇힌 틈은 바탕을 그대로 둔다
        holes &= da[..., 3] > 200   # 인물 본래 그림에 몸(목)이 있던 곳만 메운다. 원래 바탕이던 곳(목 앞·뒤 빈 곳)은 투명하게 둔다
        if holes.sum() > 20:
            band_ = np.zeros((H_, W_), bool); band_[int(cd):int(cd + 0.35 * wq)] = True
            nsel = (sk > 0.5) & band_ & (da[..., 3] > 200)
            base = np.median(da[..., :3][nsel], 0) if nsel.sum() > 30 else np.median(da[..., :3][face], 0)
            gy = np.clip((rows_f - cd) / (0.6 * wq), 0, 1)[..., None]          # 턱 바로 아래는 그늘, 내려갈수록 밝게
            shade = np.clip(base[None, None, :] * (0.50 + 0.12 * gy), 0, 255)          # 2026-11-26: 깃 뒤에 가려진 목 그늘이라 더 어둡게(밝은 한 색 네모로 보이던 것)
            fillc = np.where(((sk > 0.4) & (da[..., 3] > 200) & ~teez)[..., None], da[..., :3], shade)
            hm_ = cv2.dilate(holes.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            sm = cv2.GaussianBlur(np.where(hm_[..., None], fillc, comp[..., :3]).astype(np.float32), (9, 9), 2.5)
            comp[..., :3] = np.where(hm_[..., None], sm, comp[..., :3]).astype(np.uint8)
            comp[..., 3] = np.where(hm_, 255, comp[..., 3]).astype(np.uint8)
    vis_back = back_low[..., 3].astype(np.float32) / 255 * (1 - pw[..., 3] / 255)
    if mode == 'collar':      # 깃 옷은 back_top 층을 그리지 않는다 → 보이는 머리만 머리 지도에(2026-11-24: 조끼·바람막이 가슴에 머리 지도가 번지던 것)
        hair_d = (hm * np.maximum(vis_back, hf[..., 3] / 255)).astype(np.float32)
    else:
        hair_d = (hm * np.maximum(np.maximum(vis_back, back_top[..., 3].astype(np.float32) / 255), hf[..., 3] / 255)).astype(np.float32)
    info = dict(scale=round(float(s), 4), vs_face=round(float(s / s_face), 3), chin_plate=round(float(cp_d), 1), chin_donor=round(float(cd), 1), y_cut=round(float(y_cut), 1),
                skin_shift=None if shift is None else [round(float(v), 2) for v in shift], neck_lift=round(lift, 1))
    return comp, pw, info, dk, hair_d, (M, s)

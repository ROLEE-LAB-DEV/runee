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


def headless_collar(pa):
    """넥워머·깃이 목을 덮는 옷: 옷색(진한 붉은색·남색)이 아닌 전경 덩어리 중 맨 위에 닿은 것 = 머리 → 지움(재킷과 같은 방식)"""
    a = pa.astype(np.float32); al = a[..., 3] / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    jac = (((r > b + 15) & (g < r * 0.55) & (b < r * 0.82) & (r > 60)) | ((b > r + 12) & (b > g * 0.9))) & (al > 0.5)      # 붉은색(밝은 주름 포함, 머리카락 갈색·피부는 제외)·남색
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


def compose(pid, st, pose, plate_png, plate_src_png, delta, band=8, mode='bare'):
    pa = np.asarray(key(Image.open(plate_png))).copy()
    orig = np.asarray(key(Image.open(plate_src_png)))
    g0, _, _, f0 = face_geom(orig)
    cp = chin_y(f0, g0)
    dk = key(Image.open(donor_path(pid, st, pose)))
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
        pa = headless_collar(pa)
    else:
        # 판: 머리(턱 위)를 지운다 — 어깨는 턱 아래에 있으므로 턱 줄 위의 판 픽셀은 모두 머리다
        _, psk, _ = masks(pa)
        zp = np.zeros(pa.shape[:2], bool); zp[int(cp + 4):int(cp + 34), int(g0['cx'] - 0.45 * g0['w']):int(g0['cx'] + 0.45 * g0['w'])] = True
        zd = np.zeros((H_, W_), bool); zd[int(cd - 34):int(cd - 4), int(g1['cx'] - 0.45 * g1['w']):int(g1['cx'] + 0.45 * g1['w'])] = True
        lb, la = lab_med(pa[..., :3], zp & (psk > 0.5)), lab_med(da[..., :3], zd & (sk > 0.5))
        shift = None
        if lb is not None and la is not None:
            shift = np.clip(la - lb, [-10, -6, -6], [10, 6, 6])
            lab = cv2.cvtColor(pa[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
            lab = lab + shift[None, None, :] * np.clip(psk, 0, 1)[..., None]
            pa[..., :3] = np.clip(cv2.cvtColor(np.dstack([np.clip(lab[..., 0], 0, 100), lab[..., 1], lab[..., 2]]).astype(np.float32), cv2.COLOR_Lab2RGB) * 255, 0, 255).astype(np.uint8)
        # 판 머리 지우기: 원래 인물(티셔츠 판)의 얼굴 피부·머리카락 자리(턱 줄 아래 8px까지)를 지우고, 몸과 이어지지 않은 조각은 버린다(어깨는 턱 위까지 올라와 있으므로 가로줄로 자르지 않는다)
        hm0, _, _ = masks(orig)
        headp = ((hm0 > 0.25) | f0)
        headp &= np.broadcast_to(np.arange(orig.shape[0])[:, None] < int(cp) + 3, headp.shape)
        headp = cv2.morphologyEx(headp.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        headp = cv2.dilate(headp, np.ones((7, 7), np.uint8)) > 0
        pa[..., 3] = np.where(headp, 0, pa[..., 3])
        nA, lA, sA, _ = cv2.connectedComponentsWithStats((pa[..., 3] > 40).astype(np.uint8), 8)
        if nA > 1:
            big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA]))
            keepc = cv2.dilate((lA == big).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            pa[..., 3] = np.where(keepc, pa[..., 3], 0)
    pf = pa.astype(np.float32); pf[..., :3] *= pf[..., 3:4] / 255
    pw = cv2.warpAffine(pf, M, (W_, H_), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
    pw[..., :3] = pw[..., :3] / np.maximum(pw[..., 3:4] / 255, 1e-6); pw[..., 3] = pw[..., 3].clip(0, 255)
    # 인물 층: 얼굴·머리·목(이음선까지, 판 위에 얹음) / 어깨 뒤로 늘어진 머리카락(판 뒤)
    if mode == 'collar': y_cut = g1['y'] + 0.19 * g1['H']; band = 0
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
    h2 = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) > 0
    gap = h2 & ~keepb & ~rows & ((cv2.dilate(face.astype(np.uint8), np.ones((15, 15), np.uint8)) == 0)) & (pw[..., 3] < 60) & ~(cv2.dilate(tee.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0)   # 판이 이미 있는 곳·옛 티 둘레는 메우지 않는다(옛 회색이 번진다)
    fill = cv2.inpaint(np.ascontiguousarray(da[..., :3]), gap.astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA)
    da = da.copy(); da[gap, :3] = fill[gap]; da[gap, 3] = 255; keepb = keepb | gap
    fade = np.clip(((y_cut + band) - rows_f) / (2 * band), 0, 1)               # 이음선 아래로 목 피부가 서서히 사라지고 판의 목이 보인다
    skinw = np.clip(sk * 1.5, 0, 1)
    top_a = da[..., 3].astype(np.float32) * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)
    top_a = top_a * ((1 - skinw) + skinw * fade)
    back_low = da.copy(); back_low[..., 3] = (da[..., 3] * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)   # 머리 전체(판 뒤): 머리카락이 이음선에서 끊겨 보이지 않게
    back_top = da.copy(); back_top[..., 3] = (top_a * cv2.GaussianBlur(rows.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)
    hairf = da.copy(); hairf[..., 3] = (da[..., 3] * np.clip(np.maximum(hm * 1.4, hreg * (sk < 0.3)), 0, 1)).clip(0, 255).astype(np.uint8)
    hairf[..., 3] = np.where((cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) | lav, 0, hairf[..., 3])
    hf = hairf.astype(np.float32)
    pm = cv2.dilate((pw[..., 3] > 76).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
    hf[..., 3] *= pm * (rows_f > y_cut - band).astype(np.float32)                 # 어깨 위로 떨어진 머리카락(이음선 아래)만 앞에
    if mode == 'collar':
        hf[..., 3] = hairf[..., 3].astype(np.float32) * pm
        comp = over(back_low.astype(np.float32), pw)       # 머리·목 전체가 옷 뒤에 깔리고 넥워머가 목을 덮는다
        comp = over(comp, hf)
    else:
        comp = over(back_low.astype(np.float32), pw)
        comp = over(comp, back_top.astype(np.float32))
        comp = over(comp, hf)
    comp = comp.clip(0, 255).astype(np.uint8)
    if mode == 'bare':
        # 목 옆 틈 메우기: 얼굴 턱선과 판의 어깨선 사이에 생기는 뾰족한 투명 틈(둥근 체형·고개 기울임)을 둘러싼 피부색으로 메운다
        wq = g1['w']; solid = (comp[..., 3] > 127).astype(np.uint8)
        rr = np.zeros((H_, W_), bool); rr[int(cd - 0.05 * wq):int(cd + 0.75 * wq), max(0, int(g1['cx'] - 0.62 * wq)):int(g1['cx'] + 0.62 * wq)] = True
        ks = int(0.32 * wq) | 1
        closed = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
        fillm = (closed > 0) & (solid == 0) & rr
        # 머리카락(뒤판)으로 가려지는 곳은 건드리지 않는다: 머리 지도가 짙은 곳 근처는 제외
        fillm &= ~(cv2.dilate((hm > 0.4).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        if fillm.sum() > 30:
            fm = cv2.dilate(fillm.astype(np.uint8), np.ones((3, 3), np.uint8))
            rgbf = cv2.inpaint(np.ascontiguousarray(comp[..., :3]), fm * 255, 7, cv2.INPAINT_TELEA)
            soft = cv2.GaussianBlur(fillm.astype(np.float32), (5, 5), 1.2)[..., None]
            comp[..., :3] = np.where(fillm[..., None], rgbf, comp[..., :3])
            comp[..., 3] = np.where(fm > 0, 255, comp[..., 3]).astype(np.uint8)      # 메운 곳은 완전 불투명(가장자리 반투명이 가는 선으로 보이지 않게)
    vis_back = back_low[..., 3].astype(np.float32) / 255 * (1 - pw[..., 3] / 255)
    hair_d = (hm * np.maximum(np.maximum(vis_back, back_top[..., 3].astype(np.float32) / 255), hf[..., 3] / 255)).astype(np.float32)
    info = dict(scale=round(float(s), 4), vs_face=round(float(s / s_face), 3), chin_plate=round(float(cp_d), 1), chin_donor=round(float(cd), 1), y_cut=round(float(y_cut), 1),
                skin_shift=None if shift is None else [round(float(v), 2) for v in shift])
    return comp, pw, info, dk, hair_d, (M, s)

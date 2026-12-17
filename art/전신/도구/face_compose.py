# -*- coding: utf-8 -*-
"""닮은 러너 합성 (2026-12-16 밤, briefs/그림-닮은러너-Codex머리그리기.md). head_only_compose.place를 이어 고친 판(원래 파일은 그대로 둔다).
머리를 "받는 몸과 같은 몸 판 위에" 그려 받는 경우에 맞춘 고침:
 1) 받는 몸의 옛 목 피부·윤곽을 턱 아래 old_neck(얼굴폭 비율)까지 지운다: 같은 몸 위에 그린 새 머리의 목이 그 자리를 채운다.
    옛 판은 턱 위 얼굴만 지워서 둥근 몸 목 옆에 옛 턱·뒷목 윤곽 조각이 남았다(12-15 시험의 "목 둘레 조각").
 2) 깃 옷(재킷·하프집): 옛 턱에 가려 있던 깃 윗선이 가로로 잘려 보였다 → 깃 윗선(열마다 맨 위 옷 픽셀)을 부드럽게 이어
    그 아래 빈 곳을 둘레 옷 색으로 메운다(깃이 새 턱 아래로 자연스럽게 올라오게).
머리 그림은 make_head(raw, neck=0.62)로 목을 길게 뗀다(face_draw.compose가 부른다).
(12-16 다듬기, briefs/그림-닮은러너-다듬기-결과.md)
 다듬기 1) 어두운 옷(차콜 긴팔·올블랙 재킷)을 '어두운 뒷머리 조각'으로 잘못 지워 목 옆에 계단 구멍이 났다 → 옷 지도가 덮는 곳은 빼고 지운다.
 다듬기 2) 깃 옷: 얼굴 지도 아래쪽이 넓고 평평해 '평평하게 잘린 턱'이 깃 위에 보였다 → 턱 끝을 바닥으로 한 좁은 반타원 안만 깃 앞에(chin_front).
 다듬기 3) 초록 기운 걷기(despill): 머리 그림의 피부가 아닌 픽셀에서 G를 max(R, B)로.
 다듬기 4) 목 둘레에 보이는 받는 몸의 작은 옛 조각(흰 점)을 뺀다.
"""
import numpy as np, cv2
from head_only_compose import lab_of, over, warp_rgba, body_geom, CL
JAW_W, JAW_H = 0.40, 0.50      # 깃 앞 턱 반타원(얼굴폭 비율): 가로 반지름·세로 반지름
DBG = {}      # 점검용: 마지막 place()의 중간 지도


def place(head, body, bmask, mode='bare', pad_x=140, skin_match=True, ref=None, scale='body', old_neck=0.8, cloth=None, ref_cloth=None, scale_mul=1.0):
    """ref: 같은 인물·단계·자세의 기본 반팔 그림과 지도(얼굴 자리 읽기용. 싱글렛처럼 어깨 피부가 얼굴과 이어지는 옷에서 얼굴을 잘못 잡지 않게)
    scale: 'face' = 얼굴 폭 맞춤(머리 그림만으로), 'body' = 머리 그림의 ref_body와 받는 몸의 얼굴선~발바닥 길이 비율"""
    crop, hair_h, skin_h, face_h, hi = head
    crop = despill(crop, hair_h, skin_h)
    pad = lambda x: np.pad(x, ((0, 0), (pad_x, pad_x), (0, 0)))            # 받는 몸보다 넓은 머리(긴 머리)가 틀 밖으로 잘리지 않게 좌우를 넓혀 둔다
    body = pad(body); bmask = pad(bmask)
    H_, W_ = body.shape[:2]
    rr = np.arange(H_, dtype=np.float32)[:, None]; xx = np.arange(W_, dtype=np.float32)[None, :]
    gR, fR, cR = body_geom(*(map(pad, ref) if ref is not None else (body, bmask)))
    if ref is not None:      # 옷 그림에서의 얼굴 덩어리 = 기본 그림의 얼굴 자리와 옷 그림 피부가 겹치는 곳
        fR = fR & (bmask[..., 1] > 128) | (fR & (rr < gR['y']))
    wR = gR['w']
    hairR = bmask[..., 0].astype(np.float32) / 255; skinR = bmask[..., 1].astype(np.float32) / 255
    # 받는 몸의 머리 지우기: 머리카락 + 턱 위 얼굴 피부(+ 가장자리 2~3px)
    rem = ((hairR > 0.2) & (rr < cR + 0.8 * wR)) | (fR & (rr < cR + 2))
    rem = cv2.morphologyEx(rem.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    rem = CL.fill_holes(rem)
    rem = cv2.dilate(rem.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    rem &= rr < cR + 0.8 * wR
    # 머리카락 지도에 안 잡힌 받는 몸의 뒷머리 끝(어둡고 색이 옅은 조각, 픽시컷 뒷목): 지운 곳에 붙은 것만 몇 번 넓혀 지운다(2026-12-15 2차)
    labB = lab_of(body[..., :3]); darkB = (labB[..., 0] < 42) & (np.hypot(labB[..., 1], labB[..., 2]) < 16) & (skinR < 0.3) & (rr < cR + 0.8 * wR)
    # (다듬기 1) 어두운 옷(차콜 긴팔·올블랙 재킷)은 뒷머리 조각이 아니다: 옷 지도가 덮는 곳은 '어두운 조각 지우기'에서 뺀다(12-16 7벌 검수: 목 옆 계단 구멍)
    clothB = cv2.dilate((np.pad(cloth, ((0, 0), (pad_x, pad_x))) > 0.3).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 if cloth is not None else np.zeros((H_, W_), bool)
    darkB &= ~clothB
    for _ in range(6):
        grow = (cv2.dilate(rem.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & darkB & ~rem
        if not grow.any(): break
        rem |= grow
    # 지운 곳 둘레 4px 안의 반투명·어두운 윤곽 조각(받는 몸 원래 그림의 뒷목 테두리)도 지운다(2026-12-15 3차)
    ring = (cv2.dilate(rem.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~rem & (rr < cR + 0.8 * wR)
    rem |= ring & (((body[..., 3] < 230) & (skinR < 0.5)) | ((labB[..., 0] < 50) & (skinR < 0.3) & (np.hypot(labB[..., 1], labB[..., 2]) < 20))) & ~clothB
    # (닮은 러너 1) 옛 목 피부와 그 둘레 어두운 윤곽: 받는 몸의 피부 덩어리 가운데 턱 아래 old_neck·얼굴폭 ±0.75 안
    neckz = (rr < cR + old_neck * wR) & (rr > cR - 0.2 * wR) & (np.abs(xx - gR['cx']) < 0.75 * wR)
    oldneck = neckz & (skinR > 0.3)
    if ref_cloth is not None:      # 기본 반팔이 덮는 곳(어깨·가슴)은 옛 목이 아니다: 싱글렛 어깨 피부를 지우지 않게
        oldneck &= ~(np.pad(ref_cloth, ((0, 0), (pad_x, pad_x))) > 0.3)
    oldneck = cv2.dilate(oldneck.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    oldneck &= neckz & ((skinR > 0.1) | ((labB[..., 0] < 55) & (np.hypot(labB[..., 1], labB[..., 2]) < 22) & ~clothB) | (body[..., 3] < 230))
    rem |= oldneck
    if mode == 'collar':       # 깃 옷: 지우는 곳이 옷 위로 번지지 않게(옷은 피부·머리카락이 아님). 깃 위로 보이던 받는 몸의 목 피부도 지운다(새 머리의 목이 깃 뒤에서 보이게)
        rem &= (skinR > 0.3) | (hairR > 0.1) | (rr < cR) | (body[..., 3] < 200)
        rem |= (skinR > 0.3) & (rr < cR + 0.9 * wR) & (np.abs(xx - gR['cx']) < 0.8 * wR)
        clp = None
        if cloth is not None:      # (닮은 러너 2) 깃 위쪽에서 옷이 아닌 것(옛 턱·귀 윤곽 조각)은 모두 지운다
            clp = np.pad(cloth, ((0, 0), (pad_x, pad_x))) > 0.5
            kx = max(3, int(0.15 * wR)) | 1
            clp = cv2.morphologyEx(clp.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((1, kx), np.uint8)) > 0      # 지퍼 줄(옷 지도에서 빠짐)을 옷으로 이어 본다
            rem |= (rr < cR + 0.9 * wR) & (np.abs(xx - gR['cx']) < 0.95 * wR) & ~clp
            below = np.maximum.accumulate(clp, axis=0)      # 열마다 깃 맨 위보다 아래(지퍼처럼 옷 지도에서 빠진 것 포함)는 남긴다
            rem &= ~(below & (rr > cR - 0.3 * wR) & ~((skinR > 0.3) & ~clp & (rr < cR + 0.25 * wR)))
    bodyc = body.astype(np.float32).copy()
    orig_a = bodyc[..., 3].copy()
    bodyc[..., 3] = np.where(rem, 0, bodyc[..., 3])
    nA, lA, sA, _ = cv2.connectedComponentsWithStats((bodyc[..., 3] > 40).astype(np.uint8), 8)       # 몸과 이어지지 않은 조각(남은 머리 가장자리)
    if nA > 1:
        big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA]))
        bodyc[..., 3] = np.where(cv2.dilate((lA == big).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, bodyc[..., 3], 0)
    if mode == 'collar' and clp is not None:      # (닮은 러너 2) 옛 턱에 가려 계단·가로줄로 잘린 깃 윗선을 완만하게: 열마다 깃 맨 위를 이동 평균으로 잇고, 그 사이를 그 열의 깃 색으로 위로 늘인다(깎지는 않음)
        on = (bodyc[..., 3] > 127) & clp
        tops = np.full(W_, -1)
        ylo, yhi = int(cR - 0.3 * wR), int(cR + 0.9 * wR)
        for x in range(max(0, int(gR['cx'] - 0.75 * wR)), min(W_, int(gR['cx'] + 0.75 * wR))):
            ys_ = np.nonzero(on[ylo:yhi, x])[0]
            if len(ys_): tops[x] = ylo + ys_[0]
        xs_ = np.nonzero(tops >= 0)[0]
        if len(xs_) > 10:
            t = tops[xs_].astype(np.float32); k = max(3, int(0.3 * wR)) | 1
            sm = np.minimum(np.convolve(np.pad(t, k // 2, mode='edge'), np.ones(k) / k, mode='valid'), t)
            for x, a_, b_ in zip(xs_, sm, t):
                y0_, y1_ = int(round(a_)), int(b_)
                if y1_ > y0_:
                    bodyc[y0_:y1_, x] = bodyc[min(H_ - 1, y1_ + 3), x]
    # 크기·자리: 얼굴 폭과 턱 끝을 맞춘다
    if scale == 'body':
        bys_ = np.nonzero(body[..., 3] > 128)[0]
        s = (bys_.max() - gR['y']) / hi['ref_body']
    else:
        s = wR / hi['w']
    s *= scale_mul      # (닮은 러너 5) 단계 사이 머리 크기 이어 주기(face_draw.compose가 정한다)
    M = np.float32([[s, 0, gR['cx'] - s * hi['cx']], [0, s, cR - s * hi['chin']]])
    hw = warp_rgba(crop, M, (W_, H_), s)
    hairw = cv2.warpAffine(hair_h, M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
    skinw = cv2.warpAffine(skin_h, M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
    facew = cv2.warpAffine(face_h, M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
    # 피부색 맞추기: 받는 몸 피부를 머리 그림 얼굴색 쪽으로
    shift = None
    if skin_match:
        lh = lab_of(np.clip(crop[..., :3], 0, 255).astype(np.uint8)); mh = (skin_h > 0.6) & (crop[..., 3] > 200)
        lb = lab_of(body[..., :3]); mb = fR & (body[..., 3] > 200) & (skinR > 0.6)
        if mh.sum() > 50 and mb.sum() > 50:
            shift = np.array([np.median(lh[..., c][mh]) - np.median(lb[..., c][mb]) for c in range(3)])
            shift = np.clip(shift, [-14, -8, -8], [14, 8, 8])
            lab2 = lb + shift[None, None, :] * np.clip(skinR, 0, 1)[..., None]
            rgb2 = cv2.cvtColor(np.dstack([np.clip(lab2[..., 0], 0, 100), lab2[..., 1], lab2[..., 2]]).astype(np.float32), cv2.COLOR_Lab2RGB) * 255
            bodyc[..., :3] = np.clip(rgb2, 0, 255)
    # 이음선
    if mode == 'collar':
        y_cut, band = cR + 0.02 * wR, max(2.0, 0.03 * wR)
    else:
        y_cut, band = cR + 0.18 * wR, max(3.0, 0.10 * wR)
    fade = np.clip((y_cut + band - rr) / (2 * band), 0, 1)
    hair_on = np.clip(hairw * 1.6, 0, 1)
    top = hw.copy()
    top[..., 3] = hw[..., 3] * np.maximum(np.broadcast_to(fade, (H_, W_)), hair_on * (rr < y_cut + band))      # 이음선 위: 얼굴·목·머리카락
    front = hw.copy()
    bodysolid = cv2.dilate((bodyc[..., 3] > 76).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
    front[..., 3] = hw[..., 3] * hair_on * (rr >= y_cut - band) * bodysolid          # 이음선 아래 몸 위로 늘어진 머리카락은 몸 앞
    # 받는 몸의 옷(피부·머리카락이 아닌 곳)은 새 머리의 목 앞에 온다: 목이 짧은 둥근 몸에 목이 긴 머리를 얹으면 목이 반팔·싱글렛 목둘레를 반투명하게 덮었다(2026-12-15 1차)
    clothR = (body[..., 3] > 127) & (skinR < 0.3) & (hairR < 0.3) & ~rem & (rr > cR - 0.1 * wR)
    clothR = cv2.GaussianBlur(clothR.astype(np.float32), (3, 3), 0.8)
    top[..., 3] = top[..., 3] * (1 - clothR * (1 - hair_on))
    if mode == 'collar':       # 깃 옷(재킷 도구와 같은 순서): 머리·목 전체가 옷 뒤, 머리카락만 옷 앞. 얼굴·목을 위에 올리면 깃 윗부분이 가로로 잘려 보였다(2026-12-15 1차)
        top[..., 3] = hw[..., 3] * np.maximum(hair_on * bodysolid, np.clip(chin_front(hw, facew, skinw, cR, wR, gR['cx'], rr, xx), 0, 1))      # 머리카락 + 턱 끝 위 얼굴은 깃 앞(목이 짧은 몸의 높은 깃이 턱을 덮지 않게, 2026-12-15 2차)
        front[..., 3] = 0
    # (다듬기 4) 목 둘레에 보이는 받는 몸의 작은 옛 조각(흰 점·검은 점): 옷이 아니고, 보이는 부분이 작고, 그 아래를 새 머리 그림이 덮고 있으면 받는 몸에서 뺀다(새 목이 보이게)
    specks = 0
    zoneS = (rr > cR - 0.25 * wR) & (rr < cR + 0.8 * wR) & (np.abs(xx - gR['cx']) < 1.1 * wR)
    visB = (bodyc[..., 3] > 40) & (top[..., 3] < 128) & (front[..., 3] < 128) & zoneS & ~clothB      # 최종 그림에서 받는 몸이 보이는 곳
    nS, lS, sS, _ = cv2.connectedComponentsWithStats(visB.astype(np.uint8), 8)
    for i in range(1, nS):
        if sS[i, cv2.CC_STAT_AREA] > 0.012 * wR * wR: continue
        m_ = lS == i
        if (hw[..., 3][m_] > 128).mean() < 0.8: continue
        bodyc[..., 3][(cv2.dilate(m_.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~clothB] = 0; specks += 1
    DBG.update(rem=rem, bodyc=bodyc.copy(), clp=clp if mode == 'collar' else None, cR=cR, wR=wR, cx=gR['cx'], hw=hw.copy(), facew=facew.copy(), skinw=skinw.copy())
    comp = over(hw, bodyc)
    comp = over(comp, top)
    comp = over(comp, front)
    comp = comp.clip(0, 255).astype(np.uint8)
    # 목 둘레 빈틈 메우기: 받는 몸 머리를 지운 자리 가운데 윤곽 안에 갇힌 투명한 곳(턱 아래·어깨 사이)
    solid = (comp[..., 3] > 127).astype(np.uint8)
    zone = np.zeros((H_, W_), bool)
    zone[max(0, int(cR - 0.1 * wR)):int(cR + 0.9 * wR), max(0, int(gR['cx'] - 0.8 * wR)):int(gR['cx'] + 0.8 * wR)] = True
    ks = int(0.45 * wR) | 1
    closed = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
    ff = solid.copy(); mk = np.zeros((H_ + 2, W_ + 2), np.uint8); cv2.floodFill(ff, mk, (0, 0), 2)
    gap = (ff == 0) & zone & (orig_a > 127) & (rr > cR - 0.1 * wR)      # (닮은 러너 3) 사방이 막힌 구멍만. 닫기로 만든 '오목한 곳'까지 메우면 투명 픽셀의 검은 색이 섞여 목 옆에 검은 네모가 생겼다      # 받는 몸에서 원래 몸이던 곳 중 턱 아래 갇힌 빈 곳
    gap &= ~(cv2.dilate((hairw > 0.4).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    gap_px = int(gap.sum())
    if gap_px > 0:
        fm = cv2.dilate(gap.astype(np.uint8), np.ones((3, 3), np.uint8))
        rgbf = cv2.inpaint(np.ascontiguousarray(comp[..., :3]), fm * 255, 7, cv2.INPAINT_TELEA)
        comp[..., :3] = np.where(gap[..., None], rgbf, comp[..., :3])
        comp[..., 3] = np.where(fm > 0, np.maximum(comp[..., 3], 255 * gap), comp[..., 3]).astype(np.uint8)
    if mode != 'collar':      # (닮은 러너 4) 같은 몸 판 위에 그린 새 목이 옷 목둘레까지 닿지 못한 초승달 빈틈: 옛 목 자리(턱 아래)만 둘레 불투명 색으로 메운다
        fill = oldneck & (comp[..., 3] < 128) & (rr > cR + 0.05 * wR)
        fill &= ~(cv2.dilate((hairw > 0.3).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
        if fill.any():
            ys_, xs_ = np.nonzero(fill); m_ = int(0.3 * wR)
            y0_, y1_, x0_, x1_ = max(0, ys_.min() - m_), min(H_, ys_.max() + m_), max(0, xs_.min() - m_), min(W_, xs_.max() + m_)      # 목 둘레 창 안에서만(빠르게)
            win = np.ascontiguousarray(comp[y0_:y1_, x0_:x1_, :3]); tr = (comp[y0_:y1_, x0_:x1_, 3] < 128).astype(np.uint8)
            rgbf = cv2.inpaint(win, tr * 255, 9, cv2.INPAINT_TELEA)      # 투명한 곳 전체를 칠할 곳으로 두어 가장자리에 불투명 픽셀만 쓰이게
            fw = fill[y0_:y1_, x0_:x1_]
            comp[y0_:y1_, x0_:x1_, :3] = np.where(fw[..., None], rgbf, win); comp[y0_:y1_, x0_:x1_, 3] = np.where(fw, 255, comp[y0_:y1_, x0_:x1_, 3])
            gap_px += int(fill.sum()); gap |= fill
    # 합성 지도(앱의 머리색·피부색 바꾸기용): R 머리카락, G 피부
    vis_h = (top[..., 3] + front[..., 3] * (1 - top[..., 3] / 255)) / 255
    hair_o = np.clip(hairw * np.maximum(vis_h, (hw[..., 3] / 255) * (1 - bodyc[..., 3] / 255)), 0, 1)
    skin_o = np.clip(np.maximum(skinR * (bodyc[..., 3] / 255) * (1 - vis_h), skinw * vis_h), 0, 1) * (1 - hair_o)
    # 점검 수치
    labc = lab_of(comp)
    up = np.zeros((H_, W_), bool); up[int(y_cut - 0.12 * wR):int(y_cut - 0.02 * wR)] = True      # 이음선 위·아래 목 피부 색차(깃 옷은 깃에 가려 대개 잴 곳이 없다)
    dn = np.zeros((H_, W_), bool); dn[int(y_cut + band + 0.02 * wR):int(y_cut + band + 0.14 * wR)] = True
    nz = (xx > gR['cx'] - 0.5 * wR) & (xx < gR['cx'] + 0.5 * wR)
    sk_c = (labc[..., 0] > 40) & (labc[..., 1] > 6) & (labc[..., 2] > 8) & (comp[..., 3] > 220)
    seam = None
    if (up & nz & sk_c).sum() > 15 and (dn & nz & sk_c).sum() > 15:
        a_, b_ = [np.median(labc[m_], 0) for m_ in (up & nz & sk_c, dn & nz & sk_c)]
        seam = float(np.linalg.norm(a_ - b_))
    solid2 = (comp[..., 3] > 127).astype(np.uint8); ff2 = solid2.copy(); mk2 = np.zeros((H_ + 2, W_ + 2), np.uint8); cv2.floodFill(ff2, mk2, (0, 0), 2)
    holes_left = int(((ff2 == 0) & zone).sum())
    ys, xs = np.nonzero(comp[..., 3] > 8)
    clip_edge = bool(xs.min() <= 1 or xs.max() >= W_ - 2 or ys.min() <= 1)
    bys = np.nonzero(orig_a > 127)[0]
    info = dict(scale=round(float(s), 4), face_w=round(wR, 1), chin=round(cR, 1), y_cut=round(float(y_cut), 1), skin_shift=None if shift is None else [round(float(v), 2) for v in shift],
                specks=specks, gap_filled_px=gap_px, holes_left_px=holes_left, seam_dE=None if seam is None else round(seam, 2), clip_edge=clip_edge,
                face_per_body=round(float(wR / (bys.max() - bys.min())), 4))
    # 틀: 좌우 여백을 그림 범위로 다시 자른다(앱처럼 가로 4% 여백)
    x0 = max(0, xs.min() - 43); x1 = min(W_, xs.max() + 43)
    info['M'] = [[round(float(v), 5) for v in r_] for r_ in M]; info['pad_x'] = int(pad_x)      # (12-18) 머리 그림 → 넓힌 판 좌표 변환(안경 층을 같은 자리에 옮길 때 쓴다)
    info['x_off'] = int(x0 - pad_x)      # 받는 몸 앱 틀 기준으로 잘라 낸 왼쪽 끝(음수면 왼쪽으로 넓어짐)
    hmask = np.dstack([hair_o * 255, skin_o * 255, np.zeros_like(hair_o)]).clip(0, 255).astype(np.uint8)
    return comp[:, x0:x1], hmask[:, x0:x1], info

def chin_line(hw, skinw, cR, wR, cx):
    """(다듬기 2) 새 머리 그림에서 턱선(턱 아래 그늘 줄 = 턱 둘레에서 가장 어두운 곳)을 열마다 찾아 아래로 볼록한 2차 곡선으로 맞춘다. 못 찾으면 None.
    새 턱 끝은 받는 몸의 턱(cR)에 맞춰 얹었으므로 그 둘레만 본다(입 그늘·옷 목둘레 그늘을 잡지 않게)"""
    Lh = cv2.GaussianBlur(lab_of(np.clip(hw[..., :3], 0, 255).astype(np.uint8))[..., 0].astype(np.float32), (5, 5), 1.5)
    xs, ys, ws = [], [], []
    for x in range(int(cx - 0.45 * wR), int(cx + 0.45 * wR)):
        t = abs(x - cx) / (0.45 * wR)      # 옆으로 갈수록 턱선이 올라간다: 찾는 범위도 올린다
        ya, yb = int(cR - (0.12 + 0.35 * t * t) * wR), int(cR + (0.1 - 0.2 * t * t) * wR)
        if yb - ya < 6: continue
        col = Lh[ya:yb, x]; ok = (skinw[ya:yb, x] > 0.2) & (hw[ya:yb, x, 3] > 200)
        if ok.sum() < 0.6 * len(ok): continue
        col = np.where(ok, col, 999); i = int(np.argmin(col))
        depth = float(min(col[:i + 1].max() if i else col[i], 200) - col[i])
        if 0 < i < len(col) - 1 and depth > 3: xs.append(x); ys.append(ya + i); ws.append(depth)
    if len(xs) < 0.3 * wR: return None
    xs, ys, ws = np.array(xs, float) - cx, np.array(ys, float), np.array(ws)
    for _ in range(2):      # 튀는 점을 빼고 다시 맞춘다
        c = np.polyfit(xs, ys, 2, w=ws); r = ys - np.polyval(c, xs); keep = np.abs(r) < max(3.0, 2.0 * np.std(r))
        xs, ys, ws = xs[keep], ys[keep], ws[keep]
        if len(xs) < 10: return None
    c = np.polyfit(xs, ys, 2, w=ws)
    if c[0] < 0: c = np.array([0.0, c[1], c[2]])      # 위로 볼록한 턱은 없다
    return c


def chin_front(hw, facew, skinw, cR, wR, cx, rr, xx):
    """깃 옷에서 깃 앞에 둘 얼굴. 얼굴 지도(facew)의 아래쪽은 폭이 넓어 목 옆까지 들어가, 깃 위로 '평평하게 잘린 턱'이 보였다(12-16 확대 흠).
    턱 아래쪽(cR - 0.45 얼굴폭 아래)은 턱 끝(그늘 줄)을 바닥으로 하는 좁은 반타원 안의 얼굴 피부만 깃 앞에 둔다"""
    c = chin_line(hw, skinw, cR, wR, cx)
    tip = float(np.polyval(c, 0)) if c is not None else cR
    tip = float(np.clip(tip, cR - 0.08 * wR, cR + 0.08 * wR)) + 2
    a_, b_ = JAW_W * wR, JAW_H * wR
    ell = (((xx - cx) / a_) ** 2 + ((rr - (tip - b_)) / b_) ** 2 <= 1) | (rr < tip - b_)
    low = rr >= tip - 0.45 * wR
    face = ((facew > 0.5) | (skinw > 0.3)) & ell & (np.abs(xx - cx) < 0.62 * wR)
    out = np.where(low, face.astype(np.float32), facew)
    out[rr[:, 0] > tip + 1] = 0
    return cv2.GaussianBlur(out.astype(np.float32), (5, 5), 1.0)


def despill(crop, hair_h, skin_h=None):
    """(다듬기 3) 초록 바탕에서 떼어 낸 머리의 초록 기운 걷기: 피부가 아닌 머리 그림 픽셀(머리카락·곱슬 틈·가장자리)에서 G를 max(R, B)로 누른다.
    곱슬 끝·머리카락 틈에 어두운 초록이 남아 확대하면 보였다(12-16 확대 흠). 피부(R이 가장 큼)는 바뀌지 않는다"""
    c = crop.astype(np.float32).copy()
    r, g, b, a = c[..., 0], c[..., 1], c[..., 2], c[..., 3]
    m = (hair_h > 0.1) | (a < 250) | (cv2.dilate((a < 250).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    if skin_h is not None: m |= skin_h < 0.5      # 머리카락 지도에 안 잡힌 곱슬 틈(불투명)도. 피부·입술은 R이 가장 커서 원래 바뀌지 않는다
    lim = np.maximum(r, b)
    c[..., 1] = np.where(m & (g > lim), lim, g)
    return c.astype(crop.dtype)

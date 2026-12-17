# -*- coding: utf-8 -*-
"""머리만 있는 그림을 다른 몸·단계·옷에 얹기 (2026-12-15 머리얹기 기술 시험, 지시문 briefs/그림-머리얹기-기술시험.md)
기존 도구(jacket_compose·kit_compose)는 기증자의 전신 원본을 읽고 "머리선~발바닥 거리"로 크기를 맞췄다.
이 도구는 머리·목만 있는 투명 그림 한 장만 받는다. 크기·자리는 머리 쪽 기준(얼굴 폭·턱 끝)으로 받는 몸의 얼굴에 맞춘다.

두 단계:
 1) make_head(원본 png) → 머리·목 투명 그림(RGBA) + 지도(<이름>-mask.png: R 머리카락·G 피부·B 턱 끝 위 얼굴) + 기준값(json: 얼굴 가운데 cx, 얼굴 폭 w, 턱 끝 chin, ref_body)
    "새로 그려 받은 머리"를 흉내 낸다. 실제 운영에서는 이 자리에 새로 그린 머리 그림(투명 배경)이 들어온다.
 2) place(머리, 받는 몸 앱 그림, 그 그림의 -mask.webp, 옷 갈래) → 합성 RGBA, 합성 지도(R 머리카락·G 피부), 점검 수치
    - 받는 몸의 원래 머리: 앱 지도(R 머리카락, G 피부)로 머리카락 + 턱 위 얼굴 피부를 지운다(지우는 판을 따로 그리지 않음)
    - 크기 s = 받는 몸 얼굴 폭 / 머리 그림 얼굴 폭, 자리 = 얼굴 가운데 x·턱 끝 y를 맞춘다
    - 층: 머리 전체(몸 뒤) < 받는 몸 < 머리의 이음선 위(얼굴·윗목) < 어깨 위로 늘어진 머리카락
    - 이음선: 맨목 옷(기본 반팔·싱글렛)은 턱 아래 0.18 얼굴폭에서 머리 쪽 목이 받는 몸 목으로 서서히 넘어간다. 받는 몸의 옷(목둘레)은 새 목 앞에 온다
      깃 옷(재킷)은 머리·목 전체가 옷 뒤, 머리카락과 턱 끝 위 얼굴만 옷 앞(받는 몸의 목 피부는 지운다)
    - 크기: scale='face'(얼굴 폭, 머리 그림만) 또는 'body'(머리 그림 json의 ref_body = 그린 틀의 얼굴선~발바닥 길이, 이번 시험의 권장)
    - 받는 몸 피부색을 머리 그림 얼굴색 쪽으로 옮긴다(Lab 가운데 값 차이, 몸 전체 피부 지도에)
    - 목 둘레에 갇힌 빈틈(받는 몸 머리를 지운 자리 중 새 머리가 덮지 못한 곳)은 둘레 피부색으로 메운다

명령(프로젝트 맨 위에서):
  python -I art/전신/도구/head_only_compose.py head <원본.png> <출력 머리.png>
  python -I art/전신/도구/head_only_compose.py place <머리.png> <받는몸.webp> <받는몸-mask.webp> <bare|collar> <출력.png>
"""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from key import key
from recolor import masks
import cloth as CL


def comps(m):
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    return n, lab, st


def open_src(p):
    im = Image.open(p)
    if im.mode == 'RGBA':
        g = Image.new('RGBA', im.size, (0, 177, 64, 255)); g.alpha_composite(im); im = g.convert('RGB')
    return im


def face_from_skin(skin_m, alpha):
    """피부 지도에서 얼굴 덩어리와 기준값(가장 넓은 줄의 폭·가운데, 덩어리 위끝). kit_compose.face_geom과 같은 규칙"""
    n, lab_, st = comps(skin_m)
    ys = np.nonzero(alpha > 128)[0]; top, bot = ys.min(), ys.max(); H = bot - top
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
    return dict(cx=float(bx), y=float(by), w=float(best_w), top=float(y0), H=float(H), bot=float(bot)), f


def chin_y(f, g):
    """얼굴 피부 덩어리 폭이 얼굴 폭의 52% 아래로 좁아지는 첫 줄 = 턱 끝 (kit_compose.chin_y와 같음)"""
    y0 = int(g['y']); w = g['w']
    for y in range(int(y0 + 0.25 * w), min(f.shape[0], int(y0 + 1.5 * w))):
        wd = (np.ptp(np.nonzero(f[y])[0]) if f[y].any() else 0)
        if wd <= 0.52 * w: return float(y)
    return float(y0 + 0.62 * w)


def lab_of(rgb):
    return cv2.cvtColor(rgb[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


# ───────────────────────── 1) 머리 그림 만들기 ─────────────────────────
def make_head(src_png, neck=0.42):
    """기증자 원본(초록 바탕)에서 머리·목만 뗀다. neck: 턱 아래로 남길 목 길이(얼굴 폭 비율)"""
    rgba = np.asarray(key(open_src(src_png))).copy()
    H_, W_ = rgba.shape[:2]
    hm, sk, _ = masks(rgba)
    g, f = face_from_skin(sk > 0.5, rgba[..., 3])
    cd = chin_y(f, g); w = g['w']
    rr = np.arange(H_)[:, None]; xx = np.arange(W_)[None, :]
    tee = CL.cloth_masks(rgba)[0] > 0.12
    tee &= rr > cd - 5
    hm = hm * ~(cv2.dilate(tee.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    # 머리카락: 지도에서 머리 둘레에 닿는 덩어리만(어깨로 늘어진 긴 머리 포함, 반바지·신발 같은 어두운 곳은 빠진다)
    hreg = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    n, lab_, st = comps(hreg)
    keep = [i for i in range(1, n) if st[i, cv2.CC_STAT_TOP] < cd and st[i, cv2.CC_STAT_AREA] > 200]
    hair = np.isin(lab_, keep)
    # (2026-12-17 3차) 빛 받은 밝은 갈색 머리카락(하이라이트)은 머리카락 지도(hm)가 놓친다. 그 조각이 머리 바깥 가장자리에 있으면
    # fill_holes로도 안 메워져 머리 한쪽이 잘렸다(지인 여성 달리기 L1 머리 왼쪽, 가상 인물 웨이브 머리 가장자리).
    # 그래서 머리카락·얼굴에 붙은 불투명한 곳 가운데 피부(얼굴 밖)·옷이 아닌 곳을 머리카락으로 넓힌다:
    #  턱 위는 얼굴 둘레(가로 ±1.6 얼굴폭) 전부, 턱 아래는 머리카락에 맞닿은 곳만 조금씩(긴 머리, 턱 아래 1.0 얼굴폭까지)
    #  (빛 받은 머리카락은 피부 지도에도 잡힌다. 그래서 턱 위에서는 피부도 빼지 않고, 머리카락·얼굴에 이어진 덩어리만 고른다. 팔·손은 턱 아래에 있다)
    opaque0 = (rgba[..., 3] > 128) & (np.abs(xx - g['cx']) < 1.6 * w) & ~(cv2.dilate(tee.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    opaque = opaque0 & ~((sk > 0.5) & ~f)
    blob = opaque0 & (rr < cd)
    nb, lb, _ = comps(blob)
    seed = np.unique(lb[(hair | f) & blob]); seed = seed[seed > 0]
    # 얼굴 윤곽(피부 덩어리의 볼록 껍질) 안쪽은 넓히지 않는다: 눈썹·눈·입이 머리카락 지도에 들어가 머리색을 바꿀 때 같이 칠해졌다(12-18 섞은 안 시험)
    hull = np.zeros_like(f, np.uint8)
    cs, _ = cv2.findContours(f.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if cs: cv2.fillPoly(hull, [cv2.convexHull(max(cs, key=cv2.contourArea))], 1)
    inner = CL.fill_holes(f) | ((hull > 0) & (rr < g['y']))      # 얼굴 안 구멍(눈·입) + 눈 높이 위 윤곽 안쪽(눈썹). 귀 아래 뒷머리는 남긴다
    hair |= np.isin(lb, seed) & ~f & ~inner
    labS = lab_of(rgba)
    grayish = (labS[..., 0] > 55) & (np.hypot(labS[..., 1], labS[..., 2]) < 14)      # 밝은 회색 옷(목둘레 반팔)은 머리카락이 아니다
    low = opaque & (rr >= cd) & (rr < cd + 1.0 * w) & ~f & ~grayish
    for _ in range(8):
        grow = (cv2.dilate(hair.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & low & ~hair
        if not grow.any(): break
        hair |= grow
    hm = np.maximum(hm, hair.astype(np.float32) * 0.9)      # 넓힌 곳도 머리카락 지도에 넣는다(앱 머리색 바꾸기·몸 앞 머리 층)
    # 얼굴·목: 얼굴 피부 덩어리에서 턱 아래 neck까지, 목 둘레 폭 안
    neck_zone = (rr < cd + neck * w) & (xx > g['cx'] - 0.75 * w) & (xx < g['cx'] + 0.85 * w)
    face = f & neck_zone
    m = face | hair
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)) > 0
    m = CL.fill_holes(m) & (rgba[..., 3] > 10)      # 눈·눈썹·입 같은 얼굴 안 어두운 곳을 메운다
    m &= ~(tee & ~hair)
    # 목 아래끝은 부드럽게(0.08 얼굴폭)
    fade = np.clip((cd + neck * w - rr) / (0.08 * w), 0, 1)
    fade = np.where(hair, 1.0, np.broadcast_to(fade, (H_, W_)))
    a = rgba[..., 3].astype(np.float32) * cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0.8) * fade
    out = rgba.copy(); out[..., 3] = a.clip(0, 255).astype(np.uint8)
    ys, xs = np.nonzero(out[..., 3] > 8)
    pad = 6
    y0, y1, x0, x1 = max(0, ys.min() - pad), min(H_, ys.max() + pad), max(0, xs.min() - pad), min(W_, xs.max() + pad)
    crop = out[y0:y1, x0:x1]
    hair_c = (hm * hair)[y0:y1, x0:x1].astype(np.float32)
    skin_c = (sk * m)[y0:y1, x0:x1].astype(np.float32)
    ell = ((xx - g['cx']) / (0.56 * w)) ** 2 + ((rr - g['y']) / max(1.0, cd + 2 - g['y'])) ** 2 <= 1      # 턱선 타원(아래끝 = 턱 끝). 턱 줄 위의 목 옆까지 넣으면 깃 위에 네모 목이 생겼다(2026-12-15 2차)
    face_c = ((f & ell) | ((f & (rr < g['y']))))[y0:y1, x0:x1].astype(np.float32)      # 얼굴: 깃 옷에서 턱이 깃 앞에 오게
    ys_all = np.nonzero(rgba[..., 3] > 128)[0]
    # ref_body: 이 머리를 그린 틀에서 '얼굴선~발바닥' 길이(px). 새 머리를 표준 몸 판 위에 그려 받으면 함께 오는 숫자 하나(크기 맞춤 갈래 'body')
    info = dict(cx=g['cx'] - x0, y=g['y'] - y0, w=w, chin=cd - y0, ref_body=float(ys_all.max() - g['y']), src=os.path.basename(src_png), size=[int(x1 - x0), int(y1 - y0)])
    return crop, hair_c, skin_c, face_c, info


def save_head(crop, hair_c, skin_c, face_c, info, out_png):
    Image.fromarray(crop, 'RGBA').save(out_png)
    Image.fromarray(np.dstack([hair_c * 255, skin_c * 255, face_c * 255]).clip(0, 255).astype(np.uint8), 'RGB').save(out_png[:-4] + '-mask.png')
    json.dump(info, open(out_png[:-4] + '.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)


def load_head(png):
    crop = np.asarray(Image.open(png).convert('RGBA')).copy()
    mk = np.asarray(Image.open(png[:-4] + '-mask.png').convert('RGB')).astype(np.float32) / 255
    info = json.load(open(png[:-4] + '.json', encoding='utf-8'))
    return crop, mk[..., 0], mk[..., 1], mk[..., 2], info


# ───────────────────────── 2) 받는 몸에 얹기 ─────────────────────────
def over(base, top):
    ta = top[..., 3:4] / 255; ba = base[..., 3:4] / 255
    oa = ta + ba * (1 - ta)
    oc = (top[..., :3] * ta + base[..., :3] * ba * (1 - ta)) / np.maximum(oa, 1e-6)
    return np.concatenate([oc, oa * 255], -1)


def warp_rgba(src, M, size, s):
    pf = src.astype(np.float32); pf[..., :3] *= pf[..., 3:4] / 255
    pw = cv2.warpAffine(pf, M, size, flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
    pw[..., 3] = pw[..., 3].clip(0, 255)
    pw[..., :3] = pw[..., :3] / np.maximum(pw[..., 3:4] / 255, 1e-6)
    return pw


def body_geom(body, bmask):
    """받는 몸 앱 그림의 얼굴 기준값. 앱 지도 G(피부)에서 얼굴 덩어리를 찾는다"""
    g, f = face_from_skin(bmask[..., 1] > 128, body[..., 3])
    return g, f, chin_y(f, g)


def place(head, body, bmask, mode='bare', pad_x=140, skin_match=True, ref=None, scale='face'):
    """ref: 같은 인물·단계·자세의 기본 반팔 그림과 지도(얼굴 자리 읽기용. 싱글렛처럼 어깨 피부가 얼굴과 이어지는 옷에서 얼굴을 잘못 잡지 않게)
    scale: 'face' = 얼굴 폭 맞춤(머리 그림만으로), 'body' = 머리 그림의 ref_body와 받는 몸의 얼굴선~발바닥 길이 비율"""
    crop, hair_h, skin_h, face_h, hi = head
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
    for _ in range(6):
        grow = (cv2.dilate(rem.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & darkB & ~rem
        if not grow.any(): break
        rem |= grow
    # 지운 곳 둘레 4px 안의 반투명·어두운 윤곽 조각(받는 몸 원래 그림의 뒷목 테두리)도 지운다(2026-12-15 3차)
    ring = (cv2.dilate(rem.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~rem & (rr < cR + 0.8 * wR)
    rem |= ring & (((body[..., 3] < 230) & (skinR < 0.5)) | ((labB[..., 0] < 50) & (skinR < 0.3) & (np.hypot(labB[..., 1], labB[..., 2]) < 20)))
    if mode == 'collar':       # 깃 옷: 지우는 곳이 옷 위로 번지지 않게(옷은 피부·머리카락이 아님). 깃 위로 보이던 받는 몸의 목 피부도 지운다(새 머리의 목이 깃 뒤에서 보이게)
        rem &= (skinR > 0.3) | (hairR > 0.1) | (rr < cR) | (body[..., 3] < 200)
        rem |= (skinR > 0.3) & (rr < cR + 0.9 * wR) & (np.abs(xx - gR['cx']) < 0.8 * wR)
    bodyc = body.astype(np.float32).copy()
    orig_a = bodyc[..., 3].copy()
    bodyc[..., 3] = np.where(rem, 0, bodyc[..., 3])
    nA, lA, sA, _ = cv2.connectedComponentsWithStats((bodyc[..., 3] > 40).astype(np.uint8), 8)       # 몸과 이어지지 않은 조각(남은 머리 가장자리)
    if nA > 1:
        big = 1 + int(np.argmax(sA[1:, cv2.CC_STAT_AREA]))
        bodyc[..., 3] = np.where(cv2.dilate((lA == big).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, bodyc[..., 3], 0)
    # 크기·자리: 얼굴 폭과 턱 끝을 맞춘다
    if scale == 'body':
        bys_ = np.nonzero(body[..., 3] > 128)[0]
        s = (bys_.max() - gR['y']) / hi['ref_body']
    else:
        s = wR / hi['w']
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
        top[..., 3] = hw[..., 3] * np.maximum(hair_on * bodysolid, np.clip(facew, 0, 1))      # 머리카락 + 턱 끝 위 얼굴은 깃 앞(목이 짧은 몸의 높은 깃이 턱을 덮지 않게, 2026-12-15 2차)
        front[..., 3] = 0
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
    gap = (((closed > 0) & (solid == 0)) | (ff == 0)) & zone & (orig_a > 127) & (rr > cR - 0.1 * wR)      # 받는 몸에서 원래 몸이던 곳 중 턱 아래 갇힌 빈 곳
    gap &= ~(cv2.dilate((hairw > 0.4).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    gap_px = int(gap.sum())
    if gap_px > 0:
        fm = cv2.dilate(gap.astype(np.uint8), np.ones((3, 3), np.uint8))
        rgbf = cv2.inpaint(np.ascontiguousarray(comp[..., :3]), fm * 255, 7, cv2.INPAINT_TELEA)
        comp[..., :3] = np.where(gap[..., None], rgbf, comp[..., :3])
        comp[..., 3] = np.where(fm > 0, np.maximum(comp[..., 3], 255 * gap), comp[..., 3]).astype(np.uint8)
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
                gap_filled_px=gap_px, holes_left_px=holes_left, seam_dE=None if seam is None else round(seam, 2), clip_edge=clip_edge,
                face_per_body=round(float(wR / (bys.max() - bys.min())), 4))
    # 틀: 좌우 여백을 그림 범위로 다시 자른다(앱처럼 가로 4% 여백)
    x0 = max(0, xs.min() - 43); x1 = min(W_, xs.max() + 43)
    info['x_off'] = int(x0 - pad_x)      # 받는 몸 앱 틀 기준으로 잘라 낸 왼쪽 끝(음수면 왼쪽으로 넓어짐)
    hmask = np.dstack([hair_o * 255, skin_o * 255, np.zeros_like(hair_o)]).clip(0, 255).astype(np.uint8)
    return comp[:, x0:x1], hmask[:, x0:x1], info


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    cmd = sys.argv[1]
    if cmd == 'head':
        save_head(*make_head(sys.argv[2]), sys.argv[3]); print('머리', sys.argv[3])
    elif cmd == 'place':
        head = load_head(sys.argv[2])
        body = np.asarray(Image.open(sys.argv[3]).convert('RGBA')); bm = np.asarray(Image.open(sys.argv[4]).convert('RGB'))
        comp, hmask, info = place(head, body, bm, sys.argv[5])
        Image.fromarray(comp, 'RGBA').save(sys.argv[6]); print(json.dumps(info, ensure_ascii=False))
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()

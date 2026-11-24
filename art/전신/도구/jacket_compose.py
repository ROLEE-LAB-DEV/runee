# -*- coding: utf-8 -*-
"""재킷 한 벌 합성 (2026-11-23): 머리 없는 재킷 판 + 각 인물의 기존 전신 그림에서 오린 머리·목. 머리를 새로 그리지 않는다.
python art/전신/도구/jacket_compose.py [id ...]     id = <인물>-<단계>-<자세> (없으면 32명 전부)
  → app/assets/character/whole/<id>-jacket.webp · -jacket-s.webp · -jacket-mask.webp · -jacket-cloth.webp · -jacket-zone.webp
  + art/전신/재킷/합성/<id>.json (맞춤 값·점검 수치)
방법: plate2_compose.py(시범 2차)와 같다. 차이: 합성을 판→인물 그림 쪽으로 한다(머리는 원본 그대로, 판을 확대·이동). 앱 틀(720×1080 맞춤)은 인물의 기존 그림과 똑같은 변환."""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from key import key, FH, BODY, RUN_K, FOOT
from recolor import masks
import cloth as CL

ROOT = 'art/전신/'
APP = 'app/assets/character/whole/'
PLATE_DIR = ROOT + '재킷/판원본/'
OUTD = ROOT + '재킷/합성/'
os.makedirs(OUTD, exist_ok=True)
MIRROR = {'m': 'round-short-up', 'w': 'f-slim-ponytail'}   # 시범 2명의 몸 모양
_PL = {}


def body_of(pid):
    if pid == 'm': return 'round'
    if pid == 'w': return 'f-slim'
    for b in ('f-round', 'f-slim', 'round', 'slim'):
        if pid.startswith(b + '-'): return b


def donor_path(pid, st, pose):
    if pid in ('m', 'w'): return f'{ROOT}시범-2026-11-22/원본-B/{pid}-{st}-{pose}.png'
    return f'{ROOT}원본-32/{pid}-{st}-{pose}.png'


def comps(m):
    n, lab, st, cen = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    return n, lab, st


def headless(path):
    """재킷 판에서 머리 지우기. 재킷색(남색)이 아닌 전경 덩어리 중 맨 위에 닿은 것 = 머리 → 알파 0"""
    im = key(Image.open(path)); a = np.asarray(im).astype(np.float32)
    al = a[..., 3] / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    jac = ((b > r + 12) & (b > g * 0.9) & (al > 0.5))
    orange = (r > 190) & (g > 80) & (g < 180) & (b < 90) & (al > 0.5)
    jac = cv2.morphologyEx(jac.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    non = (al > 0.5) & ~jac
    n, lab, st = comps(non & ~orange)      # 지퍼(주황)는 턱에 닿아 머리 덩어리와 이어지므로 덩어리를 찾을 때는 뺀다
    ys = np.nonzero(al > 0.5)[0]; top = ys.min()
    ids = [i for i in range(1, n) if st[i, cv2.CC_STAT_TOP] <= top + 3 and st[i, cv2.CC_STAT_AREA] > 500]
    head = np.isin(lab, ids)
    head = cv2.morphologyEx(head.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0
    yy, xx = np.nonzero(head)
    zip_ok = orange & (np.arange(al.shape[0])[:, None] > yy.max() - 12)
    non = non & ~zip_ok
    box = np.zeros_like(head); box[:yy.max() + 4, max(0, xx.min() - 20):xx.max() + 20] = True
    head = (cv2.dilate(head.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | (box & non)
    head &= ~(zip_ok | jac & cv2.erode(jac.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool))
    out = a.copy(); out[..., 3] = np.where(head, 0, a[..., 3])
    return out.clip(0, 255).astype(np.uint8), head


def face_geom(rgba):
    hm, sk, lab = masks(rgba)
    m = sk > 0.5
    n, lab_, st = comps(m)
    ys = np.nonzero(rgba[..., 3] > 128)[0]; top, bot = ys.min(), ys.max(); H = bot - top
    best, bi = 0, None
    for lim in (0.22, 0.35):      # 얼굴은 몸 맨 위 가까이에서 시작한다(팔·다리 덩어리가 더 커도 고르지 않는다)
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


def plate(body, st, pose):
    k = (body, st, pose)
    if k not in _PL:
        pa, head = headless(f'{PLATE_DIR}{body}-{st}-{pose}.png')
        orig = np.asarray(key(Image.open(f'{ROOT}원본-32/{body}-buzz-{st}-{pose}.png')))
        g0, *_ = face_geom(orig)
        cm = CL.cloth_masks(orig)        # 원래 판 인물의 티·반바지·신발 지도(재킷 상의·반바지를 가르는 씨앗)
        _PL[k] = (pa, g0, cm)
    return _PL[k]


def over(base, top):
    ta = top[..., 3:4] / 255; ba = base[..., 3:4] / 255
    oa = ta + ba * (1 - ta)
    oc = (top[..., :3] * ta + base[..., :3] * ba * (1 - ta)) / np.maximum(oa, 1e-6)
    return np.concatenate([oc, oa * 255], -1)


def compose(pid, st, pose):
    body = body_of(pid)
    pa, g0, cm0 = plate(body, st, pose)
    da = np.asarray(key(Image.open(donor_path(pid, st, pose)))).copy()
    H_, W_ = da.shape[:2]
    g1, hm, sk, face = face_geom(da)
    s_face = g1['w'] / g0['w']
    s = (g1['bot'] - g1['y']) / (g0['bot'] - g0['y'])      # 머리선~발바닥 거리로 맞춘다(기존 그림과 같은 키·같은 발 자리). 깃 너비는 얼굴 폭 비율(s_face)과 견줘 점검
    M = np.float32([[s, 0, g1['cx'] - s * g0['cx']], [0, s, g1['y'] - s * g0['y']]])
    # ① 뒤판 (머리·목, 깃 뒤에 들어감)  ③ 앞판 머리카락(재킷 위로 떨어진 머리)
    yc = int(g1['y'] + 0.19 * np.ptp((da[..., 3] > 128).nonzero()[0]))
    rows = np.arange(H_)[:, None] <= yc
    hreg = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    reg = ((cv2.dilate(face.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) | hreg) & rows
    reg = cv2.morphologyEx(reg.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    ff = reg.copy(); mk = np.zeros((reg.shape[0] + 2, reg.shape[1] + 2), np.uint8); cv2.floodFill(ff, mk, (0, 0), 2)
    keepb = (da[..., 3] > 20) & (((reg > 0) | (ff == 0)) | (hreg & ~rows))
    tee = (np.abs(da[..., 0].astype(int) - da[..., 1]) < 22) & (np.abs(da[..., 1].astype(int) - da[..., 2]) < 22) & (da[..., 0] > 85)
    nt, lt, stt, _ = cv2.connectedComponentsWithStats(tee.astype(np.uint8), 8)
    tee = np.isin(lt, [i for i in range(1, nt) if stt[i, cv2.CC_STAT_AREA] > 2500])
    keepb &= (rows | hreg) & ~((cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (hm < 0.5))
    h2 = cv2.morphologyEx((hm > 0.3).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) > 0
    gap = h2 & ~keepb & ~rows & ((cv2.dilate(face.astype(np.uint8), np.ones((15, 15), np.uint8)) == 0))
    fill = cv2.inpaint(np.ascontiguousarray(da[..., :3]), gap.astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA)
    da = da.copy(); da[gap, :3] = fill[gap]; da[gap, 3] = 255; keepb = keepb | gap
    back = da.copy(); back[..., 3] = (da[..., 3] * cv2.GaussianBlur(keepb.astype(np.float32), (3, 3), 0.8)).clip(0, 255).astype(np.uint8)
    hairf = da.copy(); hairf[..., 3] = (da[..., 3] * np.clip(np.maximum(hm * 1.4, hreg * (sk < 0.3)), 0, 1)).clip(0, 255).astype(np.uint8)
    hairf[..., 3] = np.where(cv2.dilate(tee.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0, 0, hairf[..., 3])
    # 판을 인물 그림 쪽으로 옮긴다 (판 알파는 경계를 부드럽게 두기 위해 premultiplied로 확대)
    pf = pa.astype(np.float32); pf[..., :3] *= pf[..., 3:4] / 255
    pw = cv2.warpAffine(pf, M, (W_, H_), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
    pw[..., :3] = pw[..., :3] / np.maximum(pw[..., 3:4] / 255, 1e-6)
    pw[..., 3] = pw[..., 3].clip(0, 255)
    bk, hf = back.astype(np.float32), hairf.astype(np.float32)
    comp = over(bk, pw)
    pm = cv2.dilate((pw[..., 3] > 76).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
    hf[..., 3] *= pm
    comp = over(comp, hf)
    comp = comp.clip(0, 255).astype(np.uint8)
    vis_back = back[..., 3].astype(np.float32) / 255 * (1 - pw[..., 3] / 255)
    front = hf[..., 3] / 255
    hair_d = (hm * np.maximum(vis_back, front)).astype(np.float32)      # 머리 칠할 자리는 오려 붙인 머리 그림의 것(재킷 남색을 머리로 잡지 않는다)
    info = dict(scale=round(float(s), 4), vs_face=round(float(s / s_face), 3), face_w=[round(g0['w'], 1), round(g1['w'], 1)], face_y=[round(g0['y'], 1), round(g1['y'], 1)])
    # 판 → 인물 그림 쪽 변환한 판 알파·씨앗 지도(옷 지도에 쓴다)
    tr = lambda x: cv2.warpAffine(x.astype(np.float32), M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
    seeds = dict(top=tr(cm0[0]) > 0.5, bot=tr(cm0[1]) > 0.5)
    return comp, pw, seeds, info, key(Image.open(donor_path(pid, st, pose))), hair_d


def to_app(comp, donor_keyed, pose, size):
    """인물의 기존 앱 그림과 똑같은 변환(key.fit): 기존 그림의 몸 상자(bbox)로 크기·자리를 정한다"""
    bb = donor_keyed.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    target = FH * BODY * (RUN_K if pose == 'run' else 1)
    k = target / h
    rw, rh = max(1, round(w * k)), round(h * k)
    kx, ky = rw / w, rh / h
    pad = round(FH * 0.04)
    ox = pad - bb[0] * kx; oy = (FH - round(FH * FOOT) - rh) - bb[1] * ky
    big = Image.fromarray(comp, 'RGBA').resize((round(comp.shape[1] * kx), round(comp.shape[0] * ky)), Image.LANCZOS)
    can = Image.new('RGBA', (rw + pad * 2, FH), (0, 0, 0, 0))
    # 위치가 음수일 수 있으므로 잘라 붙인다
    ix, iy = round(ox), round(oy)
    sx0, sy0 = max(0, -ix), max(0, -iy)
    can.alpha_composite(big.crop((sx0, sy0, big.width, big.height)), (max(0, ix), max(0, iy))) if (sx0 < big.width and sy0 < big.height) else None
    assert can.size == size, (can.size, size)
    return can, (kx, ky, ox, oy)


def transform_arr(arr, tf, size, interp=cv2.INTER_LINEAR):
    kx, ky, ox, oy = tf
    M = np.float32([[kx, 0, ox], [0, ky, oy]])
    return cv2.warpAffine(arr.astype(np.float32), M, size, flags=interp, borderValue=0)


def maps(app_rgba, pw_app, seeds_app, pose, hair_o):
    """앱 틀에서 옷 지도: R 상의(재킷), G 하의(반바지), B 신발 / zone R 상의 어깨·깃, G 반바지 밑단"""
    a = app_rgba[..., 3] / 255.0
    lab = CL.lab_of(app_rgba[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    yy = np.arange(a.shape[0])[:, None]
    _h, skin, _ = masks(app_rgba)
    hair = hair_o.astype(np.float32)
    skin = (skin * (1 - np.clip(hair * 1.5, 0, 1))).astype(np.float32)
    solid = a > 0.5
    plate_solid = pw_app[..., 3] > 127
    r_, g_, b_ = pw_app[..., 0], pw_app[..., 1], pw_app[..., 2]
    navy = plate_solid & (b_ > r_ + 10) & (b_ > g_ * 0.9) & (skin < 0.5)
    navy = cv2.morphologyEx(navy.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)) > 0
    # 씨앗: 원래 판 인물의 티(→재킷), 반바지(→반바지). 씨앗은 남색 안으로 좁혀 쓴다
    st_ = seeds_app['top'] & navy; sb_ = seeds_app['bot'] & navy
    st_ = cv2.erode(st_.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 if st_.sum() > 200 else st_
    sb_ = cv2.erode(sb_.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 if sb_.sum() > 200 else sb_
    # 위쪽: 상자 높이 윗부분은 확실히 재킷(씨앗이 비는 곳 대비)
    ys, xs = np.nonzero(solid); top, bot = ys.min(), ys.max(); H = bot - top
    A_, B_ = st_.copy(), sb_ & ~st_
    k = np.ones((3, 3), np.uint8)
    for _ in range(500):    # 남색 안에서 두 씨앗이 동시에 번지는 다중 출발 번짐: 먼저 닿은 쪽이 갖는다
        nA = (cv2.dilate(A_.astype(np.uint8), k) > 0) & navy & ~A_ & ~B_
        nB = (cv2.dilate(B_.astype(np.uint8), k) > 0) & navy & ~A_ & ~B_ & ~nA
        if not nA.any() and not nB.any(): break
        A_ |= nA; B_ |= nB
    rest = navy & ~A_ & ~B_     # 어느 씨앗과도 안 이어진 남색 조각: 높이로 가른다(허리 위=재킷)
    waist = int(top + H * 0.52)
    A_ |= rest & (yy < waist); B_ |= rest & (yy >= waist)
    # 신발: 원래 로직 그대로(합성 그림에서 신발은 변하지 않았다)
    band_s = yy > top + H * 0.74
    shoe = CL.keep_big(solid & (C < 14) & (L > 50) & band_s & (skin < 0.3) & ~B_, H, n=2, frac=0.0005)
    k3 = np.ones((3, 3), np.uint8)
    m = shoe.copy()
    loose = solid & band_s & (skin < 0.3) & (C < 16) & (L > 20)
    for _ in range(40):
        nm = (cv2.dilate(m.astype(np.uint8), k3) > 0) & loose
        if (nm == m).all(): break
        m = nm
    shoe = m
    hsoft = cv2.GaussianBlur(((hair > 0.6) & (L < 50)).astype(np.float32), (3, 3), 0.8)

    def soft(m, close=True):
        m8 = m.astype(np.uint8)
        if close: m8 = cv2.morphologyEx(m8, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        return cv2.GaussianBlur(m8.astype(np.float32), (3, 3), 0.8) * a
    top_m = soft(A_, close=False) * (1 - hsoft)       # 지퍼선(주황)을 메우지 않는다
    bot_m = soft(B_) * (1 - hsoft)
    shoe_m = soft(shoe)
    zt = np.zeros_like(top_m); zb = np.zeros_like(bot_m)
    ty = np.nonzero(A_.any(1))[0]
    if len(ty):
        cut = ty.min() + (ty.max() - ty.min()) * 0.38
        zt = np.clip((cut - yy) / 4 + 0.5, 0, 1) * top_m
    by = np.nonzero(B_.any(1))[0]
    if len(by):
        d = max(3, int((by.max() - by.min()) * 0.16))
        m8 = B_.astype(np.uint8)
        below = np.zeros_like(m8); below[:-d] = m8[d:]
        zbb = (m8 > 0) & (below == 0)
        zbb = cv2.morphologyEx(zbb.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        zbb = CL.keep_big(zbb > 0, H, n=4, frac=0.0004).astype(np.float32)
        zb = cv2.GaussianBlur(zbb, (5, 5), 1.2) * bot_m
    return top_m, bot_m, shoe_m, zt, zb, hair, skin, lab


def run_one(pid, st, pose, write=True):
    comp, pw, seeds, info, donor_keyed, hair_d = compose(pid, st, pose)
    app_old = Image.open(f'{APP}{pid}-{st}-{pose}.webp')
    can, tf = to_app(comp, donor_keyed, pose, app_old.size)
    size = can.size
    rgba = np.asarray(can)
    pw_app = transform_arr(pw, tf, size)
    seeds_app = {k: transform_arr(v.astype(np.float32), tf, size) > 0.5 for k, v in seeds.items()}
    hair_o = np.clip(transform_arr(hair_d, tf, size), 0, 1) * (rgba[..., 3] / 255.0)
    top_m, bot_m, shoe_m, zt, zb, hair, skin, lab = maps(rgba, pw_app, seeds_app, pose, hair_o)
    i = f'{pid}-{st}-{pose}'
    if write:
        can.save(f'{APP}{i}-jacket.webp', 'WEBP', quality=90, method=6)
        can.resize((can.width // 3, can.height // 3), Image.LANCZOS).save(f'{APP}{i}-jacket-s.webp', 'WEBP', quality=90, method=6)
        Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(f'{APP}{i}-jacket-mask.webp', 'WEBP', lossless=True, method=6)
        Image.fromarray((np.dstack([top_m, bot_m, shoe_m]) * 255).astype(np.uint8), 'RGB').save(f'{APP}{i}-jacket-cloth.webp', 'WEBP', lossless=True, method=6)
        Image.fromarray((np.dstack([zt, zb, np.zeros_like(zt)]) * 255).astype(np.uint8), 'RGB').save(f'{APP}{i}-jacket-zone.webp', 'WEBP', lossless=True, method=6)
    return info


def all_ids():
    ids = sorted({f[:-5] for f in os.listdir(APP) if f.endswith('.webp') and not f.endswith(('-s.webp', '-mask.webp', '-glasses.webp', '-cloth.webp', '-zone.webp', '-jacket.webp'))
                  and f[:-5].rsplit('-', 2)[-1] in ('stand', 'run') and not f.startswith('bib')})
    return ids


if __name__ == '__main__':
    ids = sys.argv[1:] or all_ids()
    res = {}
    for i in ids:
        pid, st, pose = i.rsplit('-', 2)
        res[i] = run_one(pid, st, pose)
        print('합성', i, res[i], flush=True)
    json.dump(res, open(OUTD + ('geom-%d.json' % len(ids)), 'w'), indent=0)

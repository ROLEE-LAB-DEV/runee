# -*- coding: utf-8 -*-
"""한 벌 합성 일괄 (2026-11-24): python art/전신/도구/kit_batch.py <race|halfzip> [id ...]   (id = <인물>-<단계>-<자세>, 없으면 32명 전부)
 결과: art/전신/<레이스|하프집>/앱용/<id>-<race|halfzip>(.webp | -s | -mask | -cloth | -zone).webp  + 합성/geom-*.json
 재킷과 같은 앱 틀·지도 약속(접미사만 다름). 맨목 합성은 kit_compose.py."""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import kit_compose as K
import jacket_compose as J
from recolor import masks
import cloth as CL
KIT = sys.argv[1]
import kits
CFG = kits.cfg(KIT)
OUT = CFG['dir'] + '앱용/'; os.makedirs(OUT, exist_ok=True); os.makedirs(CFG['dir'] + '합성', exist_ok=True)
APP = 'app/assets/character/whole/'


def maps(app_rgba, pw_app, seeds_app, hair_o, base_app=None):
    """옷 지도: R 상의, G 하의(반바지·타이츠), B 신발 / zone R 상의 위쪽 38%, G 하의 밑단. 옷 = 판의 비(非)피부·비(非)신발색"""
    a = app_rgba[..., 3] / 255.0
    lab = CL.lab_of(app_rgba[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    yy = np.arange(a.shape[0])[:, None]
    _h, skin, _ = masks(app_rgba)
    hair = hair_o.astype(np.float32)
    skin = (skin * (1 - np.clip(hair * 1.5, 0, 1))).astype(np.float32)
    solid = a > 0.5
    plate_solid = pw_app[..., 3] > 127
    pl = cv2.cvtColor(np.clip(pw_app[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
    pL, pA, pB = pl[..., 0] * 100 / 255, pl[..., 1] - 128, pl[..., 2] - 128
    pC = np.hypot(pA, pB)
    rgb = pw_app[..., :3]
    skin_like = (rgb[..., 0] > rgb[..., 2] + 25) & (rgb[..., 0] > 150) & (pL > 55)       # 판의 맨살(밝은 살구색)
    ys0 = np.nonzero(solid)[0]; top0, H0 = ys0.min(), ys0.max() - ys0.min()
    watch = (pL < 20) & (pC < 8) & (yy < top0 + 0.62 * H0)          # 시계(위쪽 몸통 높이)만 뺀다. 타이츠의 깊은 그늘은 옷
    nw_, lw_, sw_, _ = cv2.connectedComponentsWithStats(watch.astype(np.uint8), 8)       # 검은 반바지·타이츠(큰 덩어리)는 시계가 아니다(2026-11-24)
    watch = np.isin(lw_, [k for k in range(1, nw_) if sw_[k, cv2.CC_STAT_AREA] < H0 * H0 * 0.004])
    garment = plate_solid & ~skin_like & ~((pC < 14) & (pL > 50)) & ~watch   # 흰 선·신발·양말·시계 제외
    if CFG['light_top']:      # 연하늘 후디: 밝은 주름(채도 낮음)도 옷. 신발 높이(몸 아래 25%)는 빼고 윗몸에서만 넓힌다(2026-11-24)
        light_top = plate_solid & ~skin_like & (pL > 45) & (pB < -3) & (yy < top0 + 0.75 * H0)
        garment = (garment | light_top) & ~watch
    if CFG['colors_top']:  # 밝은 상의(아이보리·크림 등)는 피부 판정에 걸린다 → 기준 상의색에 가까운 큰 덩어리는 옷, 피부에서 뺀다(손 하이라이트 같은 작은 점은 그대로 피부, 2026-11-25)
        big = np.zeros_like(plate_solid)
        for (cl, ca, cb) in CFG['colors_top']:
            big |= plate_solid & (np.hypot(pA - ca, pB - cb) < 10) & (np.abs(pL - cl) < 18) & (yy < top0 + 0.78 * H0) & ~((pA > 5) & (pB > 9) & (pC > 10))      # 피부색조는 크기와 상관없이 옷이 아니다(2026-11-25)
        big = cv2.morphologyEx(big.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
        nb, lb_, sb, _ = cv2.connectedComponentsWithStats(big.astype(np.uint8), 8)
        big = np.isin(lb_, [k for k in range(1, nb) if sb[k, cv2.CC_STAT_AREA] > H0 * H0 * 0.004])
        skin_like &= ~big; skin = (skin * (1 - big)).astype(np.float32)
        garment |= big & ~watch
    if CFG['colors']:      # 명세의 기준색(아이보리처럼 밝고 채도 낮은 옷도 옷으로). 신발 높이(아래 22%)는 빼고(2026-11-25 공장)
        near = np.zeros_like(garment)
        for (cl, ca, cb) in CFG['colors']:
            near |= (np.hypot(pA - ca, pB - cb) < 14) & (np.abs(pL - cl) < 30)
        garment = (garment | (near & plate_solid & ~skin_like & (skin < 0.3) & ~((pA > 5) & (pB > 9) & (pC > 10)) & (yy < top0 + 0.78 * H0))) & ~watch      # 피부색조 제외(연한 크림 옷색이 옅은 피부와 가까움, 2026-11-25 링거)
    if base_app is not None:      # 옷 칠하기 지도는 판이 기본 몸(맨살·옛 티)과 달라진 곳 안에서만(피부에 가까운 옷색에서 그늘진 허벅지·팔이 옷으로 잡히던 것, 2026-11-25)
        lp = cv2.cvtColor(np.clip(pw_app[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
        lb = cv2.cvtColor(np.clip(base_app[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2Lab).astype(np.float32)
        dE = np.linalg.norm(lp - lb, axis=-1)
        changed = (dE > 14) | (base_app[..., 3] < 60)
        changed = cv2.morphologyEx(changed.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        changed = cv2.dilate(changed, np.ones((3, 3), np.uint8)) > 0
        skin_edge = (pA > 5) & (pB > 9) & (pC > 10)       # 피부색조 픽셀은 경계에서 3px 깎는다
        near_edge = cv2.dilate((~changed).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        garment &= changed & ~(skin_edge & near_edge)
    garment &= ~(skin > 0.5)       # 합성 그림에서 피부(목·손)로 보이는 곳은 옷이 아니다(2026-11-24)
    garment = cv2.morphologyEx(garment.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    st_ = seeds_app['top'] & garment; sb_ = seeds_app['bot'] & garment
    st_ = cv2.erode(st_.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 if st_.sum() > 200 else st_
    sb_ = cv2.erode(sb_.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 if sb_.sum() > 200 else sb_
    ys, xs = np.nonzero(solid); top, bot = ys.min(), ys.max(); H = bot - top
    A_, B_ = st_.copy(), sb_ & ~st_
    if CFG['split'] == 'color':      # 후디는 엉덩이를 덮어 원래 반바지 자리에 걸친다 → 위아래를 색으로 가른다(밝은 하늘색 = 상의, 어두운 타이츠 = 하의)
        A_ = garment & (pL > 42); B_ = garment & (pL <= 42) & (yy > top0 + 0.5 * H0)
    k = np.ones((3, 3), np.uint8)
    for _ in range(600):
        nA = (cv2.dilate(A_.astype(np.uint8), k) > 0) & garment & ~A_ & ~B_
        nB = (cv2.dilate(B_.astype(np.uint8), k) > 0) & garment & ~A_ & ~B_ & ~nA
        if not nA.any() and not nB.any(): break
        A_ |= nA; B_ |= nB
    rest = garment & ~A_ & ~B_
    waist = int(top + H * 0.52)
    A_ |= rest & (yy < waist); B_ |= rest & (yy >= waist)
    band_s = yy > top + H * 0.74
    shoe = CL.keep_big(solid & (C < 14) & (L > 50) & band_s & (skin < 0.3) & ~B_ & ~garment, H, n=2, frac=0.0005)
    m = shoe.copy(); loose = solid & band_s & (skin < 0.3) & (C < 16) & (L > 20) & ~garment
    for _ in range(40):
        nm = (cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & loose
        if (nm == m).all(): break
        m = nm
    shoe = m
    hsoft = cv2.GaussianBlur(((hair > 0.6) & (L < 50)).astype(np.float32), (3, 3), 0.8)

    def soft(m, close=True):
        m8 = m.astype(np.uint8)
        if close: m8 = cv2.morphologyEx(m8, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        return cv2.GaussianBlur(m8.astype(np.float32), (3, 3), 0.8) * a
    top_m = soft(A_, close=False) * (1 - hsoft); bot_m = soft(B_) * (1 - hsoft); shoe_m = soft(shoe)
    import kit_shoes; shoe_m = kit_shoes.clean_shoe(app_rgba, shoe_m)      # 신발 지도 정리(옅은 정강이로 번지던 것 막음, 2026-11-25)
    zt = np.zeros_like(top_m); zb = np.zeros_like(bot_m)
    ty = np.nonzero(A_.any(1))[0]
    if len(ty):
        cut = ty.min() + (ty.max() - ty.min()) * 0.38
        zt = np.clip((cut - yy) / 4 + 0.5, 0, 1) * top_m
    by = np.nonzero(B_.any(1))[0]
    if len(by):
        d = max(3, int((by.max() - by.min()) * 0.16))
        m8 = B_.astype(np.uint8); below = np.zeros_like(m8); below[:-d] = m8[d:]
        zbb = (m8 > 0) & (below == 0)
        zbb = cv2.morphologyEx(zbb.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        zbb = CL.keep_big(zbb > 0, H, n=4, frac=0.0004).astype(np.float32)
        zb = cv2.GaussianBlur(zbb, (5, 5), 1.2) * bot_m
    return top_m, bot_m, shoe_m, zt, zb, hair, skin


def run_one(pid, st, pose):
    body = K.body_of(pid)
    pln = f'{CFG["dir"]}판원본/{body}-{st}-{pose}.png'
    comp, pw, inf, dk, hair_d, (M, s) = K.compose(pid, st, pose, pln, f'art/전신/원본-32/{body}-buzz-{st}-{pose}.png', CFG['delta'], mode=CFG['mode'], colors=CFG['colors'])
    # 옷 씨앗: 원래 판 인물의 티(상의)·반바지(하의) 자리를 같은 변환으로
    orig = np.asarray(K.key(K.open_src(f'art/전신/원본-32/{body}-buzz-{st}-{pose}.png')))
    cm0 = CL.cloth_masks(orig)
    H_, W_ = comp.shape[:2]
    tr = lambda x: cv2.warpAffine(x.astype(np.float32), M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
    seeds = dict(top=tr(cm0[0]) > 0.5, bot=tr(cm0[1]) > 0.5)
    old = Image.open(f'{APP}{pid}-{st}-{pose}.webp')
    can, tf = J.to_app(comp, dk, pose, old.size)
    size = can.size; rgba = np.asarray(can)
    pw_app = J.transform_arr(pw, tf, size)
    seeds_app = {k: J.transform_arr(v.astype(np.float32), tf, size) > 0.5 for k, v in seeds.items()}
    hair_o = np.clip(J.transform_arr(hair_d, tf, size), 0, 1) * (rgba[..., 3] / 255.0)
    base_app = None
    if os.environ.get('KIT_CHANGED_ONLY') and any(c[0] > 55 and c[2] > 8 and c[1] > 2 for c in CFG['colors']):      # 시험적(2026-11-25): 켜면 티 지도에 구멍이 생겨 기본 꺼짐      # 옷 기준색이 피부에 가까운 옷(크림·오트·베이지·아이보리·살구)
        ow = cv2.warpAffine(orig.astype(np.float32), M, (W_, H_), flags=cv2.INTER_LINEAR, borderValue=0)
        base_app = J.transform_arr(ow, tf, size)
    top_m, bot_m, shoe_m, zt, zb, hair, skin = maps(rgba, pw_app, seeds_app, hair_o, base_app)
    i = f'{pid}-{st}-{pose}'; sf = CFG['suf']
    can.save(f'{OUT}{i}-{sf}.webp', 'WEBP', quality=90, method=6)
    can.resize((can.width // 3, can.height // 3), Image.LANCZOS).save(f'{OUT}{i}-{sf}-s.webp', 'WEBP', quality=90, method=6)
    Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(f'{OUT}{i}-{sf}-mask.webp', 'WEBP', lossless=True, method=6)
    Image.fromarray((np.dstack([top_m, bot_m, shoe_m]) * 255).astype(np.uint8), 'RGB').save(f'{OUT}{i}-{sf}-cloth.webp', 'WEBP', lossless=True, method=6)
    Image.fromarray((np.dstack([zt, zb, np.zeros_like(zt)]) * 255).astype(np.uint8), 'RGB').save(f'{OUT}{i}-{sf}-zone.webp', 'WEBP', lossless=True, method=6)
    return inf


if __name__ == '__main__':
    ids = sys.argv[2:] or J.all_ids()
    res = {}
    for i in ids:
        pid, st, pose = i.rsplit('-', 2)
        res[i] = run_one(pid, st, pose); print('합성', i, res[i], flush=True)
    json.dump(res, open(CFG['dir'] + f'합성/geom-{len(ids)}-{os.getpid()}.json', 'w'), indent=0)

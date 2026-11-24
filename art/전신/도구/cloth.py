# -*- coding: utf-8 -*-
"""옷·신발 칠할 자리 지도 + 2구역 배색 (아트 디렉터 방, 2026-11-23 시범 1, research/50 4장)
python art/전신/도구/cloth.py masks <앱 그림 폴더> <출력 폴더> id...   → <id>-cloth.webp (R 상의, G 하의, B 신발), <id>-zone.webp (R 상의 어깨·소매 구역, G 하의 밑단 구역)
python art/전신/도구/cloth.py paint <앱 그림 폴더> <지도 폴더> <출력 폴더> <배색 이름> id...
- 상의: 밝은 회색(채도 낮음), 몸통 높이 안. 하의: 남색(파란 색상각). 신발: 아래 14% 안의 밝은 회색.
- 2구역: 상의는 겨드랑이선 위(어깨·소매, 래글런 솔기 자리), 하의는 밑단 띠. 지도 안에서만 나누므로 팔·다리로 새지 않는다.
- 칠하기(Lab): 명암 높낮이는 그대로 두고 평균 밝기·색만 옮긴다. 어두운 남색을 밝게 칠할 때는 명암 폭을 늘려 주름을 살린다.
"""
import sys, os, json
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from recolor import masks as hs_masks


def lab_of(rgb):
    return cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def cloth_masks(rgba):
    a = rgba[..., 3] / 255.0
    lab = lab_of(rgba[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B); hue = np.degrees(np.arctan2(B, A))
    ys, xs = np.nonzero(a > 0.5); top, bot = ys.min(), ys.max(); H = bot - top
    yy = np.arange(a.shape[0])[:, None]
    hair, skin, _ = hs_masks(rgba)
    solid = a > 0.5
    # 확실한 씨앗을 잡고, 느슨한 조건 안에서만 넓힌다(그늘진 옷·뒷다리 반바지·그늘 신발까지)
    def grow(seed, loose, it=40):
        m = seed.copy()
        k = np.ones((3, 3), np.uint8)
        for _ in range(it):
            nm = (cv2.dilate(m.astype(np.uint8), k) > 0) & loose
            if (nm == m).all(): break
            m = nm
        return m
    notface = (hair < 0.3) & (skin < 0.3)
    # 하의: 남색(색상각 -150~-60, 채도 8 넘음, 어두움), 몸 높이 40~85%
    band_b = (yy > top + H * 0.40) & (yy < top + H * 0.86)
    navy = keep_big(solid & (hue < -60) & (hue > -160) & (C > 8) & (L < 50) & band_b, H)
    navy = grow(navy, solid & band_b & notface & (L < 45) & ((hue < -40) & (hue > -170) | (C < 9) | (L < 22)))
    navy = cv2.morphologyEx(navy.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)).astype(bool) & solid & (skin < 0.5)
    navy = fill_holes(navy) & solid & (skin < 0.5)
    # 상의: 채도 낮은 밝은 회색, 몸 높이 18~68%, 머리·피부 아님. 그늘(L 28~45)은 씨앗에 붙은 것만
    band_t = (yy > top + H * 0.16) & (yy < top + H * 0.70)
    gray = keep_big(solid & (C < 12) & (L > 45) & (L < 92) & band_t & (skin < 0.3), H)
    gray = grow(gray, solid & band_t & (skin < 0.3) & ~((hair > 0.6) & (L < 50)) & (C < 14) & (L > 36) & ~navy)
    gray = fill_holes(gray) & solid & (skin < 0.3) & ~navy & (L > 30)
    # 신발: 아래 16%, 채도 낮은 것(그늘진 뒷발 포함), 피부·하의 아님
    band_s = yy > top + H * 0.74
    shoe = keep_big(solid & (C < 14) & (L > 50) & band_s & (skin < 0.3) & ~navy, H, n=2, frac=0.0005)
    shoe = grow(shoe, solid & band_s & (skin < 0.3) & (C < 16) & (L > 20))
    hsoft = cv2.GaussianBlur(((hair > 0.6) & (L < 50)).astype(np.float32), (3, 3), 0.8)   # 머리 지도는 머리 둘레의 밝은 옷까지 머리로 잡을 수 있어 어두운 것만 머리로 본다   # 머리카락 끝(반투명)은 옷 칠을 그만큼 덜 받는다
    def soft(m):
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        return cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0.8) * a
    top_m, bot_m, shoe_m = soft(gray) * (1 - hsoft), soft(navy) * (1 - hsoft), soft(shoe)
    # 2구역: 상의 겨드랑이선(상의 위에서 38%) 위, 하의 밑단(하의 아래 22%)
    zt = np.zeros_like(top_m); zb = np.zeros_like(bot_m)
    ty = np.nonzero(gray.any(1))[0]
    if len(ty):
        cut = ty.min() + (ty.max() - ty.min()) * 0.38
        zt = np.clip((cut - yy) / 4 + 0.5, 0, 1) * top_m
    by = np.nonzero(navy.any(1))[0]
    if len(by):
        # 밑단: 하의 아래 가장자리에서 위로 d 픽셀 안(아래쪽 d 픽셀 안에 하의가 끝나는 곳) → 밑단 곡선을 따라간다
        d = max(3, int((by.max() - by.min()) * 0.16))
        m8 = navy.astype(np.uint8)
        below = np.zeros_like(m8); below[:-d] = m8[d:]
        zb = (m8 > 0) & (below == 0)
        zb = cv2.morphologyEx(zb.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        zb = keep_big(zb > 0, H, n=4, frac=0.0004).astype(np.float32)
        zb = cv2.GaussianBlur(zb, (5, 5), 1.2) * bot_m
    return top_m, bot_m, shoe_m, zt, zb


def fill_holes(m):
    m8 = m.astype(np.uint8)
    h, w = m8.shape
    ff = m8.copy(); mask = np.zeros((h + 2, w + 2), np.uint8)
    cv2.floodFill(ff, mask, (0, 0), 1)
    return (m8 > 0) | (ff == 0)


def keep_big(m, H, n=3, frac=0.002):
    n_, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    out = np.zeros(m.shape, bool)
    order = sorted(range(1, n_), key=lambda i: -st[i, cv2.CC_STAT_AREA])[:n]
    for i in order:
        if st[i, cv2.CC_STAT_AREA] > H * H * frac: out |= lab == i
    return out


# 배색: [상의 주색, 상의 어깨·소매, 하의 주색, 하의 밑단, 신발] (Lab 목표: L, a, b)
PALETTES = {
    '기본':   None,
    '새벽':   [(70, 2, -22), (88, 0, -6), (30, 4, -26), (85, 0, -4), (88, 0, -4)],
    '노을':   [(66, 38, 36), (86, 6, 18), (28, 6, -24), (68, 36, 34), (86, 4, 10)],
    '숲길':   [(52, -26, 16), (84, 0, 6), (24, 0, -6), (52, -24, 16), (80, 0, 4)],
    '밝은하의': [(86, 0, -2), (60, 34, 30), (78, 0, 4), (60, 34, 30), (60, 34, 30)],
}


def paint_lab(lab, m, target, g=1.0):
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    sel = m > 0.5
    if not sel.any(): return
    Lm, Am, Bm = np.median(L[sel]), np.median(A[sel]), np.median(B[sel])
    tL, ta, tb = target
    # 명암 높낮이: 너무 깊은 그늘(옆판·뒷다리)은 눌러서(부드럽게 상한) 밝은 색에서 검은 얼룩이 되지 않게 한다
    k = 14.0 if tL - Lm > 35 else 30.0
    dL = k * np.tanh((L - Lm) / k)
    gain = g * (1.5 if tL - Lm > 35 else 1.0)   # 어두운 바탕을 밝게: 주름 명암은 늘린다
    nL = np.clip(tL + dL * gain, 0, 100); nA = ta + (A - Am) * 0.3; nB = tb + (B - Bm) * 0.3
    lab[..., 0] = L * (1 - m) + nL * m; lab[..., 1] = A * (1 - m) + nA * m; lab[..., 2] = B * (1 - m) + nB * m


def paint(rgba, cl, zn, pal):
    lab = lab_of(rgba[..., :3]).copy()
    top, bot, shoe = cl[..., 0] / 255, cl[..., 1] / 255, cl[..., 2] / 255
    zt, zb = zn[..., 0] / 255, zn[..., 1] / 255
    p = PALETTES[pal]
    if p:
        paint_lab(lab, top * (1 - zt), p[0]); paint_lab(lab, top * zt, p[1])
        paint_lab(lab, bot * (1 - zb), p[2]); paint_lab(lab, bot * zb, p[3])
        paint_lab(lab, shoe, p[4])
    rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
    out = rgba.copy(); out[..., :3] = np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8)
    return out


def main():
    cmd = sys.argv[1]
    if cmd == 'masks':
        src, dst = sys.argv[2], sys.argv[3]; os.makedirs(dst, exist_ok=True)
        for i in sys.argv[4:]:
            rgba = np.asarray(Image.open(f'{src}/{i}.webp').convert('RGBA'))
            t, b, s, zt, zb = cloth_masks(rgba)
            Image.fromarray(np.dstack([t, b, s]).__mul__(255).astype(np.uint8), 'RGB').save(f'{dst}/{i}-cloth.webp', 'WEBP', lossless=True)
            Image.fromarray(np.dstack([zt, zb, np.zeros_like(zt)]).__mul__(255).astype(np.uint8), 'RGB').save(f'{dst}/{i}-zone.webp', 'WEBP', lossless=True)
            print('지도', i)
    else:
        src, mdir, dst, pal = sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]; os.makedirs(dst, exist_ok=True)
        for i in sys.argv[6:]:
            rgba = np.asarray(Image.open(f'{src}/{i}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{mdir}/{i}-cloth.webp').convert('RGB')).astype(np.float32)
            zn = np.asarray(Image.open(f'{mdir}/{i}-zone.webp').convert('RGB')).astype(np.float32)
            Image.fromarray(paint(rgba, cl, zn, pal), 'RGBA').save(f'{dst}/{i}--{pal}.webp', 'WEBP', quality=90)





# ── 가슴 번호표 (시범 1) ──
def bib_box(cl, zn, pose):
    """번호표 자리: 상의 주 구역(어깨 구역 아래) 윗부분, 몸 앞쪽(오른쪽)으로 조금. 반환 (x, y, w) 큰 그림 좌표"""
    top = cl[..., 0] / 255 > 0.5
    main = top & (zn[..., 0] / 255 < 0.5)
    ys = np.nonzero(main.any(1))[0]
    if len(ys) < 10: return None
    y0, y1 = ys.min(), ys.max(); h = y1 - y0
    band = main[y0: y0 + int(h * 0.45)]
    xs = np.nonzero(band.any(0))[0]
    tw = xs.max() - xs.min()
    figH = cl.shape[0] * 0.85                          # 몸 높이(틀의 85%) 기준으로 크기를 맞춰 체형마다 들쭉날쭉하지 않게
    w = min(figH * (0.15 if pose == 'stand' else 0.14), tw * 0.78)
    yb = int(y0 + h * 0.06)
    # 번호표가 걸칠 줄들에서 상의가 이어진 가장 넓은 구간 안에 들어가게(가장자리에서 잘리지 않게)
    rows = main[yb: yb + int(w * 0.8)]
    col = rows.mean(0) > 0.85
    runs, start = [], None
    for xx, v in enumerate(list(col) + [False]):
        if v and start is None: start = xx
        if not v and start is not None: runs.append((start, xx)); start = None
    a_, b_ = max(runs, key=lambda r: r[1] - r[0]) if runs else (xs.min(), xs.max())
    w = min(w, (b_ - a_) * 0.86)
    cx = a_ + (b_ - a_) * (0.55 if pose == 'stand' else 0.56)
    cx = min(max(cx, a_ + w / 2 + 2), b_ - w / 2 - 2)
    return cx - w / 2, yb, w


def put_bib(rgba, cl, zn, pose, num='1023'):
    from PIL import ImageDraw, ImageFont
    box = bib_box(cl, zn, pose)
    if not box: return rgba
    x, y, w = box
    bib = Image.open(f'art/전신/배색시범/번호표/{pose}.webp').convert('RGBA')
    h = w * bib.height / bib.width
    bib = bib.resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS)
    d = ImageDraw.Draw(bib)
    try: f = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', int(bib.height * 0.42))
    except Exception: f = ImageFont.load_default()
    tb = d.textbbox((0, 0), num, font=f)
    d.text(((bib.width - (tb[2] - tb[0])) / 2 - tb[0], bib.height * 0.58 - (tb[3] - tb[1]) / 2 - tb[1]), num, font=f, fill=(40, 44, 60, 235))
    layer = Image.new('RGBA', (rgba.shape[1], rgba.shape[0]), (0, 0, 0, 0))
    layer.alpha_composite(bib, (round(x), round(y)))
    la = np.asarray(layer).astype(np.float32)
    top = cv2.dilate((cl[..., 0] > 100).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
    la[..., 3] *= top                                  # 상의 밖(앞으로 나온 팔 위)은 그리지 않는다
    base = Image.fromarray(rgba, 'RGBA'); base.alpha_composite(Image.fromarray(la.astype(np.uint8), 'RGBA'))
    return np.asarray(base)


def build_app(app_dir='app/assets/character/whole', js='app/character/whole-cloth.js'):
    """앱용 자료: 그림마다 옷 구역 5곳의 Lab 가운데 값과 번호표 자리 → whole-cloth.js
    python art/전신/도구/cloth.py app"""
    stats, bibs = {}, {}
    ids = sorted(f[:-11] for f in os.listdir(app_dir) if f.endswith('-cloth.webp'))
    for i in ids:
        rgba = np.asarray(Image.open(f'{app_dir}/{i}.webp').convert('RGBA'))
        cl = np.asarray(Image.open(f'{app_dir}/{i}-cloth.webp').convert('RGB')).astype(np.float32) / 255
        zn = np.asarray(Image.open(f'{app_dir}/{i}-zone.webp').convert('RGB')).astype(np.float32) / 255
        lab = lab_of(rgba[..., :3])
        regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
        row = []
        for m in regs:
            sel = m > 0.5
            row.append([round(float(np.median(lab[..., c][sel])), 1) for c in range(3)] if sel.any() else None)
        stats[i] = row
        b = bib_box((cl * 255).astype(np.uint8), (zn * 255).astype(np.uint8), 'run' if i.endswith('-run') else 'stand')
        if b: bibs[i] = [round(float(v), 1) for v in b]
    with open(js, 'w', encoding='utf-8') as f:
        f.write('// 전신 그림 옷·신발 칠하기 자료 (art/전신/도구/cloth.py app 이 만든다. 손으로 고치지 않는다)\n')
        f.write('// CLOTH_STATS: 그림마다 [상의 주색, 상의 어깨·소매, 하의 주색, 하의 밑단, 신발]의 Lab 가운데 값\n')
        f.write('export const CLOTH_STATS = ' + json.dumps(stats, separators=(',', ':')) + ';\n')
        f.write('// BIB: 가슴 번호표 자리 [x, y, w] (큰 그림 1080 좌표). 번호표 그림 whole/bib-stand.webp · bib-run.webp\n')
        f.write('export const BIB = ' + json.dumps(bibs, separators=(',', ':')) + ';\n')
    print('옷 자료', len(stats), '번호표', len(bibs))


if __name__ == '__main__':
    if sys.argv[1] == 'app': build_app()
    else: main()

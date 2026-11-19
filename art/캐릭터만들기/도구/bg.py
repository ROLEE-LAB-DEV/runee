# -*- coding: utf-8 -*-
"""배경 지우기 (tools/card/make_card.py의 remove_bg를 캐시 없이 옮겨 온 것)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

# ---------- 캐릭터 배경 지우기 ----------
def bg_estimate(im_arr):
    h, w, _ = im_arr.shape
    k = 6
    c = [im_arr[:k, :k].mean((0, 1)), im_arr[:k, -k:].mean((0, 1)), im_arr[-k:, :k].mean((0, 1)), im_arr[-k:, -k:].mean((0, 1))]
    ys = np.linspace(0, 1, h)[:, None, None]
    xs = np.linspace(0, 1, w)[None, :, None]
    top = c[0] * (1 - xs) + c[1] * xs
    bot = c[2] * (1 - xs) + c[3] * xs
    return top * (1 - ys) + bot * ys


def remove_bg(path, tol=20):
    path = Path(path)
    im = Image.open(path).convert("RGB")
    w, h = im.size
    a = np.asarray(im, dtype=np.float32)
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    candA = diff <= tol
    # 바닥 그림자: 배경과 같은 색조에서 밝기만 낮아진 픽셀 (흰 신발·양말은 색조가 달라 제외)
    k = (a * bg).sum(2) / (bg * bg).sum(2)
    resid = np.abs(a - k[..., None] * bg).max(2)
    candB = (k >= 0.6) & (k <= 1.04) & (resid <= 8)
    cand = (candA | candB)
    cand_img = Image.fromarray((cand * 255).astype(np.uint8))
    # 절반 크기에서: 깎은 뒤 가장자리에서 이어진 것만 채움 -> 좁은 틈으로 안쪽에 번지지 않음
    hw, hh = w // 2, h // 2
    half = cand_img.resize((hw, hh), Image.NEAREST).filter(ImageFilter.MinFilter(5))
    seeds = [(x, 0) for x in range(0, hw, 6)] + [(x, hh - 1) for x in range(0, hw, 6)] + \
            [(0, y) for y in range(0, hh, 6)] + [(hw - 1, y) for y in range(0, hh, 6)]
    for s in seeds:
        if half.getpixel(s) == 255:
            ImageDraw.floodfill(half, s, 128)
    filled = half.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(7))
    bgm = np.asarray(filled.resize((w, h), Image.BILINEAR)) > 127
    bgm &= cand
    # 바닥 그림자·가는 틈: 이미 지워진 배경에서 이어지는 '배경 색조' 픽셀만 12칸(절반 해상도)까지 번지며 지움
    shadow = (k >= 0.6) & (k <= 1.04) & (resid <= 5 + 22 * np.clip(1 - k, 0, 1))  # 어두울수록 색조 오차를 더 허용
    cB = Image.fromarray(shadow.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    grow = Image.fromarray(bgm.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    for _ in range(12):
        grow = ImageChops.multiply(grow.filter(ImageFilter.MaxFilter(3)), ImageChops.lighter(cB, grow))
    bgm |= (np.asarray(grow.resize((w, h), Image.NEAREST)) > 127) & shadow
    # 발 밑 바닥 띠: 따뜻한 베이지 그림자(흰 중창은 색이 거의 없어 제외)를 이어짐과 상관없이 지움
    rows = np.arange(h)[:, None] > h * 0.88
    warm = ((a[..., 0] - a[..., 2]) >= 0.14 * a[..., 0]) & (resid <= 16) & (k >= 0.55) & (k <= 1.04) & ((a.max(2) - a.min(2)) < 80)
    wc = Image.fromarray((rows & warm).astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    wg = Image.fromarray(bgm.astype(np.uint8) * 255).resize((hw, hh), Image.NEAREST)
    for _ in range(10):  # 이미 지운 배경에서 이어지는 것만(흰 신발 안쪽 분홍 흰색은 안 지움)
        wg = ImageChops.multiply(wg.filter(ImageFilter.MaxFilter(3)), ImageChops.lighter(wc, wg))
    bgm |= (np.asarray(wg.resize((w, h), Image.NEAREST)) > 127) & rows & warm
    # 팔·다리·머리카락 사이에 갇힌 큰 배경 덩어리(엄격한 색 기준)도 지움
    tight = Image.fromarray((((diff <= 14) | candB) * 255).astype(np.uint8))
    t4 = tight.resize((w // 4, h // 4), Image.NEAREST)
    blobs = t4.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(9))
    blobs = ImageChops.multiply(blobs, t4)
    bgm |= (np.asarray(blobs.resize((w, h), Image.NEAREST)) > 127) & (np.asarray(tight) > 127)
    alpha = Image.fromarray(((~bgm) * 255).astype(np.uint8))
    # 가장자리 2픽셀 안쪽으로 깎아 배경색 테두리 제거 후 부드럽게
    alpha = alpha.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.1))
    alpha = alpha.point(lambda v: 0 if v < 60 else (255 if v > 200 else int((v - 60) * 255 / 140)))
    # 떨어져 떠 있는 조각(바닥 그림자 띠, 점)은 지움: 가장 큰 덩어리(와 그 10% 이상 덩어리)만 남김
    sm = alpha.resize((w // 2, h // 2), Image.NEAREST).point(lambda v: 255 if v > 40 else 0)
    lab = sm.copy()
    areas = {}
    for lbl in range(1, 40):
        arr = np.asarray(lab)
        pts = np.argwhere(arr == 255)
        if len(pts) == 0:
            break
        y0, x0 = pts[0]
        ImageDraw.floodfill(lab, (int(x0), int(y0)), lbl)
        areas[lbl] = int((np.asarray(lab) == lbl).sum())
    rest = int((np.asarray(lab) == 255).sum())
    if areas:
        big = max(areas.values())
        keep = [l for l, a_ in areas.items() if a_ >= big * 0.10]
        la = np.asarray(lab)
        km = np.isin(la, keep)
        km_img = Image.fromarray((km * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).resize((w, h), Image.NEAREST)
        alpha = ImageChops.multiply(alpha, km_img)
    out = im.convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    if bbox:
        out = out.crop(bbox)
    return out


def remove_bg_edge(path, tol=16, crop=True, fill=0):
    """가장자리에서 이어진 배경(과 같은 색조의 바닥 그림자)만 지운다. 안쪽의 흰 부분은 남긴다(아이템용).
    fill>0: 물건 모양을 fill 픽셀로 닫고 안쪽 구멍을 메운다(흰·크림색 물건이 배경으로 지워지는 것 막기, T5 아이템)."""
    import cv2
    im = Image.open(path).convert("RGB")
    a = np.asarray(im, dtype=np.float32)
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    k = (a * bg).sum(2) / (bg * bg).sum(2)
    resid = np.abs(a - k[..., None] * bg).max(2)
    warm = (a[..., 0] - a[..., 2]) >= 0.07 * a[..., 0]  # 바닥 그림자는 따뜻한 베이지(회색·흰 물건은 제외)
    cand = ((diff <= tol) | (warm & (k >= 0.55) & (k <= 1.04) & (resid <= 6 + 20 * np.clip(1 - k, 0, 1)))).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgm = np.isin(lab, list(border)) & (cand > 0)
    if fill:
        obj = (~bgm).astype(np.uint8)
        cl = cv2.morphologyEx(obj, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (fill, fill)))
        ff = cl.copy(); m = np.zeros((cl.shape[0] + 2, cl.shape[1] + 2), np.uint8)
        cv2.floodFill(ff, m, (0, 0), 2)
        holes = ff == 0
        sure = diff > tol   # 배경색과 뚜렷이 다른 곳만 메운다
        bgm = bgm & ~((cl > 0) & (sure | holes))
    alpha = Image.fromarray(((~bgm) * 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    # 떨어진 작은 조각 지우기
    am = (np.asarray(alpha) > 40).astype(np.uint8)
    n2, lab2, st, _ = cv2.connectedComponentsWithStats(am, connectivity=8)
    if n2 > 1:
        big = st[1:, cv2.CC_STAT_AREA].max()
        keep = [i for i in range(1, n2) if st[i, cv2.CC_STAT_AREA] >= big * 0.03]
        alpha = Image.fromarray((np.asarray(alpha) * np.isin(lab2, keep)).astype(np.uint8))
    out = im.convert("RGBA"); out.putalpha(alpha)
    bb = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    return out.crop(bb) if (bb and crop) else out


def ink_alpha(path):
    """선 그림(문신): 배경보다 어두운 정도를 투명도로 쓴다."""
    im = Image.open(path).convert("RGB")
    a = np.asarray(im, dtype=np.float32)
    bg = bg_estimate(a)
    k = (a.mean(2) / bg.mean(2))
    al = np.clip((1 - k) / 0.28, 0, 1) ** 0.8
    al[al < 0.06] = 0
    rgb = np.clip(a * 0.35, 0, 255)  # 잉크 색을 진하게
    out = np.dstack([rgb, al * 255]).astype(np.uint8)
    o = Image.fromarray(out, "RGBA")
    bb = o.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
    return o.crop(bb) if bb else o


def remove_bg_body(path, tol=16):
    """몸 그림용: 가장자리에서 이어진 배경 + 팔·다리 사이에 갇힌 '무늬 없이 평평한' 배경 덩어리만 지운다.
    옷의 그늘(배경과 색이 비슷해도 천의 결이 있다)은 남긴다."""
    import cv2
    im = Image.open(path).convert("RGB")
    a = np.asarray(im, dtype=np.float32)
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    k = (a * bg).sum(2) / (bg * bg).sum(2)
    resid = np.abs(a - k[..., None] * bg).max(2)
    warm = (a[..., 0] - a[..., 2]) >= 0.07 * a[..., 0]
    floor = np.zeros(diff.shape, bool); floor[int(diff.shape[0] * 0.86):] = True   # 바닥 그림자는 발 근처에만
    cand = ((diff <= tol) | (floor & warm & (k >= 0.55) & (k <= 1.04) & (resid <= 6 + 20 * np.clip(1 - k, 0, 1)))).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgm = np.isin(lab, list(border)) & (cand > 0)
    # 갇힌 덩어리: 배경과 아주 가깝고(diff<=10) 결이 없는(주변 7x7 표준편차 작음) 곳
    g = a.mean(2)
    mu = cv2.blur(g, (7, 7)); sd = np.sqrt(np.maximum(cv2.blur(g * g, (7, 7)) - mu * mu, 0))
    flat = (diff <= 10) & (sd < 1.6) & ~bgm
    n2, lab2, st, _ = cv2.connectedComponentsWithStats(flat.astype(np.uint8), connectivity=4)
    minA = a.shape[0] * a.shape[1] * 0.0006
    for i in range(1, n2):
        if st[i, cv2.CC_STAT_AREA] >= minA:
            m = lab2 == i
            m = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            bgm |= m & (diff <= tol)
    alpha = Image.fromarray(((~bgm) * 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.9))
    am = (np.asarray(alpha) > 40).astype(np.uint8)
    n3, lab3, st3, _ = cv2.connectedComponentsWithStats(am, connectivity=8)
    if n3 > 1:
        big = st3[1:, cv2.CC_STAT_AREA].max()
        keep = [i for i in range(1, n3) if st3[i, cv2.CC_STAT_AREA] >= big * 0.03]
        alpha = Image.fromarray((np.asarray(alpha) * np.isin(lab3, keep)).astype(np.uint8))
    out = im.convert("RGBA"); out.putalpha(alpha)
    bb = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    return out.crop(bb) if bb else out


def remove_bg_gc(path, crop=True):
    """그랩컷(OpenCV)으로 물건만 남긴다(T5 아이템, 2026-11-19). 가장자리에서 이어진 배경색은 확실한 배경,
    배경과 크게 다른 곳은 물건일 가능성으로 두고 나머지는 그랩컷이 가른다. 가장 큰 덩어리만 남기고 안쪽 구멍은 메운다."""
    import cv2
    im = np.asarray(Image.open(path).convert("RGB"))
    a = im.astype(np.float32); bg = bg_estimate(a); diff = np.abs(a - bg).max(2)
    mask = np.full(diff.shape, cv2.GC_PR_BGD, np.uint8)
    mask[diff > 40] = cv2.GC_PR_FGD
    cand = (diff <= 10).astype(np.uint8); n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    mask[np.isin(lab, list(border)) & (cand > 0)] = cv2.GC_BGD
    bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(im, cv2.COLOR_RGB2BGR), mask, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
    fg = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg, 8)
    if n > 1:
        big = st[1:, cv2.CC_STAT_AREA].max()
        fg = np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big * 0.03]).astype(np.uint8)
    ff = fg.copy(); m = np.zeros((fg.shape[0] + 2, fg.shape[1] + 2), np.uint8); cv2.floodFill(ff, m, (0, 0), 2); fg[ff == 0] = 1
    al = Image.fromarray(fg * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = Image.fromarray(im).convert("RGBA"); out.putalpha(al)
    bb = al.point(lambda v: 255 if v > 20 else 0).getbbox()
    return out.crop(bb) if (bb and crop) else out

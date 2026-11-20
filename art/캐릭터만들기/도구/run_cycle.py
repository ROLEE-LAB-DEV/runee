# -*- coding: utf-8 -*-
"""달리기 움직임 컷(방식 ①) 다듬기: Codex가 4×2 칸으로 그린 한 장을 같은 틀의 컷 8장으로 나눈다. (2026-11-19 게임·캐릭터 방)

python art/캐릭터만들기/도구/run_cycle.py body <칸그림.png> <몸id>      → art/캐릭터만들기/몸/움직임/<몸id>@1..8.png (높이 600, 배경 투명. build.py가 WebP로 앱에 넣는다)
python art/캐릭터만들기/도구/run_cycle.py pet  <칸그림.png> <펫id> [높이] → app/assets/character/pet/<펫id>-run-1..8.png (+ 작은 것 -s)

맞추는 법: 칸마다 배경을 지우고 인물 덩어리를 찾는다. 가로는 몸통(상의) 가운데, 세로는 칸의 바닥선을 기준으로
모든 컷을 같은 틀에 놓는다(튀어 오르는 높이는 그림 그대로 남는다). 틀 크기는 모든 컷을 다 담는 크기.
"""
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from bg import bg_estimate

ROOT = Path(__file__).resolve().parents[3]
COLS, ROWS = 4, 2
PET_BAND = 0.6        # 펫 바닥 그림자를 지우는 줄 높이(칸 높이 비율). 3×3 칸 그림은 0.75


def alpha_of(a, tol=9, shadow_k=20):
    """크림 배경 지우기 (bg.remove_bg_body와 같은 생각, 자르지 않는다)."""
    bg = bg_estimate(a)
    diff = np.abs(a - bg).max(2)
    k = (a * bg).sum(2) / (bg * bg).sum(2)
    resid = np.abs(a - k[..., None] * bg).max(2)
    warm = (a[..., 0] - a[..., 2]) >= 0.07 * a[..., 0]
    shadow = warm & (k >= 0.55) & (k <= 1.04) & (resid <= 6 + shadow_k * np.clip(1 - k, 0, 1))
    H = a.shape[0]
    yy = (np.arange(H)[:, None] % (H // ROWS)) / (H // ROWS)
    shadow &= (yy > (0.82 if shadow_k <= 20 else PET_BAND))   # 바닥 그림자는 줄마다 발 근처에만
    if shadow_k <= 20:   # 사람: 발 사이 바닥의 밝은 크림색 띠(바닥 음영)도 배경으로. 신발·양말은 무채색이라 남는다
        shadow |= (yy > 0.9) & (a[..., 0] > 185) & ((a[..., 0] - a[..., 2]) >= 18) & ((a[..., 0] - a[..., 2]) <= 58) & (a[..., 1] > 185)
    cand = ((diff <= tol) | shadow).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgm = np.isin(lab, list(border)) & (cand > 0)
    g = a.mean(2)
    mu = cv2.blur(g, (7, 7)); sd = np.sqrt(np.maximum(cv2.blur(g * g, (7, 7)) - mu * mu, 0))
    flat = (diff <= 8) & (sd < 1.4) & ~bgm
    n2, lab2, st, _ = cv2.connectedComponentsWithStats(flat.astype(np.uint8), connectivity=4)
    minA = a.shape[0] * a.shape[1] * 0.0002
    for i in range(1, n2):
        if st[i, cv2.CC_STAT_AREA] >= minA:
            m = cv2.dilate((lab2 == i).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            bgm |= m & (diff <= tol)
    al = Image.fromarray(((~bgm) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(al).astype(np.float32)


PET_GC = True   # 2026-11-20 T5 펫: 흰·크림 발이 배경 그림자와 비슷해 지워지므로 펫은 그랩컷으로 가른다


def alpha_gc(a):
    """그랩컷: 가장자리에서 이어진 배경색 = 확실한 배경, 배경과 많이 다른 곳 = 물체일 가능성, 나머지(옅은 그림자·크림 발)는 그랩컷이 가른다."""
    im = a.astype(np.uint8)
    bg = bg_estimate(a); diff = np.abs(a - bg).max(2)
    mask = np.full(diff.shape, cv2.GC_PR_BGD, np.uint8)
    mask[diff > 28] = cv2.GC_PR_FGD
    cand = (diff <= 6).astype(np.uint8); n, lab = cv2.connectedComponents(cand, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    mask[np.isin(lab, list(border)) & (cand > 0)] = cv2.GC_BGD
    bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(im, cv2.COLOR_RGB2BGR), mask, None, bgd, fgd, 5, cv2.GC_INIT_WITH_MASK)
    fg = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)
    al = Image.fromarray(fg * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(al).astype(np.float32)


def cells(sheet, kind='body'):
    im = Image.open(sheet).convert('RGB')
    a = np.asarray(im, dtype=np.float32)
    al = alpha_gc(a) if (kind != 'body' and PET_GC) else alpha_of(a, shadow_k=20 if kind == 'body' else 70)
    H, W = al.shape
    am = (al > 40).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(am, connectivity=8)
    figs = {}
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < H * W * 0.004: continue
        cx, cy = cen[i]
        c = min(COLS - 1, int(cx / (W / COLS))); r = min(ROWS - 1, int(cy / (H / ROWS)))
        figs.setdefault(r * COLS + c, []).append(i)
    out = []
    for idx in range(COLS * ROWS):
        keep = np.isin(lab, figs.get(idx, []))
        keep = cv2.dilate(keep.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        rgba = np.dstack([a, al * keep]).astype(np.uint8)
        ys, xs = np.where(rgba[..., 3] > 40)
        out.append(dict(rgba=rgba, box=(xs.min(), ys.min(), xs.max(), ys.max()), row=idx // COLS, col=idx % COLS))
    return out, W, H


def anchor_x(c, kind):
    """가로 기준: 사람은 상의(흰색) 가운데, 펫은 몸 전체의 가운데."""
    x0, y0, x1, y1 = c['box']
    a = c['rgba'].astype(np.int32)
    if kind == 'body':
        mx, mn = a[..., :3].max(2), a[..., :3].min(2)
        white = (a[..., 3] > 128) & (mn > 175) & (mx - mn < 40)
        white[int(y0 + (y1 - y0) * .6):] = False
        xs = np.where(white)[1]
        if len(xs): return float(np.median(xs))
    xs = np.where(a[..., 3] > 128)[1]
    return float(np.median(xs))


def frames(sheet, kind):
    cs, W, H = cells(sheet, kind)
    # 바닥선: 줄마다 발이 땅에 닿은 컷(아래 끝이 가장 낮은 절반)의 아래 끝 중앙값
    ground = {}
    for r in range(ROWS):
        b = sorted(c['box'][3] for c in cs if c['row'] == r)
        ground[r] = float(np.median(b[len(b) // 2:]))
    placed = []
    for c in cs:
        ax = anchor_x(c, kind)
        placed.append((c, ax, ground[c['row']]))
    # 틀: 기준점(가로=몸통, 세로=바닥선)에서 위·아래·왼쪽·오른쪽으로 가장 먼 곳까지
    L = max(ax - c['box'][0] for c, ax, g in placed)
    R = max(c['box'][2] - ax for c, ax, g in placed)
    T = max(g - c['box'][1] for c, ax, g in placed)
    B = max(c['box'][3] - g for c, ax, g in placed)
    pad = 6
    fw, fh = int(L + R + pad * 2), int(T + B + pad * 2)
    res = []
    for c, ax, g in placed:
        im = Image.fromarray(c['rgba'], 'RGBA')
        f = Image.new('RGBA', (fw, fh), (0, 0, 0, 0))
        f.paste(im, (int(round(pad + L - ax)), int(round(pad + T - g))), im)
        res.append(f)
    return res, dict(T=T, B=B, pad=pad)


def main():
    kind, sheet, name = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    fs, info = frames(sheet, kind)
    if kind == 'body':
        out = ROOT / 'art' / '캐릭터만들기' / '몸' / '움직임'
        out.mkdir(parents=True, exist_ok=True)
        r = 600 / fs[0].height          # 2차: 컷은 높이 600 (앱은 240 이하로 그린다)
        for i, f in enumerate(fs, 1):
            f = f.resize((round(f.width * r), 600), Image.LANCZOS)
            f.save(out / f'{name}@{i}.png', optimize=True)
        print('몸 컷', len(fs), '장', fs[0].size, '→ 높이 600')
    else:
        out = ROOT / 'app' / 'assets' / 'character' / 'pet'
        out.mkdir(parents=True, exist_ok=True)
        hh = int(sys.argv[4]) if len(sys.argv) > 4 else 240
        for i, f in enumerate(fs, 1):
            for h, suf in ((hh, ''), (96, '-s')):
                g = f.resize((round(f.width * h / f.height), h), Image.LANCZOS)
                g.save(out / f'{name}-run-{i}{suf}.png', optimize=True)
        print('펫 컷', len(fs), '장', fs[0].size, f'→ 높이 {hh}, 96')


if __name__ == '__main__':
    main()

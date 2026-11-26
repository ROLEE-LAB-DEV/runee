# -*- coding: utf-8 -*-
"""신발 밑창 지도 + 신발 색 표본 (2026-11-25 그림 방, 본기지 "코디가 빠지면 싸 보인다")
  python art/전신/도구/kit_shoes.py sole <키> [id ...]      → 앱용/<id>-<키>-zone.webp 의 B 채널에 '밑창' 지도를 쓴다(R 상의 어깨, G 하의 밑단은 그대로)
  python art/전신/도구/kit_shoes.py sample <키> <출력.jpg> <신발색 #hex> [밑창색 #hex|keep] [id ...]   → 앱과 같은 셈으로 칠한 표본
앱 쪽 약속(개발 방): 신발 칠하기는 지금처럼 cloth B 칸에 목표 Lab을 쓰되, zone B(밑창) 비율만큼은 칠하지 않거나 '밑창색'으로 칠한다.
  ws_upper = shoe * (1 - zoneB), ws_sole = shoe * zoneB  (상의·하의의 zone과 같은 꼴)"""
import sys, os
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import kits


def lab_of(rgb): return cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def hex_lab(h):
    return lab_of(np.array([[[int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)]]], np.uint8))[0, 0]


def q5(arr):
    q = (((arr.astype(int) >> 3) << 3) + 4).clip(0, 255)
    return np.where(arr == 0, 0, np.where(arr == 255, 255, q)).astype(np.uint8)


def sole_map(rgba, shoe):
    """신발 덩어리마다: 열(x)마다 신발의 가장 아래에서 위로 덩어리 높이의 28%까지 = 밑창 띠(밝기로 고르면 갑피 메시가 얼룩처럼 섞여서 모양으로 정한다)"""
    m = shoe > 0.5
    out = np.zeros(shoe.shape, np.float32)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    H = shoe.shape[0]; yy = np.arange(H)[:, None]
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] < 150: continue
        c = lab == k; h = st[k, cv2.CC_STAT_HEIGHT]; x0, w = st[k, cv2.CC_STAT_LEFT], st[k, cv2.CC_STAT_WIDTH]
        cols = c[:, x0:x0 + w]
        yb = np.where(cols.any(0), H - 1 - np.argmax(cols[::-1], 0), -1).astype(np.float32)
        ok = yb >= 0
        if ok.sum() < 3: continue
        yb_s = yb.copy()
        k5 = np.ones(7) / 7; pad = np.pad(yb[ok], 3, mode='edge'); yb_s[ok] = np.convolve(pad, k5, 'valid')     # 아랫선을 부드럽게
        band = np.zeros_like(cols)
        th = 0.28 * h
        band[:, ok] = (yy[:, :1] >= (yb_s[ok] - th)[None, :])
        s = np.zeros_like(c); s[:, x0:x0 + w] = band & cols
        out = np.maximum(out, s.astype(np.float32))
    return cv2.GaussianBlur(out, (5, 5), 1.2) * shoe


def clean_shoe(rgba, shoe):
    """신발 지도(0~1) 정리(2026-11-25): 신발 = 회색·흰색 계열(채도 낮음)이고 피부 색조(a·b가 함께 큼)가 아닌 픽셀만, 작은 점은 버린다.
    피부가 옅은 1단계 인물에서 신발 지도가 정강이까지 번지던 것을 막는다."""
    lab = lab_of(rgba[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    skinlike = (A > 5) & (B > 9) & (C > 10)
    ok = (shoe > 0.5) & ~skinlike & (C < 12) & (rgba[..., 3] > 127)
    ok = cv2.morphologyEx(ok.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lb, st, _ = cv2.connectedComponentsWithStats(ok, 8)
    out = np.zeros(shoe.shape, np.float32)
    mx = max([st[k, cv2.CC_STAT_AREA] for k in range(1, n)] or [0])
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] > max(150, 0.25 * mx): out[lb == k] = 1      # 신발 하나의 1/4보다 작은 덩어리(정강이 명암)는 버린다
    out = cv2.morphologyEx(out, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    return cv2.GaussianBlur(out, (3, 3), 0.7) * (rgba[..., 3] > 127)


def socks_map(rgba, cl, skin):
    """양말 = 신발 바로 위, 옷·신발·피부가 아닌 밝고 채도 낮은 곳(흰 양말). 신발 덩어리 위 0.6 신발높이 안"""
    a = rgba[..., 3] > 127
    lab = lab_of(rgba[..., :3]); L, C = lab[..., 0], np.hypot(lab[..., 1], lab[..., 2])
    shoe = cl[..., 2] > 0.5; cloth = (cl[..., 0] > 0.5) | (cl[..., 1] > 0.5)
    cand = a & ~shoe & ~cloth & (skin < 0.5) & (L > 72) & (C < 7) & ~((lab[..., 1] > 5) & (lab[..., 2] > 9))      # 흰 양말만(옅은 정강이 피부가 양말로 잡히던 것 방지, 2026-11-25)
    near = np.zeros_like(shoe)
    n, lab_, st, _ = cv2.connectedComponentsWithStats(shoe.astype(np.uint8), 8)
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] < 150: continue
        x, y, w, h = st[k, :4]
        near[max(0, int(y - 0.5 * h)):y + int(0.4 * h), max(0, x - 5):x + w + 5] = True
    m = cand & near
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0.7)


def paint(L, A, B, w, t, s):
    """앱 tint.js paintRegion과 같은 셈"""
    up = t[0] - s[0] > 35
    k, gain = (14, 1.5) if up else (30, 1.0)
    nL = np.clip(t[0] + k * np.tanh((L - s[0]) / k) * gain, 0, 100)
    nA = t[1] + (A - s[1]) * 0.3; nB = t[2] + (B - s[2]) * 0.3
    return L * (1 - w) + nL * w, A * (1 - w) + nA * w, B * (1 - w) + nB * w


def ids_of(D, key): return sorted(f[:-len(f'-{key}-zone.webp')] for f in os.listdir(D) if f.endswith(f'-{key}-zone.webp'))


def main():
    cmd, key = sys.argv[1], sys.argv[2]
    C = kits.cfg(key); D = C['dir'] + '앱용/'
    if cmd == 'sole':
        ids = sys.argv[3:] or ids_of(D, key)
        for i in ids:
            rgba = np.asarray(Image.open(f'{D}{i}-{key}.webp').convert('RGBA'))
            shoe = np.asarray(Image.open(f'{D}{i}-{key}-cloth.webp').convert('RGB'))[..., 2].astype(np.float32) / 255
            zn = np.asarray(Image.open(f'{D}{i}-{key}-zone.webp').convert('RGB')).copy()
            zn[..., 2] = q5((sole_map(rgba, shoe) * 255).astype(np.uint8))
            Image.fromarray(zn, 'RGB').save(f'{D}{i}-{key}-zone.webp', 'WEBP', lossless=True, method=6)
        print('밑창 지도', len(ids))
        return
    if cmd == 'cleanshoe':      # 이미 만든 옷의 -cloth B 채널만 다시(합성 그림은 그대로)
        ids = sys.argv[3:] or ids_of(D, key)
        for i in ids:
            rgba = np.asarray(Image.open(f'{D}{i}-{key}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{D}{i}-{key}-cloth.webp').convert('RGB')).copy()
            cl[..., 2] = q5((clean_shoe(rgba, cl[..., 2].astype(np.float32) / 255) * 255).astype(np.uint8))
            Image.fromarray(cl, 'RGB').save(f'{D}{i}-{key}-cloth.webp', 'WEBP', lossless=True, method=6)
        print('신발 지도 정리', key, len(ids)); return
    if cmd == 'socks':      # 양말 지도 → 앱용/<id>-<키>-mask.webp 의 B 채널(R 머리·G 피부는 그대로, B는 지금 비어 있음)
        ids = sys.argv[3:] or ids_of(D, key)
        for i in ids:
            rgba = np.asarray(Image.open(f'{D}{i}-{key}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{D}{i}-{key}-cloth.webp').convert('RGB')).astype(np.float32) / 255
            mk = np.asarray(Image.open(f'{D}{i}-{key}-mask.webp').convert('RGB')).copy()
            mk[..., 2] = q5((socks_map(rgba, cl, mk[..., 1] / 255) * 255).astype(np.uint8))
            Image.fromarray(mk, 'RGB').save(f'{D}{i}-{key}-mask.webp', 'WEBP', lossless=True, method=6)
        print('양말 지도', len(ids)); return
    if cmd == 'sample':
        out, shoe_hex = sys.argv[3], sys.argv[4]
        sole_hex = sys.argv[5] if len(sys.argv) > 5 else 'keep'
        ids = sys.argv[6:] or ['round-bob-3-stand', 'f-slim-long-straight-2-run', 'slim-side-part-5-stand', 'm-1-run']
        tiles = []
        for i in ids:
            im = np.asarray(Image.open(f'{D}{i}-{key}.webp').convert('RGBA'))
            cl = np.asarray(Image.open(f'{D}{i}-{key}-cloth.webp').convert('RGB')).astype(np.float32) / 255
            zn = np.asarray(Image.open(f'{D}{i}-{key}-zone.webp').convert('RGB')).astype(np.float32) / 255
            lab = lab_of(im[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
            shoe = cl[..., 2]; sole = zn[..., 2]
            up = shoe * (1 - sole)
            sel = up > 0.5
            s = [float(np.median(c[sel])) for c in (L, A, B)] if sel.any() else [80, 0, 0]
            L, A, B = paint(L, A, B, up, hex_lab(shoe_hex), s)
            if sole_hex != 'keep':
                sel2 = (shoe * sole) > 0.5
                s2 = [float(np.median(c[sel2])) for c in (L, A, B)] if sel2.any() else [90, 0, 0]
                L, A, B = paint(L, A, B, shoe * sole, hex_lab(sole_hex), s2)
            rgb = (np.clip(cv2.cvtColor(np.dstack([L, A, B]).astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
            t = Image.fromarray(np.dstack([rgb, im[..., 3]]), 'RGBA'); bg = Image.new('RGBA', t.size, (214, 218, 224, 255)); bg.alpha_composite(t)
            o = Image.open(f'{D}{i}-{key}.webp').convert('RGBA'); bo = Image.new('RGBA', o.size, (214, 218, 224, 255)); bo.alpha_composite(o)
            tiles += [bo.convert('RGB'), bg.convert('RGB')]
        h = 540; tiles = [t.resize((round(t.width * h / t.height), h)) for t in tiles]
        c = Image.new('RGB', (sum(t.width for t in tiles), h), 'white'); x = 0
        for t in tiles: c.paste(t, (x, 0)); x += t.width
        c.save(out, quality=88); print('표본', out)


if __name__ == '__main__':
    main()

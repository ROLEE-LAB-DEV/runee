# -*- coding: utf-8 -*-
"""히피펌 2명 비니를 머리 부피만큼 뒤·위로 키운다 (2026-12-06, 새 그림 없음). 프로젝트 맨 위에서:
python -I art/점검/체격별헤어8/도구/hippie_beanie.py plan            인물·컷마다 고른 배율과 덮이지 않은 머리 넓이만 출력
python -I art/점검/체격별헤어8/도구/hippie_beanie.py app             앱에 넣기(SCALE 배율): app/assets/character/headwear/<id>-beanie-ivory.webp
까닭: head18.py(acc.place_one)는 얼굴 폭·앞머리 끝에 맞춰 비니를 늘리고 배율을 1.25·1.35배로 묶는다.
  히피펌은 곱슬 부피가 뒤·위로 커서 비니 위로 곱슬 뭉치가 보였다(점검-2026-12-06-대결캐릭터.md 9절).
방법: place_one으로 얹은 비니를 앞쪽 끝·아랫단(앞머리 쪽 단)을 고정점으로 뒤(x)·위(y)로만 더 늘린다.
  비니 꼭대기보다 위, 비니 뒤쪽(위쪽 70% 높이)의 머리가 거의 다 덮이는 가장 작은 배율을 고른다(최대 1.45배).
  아랫단·앞쪽 끝은 그대로라 눈·이마 가림은 늘지 않는다. 저장은 head18.py app과 같은 압축(q80·알파60)."""
import sys, os, io, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
import acc as A

KEY = 'beanie-ivory'
PEOPLE = ['f-round-hippie-perm', 'f-slim-hippie-perm']
HW = 'app/assets/character/headwear/'
W = 'app/assets/character/whole/'
C = json.load(open(A.F + '머리좌표.json', encoding='utf-8'))
# 눈으로 고른 배율(뒤 x, 위 y). 자동 계산(plan)은 1.4배 넘게 골라 뾰족한 큰 모자가 됐다(2026-12-06 검수판 hb2).
#   라운드는 1.15배로 곱슬이 다 덮였다. 슬림은 곱슬이 위로 높아 서기 1.45배(1.35배는 1단계 꼭대기 곱슬이 남음), 달리기 1.25배
SCALE = {('f-round-hippie-perm', 'stand'): (1.15, 1.08), ('f-round-hippie-perm', 'run'): (1.15, 1.08),
         ('f-slim-hippie-perm', 'stand'): (1.45, 1.28), ('f-slim-hippie-perm', 'run'): (1.25, 1.14)}
KS = [round(1 + 0.03 * n, 2) for n in range(16)]   # 1.00 ~ 1.45


def hair_of(i):
    im = np.asarray(Image.open(f'{W}{i}.webp').convert('RGBA'))
    mk = np.asarray(Image.open(f'{W}{i}-mask.webp').convert('RGB').resize(im.shape[1::-1]))
    lum = im[..., :3].mean(2)
    return ((mk[..., 0] > 100) | ((lum < 90) & (mk[..., 1] < 100))) & (im[..., 3] > 127)


def grow(ov, fr, yb, kx, ky):
    """ov(RGBA 배열)를 (fr, yb) 고정점으로 x는 kx, y는 ky배"""
    M = np.float32([[kx, 0, fr - kx * fr], [0, ky, yb - ky * yb]])
    a = ov.astype(np.float32); a[..., :3] *= a[..., 3:4] / 255
    o = cv2.warpAffine(a, M, ov.shape[1::-1], flags=cv2.INTER_AREA if max(kx, ky) < 1 else cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    o[..., :3] = o[..., :3] / np.maximum(o[..., 3:4] / 255, 1e-6)
    return o.clip(0, 255).astype(np.uint8)


def uncovered(hair, ov_a, y0, y1):
    """비니 꼭대기보다 위의 머리 + 비니 위쪽 70% 높이에서 비니 뒤(왼쪽)로 나온 머리"""
    H, Wd = hair.shape
    cols = np.nonzero(ov_a.any(0))[0]
    ytop = np.full(Wd, H); x0 = cols.min()
    for x in cols: ytop[x] = np.nonzero(ov_a[:, x])[0].min()
    yy, xx = np.mgrid[0:H, 0:Wd]
    above = (yy < ytop[None, :]) & (xx >= x0)
    behind = (xx < x0) & (yy < y0 + 0.7 * (y1 - y0))
    return hair & ~ov_a & (above | behind) & (yy > y0 - 120)


def best(i):
    t = C[i]; base = np.asarray(A.place_one(KEY, i, C))
    a0 = base[..., 3] > 127; ys = np.nonzero(a0.any(1))[0]; y0, y1 = ys.min(), ys.max()
    fr = float(t['fr']); yb = float(y1)
    hair = hair_of(i); u0 = int(uncovered(hair, a0, y0, y1).sum()); s = t['size'][1] / 1080
    lim = max(60, int(0.02 * a0.sum()))   # 비니 넓이의 2%까지는 hat-trim이 지우는 가는 테두리로 본다
    pick = (1.0, 1.0, u0)
    for k in KS:
        for ky in (k, round(1 + (k - 1) * 0.7, 3)):
            g = grow(base, fr, yb, k, ky); ga = g[..., 3] > 127
            gys = np.nonzero(ga.any(1))[0]
            u = int(uncovered(hair, ga, gys.min(), gys.max()).sum())
            if u <= lim:
                return (k, ky, u, u0, lim), g
            if u < pick[2]: pick = (k, ky, u)
    k, ky, u = pick
    return (k, ky, u, u0, lim), grow(base, fr, yb, k, ky)


def fixed(i, kx, ky):
    t = C[i]; base = np.asarray(A.place_one(KEY, i, C)); a0 = base[..., 3] > 127
    y1 = np.nonzero(a0.any(1))[0].max()
    return grow(base, float(t['fr']), float(y1), kx, ky)


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    cmd = sys.argv[1]; n = tot = 0
    if cmd == 'try':   # 정한 배율로 넣어 보기: try <kx> <ky> [인물] [stand|run]
        kx, ky = float(sys.argv[2]), float(sys.argv[3])
        for p in sys.argv[4:5] or PEOPLE:
            for st in range(1, 6):
                for q in sys.argv[5:6] or ('stand', 'run'):
                    i = f'{p}-{st}-{q}'; b = io.BytesIO(); Image.fromarray(fixed(i, kx, ky), 'RGBA').save(b, 'WEBP', quality=80, alpha_quality=60, method=6)
                    open(f'{HW}{i}-{KEY}.webp', 'wb').write(b.getvalue())
        print('넣어 봄', kx, ky); return
    if cmd == 'plan':   # 자동 계산(참고용). 머리 옆으로 늘어진 곱슬까지 세어 1.4배를 넘겨 쓰지 않는다
        for p in PEOPLE:
            for st in range(1, 6):
                for q in ('stand', 'run'):
                    i = f'{p}-{st}-{q}'; (kx, ky, u, u0, lim), _ = best(i)
                    print(i, 'kx', kx, 'ky', ky, '안 덮인 머리', u0, '→', u, '(허용', lim, ')')
        return
    for p in PEOPLE:   # app: 눈으로 고른 배율(SCALE)로 넣는다
        for st in range(1, 6):
            for q in ('stand', 'run'):
                i = f'{p}-{st}-{q}'; kx, ky = SCALE[(p, q)]
                b = io.BytesIO(); Image.fromarray(fixed(i, kx, ky), 'RGBA').save(b, 'WEBP', quality=80, alpha_quality=60, method=6)
                dst = f'{HW}{i}-{KEY}.webp'; open(dst + '.tmp', 'wb').write(b.getvalue()); os.replace(dst + '.tmp', dst)
                n += 1; tot += len(b.getvalue())
    print('앱에 넣음', n, f'{tot / 1e6:.2f}MB')


if __name__ == '__main__':
    main()

# -*- coding: utf-8 -*-
# 용량 안 A 적용 (2026-11-24 본기지 결정): 본그림 q85 + 알파 80, 작은 그림 q80, 지도(mask·cloth·zone) 5비트 무손실. 안경 조각은 그대로 복사.
# 사용: python art/전신/도구/size_apply.py <입력폴더> <출력폴더> <접미사: jacket|race|halfzip>
import sys, os, io, glob, json, shutil
import numpy as np
from PIL import Image
from multiprocessing import Pool

SRC, DST, KIT = sys.argv[1], sys.argv[2], sys.argv[3]


def q5(arr):
    sh = 3
    q = (((arr.astype(int) >> sh) << sh) + 4).clip(0, 255)
    return np.where(arr == 0, 0, np.where(arr == 255, 255, q)).astype(np.uint8)


def psnr(a, b, m):
    d = (a.astype(float) - b.astype(float))[m]
    mse = (d ** 2).mean()
    return 99 if mse == 0 else 10 * np.log10(255 ** 2 / mse)


def work(p):
    name = os.path.basename(p)
    out = os.path.join(DST, name)
    before = os.path.getsize(p)
    if name.endswith('-glasses.webp') or not name.endswith('.webp'):
        if os.path.abspath(p) != os.path.abspath(out): shutil.copy(p, out)
        return name, before, os.path.getsize(out), None
    im = Image.open(p)
    if name.endswith(('-mask.webp', '-cloth.webp', '-zone.webp')):
        arr = np.asarray(im.convert('RGB'))
        b = io.BytesIO(); Image.fromarray(q5(arr), 'RGB').save(b, 'WEBP', lossless=True, method=6)
        data = b.getvalue(); ps = None
    else:
        small = name.endswith('-s.webp')
        rgba = im.convert('RGBA')
        b = io.BytesIO()
        rgba.save(b, 'WEBP', quality=80 if small else 85, alpha_quality=80, method=6)
        data = b.getvalue()
        a = np.asarray(rgba); n = np.asarray(Image.open(io.BytesIO(data)).convert('RGBA'))
        m = a[..., 3] > 128
        ps = psnr(a[..., :3], n[..., :3], m)
    with open(out + '.tmp', 'wb') as f: f.write(data)
    os.replace(out + '.tmp', out)
    return name, before, len(data), ps


if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True)
    suffix = '-' + KIT
    files = sorted(f for f in glob.glob(os.path.join(SRC, '*.webp')) if suffix in os.path.basename(f) and 'item-' not in os.path.basename(f))
    with Pool(3) as pool:
        rs = pool.map(work, files, chunksize=8)
    tb = sum(r[1] for r in rs); ta = sum(r[2] for r in rs)
    ps = [r[3] for r in rs if r[3] is not None]
    print(KIT, len(rs), '장', round(tb / 1e6, 1), '→', round(ta / 1e6, 1), 'MB', 'PSNR 평균', round(float(np.mean(ps)), 2), '최소', round(float(np.min(ps)), 2))
    if os.path.exists(os.path.join(SRC, f'whole-{KIT}.js')) and os.path.abspath(SRC) != os.path.abspath(DST): pass

# -*- coding: utf-8 -*-
"""가슴 무늬 얹기 시험 (2줄 소품, 2026-11-25). 단색 티 위에 무늬 그림 한 장(코드로 그린 물결)을 몸통 좌표로 얹는다.
  python art/전신/도구/pattern.py wave                     무늬 그림 한 장 만들기 → art/전신/공장/무늬/wave.png
  python art/전신/도구/pattern.py place <옷폴더> <키> <출력폴더> <id ...>   옷 완성 그림 <id>-<키>.webp 위에 무늬를 얹어 <출력폴더>/<id>-<키>.webp (-cloth 지도의 상의 안쪽만)
몸통 좌표: 상의 지도 T에서 위·아래 끝, 허리 줄 폭(소매 제외), 몸 중심 x를 재고, 무늬 폭=허리 폭×0.78, 가운데=T 높이의 36% 지점. 옷 주름 명암(밝기)은 무늬에 곱해 남긴다."""
import sys, os
import numpy as np, cv2
from PIL import Image
P = 'art/전신/공장/무늬/'


def make_wave(w=600, h=360):
    s = 4; im = np.zeros((h * s, w * s), np.uint8)
    for k, (amp, ph) in enumerate([(0.16, 0.0), (0.16, 0.5), (0.16, 1.0)]):
        pts = []
        for xx in range(0, w * s):
            t = xx / (w * s)
            y = (0.22 + 0.28 * k) * h * s + amp * h * s * np.sin(2 * np.pi * (1.6 * t + ph * 0.5))
            pts.append((xx, y))
        cv2.polylines(im, [np.array(pts, np.int32)], False, 255, int(0.05 * h * s), cv2.LINE_AA)
    im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
    rgba = np.dstack([np.full((h, w, 3), 240, np.uint8), im])
    os.makedirs(P, exist_ok=True); Image.fromarray(rgba, 'RGBA').save(P + 'wave.png')


def place(folder, key, out, ids, pat='wave'):
    os.makedirs(out, exist_ok=True)
    pg = Image.open(P + pat + '.png').convert('RGBA'); res = {}
    for i in ids:
        base = Image.open(f'{folder}/앱용/{i}-{key}.webp').convert('RGBA')
        cl = np.asarray(Image.open(f'{folder}/앱용/{i}-{key}-cloth.webp').convert('RGB'))
        T = (cl[..., 0] > 40).astype(np.uint8)
        ys, xs = np.nonzero(T)
        if len(ys) < 500: res[i] = '상의 없음'; continue
        y0, y1 = ys.min(), ys.max(); H = y1 - y0
        wr = int(y0 + 0.78 * H)
        row = np.nonzero(T[wr])[0]
        # 허리 줄: 가장 긴 연속 구간(소매·팔 제외)
        run = np.split(row, np.nonzero(np.diff(row) > 3)[0] + 1); run = max(run, key=len)
        wid = len(run); cx = (run.min() + run.max()) / 2
        pw = int(min(0.62 * H, wid * 0.92)); ph = int(pw * pg.height / pg.width)
        cy = int(y0 + 0.36 * H)
        p = pg.resize((pw, ph), Image.LANCZOS)
        layer = Image.new('RGBA', base.size, (0, 0, 0, 0)); layer.alpha_composite(p, (int(cx - pw / 2), int(cy - ph / 2)))
        la = np.asarray(layer).astype(np.float32)
        b = np.asarray(base).astype(np.float32)
        Tm = cv2.erode(T, np.ones((5, 5), np.uint8)).astype(np.float32)
        a = la[..., 3] / 255 * Tm * (b[..., 3] / 255)
        shade = np.clip(cv2.cvtColor(b[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)[..., None] / 70, 0.93, 1.0)
        b[..., :3] = b[..., :3] * (1 - a[..., None]) + la[..., :3] * shade.clip(0, 1) * a[..., None]
        Image.fromarray(b.clip(0, 255).astype(np.uint8), 'RGBA').save(f'{out}/{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6)
        res[i] = [wid, int(cx), cy]
    return res


def apply(plain_key, key, pat='wave'):
    """단색 판 한 벌(공장/명세/<plain_key>.json의 folder)을 읽어 무늬를 얹고, 같은 id의 <key> 파일 이름으로 저장(-mask/-cloth/-zone은 이름만 바꿔 복사, -s는 다시 줄여 만듦).
    저장 폴더 = 명세 <key>의 folder 앞에 '-무늬'를 붙인 곳(옷 폴더는 건드리지 않는다. 합치는 것은 본기지가 정한다)."""
    import json, shutil, kits
    src = kits.load_spec(plain_key)['folder'] + '앱용/'
    dst = kits.load_spec(key)['folder'].rstrip('/') + '-무늬/앱용/'; os.makedirs(dst, exist_ok=True)
    ids = sorted(f[:-len(f'-{plain_key}.webp')] for f in os.listdir(src) if f.endswith(f'-{plain_key}.webp'))
    tmp = dst + '_t'; n = 0
    for i in ids:
        r = place(src[:-4], plain_key, tmp, [i], pat)
        if isinstance(r.get(i), list):
            os.replace(f'{tmp}/{i}-{plain_key}.webp', f'{dst}{i}-{key}.webp'); n += 1
        else: shutil.copy(f'{src}{i}-{plain_key}.webp', f'{dst}{i}-{key}.webp')
        for suf in ('mask', 'cloth', 'zone'):
            sp = f'{src}{i}-{plain_key}-{suf}.webp'
            if os.path.exists(sp): shutil.copy(sp, f'{dst}{i}-{key}-{suf}.webp')
        b = Image.open(f'{dst}{i}-{key}.webp'); sm = b.resize((max(1, b.width // 3), max(1, b.height // 3)), Image.LANCZOS)
        sm.save(f'{dst}{i}-{key}-s.webp', 'WEBP', quality=80, alpha_quality=80, method=6)
    shutil.rmtree(tmp, ignore_errors=True); print('무늬 얹음', n, '/', len(ids), '→', dst)


if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'wave': make_wave()
    elif c == 'apply': apply(sys.argv[2], sys.argv[3])
    elif c == 'place': print(place(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:]))

# -*- coding: utf-8 -*-
"""목 틈 메우기 (2026-11-26 그림 방): 합성본 턱 아래가 비어 있는 곳을 맨몸 그림의 목 피부(색은 합성본 목 색에 맞춤)로 채운다. 옷 디자인은 그대로.
  python art/전신/도구/release3_neckfix.py <옷키> <원본폴더> <출력폴더> [임계=30]   임계 넘는 그림만 고쳐 <출력폴더>에 저장(나머지는 복사)"""
import sys, os, json, shutil
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release3 as R, acc
kit, src, dst = sys.argv[1], sys.argv[2], sys.argv[3]; TH = int(sys.argv[4]) if len(sys.argv) > 4 else 30
B = f'art/전신/{R.CFG[kit]["dir"]}/'; os.makedirs(B + dst, exist_ok=True)
C = json.load(open(acc.F + '머리좌표.json')); W = 'app/assets/character/whole/'
def lab(x): return cv2.cvtColor(x[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
fixed = []
for p in R.people(kit):
    for s in range(1, 6):
        for q in ('stand', 'run'):
            i = f'{p}-{s}-{q}'; t = C[i]; f = f'{i}-{kit}.webp'
            comp = np.asarray(Image.open(f'{B}{src}/{f}').convert('RGBA')).copy()
            base = np.asarray(Image.open(f'{W}{i}.webp').convert('RGBA')); bm = np.asarray(Image.open(f'{W}{i}-mask.webp').convert('RGB'))
            cm = np.asarray(Image.open(f'{B}앱용/{i}-{kit}-mask.webp').convert('RGB'))
            y0 = int(t['cy']) + 25; y1 = int(t['cy']) + 210; x0 = int(t['fl']) - 25; x1 = int(t['fr']) + 10
            sk = (bm[..., 1] > 128) & (base[..., 3] > 200) & ~(bm[..., 0] > 128)
            gap = np.zeros(sk.shape, bool); gap[y0:y1, x0:x1] = (sk & (comp[..., 3] < 128))[y0:y1, x0:x1]
            if gap.sum() < TH: shutil.copy(f'{B}{src}/{f}', f'{B}{dst}/{f}'); continue
            gap = cv2.dilate(gap.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            # 납작한 목 덩어리(합성이 메운 한 가지 색 네모)도 맨몸 목 그림으로 바꾼다: 목 띠 안의 합성본 피부 지도 + 틈
            band = np.zeros(sk.shape, bool); band[y0:y1, x0:x1] = True
            flat = band & (cm[..., 1] > 128) & (comp[..., 3] > 200) & sk
            gap = gap | flat
            # 합성본 목 피부(지도 G, 턱 아래)와 맨몸 목 피부의 색 차이만큼 밀어 채운다
            csk = (cm[..., 1] > 128) & (comp[..., 3] > 200) & ~gap
            ref = np.zeros(sk.shape, bool); ref[int(t['cy']) + 40:int(t['cy']) + 140, x0 - 20:x1 + 20] = True
            a_ = csk & ref; b_ = sk & ref & (base[..., 3] > 200)
            if a_.sum() > 80 and b_.sum() > 80:
                sh = np.median(lab(comp)[a_], 0) - np.median(lab(base)[b_], 0)
            else: sh = np.zeros(3)
            bl = lab(base) + sh; rgb = (np.clip(cv2.cvtColor(bl.astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
            m = cv2.GaussianBlur(gap.astype(np.float32), (5, 5), 0)[..., None]
            out = comp.copy()
            out[..., :3] = (comp[..., :3] * (1 - m) + rgb * m).astype(np.uint8)
            out[..., 3] = np.maximum(comp[..., 3], (m[..., 0] * 255).astype(np.uint8))
            # 기준 그림에 피부가 없던 곳의 납작한 목 덩어리는 위쪽 목 색에 맞추고 아래로 갈수록 살짝 어둡게(그늘)
            patch = band & (cm[..., 1] > 128) & (comp[..., 3] > 200) & ~sk
            if patch.sum() > 60 and (gap & sk).sum() > 60:
                tgt = np.median(lab(out)[gap & sk], 0)
                ys, xs = np.nonzero(patch); yy = (ys - ys.min()) / max(1, ys.max() - ys.min())
                L2 = lab(out); cur = np.median(L2[patch], 0)
                Lp = L2[patch] + (tgt - cur) - np.stack([yy * 7, yy * 0, yy * 0], 1)
                L2[patch] = Lp
                rgb2 = (np.clip(cv2.cvtColor(L2.astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
                m2 = cv2.GaussianBlur(patch.astype(np.float32), (7, 7), 0)[..., None]
                out[..., :3] = (out[..., :3] * (1 - m2) + rgb2 * m2).astype(np.uint8)
            # 맨몸 그림에서 원래 바탕이던 곳에 합성이 메운 네모는 지운다(칼라 윗면 옆 허공에 뜬 네모)
            bg0 = (base[..., 3] < 20)
            slab = (cm[..., 1] > 128) & (comp[..., 3] > 200) & bg0 & band
            slab = cv2.dilate(slab.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            out[..., 3] = np.where(slab & bg0, 0, out[..., 3])
            Image.fromarray(out, 'RGBA').save(f'{B}{dst}/{f}', quality=85, method=4); fixed.append(i)
print(kit, '고친 그림', len(fixed), fixed)

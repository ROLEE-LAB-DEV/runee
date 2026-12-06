# 달리기 가운데(run-mid)·반대 걸음(run2) 컷의 얼굴 피부색을 첫 컷(run)에 맞춘다 (2026-12-06 본기지).
# 까닭: 두 컷은 머리를 따로 얹어 얼굴만 밝기 L 약 4~7, 붉은 기 a 약 5 다르게 나와, 달릴 때 얼굴이 밝아졌다 어두워졌다 했다.
# 방법: 마스크 G(피부)에서 얼굴과 이어진 덩어리(목 포함)만 골라, 첫 컷 얼굴 피부 Lab 가운데 값과의 차이만큼 옮긴다.
#       목 아래로 갈수록 옮기는 양을 줄인다(몸 피부는 원래 거의 같다). 손·팔은 따로 떨어진 덩어리라 건드리지 않는다.
# 쓰는 법: python -I face_match.py <그림 폴더> [--dry] [--backup <폴더>]   (그림 폴더 = app/assets/character/whole)
import sys, os, glob, json, argparse, shutil
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('dir'); ap.add_argument('--dry', action='store_true'); ap.add_argument('--backup')
args = ap.parse_args()
D = args.dir

def load(p, mode): return np.asarray(Image.open(p).convert(mode))
def to_lab(rgb): return cv2.cvtColor((rgb / 255.0).astype(np.float32), cv2.COLOR_RGB2Lab)
def to_rgb(lab): return np.clip(cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB) * 255 + 0.5, 0, 255).astype(np.uint8)

def face_weight(im, mk):
    """얼굴과 이어진 피부 덩어리의 무게(0~1)와 얼굴 판정 구역(무게 1인 곳)."""
    a = im[:, :, 3] > 0
    ys = np.nonzero(a.any(1))[0]; top, bot = ys[0], ys[-1]; H = bot - top
    lim = int(top + H * 0.28); fade_end = int(top + H * 0.36)
    skin = ((mk[:, :, 1] > 90) & a).astype(np.uint8)
    skin[fade_end:] = 0
    n, lab, st, cen = cv2.connectedComponentsWithStats(skin, 8)
    if n < 2: return None, None
    # 얼굴 덩어리: 위쪽 구역(lim 위)에 픽셀이 가장 많은 덩어리
    upper = lab[:lim]
    counts = np.bincount(upper.ravel(), minlength=n); counts[0] = 0
    k = int(counts.argmax())
    if counts[k] < 200: return None, None
    w = (lab == k).astype(np.float32) * (mk[:, :, 1] / 255.0)
    rows = np.arange(im.shape[0], dtype=np.float32)
    fade = np.clip((fade_end - rows) / max(1, fade_end - lim), 0, 1)[:, None]
    w *= fade
    core = (lab == k) & (mk[:, :, 1] > 200) & (im[:, :, 3] > 250); core[lim:] = False
    return w, core

def face_lab(path):
    im = load(path + '.webp', 'RGBA'); mk = load(path + '-mask.webp', 'RGB')
    w, core = face_weight(im, mk)
    if core is None or core.sum() < 200: return None
    return np.median(to_lab(im[:, :, :3][core].reshape(-1, 1, 3).astype(np.float32)).reshape(-1, 3), 0)

def apply(path, delta, w):
    im = load(path, 'RGBA').copy()
    if w.shape != im.shape[:2]: w = cv2.resize(w, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_AREA)
    lab = to_lab(im[:, :, :3].astype(np.float32))
    lab += w[:, :, None] * delta[None, None, :]
    rgb = to_rgb(lab)
    sel = w > 0.003
    im[:, :, :3][sel] = rgb[sel]
    return im

ids = sorted(set(os.path.basename(f)[:-len('-run-mid.webp')] for f in glob.glob(os.path.join(D, '*-run-mid.webp'))))
report = []
for b in ids:
    ref = face_lab(os.path.join(D, b + '-run'))
    if ref is None: report.append({'id': b, 'skip': 'run 얼굴 못 찾음'}); continue
    for cut in ['run-mid', 'run2']:
        p = os.path.join(D, f'{b}-{cut}')
        if not os.path.exists(p + '.webp'): continue
        cur = face_lab(p)
        if cur is None: report.append({'id': f'{b}-{cut}', 'skip': '얼굴 못 찾음'}); continue
        delta = (ref - cur).astype(np.float32)
        im = load(p + '.webp', 'RGBA'); mk = load(p + '-mask.webp', 'RGB')
        w, _ = face_weight(im, mk)
        report.append({'id': f'{b}-{cut}', 'delta': [round(float(x), 1) for x in delta]})
        if args.dry: continue
        for suf in ['', '-s']:
            f = p + suf + '.webp'
            if not os.path.exists(f): continue
            if args.backup:
                os.makedirs(args.backup, exist_ok=True)
                shutil.copy2(f, os.path.join(args.backup, os.path.basename(f)))
            Image.fromarray(apply(f, delta, w)).save(f, quality=92, method=6, exact=True)
print(json.dumps(report, ensure_ascii=False))

# -*- coding: utf-8 -*-
"""캐릭터 조립 재료 만들기 (방식 가: 머리 n개 × 몸 m개).

art/캐릭터만들기/몸/<type>-<stage>-<pose>.png  → app/assets/character/body/<id>.png (+ -mask.png, -collar.png)
art/캐릭터만들기/머리/<id>.png                 → app/assets/character/head/<id>.png (+ -mask.png)
그리고 app/character/parts.js(기준점·크기 목록)를 쓴다.

마스크 그림(색 바꾸기용): R=머리카락 또는 상의, G=피부, B=신발. 앱이 이 마스크로 색을 바꾼다.
쓰는 법: 프로젝트 폴더 맨 위에서  python art/캐릭터만들기/도구/build.py
"""
import json, sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageFilter
sys.path.insert(0, str(Path(__file__).parent))
from bg import remove_bg, remove_bg_edge, remove_bg_body

ROOT = Path(__file__).resolve().parents[3]
ART = ROOT / 'art' / '캐릭터만들기'
OUT = ROOT / 'app' / 'assets' / 'character'
BODY_H = 900   # 앱에 넣는 몸 그림 높이
HEAD_H = 560   # 앱에 넣는 머리 그림 높이


def arr(im):
    return np.asarray(im).astype(np.int32)


def skin_mask(a):
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    return (al > 128) & (r > 120) & (r > g + 8) & (g > b) & (r - b > 35) & (r - b < 150) & (g > 70)


def largest(mask, min_ratio=0.0):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=8)
    if n <= 1:
        return np.zeros_like(mask)
    areas = st[1:, cv2.CC_STAT_AREA]
    big = areas.max()
    keep = [i + 1 for i, a_ in enumerate(areas) if a_ >= big * min_ratio] if min_ratio else [int(np.argmax(areas)) + 1]
    return np.isin(lab, keep)


def save_mask(path, r=None, g=None, b=None, shape=None):
    h, w = shape
    z = np.zeros((h, w), np.uint8)
    m = np.dstack([(r * 255).astype(np.uint8) if r is not None else z,
                   (g * 255).astype(np.uint8) if g is not None else z,
                   (b * 255).astype(np.uint8) if b is not None else z])
    _save(Image.fromarray(m, 'RGB'), path)


def _save(img, path):
    """PNG 또는 WebP(움직임 컷, 2026-11-19 2차: 안드로이드 크롬·웹뷰 기준)"""
    if Path(path).suffix == '.webp':
        if Path(path).stem.endswith('-mask'):   # 마스크는 채널이 섞이지 않게 무손실
            img.save(path, 'WEBP', lossless=True, method=4)
        else:
            img.save(path, 'WEBP', quality=86, method=4)
    else:
        img.save(path, optimize=True)


def soft(m, r=1.2):
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))) / 255.0


# ---------------- 몸 ----------------
def process_body(path, bid):
    im = remove_bg_body(path)
    r = BODY_H / im.height
    im = im.resize((round(im.width * r), BODY_H), Image.LANCZOS)
    return analyze_body(im, bid)


def analyze_body(im, bid, ext='png'):
    """배경을 지우고 크기를 맞춘 몸 그림(RGBA)에서 옷깃·마스크를 찾아 앱 재료로 저장한다.
    움직임 컷(몸/움직임/<몸id>@<번호>.png)은 run_cycle.py가 같은 틀로 맞춰 두었으므로 그대로 넣는다."""
    a = arr(im)
    h, w = a.shape[:2]
    al = a[..., 3] > 128
    mx, mn = a[..., :3].max(2), a[..., :3].min(2)
    lum = a[..., :3].mean(2)
    white = al & (mn > 175) & (mx - mn < 40)
    skin = skin_mask(a)
    # 상의(흰 티셔츠): 위쪽 60% 안의 흰 덩어리 중 가장 큰 것
    top_region = np.zeros_like(white); top_region[: int(h * .62)] = True
    shirt = largest(white & top_region)
    # 그늘진 부분까지: 흰 덩어리에서 이어진 무채색(채도 낮음) 중간 밝기
    grayish = al & (mx - mn < 34) & (lum > 95) & top_region & ~skin
    for _ in range(25):
        grown = (cv2.dilate(shirt.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & grayish
        if (grown & ~shirt).sum() == 0: break
        shirt = shirt | grown
    ys, xs = np.where(shirt)
    shirt_top = int(ys.min())          # 어깨 높이
    # 원래 얼굴+목: 어깨선 조금 아래까지의 가장 큰 피부 덩어리. 그 맨 아래(앞 옷깃)가 목의 기준점
    above = np.zeros_like(skin); above[: shirt_top + int(h * .1)] = True
    # 큰 피부 덩어리 가운데 가장 위에 있는 것(팔이 얼굴보다 크게 잡히는 달리기 자세 대비)
    n_, lab_, st_, _ = cv2.connectedComponentsWithStats((skin & above).astype(np.uint8), connectivity=8)
    big_ = st_[1:, cv2.CC_STAT_AREA].max()
    cands_ = [i for i in range(1, n_) if st_[i, cv2.CC_STAT_AREA] >= big_ * 0.25]
    face = lab_ == min(cands_, key=lambda i: st_[i, cv2.CC_STAT_TOP])
    fy, fxs = np.where(face)
    face_top, face_bot = int(fy.min()), int(fy.max())
    face_h = face_bot - face_top
    low_rows = face & (np.arange(h)[:, None] >= face_bot - int(face_h * .06))
    collar_x = float(np.where(low_rows)[1].mean())
    collar_y = face_bot
    ry = collar_y - int(face_h * .12)
    fx = np.where(face[ry])[0]
    neck_w = float(fx.max() - fx.min()) if len(fx) else face_h * .5
    widths = face[face_top: face_top + int(face_h * .6)].sum(1)
    face_w = int(np.percentile(widths, 95))
    # 반바지(남색): 허리 위치 (상반신 자르기용)
    navy = al & (a[..., 2] > a[..., 0] + 15) & (lum < 110)
    nys = np.where(largest(navy).any(1))[0]
    waist_y = int(nys.min()) if len(nys) else int(h * .5)
    # 신발(회색): 아래 25%의 무채색 중간 밝기
    low = np.zeros_like(al); low[int(h * .72):] = True
    shoes = low & al & (mx - mn < 28) & (lum > 95) & (lum < 235) & ~white
    shoes = largest(shoes, 0.2)
    # 머리 지우기 선: 원래 목의 중간쯤 (새 머리의 목이 덮는다)
    cut_y = int(collar_y - face_h * 0.14)
    body = a.copy()
    body[:cut_y, :, 3] = 0
    # 팔이 목 위로 올라온 경우를 대비해 얼굴 덩어리 근처만 지운다
    _save(Image.fromarray(body.astype(np.uint8), 'RGBA'), OUT / 'body' / f'{bid}.{ext}')
    # 옷깃 덮개: 새 머리의 목 밑단을 가리도록 옷깃 근처의 상의를 머리 위에 한 번 더 그린다
    cw = int(neck_w * 1.9)
    x0, x1 = int(collar_x - cw / 2), int(collar_x + cw / 2)
    y0, y1 = collar_y - 2, collar_y + int(h * .05)
    cm = np.zeros((h, w), bool); cm[y0:y1, max(0, x0):x1] = True
    cm &= shirt
    col = a.copy(); col[..., 3] = (soft(cm, 0.8) * 255).astype(np.int32)
    col = Image.fromarray(col.astype(np.uint8), 'RGBA').crop((max(0, x0), y0, x1, y1))
    _save(col, OUT / 'body' / f'{bid}-collar.{ext}')
    save_mask(OUT / 'body' / f'{bid}-mask.{ext}', r=soft(shirt & (np.arange(h)[:, None] >= cut_y)), g=soft(skin & ~shirt & ~shoes & (np.arange(h)[:, None] >= cut_y)), b=soft(shoes), shape=(h, w))
    return dict(**({'ext': ext} if ext != 'png' else {}), w=w, h=h, collar=[round(collar_x, 1), collar_y], faceH=face_h, faceW=face_w, neckW=round(neck_w, 1), cut=cut_y,
                waist=waist_y, top=int(np.where(al.any(1))[0].min()),
                collarPart=dict(x=max(0, x0), y=y0))


# ---------------- 머리 ----------------
def process_head(path, hid):
    im = remove_bg_edge(path)
    r = HEAD_H / im.height
    im = im.resize((round(im.width * r), HEAD_H), Image.LANCZOS)
    a = arr(im)
    h, w = a.shape[:2]
    al = a[..., 3] > 128
    skin = skin_mask(a)
    main = largest(skin)              # 얼굴 (목은 턱 그늘 때문에 떨어져 있을 수 있다)
    ys, xs = np.where(main)
    face_top = int(ys.min())
    # 머리카락: 피부가 아닌 어두운 부분 중 큰 덩어리 + 그 근처의 밝은 결
    lum = a[..., :3].mean(2)
    sat = a[..., :3].max(2) - a[..., :3].min(2)
    dark = al & ~skin & (lum < 120)
    k = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    hair_core = largest(k, 0.12) & dark
    near = cv2.dilate(hair_core.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    hair = hair_core | (near & al & ~skin & (lum < 175) & (sat < 110))
    # 목: 얼굴 가운데 열 근처에서 머리카락이 아닌 불투명 부분의 맨 아래
    cx0 = float(xs.mean())
    band = np.zeros_like(al); band[:, max(0, int(cx0 - w * .1)): int(cx0 + w * .1)] = True
    body_px = al & ~hair & band
    rows = np.where(body_px.sum(1) >= 6)[0]
    neck_y = int(rows.max())
    sel = al & ~hair & (np.arange(h)[:, None] >= neck_y - int(h * .04)) & (np.arange(h)[:, None] <= neck_y)
    sel &= (np.abs(np.arange(w)[None, :] - cx0) < w * .22)
    sx = np.where(sel)[1]
    neck_x = float((np.percentile(sx, 5) + np.percentile(sx, 95)) / 2)
    neck_w = float(np.percentile(sx, 95) - np.percentile(sx, 5))
    face_h = int(neck_y - face_top)
    widths = main[face_top: face_top + int((ys.max() - face_top) * .8)].sum(1)
    face_w = int(np.percentile(widths, 95))
    face = (skin | (al & ~hair & (np.arange(h)[:, None] > ys.max() - 10))) & ~hair   # 얼굴 + 목 (색 바꾸기용)
    # 목 밑단을 부드럽게 (몸의 목과 이어지게)
    fade = int(h * .035)
    out = a.copy()
    for i in range(fade):          # 목(피부)만 흐리게. 머리카락은 그대로
        y = neck_y - i
        out[y, :, 3] = np.where(face[y] & ~hair[y], (out[y, :, 3] * (i / fade)).astype(np.int32), out[y, :, 3])
    out[neck_y + 1:, :, 3] = np.where(hair[neck_y + 1:], out[neck_y + 1:, :, 3], 0)
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(OUT / 'head' / f'{hid}.png', optimize=True)
    save_mask(OUT / 'head' / f'{hid}-mask.png', r=soft(hair, 0.8), g=soft(face, 0.8), shape=(h, w))
    return dict(w=w, h=h, neck=[round(neck_x, 1), neck_y], faceH=face_h, faceW=face_w, neckW=round(neck_w, 1))


# ---------------- 아이템 색 (몸에 입힐 때 쓰는 대표색) ----------------
def item_tint(path):
    a = arr(Image.open(path).convert('RGBA'))
    al = a[..., 3] > 200
    mx, mn = a[..., :3].max(2), a[..., :3].min(2)
    sel = al & (mx - mn > 40) & (mx > 60)
    if sel.sum() < 200:
        sel = al
    c = np.median(a[..., :3][sel], axis=0)
    return '#%02x%02x%02x' % tuple(int(v) for v in c)


def main():
    (OUT / 'body').mkdir(parents=True, exist_ok=True)
    (OUT / 'head').mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    pf = ROOT / 'app' / 'character' / 'parts.json'
    old = json.loads(pf.read_text(encoding='utf-8')) if pf.exists() else {'bodies': {}, 'heads': {}}
    bodies, heads = old.get('bodies', {}), old.get('heads', {})
    for p in sorted((ART / '몸').glob('*.png')):
        if only and p.stem not in only: continue
        bodies[p.stem] = process_body(p, p.stem); print('몸', p.stem, bodies[p.stem]['collar'], bodies[p.stem]['faceW'])
    # 달리기 움직임 컷 (2026-11-19 게임·캐릭터 방): 같은 틀로 맞춘 그림이라 다시 자르지 않는다
    for p in sorted((ART / '몸' / '움직임').glob('*.png')):
        if only and p.stem not in only and p.stem.split('@')[0] not in only: continue
        bodies[p.stem] = analyze_body(Image.open(p).convert('RGBA'), p.stem, 'webp'); print('컷', p.stem, bodies[p.stem]['collar'], bodies[p.stem]['h'])
    if not only or 'heads' in only:   # 머리는 늘 통째로 다시 만든다 (heads.py)
        from heads import build_heads
        heads = build_heads(ART / '머리', OUT / 'head')
    items = ROOT / 'app' / 'assets' / 'items'
    tints = {f.stem: item_tint(f) for f in sorted(items.glob('*.png')) if not f.stem.endswith('-s') and f.stem.split('-')[0] in ('shoes', 'top')}
    data = {'bodies': bodies, 'heads': heads, 'tints': tints}
    pf.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    (ROOT / 'app' / 'character' / 'parts.js').write_text(
        '// build.py가 만든 파일. 손으로 고치지 않는다.\nexport const parts = ' + json.dumps(data, ensure_ascii=False) + ';\n', encoding='utf-8')


def webp_all():
    """앱에 넣은 몸·머리 PNG를 WebP로 바꾸고 PNG는 지운다(2026-11-19 4차: 홈 첫 화면 그림 용량 줄이기).
    그림·옷깃은 손실 품질 86, 색 마스크는 채널이 섞이지 않게 무손실. 좌표(parts.js)는 그대로다."""
    before = after = 0
    for d in (OUT / 'body', OUT / 'head'):
        for p in sorted(d.glob('*.png')):
            before += p.stat().st_size
            q = p.with_suffix('.webp')
            _save(Image.open(p).convert('RGB' if p.stem.endswith('-mask') else 'RGBA'), q)
            after += q.stat().st_size
            p.unlink()
    print(f'WebP: {before / 1e6:.1f}MB → {after / 1e6:.1f}MB')


if __name__ == '__main__':
    if sys.argv[1:] == ['--webp']:
        webp_all()
    else:
        main()
        webp_all()

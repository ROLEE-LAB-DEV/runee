# -*- coding: utf-8 -*-
"""머리 재료 만들기 (build.py가 부른다).

기본 머리: 머리/<헤어>.png. 같은 틀로 잘라 맞추는 변형:
  얼굴 변형  머리/얼굴/<헤어>-f2.png, -f3.png   → 통째로 바꿔 쓰는 머리 그림  head/<헤어>--f2.png
  덧그림     머리/<헤어>-glasses.png, -stubble.png, 머리/액세서리/<헤어>-cap|headband|sunglasses.png
             → 기본 머리와 달라진 픽셀만 남긴 겹침 그림  head/<헤어>.<종류>.png (어느 얼굴 위에나 얹는다)
"""
import shutil
import numpy as np
import cv2
from PIL import Image
from bg import remove_bg_edge

HEAD_H = 560
HEAD_PAD = 0.07
PATCH_TH = {'glasses': 30, 'stubble': 14, 'cap': 30, 'headband': 30, 'sunglasses': 30}
ACCESSORIES = ('cap', 'headband', 'sunglasses')


def _h():
    import build
    return build


def analyze_head(a):
    B = _h()
    h, w = a.shape[:2]
    al = a[..., 3] > 128
    skin = B.skin_mask(a)
    main = B.largest(skin)
    ys, xs = np.where(main)
    lum = a[..., :3].mean(2)
    sat = a[..., :3].max(2) - a[..., :3].min(2)
    dark = al & ~skin & (lum < 120)
    k = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    hair_core = B.largest(k, 0.12) & dark
    near = cv2.dilate(hair_core.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    hair = hair_core | (near & al & ~skin & (lum < 175) & (sat < 110))
    face = (skin | (al & ~hair & (np.arange(h)[:, None] > ys.max() - 10))) & ~hair
    return dict(al=al, skin=skin, main=main, ys=ys, xs=xs, hair=hair, face=face)


def load_head(path, box=None, size=None):
    full = remove_bg_edge(path, crop=False)
    if box is None:
        bb = full.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
        pad = int(max(bb[2] - bb[0], bb[3] - bb[1]) * HEAD_PAD)
        box = (max(0, bb[0] - pad), max(0, bb[1] - pad), min(full.width, bb[2] + pad), min(full.height, bb[3]))
    im = full.crop(box)
    if size is None:
        r = HEAD_H / im.height
        size = (round(im.width * r), HEAD_H)
    im = im.resize(size, Image.LANCZOS)
    return np.asarray(im).astype(np.int32), box


def finish_head(a, an, neck_y, name, out_dir):
    B = _h()
    h = a.shape[0]
    fade = int(h * .035)
    out = a.copy()
    face, hair = an['face'], an['hair']
    for i in range(fade):   # 목(피부)만 흐리게. 머리카락은 그대로
        y = neck_y - i
        out[y, :, 3] = np.where(face[y] & ~hair[y], (out[y, :, 3] * (i / fade)).astype(np.int32), out[y, :, 3])
    out[neck_y + 1:, :, 3] = np.where(hair[neck_y + 1:], out[neck_y + 1:, :, 3], 0)
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(out_dir / f'{name}.png', optimize=True)
    B.save_mask(out_dir / f'{name}-mask.png', r=B.soft(hair, 0.8), g=B.soft(face, 0.8), shape=a.shape[:2])


def process_head(path, hid, out_dir):
    a, box = load_head(path)
    h, w = a.shape[:2]
    an = analyze_head(a)
    al, hair, main, ys, xs = an['al'], an['hair'], an['main'], an['ys'], an['xs']
    face_top = int(ys.min())
    cx0 = float(xs.mean())
    band = np.zeros_like(al); band[:, max(0, int(cx0 - w * .1)): int(cx0 + w * .1)] = True
    rows = np.where((al & ~hair & band).sum(1) >= 6)[0]
    neck_y = int(rows.max())
    sel = al & ~hair & (np.arange(h)[:, None] >= neck_y - int(h * .04)) & (np.arange(h)[:, None] <= neck_y)
    sel &= (np.abs(np.arange(w)[None, :] - cx0) < w * .22)
    sx = np.where(sel)[1]
    neck_x = float((np.percentile(sx, 5) + np.percentile(sx, 95)) / 2)
    neck_w = float(np.percentile(sx, 95) - np.percentile(sx, 5))
    widths = main[face_top: face_top + int((ys.max() - face_top) * .8)].sum(1)
    face_w = int(np.percentile(widths, 95))
    finish_head(a, an, neck_y, hid, out_dir)
    info = dict(w=w, h=h, neck=[round(neck_x, 1), neck_y], faceH=int(neck_y - face_top), faceW=face_w,
                neckW=round(neck_w, 1), faces=['f1'], patches=[])
    return info, a, box


def process_face(path, hid, fid, info, box, out_dir):
    a, _ = load_head(path, box, (info['w'], info['h']))
    finish_head(a, analyze_head(a), info['neck'][1], f'{hid}--{fid}', out_dir)
    info['faces'].append(fid)


def process_patch(path, hid, kind, info, base, box, out_dir):
    B = _h()
    a, _ = load_head(path, box, (info['w'], info['h']))
    h, w = a.shape[:2]
    va, ba = a[..., 3] > 128, base[..., 3] > 128
    diff = np.abs(a[..., :3] - base[..., :3]).max(2)
    m = (va & ba & (diff > PATCH_TH[kind])) | (va & ~ba)
    if kind == 'stubble':   # 얼굴 아래쪽의 피부가 어두워진 곳만 (입술·이는 빼서 다른 얼굴의 입 모양을 덮지 않게)
        an0 = analyze_head(base)
        ys = an0['ys']
        y0 = int(ys.min() + (ys.max() - ys.min()) * .45)
        lb, lv = base[..., :3].mean(2), a[..., :3].mean(2)
        def not_mouth(x):
            r, g, b = x[..., 0], x[..., 1], x[..., 2]
            lips = (r - g > 70)
            teeth = (x[..., :3].min(2) > 185) & (x[..., :3].max(2) - x[..., :3].min(2) < 40)
            inner = x[..., :3].mean(2) < 70
            return ~(lips | teeth | inner)
        # T5(2026-11-19): 수염 자체가 어두워 '입 안(어두운 곳)'으로 잘못 빠졌다 → 입 위치는 기본 머리에서만 찾고, 고친 그림에서는 입술·이만 뺀다
        # 또 T5 피부는 붉은 기가 강해 '입술(r-g>70)' 규칙이 피부 70%를 입술로 잡았다 → 입은 기본 머리의 이·입 안 덩어리를 넓혀서 정한다
        rows = np.arange(h)[:, None] >= y0
        teeth_b = (base[..., :3].min(2) > 185) & (base[..., :3].max(2) - base[..., :3].min(2) < 40)
        inner_b = (base[..., :3].mean(2) < 90) & ~an0['hair']
        mouth = B.largest((teeth_b | inner_b) & rows & ba, 0.2)
        mouth = cv2.dilate(mouth.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))) > 0
        teeth_a = (a[..., :3].min(2) > 185) & (a[..., :3].max(2) - a[..., :3].min(2) < 40)
        nm = ~mouth & ~(cv2.dilate(teeth_a.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
        m = va & ba & (lv < lb - 6) & an0['skin'] & nm & (np.arange(h)[:, None] >= y0)
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
        m &= nm
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    if kind != 'stubble' and m.any():
        m = B.largest(m, 0.03)
    m = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    m &= va
    neck_y = info['neck'][1]
    m[neck_y + 1:] &= ba[neck_y + 1:]
    out = a.copy()
    if kind == 'stubble':   # 수염 그늘을 조금 더 진하게
        pass   # T5: 수염을 또렷하게 다시 그려서 진하게 키우지 않는다(옛 E결은 1.8배). 대신 아래에서 투명도를 낮춰 짧고 옅은 면으로
    STUB_ALPHA = 0.7 if kind == 'stubble' else 1.0
    out[..., 3] = (B.soft(m, 2.0 if kind == 'stubble' else 1.0) * a[..., 3] * STUB_ALPHA).astype(np.int32)
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(out_dir / f'{hid}.{kind}.png', optimize=True)
    an = analyze_head(a)
    hair = an['hair'] & m
    skinm = (an['face'] & m) if kind == 'stubble' else np.zeros_like(m)
    B.save_mask(out_dir / f'{hid}.{kind}-mask.png', r=B.soft(hair, 0.8), g=B.soft(skinm, 0.8), shape=(h, w))
    info['patches'].append(kind)


def build_heads(art_dir, out_dir):
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    heads = {}
    for p in sorted(art_dir.glob('*.png')):
        stem = p.stem
        if stem.endswith(('-glasses', '-stubble')):
            continue
        info, base, box = process_head(p, stem, out_dir)
        for fp in sorted((art_dir / '얼굴').glob(f'{stem}-f*.png')):
            process_face(fp, stem, fp.stem.rsplit('-', 1)[1], info, box, out_dir)
        for kind in ('stubble', 'glasses'):
            if (art_dir / f'{stem}-{kind}.png').exists():
                process_patch(art_dir / f'{stem}-{kind}.png', stem, kind, info, base, box, out_dir)
        for kind in ACCESSORIES:
            if (art_dir / '액세서리' / f'{stem}-{kind}.png').exists():
                process_patch(art_dir / '액세서리' / f'{stem}-{kind}.png', stem, kind, info, base, box, out_dir)
        heads[stem] = info
        print('머리', stem, info['neck'], info['faceW'], info['faces'], info['patches'])
    return heads

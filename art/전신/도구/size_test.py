# -*- coding: utf-8 -*-
"""재킷 그림 용량 줄이기 시험 (2026-11-24): python art/전신/도구/size_test.py → art/전신/재킷/용량시험.json
표본 몇 장으로: 본그림 WebP 품질·알파 품질, 작은 그림 크기·품질, 지도(mask·cloth·zone) 형식을 바꿔 보고
 - 용량(바이트)과 화질 차이를 잰다. 화질 기준: 같은 그림의 '무손실' 합성 원본 대비 PSNR(dB)과 최대 차이, 칠한 결과(머리 애쉬·피부 3 / 옷 배색 노을) 차이."""
import sys, os, io, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import jacket_compose as J
import recolor as R
import cloth as CL
APP = 'app/assets/character/whole/'
IDS = ['slim-long-straight-3-stand', 'f-round-ponytail-2-run', 'round-wavy-short-5-stand', 'f-slim-bob-4-run', 'm-1-run', 'w-5-stand']
res = {'본그림': {}, '작은그림': {}, '지도': {}}


def enc(im, **kw):
    b = io.BytesIO(); im.save(b, 'WEBP', **kw); return b.getvalue()


def psnr(a, b, m):
    d = (a[m].astype(float) - b[m].astype(float)); mse = (d ** 2).mean()
    return 99.0 if mse == 0 else round(10 * np.log10(255 ** 2 / mse), 2), int(np.abs(d).max())


# ── 본그림 ──
refs = {}
for i in IDS:
    pid, st, pose = i.rsplit('-', 2)
    comp, pw, seeds, info, dk, hair_d = J.compose(pid, int(st), pose)
    old = Image.open(f'{APP}{i}.webp')
    can, tf = J.to_app(comp, dk, pose, old.size)
    refs[i] = can
settings = [('q90 알파100 (지금)', dict(quality=90, method=6)), ('q85', dict(quality=85, method=6)), ('q80', dict(quality=80, method=6)), ('q75', dict(quality=75, method=6)),
            ('q85 알파80', dict(quality=85, method=6, alpha_quality=80)), ('q80 알파60', dict(quality=80, method=6, alpha_quality=60)), ('q80 알파40', dict(quality=80, method=6, alpha_quality=40))]
for name, kw in settings:
    sz, ps, mx = [], [], []
    for i, can in refs.items():
        b = enc(can, **kw); sz.append(len(b))
        dec = np.asarray(Image.open(io.BytesIO(b)).convert('RGBA')); ref = np.asarray(can)
        # 회색 바탕에 얹은 모습으로 견준다(앱은 투명 위에 얹음)
        def on_bg(x):
            a = x[..., 3:4] / 255.0; return (x[..., :3] * a + np.array([214, 218, 224]) * (1 - a)).astype(np.uint8)
        m = np.ones(ref.shape[:2], bool)
        p, d = psnr(on_bg(dec), on_bg(ref), m); ps.append(p); mx.append(d)
    res['본그림'][name] = dict(평균바이트=int(np.mean(sz)), PSNR평균=round(float(np.mean(ps)), 2), 최대차이=int(max(mx)))
    print('본그림', name, res['본그림'][name], flush=True)
# ── 작은그림 ──
for name, h, q in [('높이360 q90 (지금)', 360, 90), ('높이360 q80', 360, 80), ('높이360 q75', 360, 75), ('높이300 q80', 300, 80), ('높이240 q80', 240, 80)]:
    sz = []; ps = []
    for i, can in refs.items():
        r = can.resize((round(can.width * h / can.height), h), Image.LANCZOS)
        b = enc(r, quality=q, method=6); sz.append(len(b))
        # 기준: 360 무손실 대비(다른 높이는 360으로 키워서 견줌)
        ref360 = can.resize((round(can.width * 360 / can.height), 360), Image.LANCZOS)
        dec = Image.open(io.BytesIO(b)).convert('RGBA').resize(ref360.size, Image.LANCZOS)
        a = np.asarray(dec).astype(float); bb = np.asarray(ref360).astype(float)
        ps.append(psnr(a[..., :3].astype(np.uint8), bb[..., :3].astype(np.uint8), bb[..., 3] > 128)[0])
    res['작은그림'][name] = dict(평균바이트=int(np.mean(sz)), PSNR평균=round(float(np.mean(ps)), 2))
    print('작은그림', name, res['작은그림'][name], flush=True)
# ── 지도 ──
def paint_diff(i, mk_new, cl_new, zn_new):
    rgba = np.asarray(Image.open(f'{APP}{i}-jacket.webp').convert('RGBA'))
    mk = np.asarray(Image.open(f'{APP}{i}-jacket-mask.webp').convert('RGB')).astype(np.float32) / 255
    cl = np.asarray(Image.open(f'{APP}{i}-jacket-cloth.webp').convert('RGB')).astype(np.float32)
    zn = np.asarray(Image.open(f'{APP}{i}-jacket-zone.webp').convert('RGB')).astype(np.float32)
    lab = cv2.cvtColor(rgba[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)
    def tint(mk_, cl_, zn_):
        o = R.paint(rgba, mk_[..., 0], mk_[..., 1], lab, 'ash', 's3', 's2')
        o = CL.paint(o, cl_, zn_, '노을'); return o
    a = tint(mk, cl, zn); b = tint(mk_new if mk_new is not None else mk, cl_new if cl_new is not None else cl, zn_new if zn_new is not None else zn)
    m = rgba[..., 3] > 128
    d = np.abs(a[..., :3].astype(int) - b[..., :3].astype(int)).max(-1)[m]
    return float(d.mean()), float((d > 6).mean() * 100), int(d.max())
def variant(arr_rgb, kind):
    im = Image.fromarray(arr_rgb, 'RGB'); b = io.BytesIO()
    if kind == '무손실(지금)': im.save(b, 'WEBP', lossless=True, method=6)
    elif kind == '손실 q95': im.save(b, 'WEBP', quality=95, method=6)
    elif kind == '손실 q90': im.save(b, 'WEBP', quality=90, method=6)
    elif kind == '절반 크기 무손실': im.resize((im.width // 2, im.height // 2), Image.BILINEAR).save(b, 'WEBP', lossless=True, method=6)
    elif kind == '절반 크기 손실 q90': im.resize((im.width // 2, im.height // 2), Image.BILINEAR).save(b, 'WEBP', quality=90, method=6)
    elif kind == '6비트 무손실': Image.fromarray(((arr_rgb >> 2) << 2).astype(np.uint8), 'RGB').save(b, 'WEBP', lossless=True, method=6)
    data = b.getvalue(); dec = Image.open(io.BytesIO(data)).convert('RGB')
    if dec.size != im.size: dec = dec.resize(im.size, Image.BILINEAR)
    return len(data), np.asarray(dec)
kinds = ['무손실(지금)', '손실 q95', '손실 q90', '절반 크기 무손실', '절반 크기 손실 q90', '6비트 무손실']
for part, suf in [('mask', 'mask'), ('cloth', 'cloth'), ('zone', 'zone')]:
    for kind in kinds:
        sz, dm, dp, dx = [], [], [], []
        for i in IDS:
            arr = np.asarray(Image.open(f'{APP}{i}-jacket-{suf}.webp').convert('RGB'))
            n, dec = variant(arr, kind); sz.append(n)
            args = {'mask': (dec.astype(np.float32) / 255, None, None), 'cloth': (None, dec.astype(np.float32), None), 'zone': (None, None, dec.astype(np.float32))}[part]
            a, b, c = paint_diff(i, *args); dm.append(a); dp.append(b); dx.append(c)
        res['지도'][f'{part} {kind}'] = dict(평균바이트=int(np.mean(sz)), 칠한결과_평균차이=round(float(np.mean(dm)), 3), 차이6초과_픽셀퍼센트=round(float(np.mean(dp)), 3), 최대차이=int(max(dx)))
        print('지도', part, kind, res['지도'][f'{part} {kind}'], flush=True)
json.dump(res, open('art/전신/재킷/용량시험.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

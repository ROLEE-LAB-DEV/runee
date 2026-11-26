# -*- coding: utf-8 -*-
"""옷 색 맞추기 (2026-11-25): 판 40장의 옷 색 편차(luna low는 단계마다 티 색이 달라짐)를 합성 그림에서 맞춘다.
  python art/전신/도구/kit_colormatch.py measure <키> [...]          편차만 잰다(상의·하의 각각 그림별 중앙 Lab, 전체 중앙에서 얼마나 먼가 ΔE)
  python art/전신/도구/kit_colormatch.py apply <키> [--기준 명세|중앙] [--문턱 4]   편차가 문턱보다 큰 그림의 옷 색을 기준으로 옮김
옷 영역 = -cloth 지도 R(상의)·G(하의)(밝기 가중). 옮기는 법: 영역 안 Lab에서 (기준 − 그림 중앙)을 더하되 L은 같은 폭만 더해 주름 명암은 그대로 둔다.
기준: 중앙 = 320장(그림 단위) 중앙값(기본), 명세 = 명세 base_colors(명세 색이 렌더 색과 다를 때가 많아 기본 아님).
앱 쪽 칠하기 기준값(CLOTH_STATS)은 kit_build.py가 다시 만들어야 하므로 apply 뒤 build를 돌린다."""
import sys, os, json
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kits


def lab_of(rgb): return cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def ids_of(D, key): return sorted(f[:-len(f'-{key}-zone.webp')] for f in os.listdir(D) if f.endswith(f'-{key}-zone.webp'))


def region_medians(D, key, i):
    rgba = np.asarray(Image.open(f'{D}{i}-{key}.webp').convert('RGBA'))
    cl = np.asarray(Image.open(f'{D}{i}-{key}-cloth.webp').convert('RGB')).astype(np.float32) / 255
    lab = lab_of(rgba[..., :3]); out = []
    for ch in (0, 1):
        m = cl[..., ch] > 0.6
        out.append([float(np.median(lab[..., c][m])) for c in range(3)] if m.sum() > 300 else None)
    return rgba, cl, lab, out


def measure(key):
    D = kits.cfg(key)['dir'] + '앱용/'; ids = ids_of(D, key); meds = {i: region_medians(D, key, i)[3] for i in ids}
    res = {}
    for ch, name in ((0, '상의'), (1, '하의')):
        v = {i: m[ch] for i, m in meds.items() if m[ch] is not None}
        if not v: continue
        ref = np.median(np.array(list(v.values())), 0)
        dE = {i: float(np.linalg.norm(np.array(m) - ref)) for i, m in v.items()}
        res[name] = dict(ref=[round(float(x), 1) for x in ref], 평균=round(float(np.mean(list(dE.values()))), 2), 최대=round(max(dE.values()), 2), 문턱넘음=sum(x > 4 for x in dE.values()), 장수=len(dE))
    return res, meds


def apply(key, basis='중앙', thr=4.0):
    C = kits.cfg(key); D = C['dir'] + '앱용/'; res, meds = measure(key)
    refs = {}
    for ch, name in ((0, '상의'), (1, '하의')):
        if name in res: refs[ch] = np.array(res[name]['ref'])
    if basis == '명세' and C['colors']:
        for ch in (0, 1):
            if ch < len(C['colors']): refs[ch] = np.array(C['colors'][ch])
    n = 0
    for i, m in meds.items():
        need = [(ch, refs[ch] - np.array(m[ch])) for ch in (0, 1) if ch in refs and m[ch] is not None and np.linalg.norm(refs[ch] - np.array(m[ch])) > thr]
        if not need: continue
        rgba, cl, lab, _ = region_medians(D, key, i)
        L, A, B = lab[..., 0].copy(), lab[..., 1].copy(), lab[..., 2].copy()
        mk = np.asarray(Image.open(f'{D}{i}-{key}-mask.webp').convert('RGB')).astype(np.float32) / 255
        sk = mk[..., 1] > 0.3
        if sk.sum() > 300:      # 피부 보호: 피부 지도이거나 이 그림 피부 색(Lab 중앙)과 ΔE 6 안인 픽셀은 옮기지 않는다(허벅지 얼룩 방지, 2026-11-25)
            sm = np.array([float(np.median(lab[..., c][sk])) for c in range(3)])
            near = np.linalg.norm(lab - sm[None, None, :], axis=-1) < 6
            prot = cv2.dilate((sk | near).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        else: prot = np.zeros(L.shape, bool)
        for ch, d in need:
            w = cv2.GaussianBlur(cl[..., ch] * (~prot), (3, 3), 0.6)
            L = L + d[0] * w; A = A + d[1] * w; B = B + d[2] * w
        rgb = (np.clip(cv2.cvtColor(np.dstack([np.clip(L, 0, 100), A, B]).astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
        Image.fromarray(np.dstack([rgb, rgba[..., 3]]), 'RGBA').save(f'{D}{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6)
        small = Image.open(f'{D}{i}-{key}-s.webp').size
        Image.fromarray(np.dstack([rgb, rgba[..., 3]]), 'RGBA').resize(small, Image.LANCZOS).save(f'{D}{i}-{key}-s.webp', 'WEBP', quality=80, method=6)
        n += 1
    return n


def main():
    cmd = sys.argv[1]
    if cmd == 'measure':
        for k in sys.argv[2:]:
            r, _ = measure(k); print(k, json.dumps(r, ensure_ascii=False))
    elif cmd == 'apply':
        key = sys.argv[2]; basis = sys.argv[sys.argv.index('--기준') + 1] if '--기준' in sys.argv else '중앙'
        thr = float(sys.argv[sys.argv.index('--문턱') + 1]) if '--문턱' in sys.argv else 4.0
        print(key, '맞춘 그림', apply(key, basis, thr))


if __name__ == '__main__':
    main()

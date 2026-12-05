# -*- coding: utf-8 -*-
"""새 18명의 옷 한 벌을 앱에 넣는다 (2026-12-05 옷 차례, 마른 남성 고침 때 art/점검/마른남성/도구/kit16_finalize.py를 18명용으로).
python -I art/점검/체격별헤어8/도구/kit18_finalize.py <옷키> [--dry] [--사람=a,b,c]
 - 그림: 출시 3벌은 <옷>/앱용-피부고침/, 나머지(재킷·레이스·하프집)는 <옷>/앱용/. 지도(mask·cloth·zone)는 늘 <옷>/앱용/.
 - 앱 저장 규칙: 출시 3벌은 copy-coordi-art.py 규칙(q80·알파60, 지도 4비트), 나머지는 size_apply 규칙(q85·알파80, 지도 5비트). 작은 그림(-s)은 싣지 않는다(noSmall).
 - 안경 조각: 기본 안경 덧그림(<id>-glasses.webp, whole-data.js GLASSES)이 옷 그림의 옷과 겹치는 인물만 옷 자리를 투명하게 해 <id>-<옷>-glasses.webp로(kit_glasses.py와 같은 규칙).
 - 자료: app/character/whole-<옷>.js 의 _IDS에 180개를 더하고 _STATS·_CLOTH_STATS·_BIB·_GLASSES 값을 넣는다(파일은 CRLF 그대로).
   art/전신/<옷>/앱용-최종/ 은 옛 18명이 남은 묵은 폴더라 건드리지 않는다(앱 자료가 기준).
 프로젝트 맨 위에서 실행."""
import sys, os, io, json, re
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
import cloth as CL

KEY = sys.argv[1]; DRY = '--dry' in sys.argv
NEW3 = {'winter-ivory', 'charcoal-sage', 'all-black'}
DIRS = {'winter-ivory': '겨울아이보리', 'charcoal-sage': '차콜세이지', 'all-black': '올블랙', 'jacket': '재킷', 'race': '레이스', 'halfzip': '하프집'}
APP = 'app/assets/character/whole/'
D = f'art/전신/{DIRS[KEY]}/'; S = KEY; P = KEY.upper().replace('-', '_')
PEOPLE = ['round-side-part', 'slim-side-part', 'round-half-bun', 'round-dandy', 'round-as-perm', 'round-two-block', 'slim-half-bun', 'slim-dandy', 'slim-as-perm', 'slim-two-block',
          'f-round-top-bun', 'f-round-braid', 'f-round-hippie-perm', 'f-round-pixie', 'f-slim-top-bun', 'f-slim-braid', 'f-slim-hippie-perm', 'f-slim-pixie']
for _a in sys.argv:      # --사람=a,b,c : 그 인물만(옛 14명 겨울 아이보리 다시 합성 때)
    if _a.startswith('--사람='): PEOPLE = _a.split('=', 1)[1].split(',')
IDS = [f'{p}-{s}-{q}' for p in PEOPLE for s in range(1, 6) for q in ('stand', 'run')]
MAPS = ('mask', 'cloth', 'zone')
JS = f'app/character/whole-{S}.js'


def src_of(i, part):
    n = f'{i}-{S}' + (f'-{part}' if part else '') + '.webp'
    if KEY in NEW3 and part == '': return D + '앱용-피부고침/' + n
    return D + '앱용/' + n


def q(arr, sh):
    v = (((arr.astype(int) >> sh) << sh) + (1 << (sh - 1))).clip(0, 255)
    return np.where(arr == 0, 0, np.where(arr == 255, 255, v)).astype(np.uint8)


def save_app(src, dst, kind):
    im = Image.open(src); b = io.BytesIO()
    if kind in MAPS:
        Image.fromarray(q(np.asarray(im.convert('RGB')), 4 if KEY in NEW3 else 3), 'RGB').save(b, 'WEBP', lossless=True, method=6)
    elif KEY in NEW3:
        im.convert('RGBA').save(b, 'WEBP', quality=80, alpha_quality=60, method=6)
    else:
        im.convert('RGBA').save(b, 'WEBP', quality=85, alpha_quality=80, method=6)
    if not DRY:
        open(dst + '.tmp', 'wb').write(b.getvalue()); os.replace(dst + '.tmp', dst)
    return len(b.getvalue())


def read_js():
    return open(JS, encoding='utf-8', newline='').read()


def patch(t, name, fn):
    m = re.search(r'export const ' + name + r' = (\{.*?\}|\[.*?\]);(\r?\n)', t, re.S)
    if not m: raise SystemExit(f'{JS}에 {name} 없음')
    d = fn(json.loads(m.group(1)))
    return t[:m.start(1)] + json.dumps(d, separators=(',', ':')) + t[m.end(1):]


G = json.loads(re.search(r'export const GLASSES = (\{.*?\});', open('app/character/whole-data.js', encoding='utf-8').read(), re.S).group(1))


def glasses_piece(i):
    """kit_glasses.py와 같은 규칙: 기본 안경 덧그림 자리 안에 옷이 들어오면 옷 자리를 투명하게 한 조각을 만든다"""
    if i not in G: return None
    x, y, w, h = G[i]; x0, y0, x1, y1 = int(x), int(y), int(x + w), int(y + h)
    clm = np.asarray(Image.open(src_of(i, 'cloth')).convert('RGB'))[y0:y1, x0:x1, :2].max(-1) > 40
    if clm.sum() <= 12: return None
    cl = np.asarray(Image.open(src_of(i, 'cloth')).convert('RGB'))[y0:y1, x0:x1, 0].astype(np.float32) / 255
    jac = cv2.dilate(((cl > 0.15) | clm).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)
    g = Image.open(f'{APP}{i}-glasses.webp').convert('RGBA')
    jm = cv2.resize(cv2.GaussianBlur(jac, (5, 5), 1.2), g.size, interpolation=cv2.INTER_AREA)
    ga = np.asarray(g).copy(); ga[..., 3] = (ga[..., 3] * (1 - np.clip(jm * 1.6, 0, 1))).astype(np.uint8)
    if not DRY: Image.fromarray(ga, 'RGBA').save(f'{APP}{i}-{S}-glasses.webp', 'WEBP', lossless=True, method=6)
    return [x, y, w, h]


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    stats, cst, bibs, gl, nobib, total = {}, {}, {}, {}, [], 0
    for i in IDS:
        img = src_of(i, '')
        if not os.path.exists(img): raise SystemExit(f'없음 {img}')
        rgba = np.asarray(Image.open(img).convert('RGBA'))
        mk = np.asarray(Image.open(src_of(i, 'mask')).convert('RGB')).astype(np.float32) / 255
        cl = np.asarray(Image.open(src_of(i, 'cloth')).convert('RGB')).astype(np.float32) / 255
        zn = np.asarray(Image.open(src_of(i, 'zone')).convert('RGB')).astype(np.float32) / 255
        lab = CL.lab_of(rgba[..., :3]); m = mk[..., 0] > 0.5
        stats[i] = [round(float(np.median(lab[..., c][m])), 2) for c in range(3)] if m.any() else [15, 4, 3]
        regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
        cst[i] = [[round(float(np.median(lab[..., c][r > 0.5])), 1) for c in range(3)] if (r > 0.5).any() else None for r in regs]
        b = CL.bib_box((cl * 255).astype(np.uint8), (zn * 255).astype(np.uint8), 'run' if i.endswith('-run') else 'stand')
        if b: bibs[i] = [round(float(v), 1) for v in b]
        else: nobib.append(i)
        total += sum(save_app(src_of(i, part), APP + f'{i}-{S}' + (f'-{part}' if part else '') + '.webp', part or 'img') for part in ('',) + MAPS)
        g = glasses_piece(i)
        if g: gl[i] = g
    t = read_js()
    t = patch(t, P + '_IDS', lambda v: sorted(set(v) | set(IDS)))
    t = patch(t, P + '_STATS', lambda v: {**v, **stats})
    t = patch(t, P + '_CLOTH_STATS', lambda v: {**v, **cst})
    t = patch(t, P + '_BIB', lambda v: {**{k: x for k, x in v.items() if k not in nobib}, **bibs})
    t = patch(t, P + '_GLASSES', lambda v: {**{k: x for k, x in v.items() if k not in IDS}, **gl})
    if not DRY: open(JS, 'w', encoding='utf-8', newline='').write(t)
    print(KEY, '넣음', len(IDS), f'{total / 1e6:.1f}MB', '안경 조각', len(gl), '번호표 없음', len(nobib), '(시험만)' if DRY else '')


if __name__ == '__main__':
    main()

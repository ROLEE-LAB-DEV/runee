# -*- coding: utf-8 -*-
"""옷 한 벌의 마른 남성형 1단계 16장만 앱에 넣는다 (2026-11-29, 마른 남성 고침).
python art/점검/마른남성/도구/kit16_finalize.py <키> [--dry]
 - 새 3벌(winter-ivory·charcoal-sage·all-black): 그림은 <옷>/앱용-피부고침/, 지도는 <옷>/앱용/ → <옷>/앱용-최종/ 에도 넣고, 앱에는 copy-coordi-art.py 규칙(q80·알파60, 지도 4비트)으로.
 - 옛 3벌(race·halfzip): 그림·지도 모두 <옷>/앱용/ → 앱에는 size_apply.py 규칙(q85·알파80, 지도 5비트).
 - jacket: jacket_compose.py가 앱 폴더에 바로 쓴 것 → 같은 자리에서 size_apply 규칙으로 다시 저장.
 자료: app/character/whole-<키>.js (와 새 3벌은 앱용-최종/whole-<키>.js)의 STATS·CLOTH_STATS·BIB·GLASSES 중 이 16개 값만 바꾼다.
 프로젝트 맨 위에서 실행."""
import sys, os, io, json, re, shutil
import numpy as np
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
import cloth as CL
import kits

KEY = sys.argv[1]; DRY = '--dry' in sys.argv
NEW3 = {'winter-ivory', 'charcoal-sage', 'all-black'}
APP = 'app/assets/character/whole/'
HAIRS = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
IDS = [f'slim-{h}-1-{q}' for h in HAIRS for q in ('stand', 'run')]
C = kits.cfg(KEY) if KEY != 'jacket' else dict(dir='art/전신/재킷/', P='JACKET')
D = C['dir']; P = C['P']; S = KEY
MAPS = ('mask', 'cloth', 'zone')


def src_of(i, part):
    """part: '' 그림, 'mask'·'cloth'·'zone' 지도, 'glasses' 안경 조각"""
    n = f'{i}-{S}' + (f'-{part}' if part else '') + '.webp'
    if KEY == 'jacket': return APP + n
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


def patch(path, name, upd, drop=()):
    t = open(path, encoding='utf-8').read()
    m = re.search(r'export const ' + name + r' = (\{.*?\}|\[.*?\]);\n', t, re.S)
    if not m: raise SystemExit(f'{path}에 {name} 없음')
    d = json.loads(m.group(1)); d.update(upd)
    for k in drop: d.pop(k, None)
    if not DRY: open(path, 'w', encoding='utf-8').write(t[:m.start(1)] + json.dumps(d, separators=(',', ':')) + t[m.end(1):])


stats, cst, bibs, nobib = {}, {}, {}, []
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
    # 새 3벌: 앱용-최종에도 같은 이름으로(그림은 피부 고친 것, 지도는 앱용)
    if KEY in NEW3 and not DRY:
        for part in ('',) + MAPS:
            shutil.copy(src_of(i, part), D + '앱용-최종/' + os.path.basename(src_of(i, part)))
    total = sum(save_app(src_of(i, part), APP + os.path.basename(src_of(i, part)), part or 'img') for part in ('',) + MAPS)
    print(i, '머리', stats[i], '번호표' if b else '번호표 없음', f'{total / 1024:.0f}KB')

# 안경 조각: 그 옷 전용 안경 조각(glasses_<키>.json)에 든 16개만 반영
GJ = D + f'glasses_{S}.json'
gl = json.load(open(GJ, encoding='utf-8')) if os.path.exists(GJ) else {}
g16 = {i: v for i, v in gl.items() if i in IDS}
for i in g16:
    src = (APP if KEY == 'jacket' else D + '앱용/') + f'{i}-{S}-glasses.webp'
    if not DRY and os.path.abspath(src) != os.path.abspath(APP + os.path.basename(src)): shutil.copy(src, APP + os.path.basename(src))
    if KEY in NEW3 and not DRY: shutil.copy(src, D + '앱용-최종/' + os.path.basename(src))
gone = [i for i in IDS if i not in g16]
for i in gone:   # 이제 겹치지 않는 안경 조각은 지운다(앱이 기본 안경 조각을 쓴다)
    for p in [APP + f'{i}-{S}-glasses.webp'] + ([D + f'앱용-최종/{i}-{S}-glasses.webp'] if KEY in NEW3 else []):
        if os.path.exists(p) and not DRY: os.remove(p)

jss = [f'app/character/whole-{S}.js'] + ([D + f'앱용-최종/whole-{S}.js'] if KEY in NEW3 else [])
for js in jss:
    patch(js, P + '_STATS', stats); patch(js, P + '_CLOTH_STATS', cst); patch(js, P + '_BIB', bibs, drop=nobib)
    patch(js, P + '_GLASSES', g16, drop=gone)
print(KEY, '끝', '안경 조각', list(g16), '번호표 없음', nobib, '(시험만)' if DRY else '')

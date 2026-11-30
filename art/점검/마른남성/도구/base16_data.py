# 마른 남성형 1단계 16장만 앱 자료를 다시 만든다(recolor.py --app·cloth.py app 을 전체로 돌리지 않으려고).
#  -mask.webp + whole-data.js STATS, whole-cloth.js CLOTH_STATS·BIB 의 그 16개 값만 바꾼다. 프로젝트 맨 위에서 실행.
import sys, os, json, re
import numpy as np
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
from recolor import masks
import cloth as CL
APP = 'app/assets/character/whole'
ids = open('tmp-slimm-app/ids.txt').read().split() if len(sys.argv) < 2 else sys.argv[1:]

def patch(path, name, upd, drop=()):
    t = open(path, encoding='utf-8').read()
    m = re.search(r'export const ' + name + r' = (\{.*?\});\n', t, re.S)
    d = json.loads(m.group(1)); d.update(upd)
    for k in drop: d.pop(k, None)
    t = t[:m.start(1)] + json.dumps(d, separators=(',', ':')) + t[m.end(1):]
    open(path, 'w', encoding='utf-8').write(t)

stats, cstats, bibs, nobib = {}, {}, {}, []
for i in ids:
    rgba = np.asarray(Image.open(f'{APP}/{i}.webp').convert('RGBA'))
    hair, skin, lab = masks(rgba)
    Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(f'{APP}/{i}-mask.webp', 'WEBP', lossless=True, method=6)
    mm = hair > 0.5
    stats[i] = [round(float(np.median(lab[..., c][mm])), 2) for c in range(3)] if mm.any() else [15, 4, 3]
    cl = np.asarray(Image.open(f'{APP}/{i}-cloth.webp').convert('RGB')).astype(np.float32) / 255
    zn = np.asarray(Image.open(f'{APP}/{i}-zone.webp').convert('RGB')).astype(np.float32) / 255
    lb = CL.lab_of(rgba[..., :3])
    regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
    cstats[i] = [[round(float(np.median(lb[..., c][r > 0.5])), 1) for c in range(3)] if (r > 0.5).any() else None for r in regs]
    b = CL.bib_box((cl * 255).astype(np.uint8), (zn * 255).astype(np.uint8), 'run' if i.endswith('-run') else 'stand')
    if b: bibs[i] = [round(float(v), 1) for v in b]
    else: nobib.append(i)
    print(i, stats[i], 'bib' if b else 'bib 없음')
patch('app/character/whole-data.js', 'STATS', stats)
patch('app/character/whole-cloth.js', 'CLOTH_STATS', cstats)
patch('app/character/whole-cloth.js', 'BIB', bibs, drop=nobib)

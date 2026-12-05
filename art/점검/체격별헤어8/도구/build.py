# -*- coding: utf-8 -*-
"""3단계 앱 자료 만들기 — 앱 폴더가 아닌 대기 폴더(art/점검/체격별헤어8/앱용/)에 만든다(4단계 앱 연결 때 옮긴다).
프로젝트 맨 위에서: python art/점검/체격별헤어8/도구/build.py [id ...]
1) key.py: 원본 → 앱용/<id>.webp, <id>-s.webp
2) cloth.py masks: → 앱용/<id>-cloth.webp, <id>-zone.webp
3) 머리·피부 지도: → 앱용/<id>-mask.webp, 자료 STATS / CLOTH_STATS / BIB
4) 안경: 안경원본이 있으면 → 앱용/<id>-glasses.webp, 자료 GLASSES
결과 자료: 앱용/자료.json (PEOPLE·STATS·GLASSES·CLOTH_STATS·BIB, 새 18명 몫만)"""
import sys, os, json, subprocess
import numpy as np
from PIL import Image
sys.path.insert(0, 'art/전신/도구')
from recolor import masks
import cloth as CL
import glasses_build as GB

ROOT = 'art/점검/체격별헤어8'
OUT = f'{ROOT}/앱용'
os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, f'{ROOT}/도구')
from night import SLOT

ids = sys.argv[1:] or sorted(f[:-4] for f in os.listdir(f'{ROOT}/원본') if f.endswith('.png'))
DATA = f'{OUT}/자료.json'
D = json.load(open(DATA, encoding='utf-8')) if os.path.exists(DATA) else {k: {} for k in ('PEOPLE', 'STATS', 'GLASSES', 'CLOTH_STATS', 'BIB')}

subprocess.run([sys.executable, 'art/전신/도구/key.py', f'{ROOT}/원본', OUT] + ids, check=True)
subprocess.run([sys.executable, 'art/전신/도구/cloth.py', 'masks', OUT, OUT] + ids, check=True)

for i in ids:
    rgba = np.asarray(Image.open(f'{OUT}/{i}.webp').convert('RGBA'))
    hair, skin, lab = masks(rgba)
    Image.fromarray(np.dstack([hair * 255, skin * 255, np.zeros_like(hair)]).astype(np.uint8), 'RGB').save(f'{OUT}/{i}-mask.webp', 'WEBP', lossless=True, method=6)
    mm = hair > 0.5
    D['STATS'][i] = [round(float(np.median(lab[..., c][mm])), 2) for c in range(3)] if mm.any() else [15, 4, 3]
    cl = np.asarray(Image.open(f'{OUT}/{i}-cloth.webp').convert('RGB')).astype(np.float32) / 255
    zn = np.asarray(Image.open(f'{OUT}/{i}-zone.webp').convert('RGB')).astype(np.float32) / 255
    lb = CL.lab_of(rgba[..., :3])
    regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
    D['CLOTH_STATS'][i] = [[round(float(np.median(lb[..., c][r > 0.5])), 1) for c in range(3)] if (r > 0.5).any() else None for r in regs]
    b = CL.bib_box((cl * 255).astype(np.uint8), (zn * 255).astype(np.uint8), 'run' if i.endswith('-run') else 'stand')
    if b: D['BIB'][i] = [round(float(v), 1) for v in b]
    else: D['BIB'].pop(i, None)
    print('자료', i, D['STATS'][i], 'bib' if b else 'bib 없음')

# 인물 목록: 넘겨준 인물의 얼굴·수염·피부, 새 머리
sys.path.insert(0, 'app/character')
txt = open('app/character/whole-data.js', encoding='utf-8').read()
CUR = json.loads(txt.split('export const PEOPLE = ', 1)[1].split(';\n', 1)[0])
for nid, slot in SLOT.items():
    p = dict(CUR[slot]); p['hair'] = nid.split('-', 2)[2] if nid.startswith('f-') else nid.split('-', 1)[1]
    D['PEOPLE'][nid] = p

# 안경: glasses_build를 대기 폴더로 돌린다(앱 whole-data.js는 건드리지 않음)
gids = [i for i in ids if os.path.exists(f'{ROOT}/안경원본/{i}.png')]
if gids:
    tmpjs = f'{OUT}/_glasses.js'
    open(tmpjs, 'w', encoding='utf-8').write('export const GLASSES = ' + json.dumps(D['GLASSES']) + ';\n')
    GB.APP, GB.JS = OUT, tmpjs
    GB.build(f'{ROOT}/원본', f'{ROOT}/안경원본', gids)
    D['GLASSES'] = json.loads(open(tmpjs, encoding='utf-8').read().split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])
    os.remove(tmpjs)

json.dump(D, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('끝', len(ids), '장, 안경', len(gids))

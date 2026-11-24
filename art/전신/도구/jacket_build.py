# -*- coding: utf-8 -*-
"""재킷 자료 만들기 (2026-11-23): python art/전신/도구/jacket_build.py  → app/character/whole-jacket.js (손으로 고치지 않는다)
JACKET_IDS / JACKET_STATS(머리 Lab 가운데) / JACKET_CLOTH_STATS / JACKET_BIB / JACKET_GLASSES(따로 만든 안경만; 환경 변수 없이 glasses_jacket.json이 있으면 읽음)"""
import sys, os, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import cloth as CL
APP = 'app/assets/character/whole/'
JS = 'app/character/whole-jacket.js'
GJ = 'art/전신/재킷/glasses_jacket.json'
ids = sorted(f[:-12] for f in os.listdir(APP) if f.endswith('-jacket.webp'))
need = ['-jacket-s.webp', '-jacket-mask.webp', '-jacket-cloth.webp', '-jacket-zone.webp']
ids = [i for i in ids if all(os.path.exists(f'{APP}{i}{n}') for n in need)]
stats, cstats, bibs = {}, {}, {}
for i in ids:
    rgba = np.asarray(Image.open(f'{APP}{i}-jacket.webp').convert('RGBA'))
    mk = np.asarray(Image.open(f'{APP}{i}-jacket-mask.webp').convert('RGB')).astype(np.float32) / 255
    cl = np.asarray(Image.open(f'{APP}{i}-jacket-cloth.webp').convert('RGB')).astype(np.float32) / 255
    zn = np.asarray(Image.open(f'{APP}{i}-jacket-zone.webp').convert('RGB')).astype(np.float32) / 255
    lab = CL.lab_of(rgba[..., :3])
    m = mk[..., 0] > 0.5
    stats[i] = [round(float(np.median(lab[..., c][m])), 2) for c in range(3)] if m.any() else [15, 4, 3]
    regs = [cl[..., 0] * (1 - zn[..., 0]), cl[..., 0] * zn[..., 0], cl[..., 1] * (1 - zn[..., 1]), cl[..., 1] * zn[..., 1], cl[..., 2]]
    row = []
    for r in regs:
        sel = r > 0.5
        row.append([round(float(np.median(lab[..., c][sel])), 1) for c in range(3)] if sel.any() else None)
    cstats[i] = row
    b = CL.bib_box((cl * 255).astype(np.uint8), (zn * 255).astype(np.uint8), 'run' if i.endswith('-run') else 'stand')
    if b: bibs[i] = [round(float(v), 1) for v in b]
gl = json.load(open(GJ, encoding='utf-8')) if os.path.exists(GJ) else {}
with open(JS, 'w', encoding='utf-8') as f:
    f.write('// 높은 깃 러닝 재킷 한 벌 자료 (art/전신/도구/jacket_build.py 가 만든다. 손으로 고치지 않는다)\n')
    f.write('// 그림 app/assets/character/whole/<id>-jacket(.webp|-s|-mask|-cloth|-zone|-glasses). 형식은 whole-data.js·whole-cloth.js의 STATS·CLOTH_STATS·BIB·GLASSES와 같다\n')
    f.write('export const JACKET_IDS = ' + json.dumps(ids, separators=(',', ':')) + ';\n')
    f.write('export const JACKET_STATS = ' + json.dumps(stats, separators=(',', ':')) + ';\n')
    f.write('export const JACKET_CLOTH_STATS = ' + json.dumps(cstats, separators=(',', ':')) + ';\n')
    f.write('export const JACKET_BIB = ' + json.dumps(bibs, separators=(',', ':')) + ';\n')
    f.write('export const JACKET_GLASSES = ' + json.dumps(gl, separators=(',', ':')) + ';\n')
print('재킷', len(ids), '번호표', len(bibs), '안경 따로', len(gl))

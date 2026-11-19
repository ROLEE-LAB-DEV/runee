# -*- coding: utf-8 -*-
"""쉬는 자세 조립 한눈에 (조립시험/쉬는자세-조립.png): 몸 모양 1·2 × 체형 2 × 단계 1~5"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from overview import character, presets, label_grid, ROOT
ps = presets()
la, lb = dict(ps[1][1], build='a'), dict(ps[0][1], build='b')
rows = []
for name, l in (('몸 모양 1', la), ('몸 모양 2', lb)):
    for t in ('round', 'slim'):
        rows.append((f'{name}\n{t}', [(f'{s}단계', character(l, t, s, 'rest')) for s in range(1, 6)]))
label_grid(rows, cell=(200, 320)).save(ROOT / 'art' / '캐릭터만들기' / '조립시험' / '쉬는자세-조립.png')

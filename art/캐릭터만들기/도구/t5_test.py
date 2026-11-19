# -*- coding: utf-8 -*-
"""T5 조립 시험: 머리 2 × 몸 4 (art/캐릭터만들기/T5-조립시험.png)"""
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
import importlib, sheet
from overview import character, label_grid, presets
ps = presets(); base = dict(ps[2][1], eyewear=False, beard=False, face='f1', hairColor='black', skin='s2')
rows = []
for hair in ('short-up', 'ponytail'):
    items = []
    for build, t, s in (('a', 'round', 1), ('a', 'round', 5), ('b', 'slim', 1), ('b', 'slim', 5)):
        items.append((f'{"몸1" if build=="a" else "몸2"} {t} {s}', character(dict(base, hair=hair, build=build), t, s)))
    rows.append((hair, items))
out = Path(sys.argv[1] if len(sys.argv) > 1 else 'art/캐릭터만들기/T5-조립시험.png')
label_grid(rows, cell=(300, 470)).save(out); print(out)

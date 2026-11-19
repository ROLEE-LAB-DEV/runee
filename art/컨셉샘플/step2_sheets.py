# -*- coding: utf-8 -*-
"""둘째 걸음 한눈에: 신호(마른쪽·살찐쪽 전후), 어른 변형, 상위 8 달리기 작게"""
import sys
from pathlib import Path
from sheets import grid, NAMES, D
TOP = ['S1', 'S4', 'S5', 'S7', 'S12', 'S25', 'S20', 'S21']
cells = []
for s in TOP:
    cells += [(f'{s} {NAMES[s]} 마른쪽(처음 지시)', D / f'{s}-마른쪽.png'), (f'{s} 마른쪽(자세·혈색 신호)', D / f'{s}-마른쪽-신호.png')]
grid(cells, 4, 440, 293, '한눈에-마른쪽-신호.png')
cells = []
for s in TOP:
    cells += [(f'{s} {NAMES[s]} 살찐쪽(처음 지시)', D / f'{s}-살찐쪽.png'), (f'{s} 살찐쪽(자세·혈색 신호)', D / f'{s}-살찐쪽-신호.png')]
grid(cells, 4, 440, 293, '한눈에-살찐쪽-신호.png')
cells = []
for s in ['S4', 'S7', 'S12']:
    cells += [(f'{s} {NAMES[s]} 기준', D / f'{s}-기준.png'), (f'{s} 어른 변형', D / f'{s}-어른.png')]
grid(cells, 2, 600, 400, '한눈에-어른.png')

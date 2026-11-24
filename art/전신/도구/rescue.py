# -*- coding: utf-8 -*-
# 저장 실패한 그림을 Codex 원본 폴더에서 복사: python art/전신/도구/rescue.py <로그폴더> <원본폴더> id...
import sys, re, os, shutil
L, O = sys.argv[1], sys.argv[2]
for j in sys.argv[3:]:
    dst = os.path.join(O, j + '.png')
    if os.path.exists(dst): continue
    t = open(os.path.join(L, j + '-답.txt'), encoding='utf-8', errors='ignore').read()
    m = re.findall(r'generated_images\W+([0-9a-f-]+)\W+(exec-[0-9a-f-]+\.png)', t)
    if not m: print('못 찾음', j); continue
    src = os.path.join(os.path.expanduser('~'), '.codex', 'generated_images', m[-1][0], m[-1][1])
    shutil.copy(src, dst); print('복사', j)

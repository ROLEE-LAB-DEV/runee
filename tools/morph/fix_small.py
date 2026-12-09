"""작은 그림(-s)을 다시 만든다(build.py가 너비를 반올림으로 만들던 첫 판을 고친 뒤 한 번 돌린다. 같은 입력이면 같은 출력).
기준 그림 그대로인 L은 원본 -s를 복사하고, 계산한 L은 out 본 그림을 (너비//3, 360)으로 줄인다."""
import os, sys, json, glob, shutil
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
import morphlib as M

n = 0
for fp in sorted(glob.glob(os.path.join(M.OUT, 'rows', '*.json'))):
    for r in json.load(open(fp, encoding='utf-8'))['rows']:
        if r['kit'] != 'default':
            continue
        base = f"{r['person']}-L{r['L']}-{r['pose']}"
        dst = os.path.join(M.OUT, 'out', 'whole', base + '-s.webp')
        src_s = os.path.join(M.WHOLE, M.fname(r['person'], r['used_a'], r['pose'], '', '-s'))
        if not os.path.exists(os.path.join(M.WHOLE, M.fname(r['person'], 1, r['pose'], '', '-s'))):
            continue
        if r['used_a'] == r['used_b'] or r['t_used'] == 0.0:
            shutil.copyfile(src_s, dst)
        else:
            im = Image.open(os.path.join(M.OUT, 'out', 'whole', base + '.webp')).convert('RGBA')
            im.resize((max(1, im.width // 3), 360), Image.LANCZOS).save(dst, 'WEBP', quality=90, method=4)
        n += 1
print('작은 그림', n, '장')

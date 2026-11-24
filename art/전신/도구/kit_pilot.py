# -*- coding: utf-8 -*-
# 싱글렛 시범 합성: python art/전신/도구/kit_pilot.py → art/전신/싱글렛시범/{합성,점검,비교판}
import sys, os, json, random
sys.path.insert(0, 'art/전신/도구')
import numpy as np, cv2
from PIL import Image, ImageDraw
import kit_compose as K
from key import key
D = 'art/전신/싱글렛시범/'
for d in ('합성', '점검', '비교판'): os.makedirs(D + d, exist_ok=True)
DELTA = float(os.environ.get('DELTA', '0.10'))
CASES = [('f-round-long-straight', 1, 'run', 'f-round-1-run', 'f-round-buzz-1-run'),
         ('slim-short-up', 5, 'stand', 'slim-5-stand', 'slim-buzz-5-stand'),
         ('w', 5, 'run', 'f-slim-5-run', 'f-slim-buzz-5-run')]
info = {}
for pid, st, pose, plate, src in CASES:
    i = f'{pid}-{st}-{pose}'
    comp, pw, inf, dk, hair_d, _ = K.compose(pid, st, pose, f'{D}판원본/{plate}.png', f'art/전신/원본-32/{src}.png', DELTA)
    Image.fromarray(comp, 'RGBA').save(f'{D}합성/{i}.png')
    info[i] = inf; print(i, inf, flush=True)
json.dump(info, open(D + '점검/시범-값.json', 'w'), indent=1)

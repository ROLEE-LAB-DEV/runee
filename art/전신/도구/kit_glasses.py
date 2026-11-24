# -*- coding: utf-8 -*-
"""재킷과 겹치는 안경 덧그림만 따로 만든다 (2026-11-23): python art/전신/도구/jacket_glasses.py
기존 안경 덧그림(<id>-glasses.webp, 얼굴 둘레 조각)이 깃(재킷 윗부분) 위까지 덮는 인물만, 깃 자리를 투명하게 해서 <id>-jacket-glasses.webp로 저장하고
art/전신/재킷/glasses_jacket.json에 자리 [x,y,w,h](기존과 같음)를 적는다. jacket_build.py가 이 json을 JACKET_GLASSES로 내보낸다."""
import json, os
import numpy as np, cv2
from PIL import Image
import sys
KIT = sys.argv[1]
K = {'race': dict(dir='art/전신/레이스/', suf='race'), 'halfzip': dict(dir='art/전신/하프집/', suf='halfzip')}[KIT]
SUF = K['suf']; OUTD = K['dir'] + '앱용/'
t = open('app/character/whole-data.js', encoding='utf-8').read()
G = json.loads(t.split('export const GLASSES = ', 1)[1].split(';\n', 1)[0])
A = 'app/assets/character/whole/'
out = {}
for i, (x, y, w, h) in G.items():
    jp = f'{OUTD}{i}-{SUF}.webp'
    if not os.path.exists(jp): continue
    x0, y0, x1, y1 = int(x), int(y), int(x + w), int(y + h)
    j = np.asarray(Image.open(jp).convert('RGBA')).astype(int)[y0:y1, x0:x1]
    b = np.asarray(Image.open(f'{A}{i}.webp').convert('RGBA')).astype(int)[y0:y1, x0:x1]
    diff = (np.abs(j[..., :3] - b[..., :3]).max(-1) > 40) & (j[..., 3] > 200) & (b[..., 3] > 200)
    clm = np.asarray(Image.open(f'{OUTD}{i}-{SUF}-cloth.webp').convert('RGB'))[y0:y1, x0:x1, :2].max(-1) > 40
    navy = clm          # 옷이 안경 조각 안에 들어올 때만(머리·얼굴 가장자리 반올림 차이는 겹침이 아니다)
    if navy.sum() <= 12: continue
    cl = np.asarray(Image.open(f'{OUTD}{i}-{SUF}-cloth.webp').convert('RGB'))[y0:y1, x0:x1, 0].astype(np.float32) / 255
    jac = cv2.dilate(((cl > 0.15) | navy).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)
    g = Image.open(f'{A}{i}-glasses.webp').convert('RGBA')
    jm = cv2.resize(cv2.GaussianBlur(jac, (5, 5), 1.2), g.size, interpolation=cv2.INTER_AREA)
    ga = np.asarray(g).copy()
    ga[..., 3] = (ga[..., 3] * (1 - np.clip(jm * 1.6, 0, 1))).astype(np.uint8)
    Image.fromarray(ga, 'RGBA').save(f'{OUTD}{i}-{SUF}-glasses.webp', 'WEBP', lossless=True, method=6)
    out[i] = [x, y, w, h]
json.dump(out, open(K['dir'] + f'glasses_{SUF}.json', 'w', encoding='utf-8'), separators=(',', ':'))
print('안경 따로', len(out), list(out))

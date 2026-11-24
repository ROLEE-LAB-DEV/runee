# -*- coding: utf-8 -*-
# 재킷 점검 그림: python art/전신/도구/jacket_view.py <출력 png> <id ...>  (각 id: 기존 | 재킷 | 칠한 지도(상의 빨강·반바지 초록·신발 파랑))
import sys
import numpy as np
from PIL import Image
A='app/assets/character/whole/'
out=sys.argv[1]; ids=sys.argv[2:]
tiles=[]
for i in ids:
    row=[]
    base=Image.open(f'{A}{i}.webp').convert('RGBA'); j=Image.open(f'{A}{i}-jacket.webp').convert('RGBA')
    cl=np.asarray(Image.open(f'{A}{i}-jacket-cloth.webp').convert('RGB')).astype(float)/255
    mk=np.asarray(Image.open(f'{A}{i}-jacket-mask.webp').convert('RGB')).astype(float)/255
    ja=np.asarray(j).astype(float)
    vis=ja[...,:3]*0.45
    vis=vis+np.stack([cl[...,0]*200,cl[...,1]*200,cl[...,2]*200],-1)*0.7
    vis=vis+np.stack([mk[...,0]*0,mk[...,1]*0,mk[...,1]*0],-1)
    vis=np.clip(vis,0,255).astype(np.uint8)
    for im in (base,j,Image.fromarray(vis).convert('RGBA')):
        bg=Image.new('RGBA',im.size,(214,218,224,255)); bg.alpha_composite(im); row.append(bg.convert('RGB'))
    tiles.append(row)
W=sum(t.width for t in tiles[0]); 
sheet=Image.new('RGB',(max(sum(t.width for t in r) for r in tiles),sum(r[0].height for r in tiles)),(255,255,255))
y=0
for r in tiles:
    x=0
    for t in r: sheet.paste(t,(x,y)); x+=t.width
    y+=r[0].height
sheet.save(out)

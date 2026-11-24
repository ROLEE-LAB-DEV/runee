# -*- coding: utf-8 -*-
# 머리·깃 1:1 점검판: python art/전신/도구/jacket_heads.py → art/전신/재킷/점검/머리깃-<몸조합>.jpg (열 = 1~5단계 서기·달리기 10, 행 = 인물 8)
import os, sys, numpy as np
from PIL import Image
KIT=sys.argv[1]; K={'race':dict(dir='art/전신/레이스/',suf='race'),'halfzip':dict(dir='art/전신/하프집/',suf='halfzip')}[KIT]; SUF=K['suf']
A=K['dir']+'앱용/'; O=K['dir']+'점검/'
CW,CH=260,330
def crop(i):
    im=Image.open(f'{A}{i}-{SUF}.webp').convert('RGBA'); a=np.asarray(im)[...,3]>127
    ys,xs=np.nonzero(a); top=ys.min()
    mk=np.asarray(Image.open(f'{A}{i}-{SUF}-mask.webp').convert('RGB'))
    sy,sx=np.nonzero(mk[...,1]>127); sy=sy[sy<top+330]; 
    sk=np.asarray(Image.open(f'{A}{i}-{SUF}-mask.webp').convert('RGB'))[...,1]>127
    yy,xx=np.nonzero(sk[:top+330]); cx=int(np.median(xx)) if len(xx) else im.width//2
    box=(cx-CW//2,top-5,cx+CW//2,top-5+CH)
    bg=Image.new('RGBA',(CW,CH),(214,218,224,255)); bg.alpha_composite(im.crop(box)); return bg.convert('RGB')
ids=sorted({f[:-len(f'-1-stand-{SUF}.webp')] for f in os.listdir(A) if f.endswith(f'-1-stand-{SUF}.webp')})
for b in ('slim','round','f-slim','f-round'):
    ps=[p for p in ids if (p.startswith(b+'-') or (b=='round' and p=='m') or (b=='f-slim' and p=='w')) and not (b in('slim','round') and p.startswith('f-'))]
    sh=Image.new('RGB',(CW*10,CH*len(ps)))
    for r,p in enumerate(ps):
        for st in range(1,6):
            for k,q in enumerate(('stand','run')):
                sh.paste(crop(f'{p}-{st}-{q}'),(((st-1)*2+k)*CW,r*CH))
    sh.save(f'{O}머리어깨-{b}.jpg',quality=86); print(b,len(ps))

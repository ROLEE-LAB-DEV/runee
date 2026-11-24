# -*- coding: utf-8 -*-
# 인물별 모음표: python art/전신/도구/jacket_sheet.py [인물 ...] → art/전신/재킷/모음표/<인물>.jpg (위 서기 1~5단계, 아래 달리기 1~5단계, 재킷 그림, 회색 바탕)
import sys, os
from PIL import Image
KIT=sys.argv[1]; sys.argv=[sys.argv[0]]+sys.argv[2:]; K={'race':dict(dir='art/전신/레이스/',suf='race'),'halfzip':dict(dir='art/전신/하프집/',suf='halfzip')}[KIT]; SUF=K['suf']
A=K['dir']+'앱용/'; O=K['dir']+'모음표/'; os.makedirs(O,exist_ok=True)
ids=sys.argv[1:] or sorted({f[:-len(f'-1-stand-{SUF}.webp')] for f in os.listdir(A) if f.endswith(f'-1-stand-{SUF}.webp')})
S=0.5
for p in ids:
    rows=[]
    for q in ('stand','run'):
        ims=[]
        for st in range(1,6):
            f=f'{A}{p}-{st}-{q}-{SUF}.webp'
            im=Image.open(f).convert('RGBA'); im=im.resize((round(im.width*S),round(im.height*S)),Image.LANCZOS); ims.append(im)
        rows.append(ims)
    cw=[max(rows[0][k].width,rows[1][k].width) for k in range(5)]
    h=rows[0][0].height
    sheet=Image.new('RGBA',(sum(cw),h*2),(214,218,224,255))
    for r,ims in enumerate(rows):
        x=0
        for k,im in enumerate(ims):
            sheet.alpha_composite(im,(x+(cw[k]-im.width)//2,r*h)); x+=cw[k]
    sheet.convert('RGB').save(f'{O}{p}.jpg',quality=84)
print('모음표',len(ids))

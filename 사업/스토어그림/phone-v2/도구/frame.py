from PIL import Image, ImageDraw, ImageFont
import os
R='tmp/store-v2/raw/'; O='사업/스토어그림/phone-v2/'
FONT='C:/Windows/Fonts/NotoSansKR-VF.ttf'
def font(sz,w=800):
    f=ImageFont.truetype(FONT,sz)
    try: f.set_variation_by_axes([w])
    except Exception as e: print('axis',e)
    return f
shots=[
 ('1','body-round-b.png','첫 달리기부터 모습이 바뀌어요'),
 ('2','run.png','오늘 달린 길을 내 러너가'),
 ('3','share-h700.png','그림·영상으로 바로 보내기'),
 ('4','growth-slim-a.png','달린 만큼 9단계로 자라요'),
 ('5','battle.png','키운 러너로 한 판'),
 ('6','wardrobe.png','갈아입히고 함께 달리기'),
 ('7','gift-b-h700.png','달린 날의 완주 선물'),
]
def bg():
    im=Image.new('RGB',(1080,1920)); px=im.load(); d=ImageDraw.Draw(im)
    for y in range(1920):
        t=y/1919; c=(round(30+(59-30)*t),round(24+(31-24)*t),round(66+(95-66)*t)); d.line([(0,y),(1080,y)],fill=c)
    return im
for n,f,title in shots:
    im=bg(); d=ImageDraw.Draw(im)
    scr=Image.open(R+f).convert('RGB'); fill=scr.getpixel((5,scr.height-300))
    PW,PH=1008,1669
    if scr.height!=PH:
        k=PH/scr.height; s2=scr.resize((round(scr.width*k),PH),Image.LANCZOS)
        scr=Image.new('RGB',(PW,PH),scr.getpixel((3,3))); scr.paste(s2,((PW-s2.width)//2,0))
    else: scr=scr.crop((0,0,PW,PH))
    mask=Image.new('L',(PW,PH),0); ImageDraw.Draw(mask).rounded_rectangle((0,0,PW-1,PH-1),radius=56,fill=255)
    im.paste(scr,(36,215),mask)
    sz=84
    while True:
        ft=font(sz); w=d.textlength(title,font=ft)
        if w<=960: break
        sz-=2
    d.text((540,118),title,font=ft,fill=(255,255,255),anchor='mm')
    im.save(O+n+'.png',optimize=True); print(n,sz,os.path.getsize(O+n+'.png')//1024,'KB')

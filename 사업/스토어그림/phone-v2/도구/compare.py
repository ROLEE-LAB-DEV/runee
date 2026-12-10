from PIL import Image, ImageDraw, ImageFont
import glob
FONT='C:/Windows/Fonts/malgunbd.ttf'
S='사업/스토어그림/'
def row(folder,n):
    return [Image.open(f'{S}{folder}/{i}.png').convert('RGB') for i in range(1,n+1)]
old=row('phone',7); new=row('phone-v2',len(glob.glob(S+'phone-v2/*.png')))
w=224; h=round(1920*w/1080); gap=4; lab=44
Wd=max(len(old),len(new))*(w+gap)+gap
im=Image.new('RGB',(Wd,2*(h+lab)+gap),(20,20,24)); d=ImageDraw.Draw(im); f=ImageFont.truetype(FONT,24)
for r,(name,ims) in enumerate([('옛 판 (12-03, 7장)',old),('새 판 (12-10, 정식 판 모양, %d장)'%len(new),new)]):
    y0=r*(h+lab+gap); d.text((gap+4,y0+8),name,font=f,fill=(255,255,255))
    for i,m in enumerate(ims): im.paste(m.resize((w,h),Image.LANCZOS),(gap+i*(w+gap),y0+lab))
im.save(S+'phone-v2/견줌판-옛7장-새판.jpg',quality=85); print(im.size)

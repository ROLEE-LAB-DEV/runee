# 16장 견줌판: 헤어 8 칸, 줄 = 지금 서기 / 새 서기 / 지금 달리기 / 새 달리기
import sys
from PIL import Image, ImageDraw, ImageFont
H=['short-up','side-part','short-curly','buzz','ponytail','bob','long-straight','wavy-short']
rows=[('지금 서기','cur-{}-stand.png'),('새 서기','new-{}-stand.png'),('지금 달리기','cur-{}-run.png'),('새 달리기','new-{}-run.png')]
w,h=300,450; f=ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf",24)
img=Image.new('RGB',(150+w*8,40+h*len(rows)),(236,236,232)); d=ImageDraw.Draw(img)
for c,x in enumerate(H): d.text((150+c*w+10,6),x,fill=(40,40,40),font=f)
for r,(lab,p) in enumerate(rows):
    d.text((8,40+r*h+h//2),lab,fill=(30,30,30),font=f)
    for c,x in enumerate(H): img.paste(Image.open(p.format(x)).convert('RGB').resize((w,h)),(150+c*w,40+r*h))
img.save(sys.argv[1]); print(img.size)

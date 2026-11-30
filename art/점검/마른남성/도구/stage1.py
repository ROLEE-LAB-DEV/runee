# 단계 하나에서 헤어 8가지 남성형/여성형 마른 체형 나란히. python stage1.py 출력 단계 자세
import sys
from PIL import Image, ImageDraw, ImageFont
W = r"C:\Users\user\Documents\runee\app\assets\character\whole"
out, st, pose = sys.argv[1], sys.argv[2], sys.argv[3]
H = 420
font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 22)
hairs = ['short-up','side-part','short-curly','buzz','ponytail','bob','long-straight','wavy-short']
rows = [('마른 남성형', [f'slim-{h}' for h in hairs]), ('마른 여성형', [('w' if h=='ponytail' else f'f-slim-{h}') for h in hairs])]
cw = 230
img = Image.new('RGB', (150 + cw*8, 50 + 2*(H+20)), (236,236,232)); d = ImageDraw.Draw(img)
d.text((10, 10), f"{st}단계 {'서기' if pose=='stand' else '달리기'}", fill=(30,30,30), font=font)
for c,h in enumerate(hairs): d.text((150+c*cw+10, 10), h, fill=(60,60,60), font=font)
for r,(label,ids) in enumerate(rows):
    y = 50 + r*(H+20); d.text((10, y+H//2), label, fill=(30,30,30), font=font)
    for c,pid in enumerate(ids):
        im = Image.open(fr"{W}\{pid}-{st}-{pose}.webp").convert('RGBA'); im = im.resize((round(im.width*H/im.height), H), Image.LANCZOS)
        img.paste(im, (150+c*cw+(cw-im.width)//2, y), im)
img.save(out); print(out)

# 앱에 든 옷 6벌 × 마른 남성형 1단계(헤어 8) 모음판. python kit_board.py <stand|run> <출력.png>
import sys
from PIL import Image, ImageDraw, ImageFont
A='app/assets/character/whole/'; pose, out = sys.argv[1], sys.argv[2]
H=['short-up','side-part','short-curly','buzz','ponytail','bob','long-straight','wavy-short']
K=['','race','halfzip','jacket','winter-ivory','charcoal-sage','all-black']
h=330; cw=260 if pose=='run' else 150
f=ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf",20)
img=Image.new('RGB',(130+cw*8,30+h*len(K)),(232,232,226)); d=ImageDraw.Draw(img)
for c,x in enumerate(H): d.text((130+c*cw+4,4),x,fill=(40,40,40),font=f)
for r,k in enumerate(K):
    d.text((6,30+r*h+h//2),k or '기본',fill=(30,30,30),font=f)
    for c,x in enumerate(H):
        im=Image.open(A+f'slim-{x}-1-{pose}'+(f'-{k}' if k else '')+'.webp').convert('RGBA'); im=im.resize((round(im.width*h/im.height),h),Image.LANCZOS)
        img.paste(im,(130+c*cw+(cw-im.width)//2,30+r*h),im)
img.save(out); print(out,img.size)

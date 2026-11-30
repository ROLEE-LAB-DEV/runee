# 시안 견줌판: 줄 = 지금 마른 남성형 / 시안 / 지금 마른 여성형(기준선), 칸 = 1·3·5단계 서기 (초록 바탕 원본, 같은 틀)
from PIL import Image, ImageDraw, ImageFont
import os
O = r"C:\Users\user\Documents\runee\art\전신\원본-32"
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 28)
rows = [('지금\n마른 남성형', [fr"{O}\slim-short-up-{s}-stand.png" for s in (1,3,5)]),
        ('시안\n마른 남성형', [fr"{D}\시안-마른남성-short-up-{s}-stand.png" for s in (1,3,5)]),
        ('지금\n마른 여성형\n(기준선)', [fr"{O}\f-slim-short-up-{s}-stand.png" for s in (1,3,5)]),
        ('지금\n둥근 남성형', [fr"{O}\..\시범-2026-11-22\원본-B\m-{s}-stand.png" for s in (1,3,5)])]
w, h = 400, 600
img = Image.new('RGB', (190 + 3*w, 50 + len(rows)*h), (236,236,232)); d = ImageDraw.Draw(img)
for c, s in enumerate((1,3,5)): d.text((190 + c*w + w//2 - 40, 10), f'{s}단계', fill=(40,40,40), font=font)
for r, (lab, fs) in enumerate(rows):
    y = 50 + r*h; d.multiline_text((10, y + h//2 - 50), lab, fill=(30,30,30), font=font)
    for c, f in enumerate(fs):
        im = Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS); img.paste(im, (190 + c*w, y))
img.save(os.path.join(D, '견줌판-시안-1·3·5단계.png')); print('ok', img.size)

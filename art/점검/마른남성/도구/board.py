# 견줌판: 줄 = 인물, 칸 = 단계 1~5. python board.py 출력.png 제목 인물1 인물2 ... [--pose stand]
import sys
from PIL import Image, ImageDraw, ImageFont
W = r"C:\Users\user\Documents\runee\app\assets\character\whole"
out, title, *people = sys.argv[1:]
pose = 'stand'
if '--pose' in people:
    i = people.index('--pose'); pose = people[i+1]; del people[i:i+2]
H = 540
font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 26)
rows = []
for p in people:
    label, pid = p.split('=') if '=' in p else (p, p)
    ims = []
    for s in range(1, 6):
        if pid.endswith('.png') or pid.endswith('.webp'):
            break
        im = Image.open(f"{W}\{pid}-{s}-{pose}.webp").convert('RGBA')
        im = im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
        ims.append(im)
    rows.append((label, ims))
cw = max(im.width for _, ims in rows for im in ims) + 20
img = Image.new('RGB', (200 + cw * 5, 60 + len(rows) * (H + 20)), (236, 236, 232))
d = ImageDraw.Draw(img)
d.text((10, 14), title, fill=(30, 30, 30), font=font)
for s in range(5):
    d.text((200 + s * cw + cw // 2 - 30, 14), f"{s+1}단계", fill=(60, 60, 60), font=font)
for r, (label, ims) in enumerate(rows):
    y = 60 + r * (H + 20)
    d.multiline_text((10, y + H // 2 - 30), label.replace('/', '\n'), fill=(30, 30, 30), font=font)
    for s, im in enumerate(ims):
        img.paste(im, (200 + s * cw + (cw - im.width) // 2, y), im)
img.save(out)
print(out, img.size)

# 완성-조립비교.png: 캡처/<조립|완성>-full-<이름>.png (full.html이 만든다) → 품질올리기/완성-조립비교.png
import os
from PIL import Image, ImageDraw, ImageFont
Q = os.path.join(os.path.dirname(__file__), '..', '품질올리기')
font = ImageFont.truetype('malgun.ttf', 18); small = ImageFont.truetype('malgun.ttf', 14)
names = ['short-up-round', 'ponytail-fslim', 'bob-slim', 'wavy-fround-갈색', 'buzz-round-회색']
CW, H = 260, 520
sheet = Image.new('RGB', (90 + CW * len(names), 40 + (H + 10) * 2 + (CW + 10) * 2), (246, 240, 232)); dr = ImageDraw.Draw(sheet)
dr.text((10, 4), '홈 크기(260, 3배 픽셀) — 위: 조립 v2 / 아래: 한 장 완성(나). 맨 아래 두 줄은 얼굴·목 확대', fill=(50, 40, 30), font=font)
for c, n in enumerate(names): dr.text((90 + c * CW, 26), n, fill=(90, 70, 60), font=small)
for r, m in enumerate(['조립', '완성']):
    dr.text((10, 40 + r * (H + 10) + H // 2), m, fill=(50, 40, 30), font=font)
    dr.text((10, 40 + 2 * (H + 10) + r * (CW + 10) + CW // 2), m, fill=(50, 40, 30), font=font)
    for c, n in enumerate(names):
        full = Image.open(os.path.join(Q, '캡처', f'{m}-full-{n}.png')).convert('RGBA')
        im = full.resize((int(full.width * H / full.height), H), Image.LANCZOS)
        bg = Image.new('RGBA', (CW - 6, H), (255, 236, 220, 255)); bg.alpha_composite(im, ((CW - 6 - im.width) // 2, 0))
        sheet.paste(bg.convert('RGB'), (90 + c * CW, 44 + r * (H + 10)))
        w, h = full.size
        cr = full.crop((int(w * .1), int(h * .13), int(w * .9), int(h * .13) + int(w * .8))).resize((CW - 6, CW - 6), Image.LANCZOS)
        bg = Image.new('RGBA', cr.size, (255, 236, 220, 255)); bg.alpha_composite(cr)
        sheet.paste(bg.convert('RGB'), (90 + c * CW, 44 + 2 * (H + 10) + r * (CW + 10)))
sheet.save(os.path.join(Q, '완성-조립비교.png')); print(sheet.size)

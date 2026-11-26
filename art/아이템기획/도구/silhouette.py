# -*- coding: utf-8 -*-
# 윤곽 구별 시험판 (2026-11-24 기획 방): python art/아이템기획/도구/silhouette.py [키 ...]
#   시안판과 같은 13벌을 단색 그림자로 높이 110px에 세운다 → art/아이템기획/윤곽시험.png
#   위 줄: 단색 그림자(윤곽만), 아래 줄: 같은 크기 컬러. 새 옷은 기존 옷과 이 판에서 구별돼야 한다(design/A9 3-4).
import sys, importlib.util
from PIL import Image, ImageDraw, ImageFont
spec = importlib.util.spec_from_file_location('board', 'art/아이템기획/도구/board.py')
src = open('art/아이템기획/도구/board.py', encoding='utf-8').read().split('F = ')[0]  # ROWS와 load만 가져옴
ns = {}; exec(src, ns)
items = [it for _, row in ns['ROWS'] for it in row]
if len(sys.argv) > 1: items = [it for it in items if it[0] in sys.argv[1:]]
H, CW = 110, 70
img = Image.new('RGB', (20 + len(items) * CW, 2 * H + 70), '#ffffff'); d = ImageDraw.Draw(img)
f = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 12)
for i, (k, name, path, how) in enumerate(items):
    im = ns['load'](path); im = im.resize((max(1, int(im.width * H / im.height)), H), Image.LANCZOS)
    a = im.split()[3].point(lambda v: 255 if v > 100 else 0)
    x = 20 + i * CW + (CW - im.width) // 2
    img.paste(Image.new('RGB', im.size, '#1b1b1b'), (x, 10), a)
    img.paste(im, (x, H + 25), im)
    d.text((20 + i * CW + 2, 2 * H + 40), k, font=f, fill='#333')
img.save('art/아이템기획/윤곽시험.png', optimize=True); print(img.size)

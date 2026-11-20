# 품질 올리기 비교 그림: 캡처/<모드>-목-<이름>.png 를 모드별 줄로 늘어놓는다.
# 쓰는 법: python q_sheet.py <출력.png> <모드1> <모드2> ... [--kind 목|전체] [--cell 300]
import sys, glob, os
from PIL import Image, ImageDraw, ImageFont
D = os.path.join(os.path.dirname(__file__), '..', '품질올리기', '캡처')
args = sys.argv[1:]
kind = '목'; cell = 300
if '--kind' in args: i = args.index('--kind'); kind = args[i + 1]; del args[i:i + 2]
if '--cell' in args: i = args.index('--cell'); cell = int(args[i + 1]); del args[i:i + 2]
out, modes = args[0], args[1:]
names = sorted(os.path.basename(f)[len(modes[0]) + len(kind) + 2:] for f in glob.glob(os.path.join(D, f'{modes[0]}-{kind}-*.png')))
try: font = ImageFont.truetype('malgun.ttf', 16)
except Exception: font = ImageFont.load_default()
W = 90 + cell * len(names); Hh = 26 + cell * len(modes)
sheet = Image.new('RGB', (W, Hh), (246, 240, 232)); dr = ImageDraw.Draw(sheet)
for c, n in enumerate(names): dr.text((90 + c * cell + 4, 4), n.replace('.png', '')[:34], fill=(60, 50, 40), font=font)
for r, m in enumerate(modes):
    dr.text((6, 26 + r * cell + cell // 2), m, fill=(60, 50, 40), font=font)
    for c, n in enumerate(names):
        p = os.path.join(D, f'{m}-{kind}-{n}')
        if not os.path.exists(p): continue
        im = Image.open(p).convert('RGBA'); k = min(cell / im.width, cell / im.height); im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
        bg = Image.new('RGBA', (cell - 4, cell - 4), (214, 232, 220, 255)); bg.alpha_composite(im, ((cell - 4 - im.width) // 2, (cell - 4 - im.height) // 2))
        sheet.paste(bg.convert('RGB'), (90 + c * cell, 26 + r * cell))
sheet.save(out); print(out, sheet.size)

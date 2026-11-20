# 폰 화면 흉내 비교: 전(1배 캔버스를 폰이 3배로 늘려 보여 줌) ↔ 후(3배 캔버스 그대로).
# 캡처/전-res-<이름>.png, 후-res-<이름>.png → 품질올리기/<출력>.png  (위: 전신, 아래: 얼굴·목 확대)
import sys, glob, os
from PIL import Image, ImageDraw, ImageFont
D = os.path.join(os.path.dirname(__file__), '..', '품질올리기')
C = os.path.join(D, '캡처')
out = sys.argv[1]
try: font = ImageFont.truetype('malgun.ttf', 18)
except Exception: font = ImageFont.load_default()
names = sorted(os.path.basename(f)[len('전-res-'):-4] for f in glob.glob(os.path.join(C, '전-res-*.png')))
BG = (255, 236, 220, 255)
cols = []
for n in names:
    a = Image.open(os.path.join(C, f'전-res-{n}.png')).convert('RGBA')
    b = Image.open(os.path.join(C, f'후-res-{n}.png')).convert('RGBA')
    a3 = a.resize((b.width, b.height), Image.BILINEAR)          # 폰이 1배 캔버스를 늘리는 모습
    def flat(im):
        bg = Image.new('RGBA', im.size, BG); bg.alpha_composite(im); return bg.convert('RGB')
    a3, b = flat(a3), flat(b)
    # 얼굴·목 확대: 위에서 18%~48% 높이, 가운데
    h = b.height; w = b.width
    box = (int(w * 0.18), int(h * 0.14), int(w * 0.82), int(h * 0.14) + int(w * 0.64))
    cols.append((n, a3, b, a3.crop(box), b.crop(box)))
CW = 300
rows_h = [0, 0]
cells = []
for n, a3, b, fa, fb in cols:
    k = CW / max(a3.width, a3.height) * 1.0
    full = [im.resize((int(im.width * CW / im.height * 1.6 / 1.6), CW)) if False else im.resize((max(1, int(im.width * CW / im.height)), CW), Image.LANCZOS) for im in (a3, b)]
    face = [im.resize((CW, int(im.height * CW / im.width)), Image.NEAREST if False else Image.LANCZOS) for im in (fa, fb)]
    cells.append((n, full, face))
W = 20 + len(cells) * (CW * 2 + 30)
H = 40 + CW + 20 + max(c[2][0].height for c in cells) + 20
sheet = Image.new('RGB', (W, H), (246, 240, 232)); dr = ImageDraw.Draw(sheet)
x = 20
for n, full, face in cells:
    dr.text((x, 8), n + '   왼쪽 전 / 오른쪽 후', fill=(60, 50, 40), font=font)
    sheet.paste(full[0], (x + (CW - full[0].width) // 2, 40)); sheet.paste(full[1], (x + CW + 10 + (CW - full[1].width) // 2, 40))
    sheet.paste(face[0], (x, 40 + CW + 20)); sheet.paste(face[1], (x + CW + 10, 40 + CW + 20))
    x += CW * 2 + 30
sheet.save(os.path.join(D, out)); print(out, sheet.size)

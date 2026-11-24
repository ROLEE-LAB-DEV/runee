# 전·후 달리기 목 확대 비교: python compare.py <전 태그> <후 태그> <출력.png> [조합:컷 ...]
# 캡처/<태그>-달리기전체-<조합>.png(8컷 가로 띠, 폰 배율 3)에서 목 부분을 잘라 4배(최근접)로 키워 위(전)·아래(후)로 놓는다.
import sys, os
from PIL import Image, ImageDraw
D = os.path.join(os.path.dirname(__file__), '..', '캡처')
a, b, out = sys.argv[1:4]
picks = [p.split(':') for p in (sys.argv[4:] or ['A:0', 'A:4', 'B:2', 'C:0', 'D:1', 'D:2', 'E:2', 'G:5', 'H:3'])]
Z = 3
cells = []
for n, i in picks:
    i = int(i); row = []
    for t in (a, b):
        im = Image.open(os.path.join(D, f'{t}-달리기전체-{n}.png')).convert('RGBA')
        w = im.width // 8
        bg = Image.new('RGBA', (w, im.height), (239, 231, 218, 255)); bg.alpha_composite(im.crop((i * w, 0, i * w + w, im.height)))
        row.append(bg.crop((110, 125, 230, 205)).resize((120 * Z, 80 * Z), Image.NEAREST))
    cells.append((f'{n}{i + 1}', row))
cw, chh = 120 * Z, 80 * Z
sheet = Image.new('RGB', (cw * len(cells), chh * 2 + 20), 'white')
dr = ImageDraw.Draw(sheet)
for k, (lab, (p, q)) in enumerate(cells):
    sheet.paste(p, (k * cw, 20)); sheet.paste(q, (k * cw, 20 + chh)); dr.text((k * cw + 4, 4), lab, fill='black')
sheet.save(out)
print(out, sheet.size)
